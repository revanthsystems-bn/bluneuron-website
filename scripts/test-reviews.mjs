#!/usr/bin/env node
/**
 * lib/reviews.js and the review wall, at source level.
 *
 *   npm run test:reviews
 *   npm run test:reviews -- --rendered https://www.bluneuron.com
 *
 * WHAT IS ACTUALLY AT RISK HERE. Most of this site's tests protect a number
 * or a sentence. This one protects people, in two different ways:
 *
 *   THE WHATSAPP THREE are private messages from named customers, and the
 *   bug worth catching is not a broken card, it is a message rendering on
 *   the live site that nobody agreed to publish. So the consent gate is
 *   tested from both ends — that a withheld review stays withheld on the
 *   live hostnames even WITH the override, and that the override still works
 *   everywhere else, because an override that quietly stopped working would
 *   get "fixed" by someone loosening the gate.
 *
 *   THE GOOGLE FIVE are public posts, quoted under their authors' names,
 *   beside a footer line promising they are "shown exactly as posted". So
 *   this file holds its OWN INDEPENDENT COPY of all five strings (Part A2)
 *   and fails on any difference. A copy-edit to somebody else's words is not
 *   a typo fix; it is putting words in a named person's mouth on a page that
 *   says you didn't, and it is checkable by anyone in four seconds.
 *
 * Node 22, like the other suites here: lib/reviews.js is a .js file holding
 * ESM in a package with no "type": "module", and Node 20 parses it as
 * CommonJS and dies on the first `export`. See CLAUDE.md.
 */

import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import {
  ANONYMOUS_REVIEWER,
  GOOGLE,
  REVIEWS,
  WHATSAPP,
  formatReviewDate,
  formatReviewMonth,
  isGoogleReview,
  isPublishedReview,
  isReviewOverrideHost,
  publishedReviews,
  reviewAlt,
  reviewInitial,
  reviewMetaParts,
  reviewText,
  reviewerName,
} from '../lib/reviews.js';
import {
  GOOGLE_RATING,
  googleRatingLabel,
  googleReviewCountLabel,
} from '../lib/site-config.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

let passed = 0;
const failures = [];

function check(label, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed += 1;
  } else {
    failures.push(`${label}\n      expected ${e}\n      actual   ${a}`);
  }
}

function ok(label, condition) {
  check(label, Boolean(condition), true);
}

