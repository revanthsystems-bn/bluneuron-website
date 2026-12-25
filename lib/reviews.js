/**
 * The customer reviews shown on the homepage — the reviews themselves, and
 * every rule about which of them may be rendered.
 *
 * ---------------------------------------------------------------------------
 * THERE ARE TWO KINDS IN HERE, AND THEY ARE NOT THE SAME KIND OF THING
 * ---------------------------------------------------------------------------
 * `type: 'whatsapp'` is a PRIVATE message, sent to us by a named customer who
 * never expected to see it on a website. Publishing one is an act that needs
 * that person's agreement, so it is gated on a required `consent` boolean
 * and the agreement can be withdrawn — see the consent section below, which
 * is the oldest and most important part of this file.
 *
 * `type: 'google'` is a PUBLIC post. The author wrote it on Google's own
 * property, under their own name, for strangers to read; it is already
 * published, by them, and quoting it is not a new act of publication. So it
 * carries NO consent flag — not `consent: true`, which would read as though
 * somebody had asked, but no field at all. The shape of the data says which
 * kind of thing it is.
 *
 * THAT ASYMMETRY IS THE ONE THING IN THIS FILE MOST LIKELY TO BE "TIDIED"
 * into a single uniform `consent` field. Don't: a uniform field would mean
 * either inventing a consent nobody gave for the Google five, or putting the
 * WhatsApp three behind a flag that no longer means what it says.
 * `scripts/test-reviews.mjs` asserts the asymmetry from both sides — a
 * Google review that acquires a `consent` key fails the suite, and so does a
 * WhatsApp one that loses it.
 *
 * ---------------------------------------------------------------------------
 * CONSENT IS THE POINT OF THIS FILE
 * ---------------------------------------------------------------------------
 * These are real WhatsApp conversations with real customers. A testimonial
 * section is the one place on a marketing site where the content belongs to
 * someone who is not us, and the failure mode is not a broken layout — it is
 * publishing a private message from a named person who never agreed to it.
 *
 * So `consent` is a required field with no default on every WhatsApp review,
 * `publishedReviews()` is the ONLY way a component is allowed to get at the
 * list, and the section renders nothing at all when that list comes back
 * empty. Not an empty heading over a blank row: nothing, so a visitor is
 * never shown the frame of a section whose contents were withheld.
 *
 * `verified` is a different claim and is tracked separately. It means we have
 * matched the sender to an order — it is not implied by consent and must not
 * be set because a message sounds genuine. It is a WhatsApp-only field: a
 * Google review is attributed by Google, and a "verified buyer" tick we
 * awarded ourselves on top of that would be a claim about Google's data that
 * we cannot support.
 *
 * ---------------------------------------------------------------------------
 * THE OVERRIDE, AND WHY IT IS A HOSTNAME CHECK AND NOT A BUILD FLAG
 * ---------------------------------------------------------------------------
 * `?reviews=all` renders every review regardless of consent, so the section
 * can be designed and reviewed before anyone has signed anything. It must
 * never work on the live domain.
 *
 * It cannot be a build-time flag. Deploys here are PROMOTIONS, not rebuilds:
 * `wrangler versions upload` puts a version up at a preview URL, it is checked
 * there, and `wrangler versions deploy` then sends production traffic to those
 * exact bytes (see CLAUDE.md). The preview build and the production build are
 * the same build, so anything decided at build time is decided the same way
 * for both. The only thing that differs between the two is the hostname the
 * browser asked for — which is why that is what is tested.
 *
 * It also cannot be read from `searchParams` on the server. Every route on
 * this site is prerendered and never revalidated; `searchParams` is a
 * request-time API in Next 16 and touching it opts the whole route into
 * dynamic rendering. The homepage was dynamic for exactly that reason once
 * and was deliberately made static again. So the override is read from
 * `window.location` after mount, and the server HTML is the no-override
 * state.
 *
 * THE OVERRIDE ONLY EVER MOVES A WHATSAPP REVIEW. A Google review is
 * published in both states, because there is nothing to withhold.
 *
 * WHAT THE OVERRIDE DOES NOT DO: it does not keep the withheld text off a
 * production visitor's machine. This module is imported by a client
 * component, so every transcript below is in the JavaScript bundle on every
 * host, and the images are ordinary static assets fetchable by URL whether or
 * not anything links to them. The gate decides what is DISPLAYED, which is
 * what "published" means for a testimonial — it is not a secrecy mechanism.
 * A message that must not leave our hands at all does not belong in this file
 * until it does.
 */

