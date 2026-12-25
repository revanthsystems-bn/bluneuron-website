'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Reveal from '@/components/Reveal';
import GoogleRatingBadge, { Stars } from '@/components/GoogleRatingBadge';
import ReviewLightbox from '@/components/reviews/ReviewLightbox';
import { trackGaEvent } from '@/lib/googleAnalytics';
import { scrollPageTo } from '@/lib/lenis';
import { REVIEWS_ANCHOR } from '@/lib/routes';
import { GOOGLE_RATING } from '@/lib/site-config';
import {
  REVIEWS_OVERRIDE_PARAM,
  REVIEWS_OVERRIDE_VALUE,
  formatReviewMonth,
  isGoogleReview,
  publishedReviews,
  reviewAlt,
  reviewInitial,
  reviewMetaParts,
  reviewerName,
} from '@/lib/reviews';

/**
 * ===========================================================================
 * "Loved in real living rooms." — the review wall, directly under the hero.
 * ===========================================================================
 *
 * ---------------------------------------------------------------------------
 * WHERE IT SITS, AND WHY IT MOVED
 * ---------------------------------------------------------------------------
 * It used to be the LAST section before `#buy` — the argument being that
 * somebody else's voice is worth most immediately before the ask. That was a
 * reasonable bet and it was wrong about who reads this page: the great
 * majority of visitors arrive on a phone from an ad, and the section sat
 * roughly nine screens down, past Highlights, the throw dial, the spec table,
 * the showcase, the comparison and the long-form read. Most people never
 * reached it, so the one section not written by us was the one most often
 * unseen.
 *
 * It is now the FIRST thing after the hero. The order of the argument is
 * therefore: here is the product (hero), here are eight people who are not us
 * saying it is good (this), and only then our own case for it. The hero's
 * rating badge and this section's pill are the same claim at two sizes — the
 * badge is the headline, this is the evidence — which is why the badge links
 * to Google rather than scrolling here.
 *
 * ---------------------------------------------------------------------------
 * TWO KINDS OF REVIEW, AND THE CARD DEPENDS ON BOTH TYPE AND WIDTH
 * ---------------------------------------------------------------------------
 *                     phone (<1024)                laptop (>=1024)
 *   WhatsApp          the screenshot, fitted        the screenshot, full
 *                     to the pinned viewport,       width in the masonry
 *                     tap opens the lightbox
 *   Google            a TEXT card — white, with     the Google SCREENSHOT,
 *                     avatar, name, stars and       white card, rounded
 *                     the post as real text
 *
 * THE GOOGLE SPLIT IS NOT A STYLE PREFERENCE. The captures are 606px wide
 * cards of ~13px Roboto. Rendered into the ~280px a phone card gets, that is
 * about 6px type — a picture of a review rather than a review. So the phone
 * gets the words and the laptop, which has the width to render the capture
 * at something near its native size, gets the artefact. The artefact is worth
 * showing where it is legible: it carries Google's own chrome, which is the
 * part a sceptic actually checks.
 *
 * AND THE WORDS ARE IN THE DOM EXACTLY ONCE. The obvious way to build the
 * split — a phone block and a laptop block behind `lg:hidden` / `hidden
 * lg:block` — would put every review's text into the page TWICE, once as
 * text and once as an `alt`. Instead the Google capture is drawn with
 * `alt=""` and `aria-hidden`, and the text block is `lg:sr-only`: at laptop
 * width the words stop being painted but stay in the accessibility tree and
 * in the HTML. One copy, readable by a screen reader at every width, and the
 * image is honestly marked as what it is at that point — decoration over
 * text that is already present.
 *
 * ---------------------------------------------------------------------------
 * THREE LAYOUTS, ONE DOM
 * ---------------------------------------------------------------------------
 *   1. laptop (>=1024px)        a 3-column CSS masonry. No pinning, no
 *                               scroll-lock, nothing hijacked.
 *   2. phone, motion allowed    the section PINS under the masthead and
 *                               vertical scrolling slides the cards sideways,
 *                               with a counter and a progress bar.
 *   3. phone, reduced motion    no pinning at all: the snapping swipe row
 *                               with dots that shipped before this change.
 *
 * (3) IS ALSO THE SERVER-RENDERED STATE AND THE NO-JAVASCRIPT STATE, which is
 * the reason it is built as the default rather than as a branch. The pinning
 * is applied by adding one data attribute after mount; everything else is
 * CSS. So the HTML a crawler sees, the page a visitor with a dead bundle
 * sees, and the page somebody who asked for less motion sees are the same
 * working swipe row — not an empty div waiting for a scroll driver. See
 * `.reviews-*` in app/globals.css.
 *
 * ---------------------------------------------------------------------------
 * A CLIENT COMPONENT, FOR THE SAME REASON IT ALWAYS WAS
 * ---------------------------------------------------------------------------
 * The `?reviews=all` override has to be read from `window.location`. It
 * cannot come from `searchParams`: that is a request-time API in Next 16 and
 * reading it would opt `/` into dynamic rendering — the homepage was dynamic
 * for exactly that reason once (the old `?hero=` switch) and was deliberately
 * made static again. See `No ISR, deliberately` in CLAUDE.md.
 *
 * So the FIRST render — server, and the first client render with it — is
 * always the no-override, un-pinned state, and both the override and the
 * pinning are applied in effects.
 *
 * ---------------------------------------------------------------------------
 * NOTHING, NOT AN EMPTY SECTION
 * ---------------------------------------------------------------------------
 * `publishedReviews()` is the only way this file gets a list, and when it
 * comes back empty the component returns null — no eyebrow, no heading, no
 * footer line. A heading over an empty row tells a visitor that something was
 * meant to be here and is missing, which is worse than the section not
 * existing.
 *
 * In practice that branch is now unreachable on the live site: five of the
 * eight are public Google posts with no consent flag to withdraw. It is kept
 * because the rule it enforces — the frame never outlives its contents — is
 * about the WhatsApp three, and those can still all be withdrawn.
 *
 * ---------------------------------------------------------------------------
 * NO RATING SCHEMA, AND THE STARS ARE NOT AN EXCEPTION TO IT
 * ---------------------------------------------------------------------------
 * There are visible stars on this page now, on the Google cards and in the
 * rating pill. There is still NO `Review` and NO `AggregateRating` JSON-LD,
 * and the one does not imply the other: drawing a rating a named person gave
 * on Google is reporting; marking it up is asking Google to treat our page as
 * the authority for Google's own data. Self-serving testimonial markup is
 * called out as spam in Google's structured-data guidance and the penalty
 * lands on the whole site's rich results. The full argument is at
 * GOOGLE_RATING in lib/site-config.js. Please do not add any.
 */