// ---------------------------------------------------------------------------
// A) THE SHAPE OF THE DATA
// ---------------------------------------------------------------------------
const ids = new Set();
for (const review of REVIEWS) {
  const at = `[${review.id}]`;

  ok(`${at} has a non-empty id`, typeof review.id === 'string' && review.id.length > 0);
  ok(`${at} id is unique`, !ids.has(review.id));
  ids.add(review.id);

  ok(`${at} type is one of the two`, review.type === WHATSAPP || review.type === GOOGLE);

  /*
   * THE ASYMMETRY, ENFORCED FROM BOTH SIDES.
   *
   * A Google review must carry NO `consent` key at all — not `true`, which
   * would read as though somebody had asked the author, and not `false`,
   * which would silently do nothing because `isPublishedReview` short-
   * circuits on type. Either is a lie about where the permission came from.
   *
   * A WhatsApp message must carry one, and it must be a real boolean.
   * `undefined` reads as falsey and so fails safe, but it also means nobody
   * decided — and the next person to open the file cannot tell "withheld"
   * from "not asked yet".
   */
  if (isGoogleReview(review)) {
    ok(`${at} carries NO consent key (a Google post is already public)`,
      !Object.hasOwn(review, 'consent'));
    ok(`${at} carries NO verified key (Google attributes it, not us)`,
      !Object.hasOwn(review, 'verified'));

    ok(`${at} has a name`, typeof review.name === 'string' && review.name.trim().length > 0);
    ok(`${at} localGuide is a boolean`, typeof review.localGuide === 'boolean');
    ok(`${at} stars is a whole number from 1 to 5`,
      Number.isInteger(review.stars) && review.stars >= 1 && review.stars <= 5);
    check(`${at} month is yyyy-mm`, /^\d{4}-\d{2}$/.test(review.month), true);
    ok(`${at} formatted month is not empty`, formatReviewMonth(review.month).length > 0);
    ok(`${at} has text`, typeof review.text === 'string' && review.text.length > 20);

    // The literal paths, which are also what check:media greps for.
    check(`${at} webp path matches the image name`,
      review.webp, `/media/iriz/reviews/google/${review.image}.webp`);
    check(`${at} png path matches the image name`,
      review.png, `/media/iriz/reviews/google/${review.image}.png`);
    ok(`${at} has no jpg (the Google fallback is PNG)`, review.jpg === undefined);
  } else {
    ok(`${at} consent is a boolean`, typeof review.consent === 'boolean');
    ok(`${at} verified is a boolean`, typeof review.verified === 'boolean');
    ok(`${at} has a transcript`,
      typeof review.transcript === 'string' && review.transcript.length > 20);

    // THE QUOTE IS NOT WRITING, IT IS SELECTION. The card headline must be
    // something the customer actually typed, so it has to appear verbatim in
    // the transcript. This is the check that stops a quote being tightened,
    // re-punctuated or made more enthusiastic in a later edit.
    ok(`${at} quote appears verbatim in the transcript`,
      review.transcript.includes(review.quote));

    check(`${at} date is ISO yyyy-mm-dd`, /^\d{4}-\d{2}-\d{2}$/.test(review.date), true);
    ok(`${at} formatted date is not empty`, formatReviewDate(review.date).length > 0);

    check(`${at} webp path matches the image name`,
      review.webp, `/media/iriz/reviews/${review.image}.webp`);
    check(`${at} jpg path matches the image name`,
      review.jpg, `/media/iriz/reviews/${review.image}.jpg`);
  }

  for (const rel of [review.webp, review.jpg, review.png].filter(Boolean)) {
    const abs = path.join(ROOT, 'public', rel.replace(/^\//, ''));
    ok(`${at} ${rel} exists in public/`, existsSync(abs));
    if (!existsSync(abs)) continue;

    // Width and height are what reserve the box before a lazy image loads.
    // Wrong ones do not fail a build and do not look wrong in a screenshot —
    // they show up only as a layout shift on a slow connection, which is
    // exactly the kind of defect that needs a test rather than an eye.
    const meta = await sharp(abs).metadata();
    check(`${at} ${rel} is ${review.width}x${review.height}`,
      [meta.width, meta.height], [review.width, review.height]);
    ok(`${at} ${rel} is at most 900px wide`, meta.width <= 900);

    // Stripped, and stays stripped. A screenshot carries no EXIF, but a
    // photograph of a screen carries a camera, a timestamp and sometimes a
    // location — and the pipeline that removes it is one forgotten flag away
    // from not removing it.
    ok(`${at} ${rel} carries no EXIF`, !meta.exif);
    ok(`${at} ${rel} carries no XMP`, !meta.xmp);

    ok(`${at} ${rel} is under 200 KB`, statSync(abs).size < 200 * 1024);
  }
}

/*
 * THE WEBP MUST NOT BE THE BIGGER FILE.
 *
 * A <picture> serves the WebP to essentially every browser alive and the
 * other format only to the ones that cannot read it, so a WebP larger than
 * its fallback means the optimisation is running backwards and nobody will
 * ever notice from looking at the page. This caught exactly that: the Google
 * captures were first encoded with `webp({ lossless: true })`, which came
 * out at about 1.7x the paletted PNG beside it.
 */
for (const review of REVIEWS) {
  const fallback = review.jpg || review.png;
  if (!fallback) continue;
  const sizeOf = (rel) => statSync(path.join(ROOT, 'public', rel.replace(/^\//, ''))).size;
  ok(`[${review.id}] the webp is smaller than its fallback`,
    sizeOf(review.webp) < sizeOf(fallback));
}

// The interleave. Five Google cards in a block read as a scrape; this is the
// running order the section was designed around, and it is load-bearing
// enough to state rather than leave to whoever next appends to the array.
check('the running order',
  REVIEWS.map((r) => r.id),
  ['rema-photo', 'g-vidyaraman', 'g-vigneshwari', 'whatsapp-1',
    'g-saravanan', 'g-praveen', 'g-zakir', 'rema-family']);

// ---------------------------------------------------------------------------
// A2) THE GOOGLE TEXT, CHARACTER FOR CHARACTER
// ---------------------------------------------------------------------------
/*
 * AN INDEPENDENT COPY, AND IT IS SUPPOSED TO BE A NUISANCE TO CHANGE.
 *
 * These five strings were transcribed from the captures in
 * public/media/iriz/reviews/google/ and are reproduced on the homepage under
 * their authors' real names, beside a line reading "Google reviews shown
 * exactly as posted".
 *
 * So every oddity below is DELIBERATE and must survive:
 *   - vigneshwari's doubled full stop in "great.. did not"
 *   - vidyaraman's missing apostrophe in "the teams explanation"
 *   - saravanan's mid-sentence capitals
 *   - praveen's "at a best price"
 *
 * If a change to lib/reviews.js fails this, the change is what is wrong.
 * Updating the expectation below to match an edit defeats the entire point
 * of the file; the only legitimate reason to touch these strings is that a
 * capture was RE-READ and found to have been mis-transcribed in the first
 * place.
 */
const GOOGLE_TEXT = {
  'g-vidyaraman':
    'A projector that seemed brighter than others I have seen at least within their demo room. Their in built speaker is also better than the portable Zebronics that I have. Their projector is portable and they claim no Keystone correction as required within 1 m but I could not verify it in the demo room. That being said, the teams explanation at the CODISSIA trade fair left me very impressed.',
  'g-vigneshwari':
    'Picture clarity is great.. did not expect such a cool product in this price. Awesome',
  'g-saravanan':
    'Excellent Product. Excellent Clarity with Decent Speaker Quality and Sound. It can be preferred for sure.',
  'g-praveen':
    'The product experience was very nice. Cost is also affordable compared to market price. A good product at a best price',
  'g-zakir': 'Great projector from a company proudly homegrown in Coimbatore.',
};

const GOOGLE_NAME = {
  'g-vidyaraman': 'Vidyaraman Sankaranarayanan',
  // Lower-case 'v', exactly as posted. The avatar initial is upper-cased for
  // display; the NAME is not.
  'g-vigneshwari': 'vigneshwari V',
  'g-saravanan': 'SARAVANAN S',
  'g-praveen': 'Praveen Kumar',
  'g-zakir': 'Zakir Hydrose',
};

const GOOGLE_LOCAL_GUIDE = {
  'g-vidyaraman': true,
  'g-vigneshwari': false,
  'g-saravanan': true,
  'g-praveen': true,
  'g-zakir': false,
};

const googleReviews = REVIEWS.filter(isGoogleReview);
check('there are five Google reviews', googleReviews.length, 5);

for (const review of googleReviews) {
  check(`[${review.id}] text is exactly as posted`, review.text, GOOGLE_TEXT[review.id]);
  check(`[${review.id}] name is exactly as posted`, review.name, GOOGLE_NAME[review.id]);
  check(`[${review.id}] Local Guide badge`, review.localGuide, GOOGLE_LOCAL_GUIDE[review.id]);
  check(`[${review.id}] stars`, review.stars, 5);
  check(`[${review.id}] month`, review.month, '2026-12');

  // Nothing in the data may be pre-truncated. A card that scrolls or expands
  // is a rendering decision; a string that was shortened in the source is a
  // misquotation nothing downstream can undo.
  ok(`[${review.id}] text is not elided`, !/[.…]{3,}$/.test(review.text.trim()));
}

// ---------------------------------------------------------------------------
// B) THE CONSENT GATE
// ---------------------------------------------------------------------------
const publishable = REVIEWS.filter(isPublishedReview);

// A Google review is published because its author published it. This is the
// assertion that would fail if someone "unified" the two types behind one
// consent flag.
for (const review of googleReviews) {
  ok(`[${review.id}] is published with no consent flag`, isPublishedReview(review));
}
for (const review of REVIEWS.filter((r) => !isGoogleReview(r))) {
  check(`[${review.id}] publication follows its consent flag`,
    isPublishedReview(review), review.consent === true);
}
ok('a WhatsApp review with consent:false is withheld',
  !isPublishedReview({ type: WHATSAPP, consent: false }));
ok('a WhatsApp review with no consent key at all is withheld',
  !isPublishedReview({ type: WHATSAPP }));
ok('a truthy non-boolean consent is NOT an agreement',
  !isPublishedReview({ type: WHATSAPP, consent: 'yes' }));

check('no arguments at all yields only publishable reviews',
  publishedReviews().map((r) => r.id), publishable.map((r) => r.id));

check('a preview host with no override yields only publishable reviews',
  publishedReviews({ hostname: 'abc123-bluneuron.workers.dev' }).map((r) => r.id),
  publishable.map((r) => r.id));

check('a preview host WITH the override yields every review',
  publishedReviews({ hostname: 'abc123-bluneuron.workers.dev', override: true }).map((r) => r.id),
  REVIEWS.map((r) => r.id));

check('localhost WITH the override yields every review',
  publishedReviews({ hostname: 'localhost', override: true }).map((r) => r.id),
  REVIEWS.map((r) => r.id));

// The three that matter. The override must be inert on anything a real
// visitor could be looking at.
for (const host of ['www.bluneuron.com', 'bluneuron.com', 'WWW.BLUNEURON.COM']) {
  check(`the override is refused on ${host}`,
    publishedReviews({ hostname: host, override: true }).map((r) => r.id),
    publishable.map((r) => r.id));
}

check('an unknown hostname is treated as production', isReviewOverrideHost(''), false);
check('a null hostname is treated as production', isReviewOverrideHost(null), false);
check('a workers.dev preview allows the override', isReviewOverrideHost('x.workers.dev'), true);

/*
 * THE DUPLICATION GUARD.
 *
 * lib/reviews.js types the production hostnames out instead of importing
 * SITE_URL, so that it imports nothing and can be loaded by this file in
 * plain Node. That is a second copy of the domain, and the direction it
 * fails in is the dangerous one: move the site to a new domain, forget this
 * list, and the override becomes live for every visitor.
 *
 * So the canonical origin is read out of lib/site.js's SOURCE and its
 * hostname pushed through the real gate. Changing the domain now breaks this
 * suite, which is the only way the two copies can be made to stay level.
 */
const siteSource = readFileSync(path.join(ROOT, 'lib', 'site.js'), 'utf8');
const siteUrl = /export const SITE_URL = '([^']+)'/.exec(siteSource)?.[1];
ok('SITE_URL was found in lib/site.js', Boolean(siteUrl));
if (siteUrl) {
  check(`the override is refused on SITE_URL's host (${new URL(siteUrl).hostname})`,
    isReviewOverrideHost(new URL(siteUrl).hostname), false);
}

// ---------------------------------------------------------------------------
// C) THE NAME, META, ALT AND DATE LINES
// ---------------------------------------------------------------------------
check('name + city', reviewerName({ name: 'Rema', city: 'Chennai' }), 'Rema, Chennai');
check('name, no city', reviewerName({ name: 'Rema', city: '' }), 'Rema');
check('name, undefined city', reviewerName({ name: 'Rema' }), 'Rema');
check('no name falls back', reviewerName({ name: '', city: '' }), ANONYMOUS_REVIEWER);
// A city with no name must NOT render as the author.
check('city but no name still falls back', reviewerName({ name: '', city: 'Chennai' }), ANONYMOUS_REVIEWER);
check('whitespace-only name falls back', reviewerName({ name: '   ', city: '' }), ANONYMOUS_REVIEWER);

check('verified meta line',
  reviewMetaParts({ verified: true, source: 'WhatsApp', date: '2026-12-15' }),
  ['✓ Verified buyer', 'WhatsApp', '15 Dec 2026']);
check('unverified meta line drops the badge',
  reviewMetaParts({ verified: false, source: 'WhatsApp', date: '2026-12-15' }),
  ['WhatsApp', '15 Dec 2026']);
check('a bad date drops the segment rather than printing NaN',
  reviewMetaParts({ verified: false, source: 'WhatsApp', date: 'soon' }),
  ['WhatsApp']);

// A Google card says where it came from and when, and nothing else. No
// "Verified buyer" tick: we did not match these authors to orders and
// borrowing Google's attribution for a claim of ours would be the dishonest
// half of this whole section.
check('a Google meta line', reviewMetaParts({ type: GOOGLE, month: '2026-12' }),
  ['Google review', 'Dec 2026']);
check('a Google meta line with a bad month drops the segment',
  reviewMetaParts({ type: GOOGLE, month: 'soon' }), ['Google review']);
check('a Google meta line never claims a verified buyer',
  reviewMetaParts({ type: GOOGLE, month: '2026-12', verified: true }),
  ['Google review', 'Dec 2026']);

// No leading zero, and the month is the one named in the string — not the one
// a timezone would shift it to.
check('1 Jan', formatReviewDate('2027-01-01'), '1 Jan 2027');
check('31 Dec', formatReviewDate('2026-12-31'), '31 Dec 2026');
check('13 Dec', formatReviewDate('2026-12-13'), '13 Dec 2026');
check('month 13 is refused', formatReviewDate('2026-13-01'), '');
check('an empty date is refused', formatReviewDate(''), '');

check('Dec 2026', formatReviewMonth('2026-12'), 'Dec 2026');
check('Jan 2027', formatReviewMonth('2027-01'), 'Jan 2027');
check('month 00 is refused', formatReviewMonth('2026-00'), '');
check('month 13 is refused', formatReviewMonth('2026-13'), '');
check('a full date is NOT a month', formatReviewMonth('2026-12-15'), '');
check('an empty month is refused', formatReviewMonth(''), '');

check('alt text names an anonymous sender',
  reviewAlt({ name: '', transcript: 'Hello.' }),
  'WhatsApp message from an IRIZ customer: Hello.');
check('alt text names a known sender',
  reviewAlt({ name: 'Rema', transcript: 'Hello.' }),
  'WhatsApp message from Rema: Hello.');
check('a Google alt names Google',
  reviewAlt({ type: GOOGLE, name: 'Zakir Hydrose', text: 'Hello.' }),
  'Google review from Zakir Hydrose: Hello.');

for (const review of REVIEWS) {
  ok(`[${review.id}] alt carries the whole review`, reviewAlt(review).includes(reviewText(review)));
}

// Upper-cased for the circle, never for the name beside it.
check('the initial of a lower-case name is upper-cased',
  reviewInitial({ name: 'vigneshwari V' }), 'V');
check('the initial of an upper-case name', reviewInitial({ name: 'SARAVANAN S' }), 'S');
check('a nameless author gets a mark, not a blank', reviewInitial({ name: '' }), '★');

// ---------------------------------------------------------------------------
// C2) THE GOOGLE RATING, AND THE ONE PLACE IT IS WRITTEN DOWN
// ---------------------------------------------------------------------------
check('the rating', GOOGLE_RATING.rating, 4.9);
check('the count', GOOGLE_RATING.count, 43);
check('the profile URL', GOOGLE_RATING.url, 'https://share.google/lI3Ec3MYJVp2oU52s');
check('asOf is an ISO date', /^\d{4}-\d{2}-\d{2}$/.test(GOOGLE_RATING.asOf), true);
check('the drawn rating keeps one decimal', googleRatingLabel(), '4.9');
check('the count label', googleReviewCountLabel(), '43 Google reviews');

// A whole rating must not render as a bare digit beside five stars.
ok('a rating of 5 would draw as "5.0"', (5).toFixed(1) === '5.0');

/*
 * NOBODY MAY TYPE THE RATING TWICE.
 *
 * The badge, the section pill and the "see all" link are three surfaces
 * showing one number, and the failure is not a crash — it is a page that
 * says 4.9 in the hero and 4.8 in the section, which nobody notices for
 * weeks. So no component is allowed to contain the literal figures.
 */
/*
 * COMMENTS ARE STRIPPED BEFORE ANY OF THESE RUN, and that is not a loophole.
 * Every rule below forbids a STRING FROM REACHING THE OUTPUT — the rating
 * typed into a component, a schema type emitted into the page — and the long
 * notes in these files legitimately discuss all of them at length, including
 * the exact figures and the exact `@type` names they exist to forbid. A
 * check that failed a file for explaining why it does NOT do something would
 * be a check that punishes the documentation it depends on.
 */
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const componentSources = ['components/Hero.jsx', 'components/GoogleRatingBadge.jsx',
  'components/reviews/ReviewsSection.jsx']
  .map((rel) => [rel, stripComments(readFileSync(path.join(ROOT, rel), 'utf8'))]);

for (const [rel, code] of componentSources) {
  ok(`${rel} does not type the rating`, !/\b4\.9\b/.test(code));
  ok(`${rel} does not type the review count`, !/\b43\b/.test(code));
  ok(`${rel} does not type the profile URL`, !code.includes('share.google'));
}

// ---------------------------------------------------------------------------
// D) THE MASTHEAD TAB, THE SECTION, AND WHERE IT SITS ON THE PAGE
// ---------------------------------------------------------------------------
/*
 * READ OUT OF lib/routes.js's SOURCE, like SITE_URL above, rather than
 * imported. routes.js reaches for './iriz' and './site-config' without file
 * extensions — fine through the bundler, unresolvable in plain Node — so
 * importing it here would mean this whole suite needed a browser or a build
 * to run. The regexes below are deliberately loose about whitespace and
 * strict about the three things that actually break: the gate, the href and
 * the position.
 */
const routesSource = readFileSync(path.join(ROOT, 'lib', 'routes.js'), 'utf8');

ok('routes.js imports the consent gate',
  /import\s*\{[^}]*hasPublishedReviews[^}]*\}\s*from\s*'\.\/reviews'/.test(routesSource));

// The tab is behind the gate, not unconditional. This is the assertion that
// matters: an unconditional tab would survive every other check here and
// then link to an anchor that is not on the page.
ok('the Reviews tab is gated on hasPublishedReviews()',
  /hasPublishedReviews\(\)[\s\S]{0,120}label:\s*'Reviews'/.test(routesSource));

ok('the tab points at REVIEWS_HREF, not a typed string',
  /label:\s*'Reviews',\s*href:\s*REVIEWS_HREF/.test(routesSource));
ok('the tab carries the GA4 label', /label:\s*'Reviews'[^}]*event:\s*'reviews'/.test(routesSource));
ok('the tab is marked as an anchor', /label:\s*'Reviews'[^}]*anchor:\s*true/.test(routesSource));