/**
 * The hosts that serve the real site, where the override is refused.
 *
 * Typed out rather than imported from lib/site.js so that this module imports
 * nothing and can be exercised by `npm run test:reviews` in plain Node — the
 * same reason lib/hero-actions.js imports nothing. That duplication is the
 * one real risk in this file, so the test reads SITE_URL out of lib/site.js's
 * source and fails if its hostname is not in this list. Changing the domain
 * therefore breaks the suite rather than silently switching the override on
 * in production.
 */
const PRODUCTION_HOSTNAMES = new Set(['bluneuron.com', 'www.bluneuron.com']);

/** The query that asks for every review, consented or not. */
export const REVIEWS_OVERRIDE_PARAM = 'reviews';
export const REVIEWS_OVERRIDE_VALUE = 'all';

/**
 * The two kinds. Named constants rather than bare strings at the comparison
 * sites, because `review.type === 'googel'` is a typo that silently sends a
 * review down the consent path and withholds it forever.
 */
export const WHATSAPP = 'whatsapp';
export const GOOGLE = 'google';

/**
 * What a reviewer with no name is called. One string, used by both the
 * visible name line and the alt text, so the two cannot disagree about who
 * the message is from.
 */
export const ANONYMOUS_REVIEWER = 'IRIZ customer';

/**
 * The reviews, in the order they are shown. NOT chronological, and not
 * grouped by type either — the two kinds are deliberately INTERLEAVED.
 *
 * WHY INTERLEAVED. Five Google cards in a block read as a scrape; three
 * WhatsApp screenshots in a block read as three friends. Alternating them
 * makes the wall read as what it is — the same product described by people
 * who reached us two different ways — and it means the first thing a visitor
 * meets on a phone is the photograph of the product actually projecting,
 * which is the single most persuasive asset in the set.
 *
 * The order is: the product photo, two Google, the short WhatsApp note,
 * three more Google, and the referral message last.
 *
 * SHARED FIELDS
 *   id          stable, and sent to GA4 as the `review_open` label. Never
 *               reuse one for a different review.
 *   type        WHATSAPP or GOOGLE. Decides the consent rule, the card, and
 *               the alt text. See the header.
 *   image       basename under public/media/iriz/reviews/, built by
 *               design-src/images/review-images.mjs. The format paths below
 *               are the full literal strings, written out rather than
 *               composed, because scripts/check-media.js greps for quoted
 *               absolute asset paths and cannot follow one assembled at
 *               runtime — a template literal here would make all sixteen
 *               invisible to it.
 *   width/height  the intrinsic pixel size of the file. Required, not
 *               decorative: they are what reserve the box before the lazy
 *               image arrives, and without them this section is the largest
 *               layout shift on the page.
 *   name        the author. May be empty on a WhatsApp review; never on a
 *               Google one, which is attributed by Google.
 *
 * WHATSAPP ONLY
 *   webp / jpg  the two <picture> sources.
 *   city        may be empty. See `reviewerName`.
 *   date        ISO yyyy-mm-dd. We know the day, because we were there.
 *   verified    we matched the sender to an order.
 *   consent     the customer agreed to this being published. Nothing with
 *               `false` here renders on the live site.
 *   quote       the one line pulled out as the card's headline. Must be a
 *               verbatim substring of what the customer wrote.
 *   transcript  the whole exchange as text, for screen readers and for search
 *               engines, which cannot read a screenshot. Speaker-labelled,
 *               because two of these three images show our own replies and a
 *               flat run of sentences would attribute ours to the customer.
 *
 * GOOGLE ONLY
 *   webp / png  the two <picture> sources. PNG rather than JPEG because the
 *               capture is small black text on white — see the encoder note
 *               in design-src/images/review-images.mjs.
 *   localGuide  Google's own badge on the author. Transcribed from the
 *               capture, never inferred.
 *   stars       the author's rating, 1-5. Drawn as glyphs on the phone card;
 *               NEVER aggregated, NEVER emitted as schema. See the header of
 *               components/reviews/ReviewsSection.
 *   month       'yyyy-mm', and only the month. Google shows "2 weeks ago"
 *               rather than a date, so a day here would be invented
 *               precision. See `formatReviewMonth`.
 *   text        THE REVIEW, EXACTLY AS POSTED — see the warning below.
 *
 * ===========================================================================
 * `text` IS A QUOTATION. DO NOT EDIT IT. NOT ONE CHARACTER.
 * ===========================================================================
 * Not the spelling, not the punctuation, not the doubled full stop in
 * vigneshwari's ("great.. did not"), not the missing apostrophe in
 * vidyaraman's ("the teams explanation"), not the capitalisation in
 * saravanan's. These are other people's words, reproduced under their names,
 * next to a footer line that tells the reader they are "shown exactly as
 * posted" — and a visitor can open the Google profile and check in about four
 * seconds.
 *
 * Tidying one is not a copy-edit, it is putting words in a named person's
 * mouth and then claiming on the same page that you didn't.
 *
 * scripts/test-reviews.mjs holds its own independent copy of all five strings
 * and fails on any difference, so this is enforced rather than hoped for. If
 * that test fails after an edit here, the edit is what is wrong.
 */