/** The masthead's scrolled height, which is what the pinned stage hangs off. */
const MASTHEAD_PX = 64;

/**
 * How much vertical scroll each card after the first is worth, in screens.
 *
 * HALF A SCREEN EACH, AND THE WHOLE SECTION IS `n * 0.5` SCREENS TALL —
 * four for the current eight cards. That is the budget, and the arithmetic
 * below is written so the two halves of it agree: the runway (the part that
 * is scrolled while the stage is pinned) is `n * 0.5 - 1` screens, and the
 * stage itself is the remaining one.
 *
 * It started at 0.8 per card, which made the same wall 6.6 screens. Nobody
 * who is not reading every review wants to flick through that to reach the
 * rest of the page, and a pinned section that outstays its welcome is the
 * failure mode people actually complain about. At 0.5 a card is a short,
 * deliberate flick and the snap below lands it.
 *
 * It is a ratio rather than a pixel figure so it scales with the device: the
 * gesture that advances one card is about the same flick on a 568px screen
 * as on an 844px one.
 */
const SCREENS_PER_CARD = 0.5;

/**
 * How close to an end of the runway the section stops snapping, as a
 * fraction of it.
 *
 * WITHOUT THIS THE SECTION IS A TRAP. The snap pulls to the nearest card
 * whenever scrolling stops, so at the very top it would pull back DOWN into
 * the section every time somebody tried to scroll up out of it, and at the
 * very bottom it would pull back UP. A visitor would have to out-run the
 * animation to leave. Inside the last 2% at either end the snap simply does
 * not fire and the page behaves like a page.
 */
const SNAP_EDGE = 0.02;

/** Settle time after the last scroll event before the snap fires. */
const SNAP_DELAY_MS = 150;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/* ========================================================================= *
 * THE CARDS
 * ========================================================================= */

/**
 * A WhatsApp message: the screenshot, and who sent it.
 *
 * THE WHOLE SCREENSHOT IS THE BUTTON. A separate "view larger" control would
 * be a second tap target for the thing the visitor is already looking at, and
 * the image is the obvious thing to press.
 *
 * A <picture>, NOT next/image, and that is a cost decision as much as a
 * technical one. These files are already exactly what should be served —
 * stripped of metadata, capped at 900px and encoded at q80 by
 * design-src/images/review-images.mjs — so there is nothing for an optimiser
 * to improve. On Cloudflare, next/image bills a UNIQUE TRANSFORMATION per
 * (source x width x format) combination against a 5,000/month free allowance
 * (see CLAUDE.md), and the eight cards here would spend a few hundred of them
 * re-deriving files we already generated.
 *
 * `width`/`height` are the intrinsic pixel sizes, which is what gives the
 * browser the aspect ratio and reserves the box before a byte of image
 * arrives. Without them this section is the biggest layout shift on the page.
 * scripts/test-reviews.mjs asserts both numbers against the files themselves.
 *
 * `loading="lazy"` SURVIVED THE MOVE UP THE PAGE, and it is worth saying why
 * rather than leaving it to look like an oversight. The section is now the
 * first thing under the hero, so the first card or two are close to the fold
 * — but `lazy` does not mean "load late", it means "let the browser decide",
 * and Chrome's threshold is generous enough that a card just below the fold
 * is fetched immediately. What it still buys is the other six. The LCP
 * element is the hero photograph and must stay that way; see the preload in
 * components/Hero.
 */
function WhatsAppCard({ review, onOpen }) {
  const name = reviewerName(review);
  const meta = reviewMetaParts(review);

  return (
    <article
      className="reviews-card reviews-card--shot flex flex-col overflow-hidden rounded-[22px]"
      style={{
        background: 'linear-gradient(180deg, rgba(255,255,255,0.045), rgba(255,255,255,0.01))',
        border: '1px solid rgba(255,255,255,0.07)',
      }}
    >
      <button
        type="button"
        onClick={() => onOpen(review)}
        className="reviews-shot-btn group flex w-full cursor-zoom-in items-center justify-center overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-soft"
        aria-label={`Open the full message from ${name}`}
      >
        <picture>
          <source srcSet={review.webp} type="image/webp" />
          <img
            src={review.jpg}
            alt={reviewAlt(review)}
            width={review.width}
            height={review.height}
            loading="lazy"
            decoding="async"
            className="reviews-shot h-auto w-full transition-opacity duration-300 group-hover:opacity-90"
          />
        </picture>
      </button>

      <div className="reviews-shot-caption shrink-0 px-5 py-4">
        <p className="text-[15px] font-semibold text-white">{name}</p>
        {meta.length > 0 && (
          <p className="mt-1 text-[13px] leading-relaxed" style={{ color: '#8d939c' }}>
            {meta.join(' · ')}
          </p>
        )}
      </div>
    </article>
  );
}

/**
 * A Google review: the capture on a laptop, the words on a phone.
 *
 * See "TWO KINDS OF REVIEW" at the top — in particular the `alt=""` on the
 * capture and the `lg:sr-only` on the text, which together are what keep the
 * review's words in the document exactly once.
 *
 * NO LIGHTBOX AND NO "Open the full message". There is nothing to enlarge
 * that is not already on the card: on a phone the whole post is set as text
 * at 15px, and on a laptop the capture renders near its native size. The
 * affordance that IS offered is the honest one — "View on Google", which
 * takes a sceptic to the primary source rather than to a bigger copy of our
 * screenshot of it.
 */
