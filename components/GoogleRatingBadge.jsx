'use client';

import { trackGaEvent } from '@/lib/googleAnalytics';
import {
  GOOGLE_RATING,
  googleRatingLabel,
  googleReviewCountLabel,
} from '@/lib/site-config';

/**
 * ===========================================================================
 * "G 4.9 ★★★★★ 43 Google reviews ›" — the rating pill.
 * ===========================================================================
 * Two surfaces render it: the hero, directly under the stats on a laptop and
 * under the "Also on …" line on a phone, and the reviews section's header.
 * ONE component, because the two must never disagree about the number, and
 * one `placement` prop so GA4 can tell which of them was pressed.
 *
 * Every figure is read from GOOGLE_RATING in lib/site-config.js. Nothing here
 * types a rating, a count or a URL.
 *
 * ---------------------------------------------------------------------------
 * THE STARS ARE CLIPPED TO THE REAL FRACTION, NOT ROUNDED UP
 * ---------------------------------------------------------------------------
 * 4.9 out of 5 is drawn as 98% of a five-star row, not as five solid stars.
 * The difference is about two pixels and nobody will consciously see it —
 * which is exactly why it is worth getting right: five solid stars next to
 * the number 4.9 is a tiny, checkable overstatement sitting on the one part
 * of the page whose entire job is being checkable. The individual review
 * cards pass `value={5}` and genuinely do fill.
 *
 * It is done with two stacked rows — grey underneath, amber on top inside an
 * `overflow: hidden` box at `width: value/5` — rather than with half-star
 * glyphs or an SVG gradient mask. That renders identically at any font size,
 * needs no second glyph, and degrades to a full grey row if the clip fails.
 *
 * ---------------------------------------------------------------------------
 * WHAT A SCREEN READER GETS
 * ---------------------------------------------------------------------------
 * One sentence, not a pile of fragments. The star row is `aria-hidden`
 * (five identical glyphs announced one at a time is noise), and the link's
 * accessible name is built in an `sr-only` span: "Rated 4.9 out of 5 from 43
 * Google reviews (opens in a new tab)". The visible text is `aria-hidden`
 * alongside it so the two are not both read.
 *
 * An `sr-only` text node rather than `aria-label`, for the same reason the
 * hero's <h1> uses one: a label OVERRIDES the contents, and the next person
 * to add a visible word to this pill would find it silently unannounced.
 *
 * ---------------------------------------------------------------------------
 * NO SCHEMA IS EMITTED FROM THIS COMPONENT, AND THAT IS NOT AN OVERSIGHT
 * ---------------------------------------------------------------------------
 * `AggregateRating` markup built from a rating that belongs to Google, on our
 * own page about ourselves, is what Google's structured-data guidance calls
 * self-serving review markup. The reasoning is written out once, at
 * GOOGLE_RATING in lib/site-config.js. Please read it there before adding any.
 */

/**
 * One row of five glyphs, filled to `value / 5`. See the note above.
 *
 * `empty` IS A REQUIRED-IN-PRACTICE PARAMETER even though it has a default.
 * The unfilled glyphs are the only thing that says how many stars were
 * POSSIBLE, and the default is tuned for this site's dark ground — left at
 * that on the white Google card they are white-on-white, so a four-star
 * review would render as four stars and a blank, reading as "4 out of 4".
 * Nothing catches that today because all five posts are five stars; the
 * first four-star one would ship the bug. Pass the right colour for the
 * ground you are on.
 */
export function Stars({ value, size = 13, empty = 'rgba(255,255,255,0.22)', className = '' }) {
  const pct = Math.max(0, Math.min(1, value / 5)) * 100;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block select-none leading-none ${className}`}
      style={{ fontSize: size }}
    >
      {/* The empty row sets the width of the box; the filled one is laid over
          it and clipped. `whitespace-nowrap` on the overlay so the clip cuts
          a star in half rather than wrapping it onto a second line. */}
      <span style={{ color: empty, letterSpacing: '0.04em' }}>★★★★★</span>
      <span
        className="absolute inset-y-0 left-0 overflow-hidden whitespace-nowrap"
        style={{ width: `${pct}%`, color: '#fbbc04', letterSpacing: '0.04em' }}
      >
        ★★★★★
      </span>
    </span>
  );
}

/**
 * @param {object}  o
 * @param {string}  o.placement   'hero' | 'reviews' — GA4 only, never drawn.
 * @param {boolean} [o.showCount] draw "43 Google reviews" after the stars.
 *                                Off in the reviews section, where the
 *                                "See all 43 reviews on Google" link beside
 *                                it already carries the number and two
 *                                copies of it on one line reads as a bug.
 * @param {string}  [o.className] layout only — position, order, margins.
 */
export default function GoogleRatingBadge({ placement, showCount = true, className = '' }) {
  const rating = googleRatingLabel();
  const count = googleReviewCountLabel();

  return (
    <a
      href={GOOGLE_RATING.url}
      target="_blank"
      /* Identical hygiene to every other outbound link on this site:
         `noopener` stops the opened tab reaching back through window.opener,
         `noreferrer` keeps our URL out of the destination's referrer log. */
      rel="noopener noreferrer"
      onClick={() => trackGaEvent('google_rating_click', { placement })}
      /* min-h-11 is the 44px tap target. It is a standalone link rather than
         one inside running prose, so the WCAG 2.2 inline-target exemption
         does not apply and 44px is the real floor. */
      className={
        'group inline-flex min-h-11 items-center gap-2 rounded-full border border-white/12 '
        + 'bg-white/[0.055] px-3 py-1.5 transition-colors hover:border-white/25 hover:bg-white/[0.09] '
        + 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 '
        + `focus-visible:outline-accent-soft ${className}`
      }
    >
      <span className="sr-only">
        {`Rated ${rating} out of 5 from ${count} (opens in a new tab)`}
      </span>

      <span aria-hidden="true" className="flex items-center gap-2">
        {/* A plain letterform in Google's blue, NOT Google's four-colour
            logotype. The mark is a trademark and we have no licence to
            redraw it; the word "Google" two spans along is what actually
            names the source, and it is text rather than an asset. */}
        <span
          className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold leading-none text-white"
          style={{ background: '#4285f4' }}
        >
          G
        </span>

        <span className="text-[13px] font-semibold leading-none text-white">{rating}</span>

        <Stars value={GOOGLE_RATING.rating} />

        {showCount && (
          <span className="text-[13px] leading-none text-white/55">{count}</span>
        )}

        <span className="text-[13px] leading-none text-white/40 transition-transform group-hover:translate-x-0.5">
          ›
        </span>
      </span>
    </a>
  );
}