export const REVIEWS = [
  {
    id: 'rema-photo',
    type: WHATSAPP,
    image: 'rema-photo-chat',
    webp: '/media/iriz/reviews/rema-photo-chat.webp',
    jpg: '/media/iriz/reviews/rema-photo-chat.jpg',
    width: 862,
    height: 1385,
    name: 'Rema',
    city: '',
    source: 'WhatsApp',
    date: '2026-12-15',
    verified: true,
    consent: true,
    quote: 'This was during mid day. Still the picture is very clear.',
    transcript:
      'Team: Oh okay, how’s the product, were you able to use it? '
      + 'Customer: [photo of IRIZ projecting] I could really see the difference '
      + 'between my old one and this one. This was during mid day. Still the '
      + 'picture is very clear.',
  },
  {
    id: 'g-vidyaraman',
    type: GOOGLE,
    image: 'g-vidyaraman',
    webp: '/media/iriz/reviews/google/g-vidyaraman.webp',
    png: '/media/iriz/reviews/google/g-vidyaraman.png',
    width: 606,
    height: 278,
    name: 'Vidyaraman Sankaranarayanan',
    localGuide: true,
    stars: 5,
    month: '2026-12',
    text:
      'A projector that seemed brighter than others I have seen at least within '
      + 'their demo room. Their in built speaker is also better than the portable '
      + 'Zebronics that I have. Their projector is portable and they claim no '
      + 'Keystone correction as required within 1 m but I could not verify it in '
      + 'the demo room. That being said, the teams explanation at the CODISSIA '
      + 'trade fair left me very impressed.',
  },
  {
    id: 'g-vigneshwari',
    type: GOOGLE,
    image: 'g-vigneshwari',
    webp: '/media/iriz/reviews/google/g-vigneshwari.webp',
    png: '/media/iriz/reviews/google/g-vigneshwari.png',
    width: 606,
    height: 183,
    name: 'vigneshwari V',
    localGuide: false,
    stars: 5,
    month: '2026-12',
    text: 'Picture clarity is great.. did not expect such a cool product in this price. Awesome',
  },
  {
    id: 'whatsapp-1',
    type: WHATSAPP,
    image: 'customer-whatsapp',
    webp: '/media/iriz/reviews/customer-whatsapp.webp',
    jpg: '/media/iriz/reviews/customer-whatsapp.jpg',
    width: 720,
    height: 545,
    name: '',
    city: '',
    source: 'WhatsApp',
    date: '2026-12-13',
    verified: true,
    consent: true,
    quote: 'Last night we had great experience with our new projector, really we are happy.',
    transcript:
      'Customer: Vanakkam, thanks for sending our invoice, I will register online '
      + 'for warranty. Last night we had great experience with our new projector, '
      + 'really we are happy.. All the very best for your upcoming products as well..',
  },
  {
    id: 'g-saravanan',
    type: GOOGLE,
    image: 'g-saravanan',
    webp: '/media/iriz/reviews/google/g-saravanan.webp',
    png: '/media/iriz/reviews/google/g-saravanan.png',
    width: 606,
    height: 183,
    name: 'SARAVANAN S',
    localGuide: true,
    stars: 5,
    month: '2026-12',
    text:
      'Excellent Product. Excellent Clarity with Decent Speaker Quality and Sound. '
      + 'It can be preferred for sure.',
  },
  {
    id: 'g-praveen',
    type: GOOGLE,
    image: 'g-praveen',
    webp: '/media/iriz/reviews/google/g-praveen.webp',
    png: '/media/iriz/reviews/google/g-praveen.png',
    width: 606,
    height: 183,
    name: 'Praveen Kumar',
    localGuide: true,
    stars: 5,
    month: '2026-12',
    text:
      'The product experience was very nice. Cost is also affordable compared to '
      + 'market price. A good product at a best price',
  },
  {
    id: 'g-zakir',
    type: GOOGLE,
    image: 'g-zakir',
    webp: '/media/iriz/reviews/google/g-zakir.webp',
    png: '/media/iriz/reviews/google/g-zakir.png',
    width: 606,
    height: 158,
    name: 'Zakir Hydrose',
    localGuide: false,
    stars: 5,
    month: '2026-12',
    text: 'Great projector from a company proudly homegrown in Coimbatore.',
  },
  {
    id: 'rema-family',
    type: WHATSAPP,
    image: 'rema-family-chat',
    webp: '/media/iriz/reviews/rema-family-chat.webp',
    jpg: '/media/iriz/reviews/rema-family-chat.jpg',
    width: 770,
    height: 1072,
    name: 'Rema',
    city: '',
    source: 'WhatsApp',
    date: '2026-12-15',
    verified: true,
    consent: true,
    quote: 'My entire family will buy one I guess.',
    transcript:
      'Team: Yay!! Happy that you liked it. Please do refer us! '
      + 'Customer: Definitely!! You earned this through your product quality! '
      + 'My entire family will buy one I guess.',
  },
];