function GoogleCard({ review, onTrack, clipped, onReadMore }) {
  const month = formatReviewMonth(review.month);

  return (
    <article className="reviews-card reviews-card--google flex flex-col overflow-hidden rounded-[22px] bg-white">
      {/*
        LAPTOP ONLY, AND DECORATIVE BY DECLARATION. `alt=""` plus
        `aria-hidden` is correct here precisely BECAUSE the block below
        carries every word of this image as real text at this width — the
        image adds Google's chrome and nothing a screen reader needs. An
        image of text with an empty alt is normally a bug; it is only not one
        when the text is adjacent, which is the condition this card meets by
        construction.
      */}
      <picture className="hidden lg:block">
        <source srcSet={review.webp} type="image/webp" />
        <img
          src={review.png}
          alt=""
          aria-hidden="true"
          width={review.width}
          height={review.height}
          loading="lazy"
          decoding="async"
          className="h-auto w-full"
        />
      </picture>

      {/*
        THE WORDS. Painted on a phone, `sr-only` on a laptop.

        `reviews-google-body` is what gets `overflow-y: auto` in the pinned
        phone layout, so a long post (Vidyaraman's is 380 characters and runs
        to about seventeen lines at 320px) scrolls inside its own card
        instead of being clipped. It is NEVER truncated: there is no
        line-clamp anywhere on this card, because a review cut off
        mid-sentence under a line that promises the words are "shown exactly
        as posted" is the one failure this whole section cannot survive.
      */}
      <div
        data-google-body={review.id}
        className="reviews-google-body flex flex-col gap-3 px-5 pb-1 pt-5 lg:sr-only"
      >
        <div className="flex items-center gap-3">
          {/* The initial, generated — see `reviewInitial`. The NAME beside it
              is drawn exactly as posted, lower-case initial and all. */}
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold text-white"
            style={{ background: '#1a73e8' }}
          >
            {reviewInitial(review)}
          </span>
          <div className="min-w-0">
            {/* WRAPS, NEVER TRUNCATES. This was `truncate` and it rendered
                "Vidyaraman Sankar…" on a 320px card — eliding a real
                person's name on a page whose whole claim is that it
                reproduces what they wrote. Two lines costs 20px; an
                ellipsis costs the attribution. */}
            <p className="text-[15px] font-semibold leading-tight text-[#202124]">
              {review.name}
            </p>
            {review.localGuide && (
              <p className="text-[12px] leading-tight text-[#5f6368]">Local Guide</p>
            )}
          </div>
        </div>

        {/* `value={review.stars}` and not a literal 5: four of the five
            cards happen to be five stars today, and a hard-coded row would
            quietly misreport the first four-star review we get. */}
        {/* `empty` IS NOT OPTIONAL HERE — see the note on Stars. This card
            is white, and the default unfilled colour is a near-transparent
            white tuned for the dark ground everything else sits on. */}
        <Stars value={review.stars} size={15} empty="#dadce0" />

        {/* 15px is the floor the brief set and it is also the smallest size
            at which this holds up: the capture's own type is ~13px Roboto,
            which is legible on a 606px-wide desktop card and is not on a
            280px phone card. */}
        <p className="text-[15px] leading-[1.55] text-[#202124]">{review.text}</p>
      </div>

      {/*
        "Read more" — ONLY WHEN THE POST GENUINELY DOES NOT FIT, which in
        practice is Vidyaraman's 380 characters on the shorter screens.
        Whether it fits is measured, not guessed from a character count:
        the card's width, the viewport's height and the font all decide it,
        and the same review that needs this at 360x640 does not at 390x844.

        IT OPENS THE LIGHTBOX rather than expanding in place. Expanding
        inside a card that is already the height of a pinned viewport can
        only produce another scrollable box, and scrolling inside the card
        competes with the scroll that is driving the whole section. The
        lightbox locks the page, so reading a long review is reading,
        not a negotiation with the carousel.

        The body still scrolls underneath this, and the scroll shadow still
        marks it — a reader who flicks the text instead of pressing the
        button gets the same words. This is the signposted route, not the
        only one.
      */}
      {clipped && (
        <button
          type="button"
          onClick={() => onReadMore(review)}
          className="flex min-h-11 shrink-0 items-center px-5 text-left text-[13px] font-semibold text-[#1a73e8] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1a73e8] lg:hidden"
        >
          Read more
          <span className="sr-only">{` of ${review.name}'s review`}</span>
          <span aria-hidden="true" className="ml-1">
            ↓
          </span>
        </button>
      )}

      <div className="mt-auto flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.07] px-5 py-3">
        <p className="text-[12px] text-[#5f6368]">
          {month ? `Google review · ${month}` : 'Google review'}
        </p>
        <a
          href={GOOGLE_RATING.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onTrack}
          className="inline-flex min-h-11 items-center whitespace-nowrap text-[13px] font-semibold text-[#1a73e8] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a73e8]"
        >
          View on Google
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </article>
  );
}

/* ========================================================================= *
 * THE SECTION
 * ========================================================================= */

