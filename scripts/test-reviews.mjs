#!/usr/bin/env node
/**
 * lib/reviews.js, at source level.
 *
 *   npm run test:reviews
 *
 * WHAT IS ACTUALLY AT RISK HERE. Most of this site's tests protect a number
 * or a sentence. This one protects a person: the reviews are private messages
 * from named customers, and the bug worth catching is not a broken card, it
 * is a message rendering on the live site that nobody agreed to publish.
 *
 * So the consent gate is tested from both ends — that a withheld review stays
 * withheld on the live hostnames even WITH the override, and that the
 * override still works everywhere else, because an override that quietly
 * stopped working would get "fixed" by someone loosening the gate.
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
  REVIEWS,
  formatReviewDate,
  isReviewOverrideHost,
  publishedReviews,
  reviewAlt,
  reviewMetaParts,
  reviewerName,
} from '../lib/reviews.js';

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

  // `consent` must be a real boolean and never absent. An undefined here
  // reads as falsey and so fails safe, but it also means nobody decided —
  // and the next person to touch the file cannot tell "withheld" from
  // "not asked yet".
  ok(`${at} consent is a boolean`, typeof review.consent === 'boolean');
  ok(`${at} verified is a boolean`, typeof review.verified === 'boolean');

  ok(`${at} has a transcript`, typeof review.transcript === 'string' && review.transcript.length > 20);

  // THE QUOTE IS NOT WRITING, IT IS SELECTION. The card headline must be
  // something the customer actually typed, so it has to appear verbatim in
  // the transcript. This is the check that stops a quote being tightened,
  // re-punctuated or made more enthusiastic in a later edit.
  ok(`${at} quote appears verbatim in the transcript`, review.transcript.includes(review.quote));

  check(`${at} date is ISO yyyy-mm-dd`, /^\d{4}-\d{2}-\d{2}$/.test(review.date), true);
  ok(`${at} formatted date is not empty`, formatReviewDate(review.date).length > 0);

  // The literal paths, which are also what check:media greps for.
  check(`${at} webp path matches the image name`, review.webp, `/media/iriz/reviews/${review.image}.webp`);
  check(`${at} jpg path matches the image name`, review.jpg, `/media/iriz/reviews/${review.image}.jpg`);

  for (const rel of [review.webp, review.jpg]) {
    const abs = path.join(ROOT, 'public', rel.replace(/^\//, ''));
    ok(`${at} ${rel} exists in public/`, existsSync(abs));
    if (!existsSync(abs)) continue;

    // Width and height are what reserve the box before a lazy image loads.
    // Wrong ones do not fail a build and do not look wrong in a screenshot —
    // they show up only as a layout shift on a slow connection, which is
    // exactly the kind of defect that needs a test rather than an eye.
    const meta = await sharp(abs).metadata();
    check(`${at} ${rel} is ${review.width}x${review.height}`, [meta.width, meta.height], [review.width, review.height]);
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

// ---------------------------------------------------------------------------
// B) THE CONSENT GATE
// ---------------------------------------------------------------------------
const consented = REVIEWS.filter((r) => r.consent === true);

check('no arguments at all yields only consented reviews',
  publishedReviews().map((r) => r.id), consented.map((r) => r.id));

check('a preview host with no override yields only consented reviews',
  publishedReviews({ hostname: 'abc123-bluneuron.workers.dev' }).map((r) => r.id),
  consented.map((r) => r.id));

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
    consented.map((r) => r.id));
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
// C) THE NAME, META AND ALT LINES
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

// No leading zero, and the month is the one named in the string — not the one
// a timezone would shift it to.
check('1 Jan', formatReviewDate('2027-01-01'), '1 Jan 2027');
check('31 Dec', formatReviewDate('2026-12-31'), '31 Dec 2026');
check('13 Dec', formatReviewDate('2026-12-13'), '13 Dec 2026');
check('month 13 is refused', formatReviewDate('2026-13-01'), '');
check('an empty date is refused', formatReviewDate(''), '');

check('alt text names an anonymous sender',
  reviewAlt({ name: '', transcript: 'Hello.' }),
  'WhatsApp message from an IRIZ customer: Hello.');
check('alt text names a known sender',
  reviewAlt({ name: 'Rema', transcript: 'Hello.' }),
  'WhatsApp message from Rema: Hello.');

for (const review of REVIEWS) {
  ok(`[${review.id}] alt carries the whole transcript`, reviewAlt(review).includes(review.transcript));
}

// ---------------------------------------------------------------------------
// D) THE MASTHEAD TAB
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

// Smooth scrolling is off for anyone who asked for less motion. Lenis already
// refuses to mount under that preference; the CSS rule is the other half and
// was missing.
const cssSource = readFileSync(path.join(ROOT, 'app', 'globals.css'), 'utf8');
ok('reduced motion turns off smooth scrolling',
  /@media \(prefers-reduced-motion: reduce\)\s*\{\s*html\s*\{\s*scroll-behavior:\s*auto;/.test(cssSource));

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
    ok(`${route} carries the Reviews tab`, tabs >= 1, `(${tabs} link(s))`);

    const hasSection = /id="reviews"/.test(html);
    if (route === '/') {
      ok('/ carries the section the tab points at', hasSection);
      // In the SERVER HTML, which is the whole point: consented reviews are
      // prerendered, so the anchor resolves on a cold load with no bundle.
      for (const review of consented) {
        ok(`/ prerenders [${review.id}]`, html.includes(review.jpg));
        ok(`/ prerenders the transcript of [${review.id}]`,
          html.includes(review.transcript.slice(0, 40).replace(/&/g, '&amp;')));
      }
      ok('/ states the footer line', html.includes('Only phone numbers and customer names are hidden'));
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
console.log(`  ${REVIEWS.length} reviews, ${consented.length} consented and therefore live.`);