/** Is this a Google review? The only type test any caller should need. */
export function isGoogleReview(review) {
  return review?.type === GOOGLE;
}

/**
 * MAY THIS ONE BE SHOWN?
 *
 * The whole asymmetry, in one function, so that no caller has to remember
 * it. A Google review is already published by its author and is always
 * shown; a WhatsApp message is shown only if its sender agreed.
 *
 * `=== true` rather than truthiness, deliberately: a `consent` that is
 * missing, a string, or `undefined` is not an agreement, and the safe
 * reading of "nobody decided" is "withheld".
 */
export function isPublishedReview(review) {
  if (isGoogleReview(review)) return true;
  return review?.consent === true;
}

/**
 * Is there ANYTHING to show?
 *
 * The homepage section and the masthead's "Reviews" tab are gated on the
 * same answer, which is the point of it being one function. A nav item that
 * scrolls to a section that decided not to render is a dead link in the
 * masthead of every page on the site — and it would be dead silently, since
 * `/#reviews` with no `#reviews` on the page simply does nothing.
 *
 * Deliberately NOT `publishedReviews(...).length > 0`: the override is
 * irrelevant here. `?reviews=all` is for looking at the section on a
 * preview, and a masthead tab that appears and disappears with a query
 * string would be a second, differently-gated surface to reason about. The
 * tab tracks publishability and nothing else, so it is knowable at build
 * time and sits in the prerendered HTML of every page — which is also what
 * makes the link work from /specs with no JavaScript at all.
 *
 * IT IS NOW TRUE FOR A REASON THAT CANNOT BE WITHDRAWN. Five of the eight
 * are public Google posts, so the tab stays even if all three customers ask
 * to be removed. That is a change in kind from the version that shipped on
 * 25 December, where withdrawing one consent could empty the section.
 */