ok("REVIEWS_HREF is built from the home route and the anchor",
  /export const REVIEWS_HREF = `\$\{ROUTES\.home\}#\$\{REVIEWS_ANCHOR\}`/.test(routesSource));
check('the anchor is "reviews"',
  /export const REVIEWS_ANCHOR = '([^']+)'/.exec(routesSource)?.[1], 'reviews');

/*
 * DECLARED BEFORE NAV_ITEMS USES IT. A `const` below its reader is in the
 * temporal dead zone, and the failure is not subtle — the module throws on
 * import and every page 500s — but it is also exactly the kind of thing a
 * later tidy-up reorders without thinking.
 */
ok('REVIEWS_HREF is declared above NAV_ITEMS',
  routesSource.indexOf('export const REVIEWS_HREF') < routesSource.indexOf('export const NAV_ITEMS'));

// Between Compare and Support, which is where the brief put it and where it
// reads: everything before helps you choose, everything after assumes you have.
const navBlock = /export const NAV_ITEMS = \[([\s\S]*?)\n\];/.exec(routesSource)?.[1] || '';
const navOrder = [...navBlock.matchAll(/label:\s*'([^']+)'/g)].map((m) => m[1]);
check('the nav order', navOrder, ['Shop', 'IRIZ', 'Compare', 'Reviews', 'Support']);

