/**
 * The customer messages shown on the homepage — the messages themselves, and
 * every rule about which of them may be rendered.
 *
 * ---------------------------------------------------------------------------
 * CONSENT IS THE POINT OF THIS FILE
 * ---------------------------------------------------------------------------
 * These are real WhatsApp conversations with real customers. A testimonial
 * section is the one place on a marketing site where the content belongs to
 * someone who is not us, and the failure mode is not a broken layout — it is
 * publishing a private message from a named person who never agreed to it.
 *
 * So `consent` is a required field with no default, `publishedReviews()` is
 * the ONLY way a component is allowed to get at the list, and the section
 * renders nothing at all when that list comes back empty. Not an empty
 * heading over a blank row: nothing, so a visitor is never shown the frame of
 * a section whose contents were withheld.
 *
 * `verified` is a different claim and is tracked separately. It means we have
 * matched the sender to an order — it is not implied by consent and must not
 * be set because a message sounds genuine.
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
 * What a reviewer with no name is called. One string, used by both the
 * visible name line and the alt text, so the two cannot disagree about who
 * the message is from.
 */
export const ANONYMOUS_REVIEWER = 'IRIZ customer';

/**
 * The reviews, newest first is NOT the order — this is the order they read
 * best in. `rema-photo` leads because it is the only one with a photograph of
 * the product actually projecting, which is the thing a visitor wants to see;
 * the two short ones follow it.
 *
 * FIELDS
 *   id          stable, and sent to GA4 as the `review_open` label. Never
 *               reuse one for a different message.
 *   image       basename under public/media/iriz/reviews/, built by
 *               design-src/images/review-images.mjs. `webp` and `jpg` below
 *               are the full literal paths, written out rather than composed,
 *               because scripts/check-media.js greps for quoted absolute
 *               asset paths and cannot follow one assembled at runtime — a
 *               template literal here would make all three invisible to it.
 *   width/height  the intrinsic pixel size of the file. Required, not
 *               decorative: they are what reserve the box before the lazy
 *               image arrives, and without them this section is the largest
 *               layout shift on the page.
 *   name/city   either may be empty. See `reviewerName`.
 *   verified    we matched the sender to an order.
 *   consent     the customer agreed to this being published. Nothing with
 *               `false` here renders on the live site.
 *   quote       the one line pulled out as the card's headline. Must be a
 *               verbatim substring of what the customer wrote.
 *   transcript  the whole exchange as text, for screen readers and for search
 *               engines, which cannot read a screenshot. Speaker-labelled,
 *               because two of these three images show our own replies and a
 *               flat run of sentences would attribute ours to the customer.
 */
export const REVIEWS = [
  {
    id: 'rema-photo',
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
    id: 'whatsapp-1',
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
    id: 'rema-family',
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

/**
 * Does ANY review have consent?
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
 * tab tracks consent and nothing else, so it is knowable at build time and
 * sits in the prerendered HTML of every page — which is also what makes the
 * link work from /specs with no JavaScript at all.
 */
export function hasPublishedReviews() {
  return REVIEWS.some((review) => review.consent === true);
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
  return REVIEWS.filter((review) => review.consent === true);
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
 * The segments under the name: the verified badge when it is earned, then the
 * channel, then the date. Returned as an array so the renderer can put the
 * separator between them and not around them — a trailing "·" is what you get
 * from joining in the template.
 */
export function reviewMetaParts(review) {
  const parts = [];
  if (review.verified) parts.push('✓ Verified buyer');
  if (review.source) parts.push(review.source);
  const date = formatReviewDate(review.date);
  if (date) parts.push(date);
  return parts;
}

/**
 * The alt text: who it is from, then every word of the exchange.
 *
 * The whole transcript goes in deliberately. The message IS the content of
 * this section — a screenshot alt of "WhatsApp message from Rema" describes
 * the frame and withholds the thing a blind visitor came for, and a crawler
 * reading this page sees three images and no testimonial at all. It is long
 * for alt text, and long is correct when the image is a block of text.
 */
export function reviewAlt(review) {
  return `WhatsApp message from ${review.name?.trim() || 'an IRIZ customer'}: ${review.transcript}`;
}