export function hasPublishedReviews() {
  return REVIEWS.some(isPublishedReview);
}

/**
 * Is this hostname one the override is allowed on?
 *
 * Everything that is not the live domain: a `*.workers.dev` preview, a LAN IP,
 * localhost. Deliberately a DENY list rather than an allow list of known
 * preview hosts — wrangler mints a new preview subdomain per version, so an
 * allow list would have to be edited before every review, and the edit that
 * gets forgotten is the one that makes the override look broken rather than
 * the one that makes it leak.
 *
 * An empty or unreadable hostname is treated as production. There is no
 * legitimate caller with no hostname, and the safe answer to "I don't know
 * where I am" is "behave as if this is the live site".
 */
export function isReviewOverrideHost(hostname) {
  const host = String(hostname || '').toLowerCase().trim();
  if (!host) return false;
  return !PRODUCTION_HOSTNAMES.has(host);
}

/**
 * The reviews to render, given where we are and what was asked for.
 *
 * THE ONLY WAY TO GET THE LIST. A component that maps over REVIEWS directly
 * has bypassed consent, which is the one mistake this file exists to prevent.
 *
 * @param {object}  [o]
 * @param {string}  [o.hostname]  window.location.hostname
 * @param {boolean} [o.override]  the `?reviews=all` flag was present
 */
export function publishedReviews({ hostname = '', override = false } = {}) {
  if (override && isReviewOverrideHost(hostname)) return REVIEWS;
  return REVIEWS.filter(isPublishedReview);
}

/**
 * "Rema, Chennai" / "Rema" / "IRIZ customer".
 *
 * A city with no name would read as a place claiming to have written the
 * message, so the city is only ever appended to a name — never shown on its
 * own.
 */
export function reviewerName(review) {
  const name = (review.name || '').trim();
  const city = (review.city || '').trim();
  if (!name) return ANONYMOUS_REVIEWER;
  return city ? `${name}, ${city}` : name;
}

/**
 * The letter in the avatar circle on a phone Google card.
 *
 * Upper-cased, because one of the five posted under a lower-case name
 * ("vigneshwari V") and a lower-case initial in a circle reads as a
 * rendering fault rather than as fidelity. The NAME itself is still drawn
 * exactly as posted — this is a generated glyph, not a quotation.
 *
 * Falls back to '★' rather than to an empty circle or to the letter of
 * ANONYMOUS_REVIEWER: an anonymous Google review cannot exist (Google
 * attributes every post), so this branch is for bad data, and a visible
 * mark is easier to notice than a blank.
 */