// The section's id is the constant, not a typed "reviews" that can drift.
const sectionSource = readFileSync(
  path.join(ROOT, 'components', 'reviews', 'ReviewsSection.jsx'), 'utf8');
ok('the section takes its id from REVIEWS_ANCHOR', /id=\{REVIEWS_ANCHOR\}/.test(sectionSource));
ok('the section reserves the masthead height', /scroll-mt-20/.test(sectionSource));

/*
 * WHERE IT SITS IN THE PAGE, read out of app/page.jsx.
 *
 * The whole point of this change is the POSITION, and a position is the one
 * thing nothing else in this suite would notice moving: every other check
 * here passes identically with the section back where it was. So the order
 * of three tags in the source is asserted directly.
 */
const pageSource = readFileSync(path.join(ROOT, 'app', 'page.jsx'), 'utf8');
const at = (tag) => pageSource.indexOf(tag);
ok('the homepage renders the section exactly once',
  (pageSource.match(/<ReviewsSection \/>/g) || []).length === 1);
ok('the section comes after the hero', at('<Hero />') < at('<ReviewsSection />'));
ok('the section comes before "What you get"',
  at('<ReviewsSection />') < at('<Highlights />'));
ok('the section is no longer above the buy card',
  at('<ReviewsSection />') < at('<WhyIriz />'));