export default function ReviewsSection() {
  /*
   * null until the browser has told us where we are. `publishedReviews()`
   * with no argument is the publishable-only list, which is what the server
   * renders and therefore what the first client render must also produce.
   */
  const [location, setLocation] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setLocation({
      hostname: window.location.hostname,
      override: params.get(REVIEWS_OVERRIDE_PARAM) === REVIEWS_OVERRIDE_VALUE,
    });
  }, []);

  // The gate itself lives in lib/reviews.js; this only tells it where we are.
  const reviews = useMemo(() => publishedReviews(location || undefined), [location]);

  /*
   * THE LIGHTBOX ONLY EVER HOLDS THE WHATSAPP ONES, so its own prev/next
   * cycle has to run over that subset rather than over `reviews` — otherwise
   * "next" from the last screenshot would land on a Google review the
   * lightbox has no card for. The Google cards have no lightbox at all; see
   * the note on GoogleCard.
   */
  const shots = useMemo(() => reviews.filter((r) => !isGoogleReview(r)), [reviews]);

  /*
   * THE LIGHTBOX CARRIES ITS OWN LIST, not just an index into `reviews`.
   *
   * Two different things open it and they are browsing two different sets:
   *
   *   a WhatsApp card  opens the three SCREENSHOTS, and arrowing through
   *                    them is the behaviour that shipped. It is also the
   *                    only way the lightbox can be reached on a laptop,
   *                    which is why the list stays exactly three there —
   *                    this change was not supposed to touch the laptop.
   *
   *   "Read more"      opens ONE Google review as text, on a phone, when
   *                    the post is longer than the card can hold. There is
   *                    nothing to arrow to: the other seven are a swipe
   *                    away on the page behind, and prev/next across a
   *                    mixed set would have the reader paging between a
   *                    screenshot and a block of text with no way to tell
   *                    which was coming.
   *
   * So `box` is `{ list, index }` and `null` when closed.
   */
  const [box, setBox] = useState(null);
  const trackRef = useRef(null);
  const stripRef = useRef(null);
  const stageRef = useRef(null);
  const runwayRef = useRef(null);

  /** A WhatsApp screenshot, inside the set of screenshots. */
  const openShot = useCallback(
    (review) => {
      const index = shots.findIndex((r) => r.id === review.id);
      if (index < 0) return;
      setBox({ list: shots, index });
      // The id and nothing else. No name, no city, no message text — see the
      // note on trackGaEvent in lib/googleAnalytics.js.
      trackGaEvent('review_open', { review_id: review.id });
    },
    [shots]
  );

  /** One Google review, as text, on its own. */
  const openText = useCallback((review) => {
    setBox({ list: [review], index: 0 });
    trackGaEvent('review_open', { review_id: review.id });
  }, []);

  const close = useCallback(() => setBox(null), []);
  const prev = useCallback(
    () => setBox((b) => (b ? { ...b, index: (b.index - 1 + b.list.length) % b.list.length } : b)),
    []
  );
  const next = useCallback(
    () => setBox((b) => (b ? { ...b, index: (b.index + 1) % b.list.length } : b)),
    []
  );

  /* ----------------------------------------------------------------- *
   * THE PINNED HORIZONTAL SCROLL
   * ----------------------------------------------------------------- */

  /*
   * IS PINNING ON? Below 1024px, and only if the visitor has not asked for
   * less motion. Both are live queries rather than one-shot reads: rotating
   * a tablet crosses the width boundary, and the motion preference can be
   * changed with the page open.
   *
   * `false` until an effect runs, which is also the server's answer — so
   * hydration matches and the un-pinned swipe row is what exists until the
   * bundle has had its say.
   */
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 1023px)');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPinned(narrow.matches && !still.matches);

    update();
    narrow.addEventListener('change', update);
    still.addEventListener('change', update);
    return () => {
      narrow.removeEventListener('change', update);
      still.removeEventListener('change', update);
    };
  }, []);

  /*
   * HOW FAR THE TRACK HAS TO TRAVEL, in pixels, and how tall the runway
   * under the pinned stage must therefore be.
   *
   * Measured from the real laid-out track rather than computed from card
   * widths: the cards are sized in `vw`, the gap in `rem` and the padding in
   * `vw`, so any arithmetic here would be a second, drifting copy of the
   * stylesheet. `scrollWidth - clientWidth` is the same number the browser
   * would have scrolled to, and it is correct the moment layout settles.
   */
  const [metrics, setMetrics] = useState({ travel: 0, runway: 0, stage: 0, track: 0 });
  const { travel, runway } = metrics;

  useEffect(() => {
    if (!pinned) {
      setMetrics({ travel: 0, runway: 0, stage: 0, track: 0 });
      return undefined;
    }

    const measure = () => {
      const track = trackRef.current;
      const strip = stripRef.current;
      const stage = stageRef.current;
      if (!track || !strip || !stage) return;

      const next = {
        /*
         * THE STRIP'S OWN WIDTH, not the track's `scrollWidth`. The track no
         * longer scrolls in this mode, and `scrollWidth` on a clipped,
         * non-scrolling box reports its client width — it would have
         * measured the travel as zero. The strip is `width: max-content`,
         * so its `offsetWidth` IS the full row, padding included.
         */
        travel: Math.max(0, strip.offsetWidth - track.clientWidth),
        /*
         * THE TRACK'S HEIGHT, PUBLISHED TO CSS AS A PIXEL VALUE, and it is
         * the only way the screenshots can be made to SCALE rather than be
         * CLIPPED when the stage runs short.
         *
         * A `max-height: 100%` on the image resolves against the button,
         * whose height is `auto` inside a card that is itself only
         * `max-height`-constrained — an indeterminate percentage, which CSS
         * throws away. The image therefore rendered at its full fitted
         * width and the flexbox simply cut the bottom off it, which is
         * exactly what a 375px phone was showing: a chat screenshot with
         * its last two bubbles sliced away and no indication that anything
         * was missing.
         *
         * A pixel figure resolves. The image gets `max-height:
         * calc(var(--reviews-track-h) - 5rem)` — the track, less an
         * allowance for the caption under it — and with `width: auto` the
         * browser scales it to fit, keeping the ratio.
         */
        track: track.clientHeight,
        /* `n * 0.5 - 1` screens of runway, so that the runway PLUS the one
           screen the stage occupies is `n * 0.5` — four screens for eight
           cards. Clamped at zero so a two-card wall does not ask for a
           negative runway; it simply stops pinning. */
        runway: Math.max(
          0,
          (reviews.length * SCREENS_PER_CARD - 1) * stage.clientHeight
        ),
        stage: stage.clientHeight,
      };

      // Only on a real change. A ResizeObserver that calls setState
      // unconditionally re-renders, which can resize the thing it observes,
      // which fires the observer again — the loop the browser warns about as
      // "ResizeObserver loop completed with undelivered notifications".
      setMetrics((prev) =>
        prev.travel === next.travel && prev.runway === next.runway
        && prev.stage === next.stage && prev.track === next.track
          ? prev
          : next
      );
    };

    measure();

    /*
     * A ResizeObserver on the track, not a window `resize` listener. The
     * thing that changes the travel is the TRACK's width, and on a phone
     * that changes without a resize event — the URL bar collapsing resizes
     * the visual viewport and `svh` units with it, and an image finishing
     * its decode changes a card's height and so the stage's. Observing the
     * element that matters catches all of those; `resize` catches only one.
     */
    const observer = new ResizeObserver(measure);
    if (trackRef.current) observer.observe(trackRef.current);
    if (stripRef.current) observer.observe(stripRef.current);
    if (stageRef.current) observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [pinned, reviews.length]);

  /*
   * THE DRIVER. One passive scroll listener, read in a rAF, writing one
   * number into state.
   *
   * `progress` is 0 when the stage pins under the masthead and 1 when the
   * runway beneath it has been used up — which is exactly when the sticky
   * element is about to unstick, so the hand-off back to normal scrolling
   * happens at the frame the last card finishes. That is the property the
   * whole arrangement exists for: after the eighth card the page simply
   * carries on, with no jump and nothing swallowed.
   */
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!pinned || runway <= 0) {
      setProgress(0);
      return undefined;
    }

    let frame = 0;
    const read = () => {
      frame = 0;
      const el = runwayRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      setProgress(clamp((MASTHEAD_PX - top) / runway, 0, 1));
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };

    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pinned, runway]);

  /*
   * SETTLE ON A CARD WHEN THE SCROLLING STOPS.
   * -----------------------------------------------------------------
   * A pinned track driven straight off the scroll position comes to rest
   * wherever the finger left it, which half the time is two half-cards. The
   * progress-to-travel mapping is built so that every card is exactly
   * centred at `k / (n - 1)` (see the strip's padding in app/globals.css),
   * so settling is just: round the progress to the nearest of those, and
   * scroll the page the difference.
   *
   * IT MOVES THE PAGE, NOT THE TRACK. Same rule as the swipe handler — the
   * page's scroll position is the only thing that decides where the cards
   * are, so nudging the track directly would immediately be overwritten by
   * the next scroll frame.
   *
   * REDUCED MOTION NEVER GETS HERE. `pinned` is already false under that
   * preference, so there is no pinned track to settle and no animation to
   * suppress — the fallback is a native snap-scroll row, where the browser
   * does the same job without JavaScript. The one other place motion could
   * leak in is the scroll itself, and `scrollPageTo` hands that to Lenis
   * (which refuses to mount under the preference) and otherwise falls back
   * to `behavior: 'smooth'`, which app/globals.css overrides to `auto` for
   * exactly these visitors.
   *
   * THE USER ALWAYS WINS. `settling` suppresses the handler's own scroll
   * events so the animation does not re-arm itself, and a touch, a wheel
   * tick or a key press clears it immediately — so an interrupted snap
   * hands control straight back rather than fighting for the remaining
   * 200ms.
   */
  /*
   * WHICH GOOGLE POSTS DO NOT FIT THEIR CARD.
   *
   * Measured rather than assumed from a character count, because whether a
   * review fits depends on the card's width, the viewport's height and the
   * font that actually loaded — the same 380-character post needs "Read
   * more" at 360x640 and does not at 390x844.
   *
   * MEASURED TWICE ON PURPOSE. Once immediately, and once 400ms later:
   * the first pass can run before the webfont swaps in, and a metric
   * change of a few pixels per line is exactly what moves a borderline
   * card across the threshold. The ResizeObserver then keeps it right
   * through a rotation or a URL-bar collapse.
   *
   * It cannot oscillate. Showing the button makes a clipped card MORE
   * clipped, never less, so the state it settles into is the state it
   * started from.
   */
  const [clipped, setClipped] = useState({});

  useEffect(() => {
    if (!pinned) {
      setClipped((prev) => (Object.keys(prev).length ? {} : prev));
      return undefined;
    }

    const measure = () => {
      const nodes = trackRef.current?.querySelectorAll('[data-google-body]') || [];
      const next = {};
      for (const el of nodes) next[el.dataset.googleBody] = el.scrollHeight > el.clientHeight + 2;

      setClipped((prev) => {
        const keys = Object.keys(next);
        const same = keys.length === Object.keys(prev).length
          && keys.every((k) => prev[k] === next[k]);
        return same ? prev : next;
      });
    };

    measure();
    const late = window.setTimeout(measure, 400);
    const observer = new ResizeObserver(measure);
    if (trackRef.current) observer.observe(trackRef.current);
    return () => {
      window.clearTimeout(late);
      observer.disconnect();
    };
  }, [pinned, reviews]);

  const settling = useRef(false);

  useEffect(() => {
    if (!pinned || runway <= 0 || reviews.length < 2) return undefined;

    const steps = reviews.length - 1;
    let timer = 0;

    const settle = () => {
      const el = runwayRef.current;
      if (!el) return;

      const p = (MASTHEAD_PX - el.getBoundingClientRect().top) / runway;
      // Near either end, leave the page alone — see SNAP_EDGE.
      if (p <= SNAP_EDGE || p >= 1 - SNAP_EDGE) return;

      const delta = (Math.round(p * steps) / steps - p) * runway;
      // Already centred. 2px of tolerance, so a rounding difference does
      // not start an animation nobody can see.
      if (Math.abs(delta) < 2) return;

      settling.current = true;
      scrollPageTo(window.scrollY + delta);
      window.setTimeout(() => { settling.current = false; }, 700);
    };

    const onScroll = () => {
      if (settling.current) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SNAP_DELAY_MS);
    };

    const release = () => { settling.current = false; };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('touchstart', release, { passive: true });
    window.addEventListener('wheel', release, { passive: true });
    window.addEventListener('keydown', release);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', release);
      window.removeEventListener('wheel', release);
      window.removeEventListener('keydown', release);
      window.clearTimeout(timer);
      settling.current = false;
    };
  }, [pinned, runway, reviews.length]);

  /*
   * TOUCH SWIPE, TRANSLATED INTO PAGE SCROLL.
   *
   * The brief asks for a horizontal swipe on the row as well as the pinned
   * vertical drive, and the trap in that is building two sources of truth:
   * a track that can be scrolled natively AND a track position computed from
   * `window.scrollY` will fight each other every frame, each correcting the
   * other's last write.
   *
   * So there is exactly one source of truth — the page's scroll position —
   * and a horizontal swipe does not move the track at all. It scrolls the
   * PAGE by the equivalent distance, and the existing driver above turns
   * that into a translation like any other scroll. Nothing can disagree,
   * because there is only one thing doing the moving.
   *
   * `touch-action: pan-y` on the track (app/globals.css) is what makes this
   * legal: it tells the browser to keep handling vertical panning itself —
   * so ordinary scrolling, momentum and all, is untouched and never goes
   * through this handler — while leaving horizontal gestures uncancelled and
   * therefore ours to preventDefault. Without it a horizontal swipe would
   * already be committed to a native pan by the time touchmove fired.
   *
   * The listener is non-passive BECAUSE it calls preventDefault, which is
   * why it is attached by hand rather than with an onTouchMove prop: React's
   * JSX handlers cannot opt out of passive here.
   */
  useEffect(() => {
    const track = trackRef.current;
    if (!pinned || !track || travel <= 0 || runway <= 0) return undefined;

    // Page pixels per track pixel — the inverse of what the driver applies.
    const ratio = runway / travel;

    let startX = null;
    let startY = null;
    let startScroll = 0;
    let horizontal = false;

    const onStart = (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startScroll = window.scrollY;
      horizontal = false;
    };

    const onMove = (e) => {
      if (startX === null || e.touches.length !== 1) return;
      const dx = startX - e.touches[0].clientX;
      const dy = startY - e.touches[0].clientY;

      // 8px of slop before the gesture is called, and `> ` rather than `>=`
      // so a perfectly diagonal drag stays with the browser. A gesture that
      // starts vertical is never taken over part-way through.
      if (!horizontal) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        horizontal = Math.abs(dx) > Math.abs(dy);
        if (!horizontal) {
          startX = null;
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      window.scrollTo(0, startScroll + dx * ratio);
    };

    const onEnd = () => {
      startX = null;
      horizontal = false;
    };

    track.addEventListener('touchstart', onStart, { passive: true });
    track.addEventListener('touchmove', onMove, { passive: false });
    track.addEventListener('touchend', onEnd, { passive: true });
    track.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      track.removeEventListener('touchstart', onStart);
      track.removeEventListener('touchmove', onMove);
      track.removeEventListener('touchend', onEnd);
      track.removeEventListener('touchcancel', onEnd);
    };
  }, [pinned, travel, runway]);

  /*
   * WHICH CARD THE DOTS SHOULD LIGHT, IN THE UN-PINNED ROW.
   *
   * An IntersectionObserver rooted on the track, exactly as
   * components/HighlightCarousel does it — not a scroll handler doing
   * arithmetic, which fires on every frame of a flick and needs the card
   * width hard-coded in two places. Only attached when the track is a real
   * scroller: pinned, it is translated rather than scrolled and this would
   * never fire again after the first pass.
   */
  const [active, setActive] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (pinned || !track || reviews.length === 0) return undefined;

    const cards = [...track.querySelectorAll('[data-review-card]')];
    const observer = new IntersectionObserver(
      (entries) => {
        let best = null;
        for (const entry of entries) {
          if (!best || entry.intersectionRatio > best.intersectionRatio) best = entry;
        }
        if (best && best.intersectionRatio > 0.5) setActive(cards.indexOf(best.target));
      },
      { root: track, threshold: [0.5, 0.75, 1] }
    );

    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [pinned, reviews]);

  const goTo = (i) => {
    const card = trackRef.current?.querySelectorAll('[data-review-card]')[i];
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  };

  // Nothing cleared for publication: no frame, no heading, nothing.
  if (reviews.length === 0) return null;

  const offset = pinned ? progress * travel : 0;
  /* Nearest card to the viewport's centre, for the "n / total" readout.
     Derived from `progress` rather than measured, because at progress 1 the
     last card must read as the last card even though it is the right-hand
     edge of the track that has reached the right-hand edge of the screen. */
  const current = reviews.length > 1
    ? clamp(Math.round(progress * (reviews.length - 1)), 0, reviews.length - 1)
    : 0;

  const onGoogleLinkClick = () => trackGaEvent('google_rating_click', { placement: 'review_card' });

  return (
    /*
     * `scroll-mt-20` IS THE MASTHEAD'S HEIGHT, and it is why the eyebrow is
     * not under the bar when the Reviews tab is pressed. The header is
     * `h-20` (80px) at the top of the page and `h-16` (64px) once scrolled
     * past 24px — an anchor jump from anywhere lands in the scrolled state,
     * so 80px clears the bar with 16px to spare and the taller state is
     * covered too. Same number on a phone and a laptop because the bar is
     * the same height on both. Matches `#why-iriz` and every other scroll
     * target on this page; do not tune it in isolation.
     *
     * The id comes from the registry, not typed here: lib/routes.js builds
     * REVIEWS_HREF from the same constant, so the masthead link and this
     * element cannot drift apart into a fragment that matches nothing.
     */
    <section
      id={REVIEWS_ANCHOR}
      className="relative scroll-mt-20 border-b border-border-subtle bg-black-soft pb-16 pt-20 min-[700px]:pt-24"
    >
      {/*
        THE RUNWAY. Full-bleed, and outside any `max-w-container-xl` wrapper
        — the pinned stage is `position: sticky` and must be able to use the
        whole width, and more importantly it must not sit inside anything
        that establishes a containing block for it.

        NOT INSIDE A `Reveal`, and that is load-bearing rather than tidy:
        Reveal animates `transform`, and a transformed ancestor makes a
        descendant's `position: fixed` resolve against it — the same reason
        the lightbox is mounted at the end of the section. Sticky survives a
        transformed ancestor but the lightbox opened from these cards does
        not, and the two must not be nested. (A Reveal INSIDE the stage is
        fine, and the header below is one: a transformed descendant does
        not disturb its ancestor's stickiness.)

        THE HEADER IS INSIDE THE STAGE, which is the whole of this change.
        It used to sit above the runway and scroll away the moment the cards
        started moving, so for the entire pinned sequence a phone showed
        eight cards sliding past with nothing naming them — no eyebrow, no
        heading, no rating. The stage is what sticks, so anything that must
        stay on screen while the cards slide has to be in it.

        THE LAPTOP IS UNAFFECTED BY THE MOVE, and that was the constraint.
        At 1024px and up `.reviews-stage` is `max-width: 1440px;
        margin-inline: auto`, which is the same box the header's old
        `max-w-container-xl` wrapper gave it — the Reveal inside still
        resolves its own `max-w-[820px] mx-auto` against 1440 and lands on
        the same pixel. What moved is the 48/56px gap that used to be the
        runway's `mt-12 md:mt-14`: it is now `margin-top` on the track, so
        the laptop keeps 56px between the heading and the wall while the
        phone gets 20px and no dead band above the cards.

        `data-pinned` IS THE WHOLE SWITCH. Absent, everything below is the
        snapping swipe row that server-renders; present, app/globals.css
        turns the stage sticky, the track into a translated strip and the
        counter on.
      */}
      <div
        ref={runwayRef}
        className="reviews-runway"
        data-pinned={pinned ? 'true' : undefined}
        /* THE RUNWAY'S HEIGHT IS THE STAGE PLUS THE TRAVEL. The stage is
           sticky inside it, so it pins for exactly `runway` pixels of
           scrolling and then releases — which is the frame the last card
           reaches the edge and the page carries on. */
        style={
          pinned && runway > 0 ? { height: `${runway + metrics.stage}px` } : undefined
        }
      >
        <div ref={stageRef} className="reviews-stage">
          {/*
            THE HEADER THAT STAYS. Pinned with the track, so the eyebrow, the
            heading and the rating pill are on screen for the whole sequence.
            `.reviews-head` is `flex-shrink: 0` in the pinned layout — it
            must keep its height and let the TRACK take the squeeze, or a
            short screen would compress the heading instead of the cards.
          */}
          <div className="reviews-head">
            <Reveal className="mx-auto max-w-[820px] px-6 text-center md:px-10 lg:px-16">
              <p
                className="reviews-eyebrow text-xs font-bold uppercase tracking-[0.24em]"
                style={{ color: '#5b9dff' }}
              >
                What people say
              </p>

              {/* An H2, like every other section heading on this page. The
                  page's one H1 is the hero's, and the name lines on the
                  cards below are not headings at all — they are captions,
                  and marking them up as H3s would put eight people's names
                  into the document outline.

                  THE SIZE MOVED OUT OF A STYLE PROP AND INTO `.reviews-
                  heading` so the pinned phone layout can step it down. At
                  the shipped clamp it is 36px and wraps to two lines on a
                  phone, which is 78px of a sticky header that has to leave
                  room for a card underneath it. The pinned size is about
                  20-22px, chosen so "Loved in real living rooms." is ONE
                  line from 320px up. The laptop clamp is untouched. */}
              <h2 className="reviews-heading font-bold text-white">
                Loved in real living rooms.
              </h2>

              {/* HIDDEN IN THE PINNED PHONE HEADER, AND THAT IS A REAL COST
                  rather than a tidy-up. Three lines at 18px is ~86px, and
                  on a 640px screen that is a third of what is left for a
                  card once the masthead, the heading, the counter and the
                  price bar are taken out — the sentence would be bought
                  with the thing it introduces.

                  It is NOT removed: it is in the server HTML, it is read on
                  every laptop, and it is read on a phone in the un-pinned
                  state (reduced motion, or no JavaScript), where the header
                  is not competing with a viewport-height card. */}
              <p className="reviews-sub mx-auto max-w-[680px] text-[18px] leading-relaxed"
                style={{ color: '#9aa0a9' }}
              >
                Real messages from IRIZ owners, and Google reviews from people who saw IRIZ
                at our demo.
              </p>

              {/* The pill carries the score, the link carries the count —
                  see `showCount` on GoogleRatingBadge. Both go to the same
                  profile, because a visitor who wants to check the number
                  and one who wants to read the rest are after the same
                  page. */}
              <div className="reviews-rating-row flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                <GoogleRatingBadge placement="reviews" showCount={false} />
                <a
                  href={GOOGLE_RATING.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackGaEvent('google_rating_click', { placement: 'reviews_all' })}
                  className="reviews-see-all inline-flex min-h-11 items-center text-[14px] font-semibold text-white underline-offset-4 transition-colors hover:text-white/70 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft"
                >
                  {/* "43 reviews", not `googleReviewCountLabel()`'s "43
                      Google reviews" — the sentence already ends "on
                      Google", and "See all 43 Google reviews on Google"
                      says it twice. The count still comes from the config;
                      only the noun is local. */}
                  {`See all ${GOOGLE_RATING.count} reviews on Google`}
                  <span className="sr-only"> (opens in a new tab)</span>
                  <span aria-hidden="true" className="ml-1.5">
                    →
                  </span>
                </a>
              </div>
            </Reveal>
          </div>

          {/*
            TWO ELEMENTS, AND THE SPLIT IS LOAD-BEARING — NOT A WRAPPER DIV.

            `.reviews-track` is the viewport and owns `overflow: hidden`.
            `.reviews-strip` is the row of cards and owns the transform.
            They must not be the same element, because an element's overflow
            clip is part of the element and therefore MOVES WITH ITS OWN
            TRANSFORM: put both on one box and translating it by -943px
            takes the 390px-wide clip rectangle to -943..-553, so the cards
            that have just been slid into view are clipped away by the very
            box that was supposed to be showing them.

            The symptom is a perfectly correct layout that paints nothing —
            `getBoundingClientRect()` reports every card at the right place,
            because a rect knows nothing about an ancestor's clip. It cost
            an hour. Keep the clip on the untransformed parent.
          */}
          <div
            ref={trackRef}
            className="reviews-track"
            /* A scrollable region with no focusable children of its own is
               keyboard-operable only if it is itself focusable. It HAS
               focusable children here, so this is belt-and-braces for the
               pointer-less case — and the label is what tells a screen
               reader what the region is. */
            role="group"
            aria-label="Customer reviews, swipe to browse"
          >
            <div
              ref={stripRef}
              className="reviews-strip"
              style={
                pinned
                  ? {
                    transform: `translate3d(${-offset}px, 0, 0)`,
                    // See the note on `track` in the measurement above: this
                    // is what gives the screenshots a resolvable max-height.
                    '--reviews-track-h': `${metrics.track}px`,
                  }
                  : undefined
              }
            >
              {reviews.map((review, i) => (
                <div
                  key={review.id}
                  data-review-card
                  className="reviews-cell"
                  aria-roledescription="slide"
                  aria-label={`${i + 1} of ${reviews.length}`}
                >
                  {isGoogleReview(review) ? (
                    <GoogleCard
                      review={review}
                      onTrack={onGoogleLinkClick}
                      clipped={Boolean(clipped[review.id])}
                      onReadMore={openText}
                    />
                  ) : (
                    <WhatsAppCard review={review} onOpen={openShot} />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/*
            THE COUNTER AND THE BAR, pinned mode only.

            `aria-hidden`, because every card already carries
            `aria-label="3 of 8"` and a live readout that changes on every
            frame of a scroll is the kind of thing that makes a screen reader
            unusable. This is an orientation cue for people who can see the
            cards moving.

            `pb-[76px]` CLEARS components/StickyBuyBar, which is `fixed
            bottom-0 z-50 lg:hidden` and appears as soon as the page is
            0.8 viewports down — i.e. always, by the time this section is
            pinned. Measured at 68px plus the safe-area inset; 76 leaves a
            little air. Without it the counter is behind the price bar at
            every phone size.
          */}
          {pinned && (
            <div
              aria-hidden="true"
              className="pointer-events-none flex shrink-0 items-center gap-3 px-[7vw] pb-[76px] pt-3"
            >
              <span className="text-[12px] font-semibold tabular-nums text-white/60">
                {`${current + 1} / ${reviews.length}`}
              </span>
              <span className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/12">
                <span
                  className="block h-full rounded-full bg-white/70"
                  style={{ width: `${Math.max(4, progress * 100)}%` }}
                />
              </span>
            </div>
          )}
        </div>
      </div>

      {/*
        THE DOTS, un-pinned phone only — the reduced-motion and no-script
        state. The small-mark-in-a-big-button pattern from
        components/HighlightCarousel: the dot keeps its 6px and the button
        around it carries the touch target, at 44x44 rather than that one's
        28x44.

        `flex-wrap`, AND IT IS NOT DEFENSIVE — IT WRAPS ON EVERY PHONE.
        Eight 44px buttons are 352px before any gap, against 320 to 390px of
        screen, so this is two rows at every size the site supports. It was
        one row of three when the section shipped with three reviews, and
        the arithmetic quietly stopped working at six.

        THE ALTERNATIVE WAS NARROWER TARGETS AND IT WAS REJECTED. 28px dots
        would fit on one line — HighlightCarousel already uses them, and
        scripts/ui-audit.mjs already reports that as a standing finding
        against `/`. This row exists only in the reduced-motion and
        no-JavaScript states, which is to say it is the fallback shown to
        exactly the people least well served by a 28px target. Two tidy rows
        is the right way to spend the pixels.

        Before this, the row had no `flex-wrap` and no width budget at all:
        it overflowed the viewport and put a HORIZONTAL SCROLLBAR ON THE
        DOCUMENT in the server-rendered state at every phone width. It is
        caught now by Part D of test:offer, which measures exactly that
        before hydration.

        Pointless with one card, so not rendered. */}
      {!pinned && reviews.length > 1 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-1 gap-y-0 px-4 lg:hidden">
          {reviews.map((review, i) => (
            <button
              key={review.id}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Go to review ${i + 1}`}
              aria-current={i === active}
              className="group flex h-11 min-w-[44px] items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft"
            >
              <span
                aria-hidden="true"
                className={`block h-1.5 rounded-full transition-all duration-300 ${
                  i === active ? 'w-5 bg-white/80' : 'w-1.5 bg-white/25 group-hover:bg-white/45'
                }`}
              />
            </button>
          ))}
        </div>
      )}

      <div className="mx-auto w-full max-w-container-xl">
        <Reveal
          y={16}
          delay={0.1}
          className="mx-auto mt-10 flex max-w-[820px] flex-col items-center gap-3 px-6 text-center md:px-10 lg:px-16"
        >
          {/*
            THE DISCLOSURE, AND WHAT IT IS CAREFUL NOT TO CLAIM.

            It does not say our own replies are hidden, because in two of the
            three WhatsApp screenshots they are plainly visible — "Oh okay,
            how's the product" at the top of one and "Yay!! Happy that you
            liked it. Please do refer us!" in another. A redaction notice
            that the image above it contradicts is worse than none: it is the
            one sentence on the page a sceptical reader can check in a
            second, and failing it costs all eight their credibility.

            What IS true of all three: the customer's phone number never
            appears, and the names are masked in the images themselves.

            THE SECOND SENTENCE IS A HARDER PROMISE THAN THE FIRST, and it is
            the reason `text` in lib/reviews.js carries a do-not-edit banner.
            "Shown exactly as posted" is checkable in about four seconds by
            anyone who opens the profile, so the typos, the doubled full stop
            and the missing apostrophe all have to survive every future
            copy-edit. scripts/test-reviews.mjs holds an independent copy of
            all five strings for exactly that reason.
          */}
          <p className="text-[13px] leading-relaxed" style={{ color: '#8d939c' }}>
            WhatsApp messages shared with permission; numbers and names hidden. Google reviews
            shown exactly as posted.
          </p>
        </Reveal>
      </div>

      {/* OUTSIDE every Reveal — see the note at the top of ReviewLightbox. A
          transformed ancestor would make its `position: fixed` scrim resolve
          against that ancestor instead of the viewport. */}
      <ReviewLightbox
        reviews={box?.list || []}
        index={box ? box.index : null}
        onClose={close}
        onPrev={prev}
        onNext={next}
      />
    </section>
  );
}