export function reviewInitial(review) {
  const first = (review.name || '').trim().charAt(0);
  return first ? first.toUpperCase() : '★';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * '2026-12-15' -> '15 Dec 2026'.
 *
 * Parsed by hand rather than through `new Date(iso)`. That constructor reads a
 * bare date as UTC MIDNIGHT and then formats it in the viewer's zone, so a
 * reader west of Greenwich is shown the day before — a review dated the 15th
 * appearing as the 14th on half the planet. There is no clock in a review
 * date; it is three numbers, and this treats it as three numbers.
 *
 * A string that is not an ISO date returns '' rather than 'NaN undefined NaN',
 * and the meta line below simply drops the segment.
 */
export function formatReviewDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!match) return '';
  const [, year, month, day] = match;
  const name = MONTHS[Number(month) - 1];
  if (!name) return '';
  return `${Number(day)} ${name} ${year}`;
}

/**
 * '2026-12' -> 'Dec 2026'.
 *
 * A MONTH AND NOT A DATE, because a month is all we honestly have. Google
 * does not publish the day a review was posted — the card says "2 weeks ago"
 * — so writing "15 Dec 2026" under one would be a precision we invented, on
 * a card whose whole claim is that it reproduces what Google shows.
 *
 * Same hand-parse as `formatReviewDate` and for the same timezone reason,
 * and the same '' on anything malformed so the meta line drops the segment
 * rather than printing 'undefined 2026'.
 */
export function formatReviewMonth(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!match) return '';
  const [, year, month] = match;
  const name = MONTHS[Number(month) - 1];
  if (!name) return '';
  return `${name} ${year}`;
}

/**
 * The segments under the name: for a WhatsApp message the verified badge when
 * it is earned, then the channel, then the date; for a Google review the
 * channel and the month.
 *
 * NO "✓ Verified buyer" ON A GOOGLE CARD, and that is a deliberate omission
 * rather than a missing field. The tick means WE matched the sender to an
 * order in our own records. We have not done that for these five and in most
 * cases could not — a Google display name is not an order. Google's own
 * attribution is the provenance on those cards, and adding a badge of ours
 * beside it would be borrowing Google's credibility for a claim we did not
 * check.
 *
 * Returned as an array so the renderer can put the separator between the
 * segments and not around them — a trailing "·" is what you get from joining
 * in the template.
 */
export function reviewMetaParts(review) {
  if (isGoogleReview(review)) {
    const month = formatReviewMonth(review.month);
    return month ? ['Google review', month] : ['Google review'];
  }

  const parts = [];
  if (review.verified) parts.push('✓ Verified buyer');
  if (review.source) parts.push(review.source);
  const date = formatReviewDate(review.date);
  if (date) parts.push(date);
  return parts;
}

/**
 * The alt text: who it is from, then every word of it.
 *
 * The whole text goes in deliberately. The message IS the content of this
 * section — a screenshot alt of "WhatsApp message from Rema" describes the
 * frame and withholds the thing a blind visitor came for, and a crawler
 * reading this page sees eight images and no testimonial at all. It is long
 * for alt text, and long is correct when the image is a block of text.
 *
 * USED BY THE WHATSAPP CARDS AT EVERY WIDTH, AND BY NOTHING ELSE. The Google
 * laptop card draws its screenshot with `alt=""` and carries the same words
 * as real text in an `sr-only` block instead — see the note in
 * components/reviews/ReviewsSection. This function still handles the Google
 * shape because the lightbox and future callers may want one string, and a
 * branch that returns 'undefined' for half the list is a trap.
 */
export function reviewAlt(review) {
  const who = review.name?.trim() || `an ${ANONYMOUS_REVIEWER}`;
  if (isGoogleReview(review)) return `Google review from ${who}: ${review.text}`;
  return `WhatsApp message from ${who}: ${review.transcript}`;
}

/**
 * The words of a review, whichever kind it is.
 *
 * The two shapes keep separate fields on purpose — a `transcript` is
 * speaker-labelled and includes our half of the conversation, a `text` is one
 * person's post — so this is for the callers that genuinely only need "the
 * words" (the lightbox caption, the test that checks nothing was truncated)
 * rather than an invitation to merge the two fields.
 */
export function reviewText(review) {
  return isGoogleReview(review) ? review.text : review.transcript;
}