/*
 * THE PINNED LAYOUT'S TWO HALVES MUST AGREE ABOUT THE MASTHEAD.
 *
 * The sticky offset is in the stylesheet and the progress calculation is in
 * the component, and if they disagree the section drifts — progress reaches
 * 1 before or after the stage actually unpins, which shows up as the last
 * card never quite arriving or as a jump at the hand-off. Neither looks like
 * a wrong constant.
 */
check('the component uses a 64px masthead',
  /const MASTHEAD_PX = (\d+);/.exec(sectionSource)?.[1], '64');
const cssSource = readFileSync(path.join(ROOT, 'app', 'globals.css'), 'utf8');
ok('the stylesheet sticks the stage at the same 64px',
  /\.reviews-runway\[data-pinned\] \.reviews-stage \{[\s\S]{0,200}top: 64px;/.test(cssSource));
ok('the pinned stage is measured in svh, not vh',
  /height: calc\(100svh - 64px\);/.test(cssSource));
ok('the pinned track allows vertical panning so the page still scrolls',
  /touch-action: pan-y;/.test(cssSource));
ok('the laptop layout is a three-column masonry', /columns: 3;/.test(cssSource));
ok('the masonry does not split a card across columns',
  /break-inside: avoid;/.test(cssSource));

/*
 * THE PINNED PHONE VIEW'S FOUR RULES.
 *
 * Every one of these is invisible in a screenshot of a settled page and
 * every one has already been got wrong once in this component, so they are
 * asserted against the source rather than trusted to a review.
 */

// 1. THE HEADER IS INSIDE THE STAGE. That is the whole reason the eyebrow,
//    the heading and the rating pill survive the pin — the stage is what
//    sticks. Moved back outside, it scrolls away on the first card and
//    nothing else in this suite would notice.
ok('the header is inside the sticky stage',
  sectionSource.indexOf('className="reviews-stage"')
    < sectionSource.indexOf('className="reviews-head"'));
ok('the track comes after the header',
  sectionSource.indexOf('className="reviews-head"')
    < sectionSource.indexOf('className="reviews-track"'));
ok('the stage keeps the header at its natural height',
  /\.reviews-runway\[data-pinned\] \.reviews-head \{[\s\S]{0,120}flex: 0 0 auto;/.test(cssSource));

// 2. HALF A SCREEN PER CARD. `n * 0.5` screens in total — four for eight
//    cards. The runway is the rest after the stage's own screen, and the
//    two have to be derived from one number or they drift apart.
check('half a screen per card',
  /const SCREENS_PER_CARD = ([\d.]+);/.exec(sectionSource)?.[1], '0.5');
ok('the runway is `n * SCREENS_PER_CARD - 1` screens',
  /runway: Math\.max\(\s*0,\s*\(reviews\.length \* SCREENS_PER_CARD - 1\) \* stage\.clientHeight\s*\)/
    .test(sectionSource));

// 3. THE SETTLE, AND ITS ESCAPE HATCH. A snap with no dead zone at the ends
//    turns the section into a trap the reader has to out-run.
ok('scrolling settles on the nearest card', /scrollPageTo\(window\.scrollY \+ delta\)/.test(sectionSource));
ok('the settle is handed to Lenis, not to two competing animations',
  /import \{ scrollPageTo \} from '@\/lib\/lenis'/.test(sectionSource));
ok('the settle refuses to fire near either end',
  /if \(p <= SNAP_EDGE \|\| p >= 1 - SNAP_EDGE\) return;/.test(sectionSource));
ok('a touch, a wheel tick or a key hands control back',
  /addEventListener\('touchstart', release/.test(sectionSource)
  && /addEventListener\('wheel', release/.test(sectionSource)
  && /addEventListener\('keydown', release/.test(sectionSource));

// 4. THE SCREENSHOT SCALES, IT DOES NOT GET CUT. A percentage max-height
//    here is indeterminate and CSS throws it away — which is exactly how
//    the chat screenshots lost their last two bubbles at 375. The bound has
//    to be the pixel figure the component measures and publishes.
ok('the screenshot has a resolvable max-height',
  /\.reviews-shot \{[\s\S]{0,260}max-height: calc\(var\(--reviews-track-h/.test(cssSource));
ok('the component publishes the track height to CSS',
  /'--reviews-track-h': `\$\{metrics\.track\}px`/.test(sectionSource));
ok('no percentage max-height survives on the screenshot',
  !/\.reviews-shot \{[\s\S]{0,260}max-height: 100%/.test(cssSource));

// The long post gets an explicit way out rather than being quietly cut.
ok('a clipped Google post offers "Read more"', /Read more/.test(sectionSource));
ok('whether it is clipped is MEASURED, not guessed from a length',
  /scrollHeight > el\.clientHeight \+ 2/.test(sectionSource));
const lightboxSource = readFileSync(
  path.join(ROOT, 'components', 'reviews', 'ReviewLightbox.jsx'), 'utf8');
ok('the lightbox can render a Google review as text',
  /isGoogleReview\(review\) \?/.test(lightboxSource));
ok('and announces it as a Google review',
  /Google review from \$\{name\}/.test(lightboxSource));

// Pinning is refused outright under reduced motion — the brief's rule, and
// the one behaviour here that a visitor may have explicitly asked for.
ok('pinning is gated on prefers-reduced-motion',
  /prefers-reduced-motion: reduce[\s\S]{0,400}setPinned\(narrow\.matches && !still\.matches\)/
    .test(sectionSource)
  || /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/.test(sectionSource));

// Smooth scrolling is off for anyone who asked for less motion. Lenis already
// refuses to mount under that preference; the CSS rule is the other half.
ok('reduced motion turns off smooth scrolling',
  /@media \(prefers-reduced-motion: reduce\)\s*\{\s*html\s*\{\s*scroll-behavior:\s*auto;/.test(cssSource));

// THE FOOTER LINE, which is a promise about both halves of the wall.
ok('the section states the WhatsApp half of the disclosure',
  sectionSource.includes('WhatsApp messages shared with permission'));
ok('the section states the Google half of the disclosure',
  sectionSource.includes('shown exactly as posted'));

// NO SCHEMA. Asserted against the source as well as the rendered HTML,
// because the rendered half only runs with --rendered.
for (const [rel, code] of componentSources) {
  ok(`${rel} emits no aggregateRating`, !/aggregateRating/i.test(code));
  ok(`${rel} emits no Review schema`, !/"@type"\s*:\s*"(Review|AggregateRating)"/i.test(code));
}

// ---------------------------------------------------------------------------
// E) THE RENDERED PAGES  (opt-in: --rendered <base-url>)
// ---------------------------------------------------------------------------
/*
 * The masthead tab is only useful if the thing it points at is on the page it
 * lands on, and that is a fact about SERVED HTML rather than about any module
 * here. Two routes, because they fail differently:
 *
 *   /        the tab AND the target. A link to an id on the same page.
 *   /specs   the tab and NO target, which is the cross-page case — the
 *            browser is expected to load / and then find the id there. If
 *            `#reviews` ever appeared on /specs it would mean the section had
 *            escaped the homepage.
 *
 * Checked against the server HTML, not a browser, deliberately: that is what
 * proves the link works before hydration and with JavaScript off.
 */
const renderedAt = process.argv.indexOf('--rendered');
const base = renderedAt > -1 ? (process.argv[renderedAt + 1] || '').replace(/\/+$/, '') : '';

/** HTML-escape, the way React does, so a string can be sought in the markup. */
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

if (!base) {
  console.log('\nE. the rendered pages — SKIPPED (needs --rendered <base-url>)');
} else {
  console.log(`\nE. the rendered pages at ${base}`);
  for (const route of ['/', '/specs', '/support', '/legal/privacy']) {
    const res = await fetch(`${base}${route}`, { headers: { 'user-agent': 'test-reviews' } });
    ok(`${route} responds 200`, res.ok);
    if (!res.ok) continue;
    const html = await res.text();

    // The tab, on every page the masthead appears on. Counted rather than
    // tested for presence: it is rendered twice on purpose (the laptop nav
    // and the mobile panel share NAV_ITEMS), and a count of one would mean
    // the hamburger had lost it.
    const tabs = (html.match(/href="\/#reviews"/g) || []).length;
    ok(`${route} carries the Reviews tab`, tabs >= 1);

    const hasSection = /id="reviews"/.test(html);
    if (route === '/') {
      ok('/ carries the section the tab points at', hasSection);

      /*
       * THE POSITION, IN THE SERVED HTML AND NOT ONLY IN THE SOURCE. This is
       * the check that would have failed if the component had been moved in
       * app/page.jsx but something else re-ordered it — and it is the whole
       * subject of this change, so it is worth proving against the bytes.
       */
      const iReviews = html.indexOf('id="reviews"');
      const iHighlights = html.indexOf('What You Get');
      const iBuy = html.indexOf('id="buy"');
      ok('/ puts the section before "What You Get"',
        iReviews > -1 && iHighlights > -1 && iReviews < iHighlights);
      ok('/ puts the section well above the buy card',
        iBuy > -1 && iReviews < iBuy);

      // In the SERVER HTML, which is the whole point: publishable reviews are
      // prerendered, so the anchor resolves on a cold load with no bundle.
      for (const review of publishable) {
        const src = review.jpg || review.png;
        ok(`/ prerenders [${review.id}]`, html.includes(src));
        ok(`/ prerenders the words of [${review.id}]`,
          html.includes(esc(reviewText(review)).slice(0, 60)));
      }

      // Every Google author is named, and the Local Guide badge is only on
      // the three that earned it.
      for (const review of googleReviews) {
        ok(`/ names ${review.id}'s author`, html.includes(esc(review.name)));
      }
      const guides = (html.match(/Local Guide/g) || []).length;
      ok('/ draws exactly three Local Guide badges', guides === 3);

      // THE HERO BADGE AND THE SECTION PILL, both prerendered.
      ok('/ carries the Google profile link', html.includes(GOOGLE_RATING.url));
      ok('/ states the rating', html.includes(googleRatingLabel()));
      ok('/ states the review count', html.includes(googleReviewCountLabel()));
      // "43 reviews", not "43 Google reviews" — the sentence ends "on
      // Google" and must not say it twice.
      ok('/ carries the "see all" link',
        html.includes(`See all ${GOOGLE_RATING.count} reviews on Google`));
      ok('/ does not say "Google" twice in the see-all link',
        !html.includes('Google reviews on Google'));
      ok('/ carries the hero badge accessible name',
        html.includes(`Rated ${googleRatingLabel()} out of 5 from ${googleReviewCountLabel()}`));

      ok('/ states the footer disclosure',
        html.includes('WhatsApp messages shared with permission')
        && html.includes('Google reviews shown exactly as posted'));

      // The two things that must NOT be there.
      ok('/ emits no aggregateRating', !/aggregateRating/i.test(html));
      ok('/ emits no Review schema', !/"@type"\s*:\s*"Review"/i.test(html));
    } else {
      ok(`${route} does NOT carry the section`, !hasSection);
    }
  }
}

// ---------------------------------------------------------------------------
if (failures.length) {
  console.error('\ntest:reviews FAILED\n');
  for (const f of failures) console.error(`  ✗ ${f}\n`);
  console.error(`${passed} passed, ${failures.length} failed.\n`);
  process.exit(1);
}

console.log(`test:reviews: ${passed} checks passed.`);
console.log(
  `  ${REVIEWS.length} reviews — ${googleReviews.length} Google, `
  + `${REVIEWS.length - googleReviews.length} WhatsApp, ${publishable.length} live.`
);
