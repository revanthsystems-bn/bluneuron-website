'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Reveal from '@/components/Reveal';
import ReviewLightbox from '@/components/reviews/ReviewLightbox';
import { trackGaEvent } from '@/lib/googleAnalytics';
import { SOCIAL_LINKS } from '@/lib/iriz';
import { REVIEWS_ANCHOR } from '@/lib/routes';
import {
  REVIEWS_OVERRIDE_PARAM,
  REVIEWS_OVERRIDE_VALUE,
  publishedReviews,
  reviewAlt,
  reviewMetaParts,
  reviewerName,
} from '@/lib/reviews';

/**
 * "From IRIZ owners" — the customer messages, between Why IRIZ and the buy
 * card.
 *
 * WHERE IT SITS AND WHY. Last before the ask, immediately above `#buy`.
 * Everything above this point is us talking about the product; this is the
 * only place on the page where somebody else does, and it is worth the most
 * directly before the buy button rather than halfway up the page.
 *
 * ---------------------------------------------------------------------------
 * A CLIENT COMPONENT, FOR ONE REASON
 * ---------------------------------------------------------------------------
 * The `?reviews=all` override has to be read from `window.location`. It
 * cannot come from `searchParams`: that is a request-time API in Next 16 and
 * reading it would opt `/` into dynamic rendering — the homepage was dynamic
 * for exactly that reason once (the old `?hero=` switch) and was deliberately
 * made static again. See the note in app/page.jsx and `No ISR, deliberately`
 * in CLAUDE.md.
 *
 * So the FIRST render — server, and the first client render with it — is
 * always the no-override state, and the override is applied in an effect.
 * That is the same shape the offer price uses in app/layout.jsx, and for the
 * same reason: a value read during render that the server could not know is a
 * hydration mismatch.
 *
 * ---------------------------------------------------------------------------
 * NOTHING, NOT AN EMPTY SECTION
 * ---------------------------------------------------------------------------
 * `publishedReviews()` is the only way this file gets a list, and when it
 * comes back empty the component returns null — no eyebrow, no heading, no
 * footer line. A heading over an empty row tells a visitor that something was
 * meant to be here and is missing, which is worse than the section not
 * existing. It also means Why IRIZ still butts directly onto `#buy`, exactly
 * as it does today, whenever no review is cleared for publication.
 *
 * ALL THREE CURRENTLY HAVE `consent: false`, so on www.bluneuron.com this
 * renders nothing at all. That is the intended live state until the customers
 * are asked. See lib/reviews.js.
 *
 * ---------------------------------------------------------------------------
 * NO RATING SCHEMA, AND NO STARS
 * ---------------------------------------------------------------------------
 * Deliberate, and please do not add either. `Review`/`AggregateRating`
 * structured data describes a rating SYSTEM — a population of scores with
 * something like a denominator behind it. These are three messages we liked,
 * chosen by us. Emitting an aggregate rating from a hand-picked set is a
 * claim about everyone who bought one, made from evidence about three of
 * them, and Google's own guidance treats self-serving testimonial markup as
 * spam. The words are indexed anyway, through the alt text.
 */

/** One card: the screenshot, and who sent it. */
function ReviewCard({ review, onOpen }) {
  const name = reviewerName(review);
  const meta = reviewMetaParts(review);

  return (
    <article
      className="flex h-full flex-col overflow-hidden rounded-[22px]"
      style={{
        background: 'linear-gradient(180deg, rgba(255,255,255,0.045), rgba(255,255,255,0.01))',
        border: '1px solid rgba(255,255,255,0.07)',
      }}
    >
      {/*
        THE WHOLE SCREENSHOT IS THE BUTTON.
        A separate "view larger" control would be a second tap target for the
        thing the visitor is already looking at, and the image is the obvious
        thing to press. `block w-full` so the button is exactly the image and
        there is no dead strip beside it.
      */}
      <button
        type="button"
        onClick={() => onOpen(review)}
        className="group block w-full cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-soft"
        aria-label={`Open the full message from ${name}`}
      >
        {/*
          A <picture>, NOT next/image, and that is a cost decision as much as
          a technical one. These files are already exactly what should be
          served — stripped of metadata, capped at 900px and encoded at q80 by
          design-src/images/review-images.mjs — so there is nothing for an
          optimiser to improve. On Cloudflare, next/image bills a UNIQUE
          TRANSFORMATION per (source x width x format) combination against a
          5,000/month free allowance (see CLAUDE.md), and this would spend a
          few hundred of them re-deriving files we already generated.

          `loading="lazy"` because the section is well below the fold on every
          viewport; `width`/`height` are the intrinsic pixel sizes, which is
          what gives the browser the aspect ratio and reserves the box before
          a byte of image arrives. Without them these three are the biggest
          layout shift on the page. scripts/test-reviews.mjs asserts both
          numbers against the files themselves.
        */}
        <picture>
          <source srcSet={review.webp} type="image/webp" />
          <img
            src={review.jpg}
            alt={reviewAlt(review)}
            width={review.width}
            height={review.height}
            loading="lazy"
            decoding="async"
            className="h-auto w-full transition-opacity duration-300 group-hover:opacity-90"
          />
        </picture>
      </button>

      <div className="px-5 py-4">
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

export default function ReviewsSection() {
  /*
   * null until the browser has told us where we are. `publishedReviews()`
   * with no argument is the consented-only list, which is what the server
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

  const [openIndex, setOpenIndex] = useState(null);
  const [active, setActive] = useState(0);
  const trackRef = useRef(null);

  const openReview = useCallback(
    (review) => {
      const i = reviews.findIndex((r) => r.id === review.id);
      if (i < 0) return;
      setOpenIndex(i);
      // The id and nothing else. No name, no city, no message text — see the
      // note on trackGaEvent in lib/googleAnalytics.js.
      trackGaEvent('review_open', { review_id: review.id });
    },
    [reviews]
  );

  const close = useCallback(() => setOpenIndex(null), []);
  const prev = useCallback(
    () => setOpenIndex((i) => (i === null ? null : (i - 1 + reviews.length) % reviews.length)),
    [reviews.length]
  );
  const next = useCallback(
    () => setOpenIndex((i) => (i === null ? null : (i + 1) % reviews.length)),
    [reviews.length]
  );

  /*
   * WHICH CARD THE DOTS SHOULD LIGHT.
   *
   * An IntersectionObserver rooted on the track, exactly as
   * components/HighlightCarousel does it — not a scroll handler doing
   * arithmetic, which fires on every frame of a flick and needs the card
   * width hard-coded in two places. The observer is attached at every width;
   * above `md` the track is a grid that does not scroll, so it simply never
   * fires again after the first pass, and the dots it feeds are `md:hidden`.
   */
  useEffect(() => {
    const track = trackRef.current;
    if (!track || reviews.length === 0) return undefined;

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
  }, [reviews]);

  const goTo = (i) => {
    const card = trackRef.current?.querySelectorAll('[data-review-card]')[i];
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  };

  // Nothing cleared for publication: no frame, no heading, nothing.
  if (reviews.length === 0) return null;

  return (
    /*
     * `scroll-mt-20` IS THE MASTHEAD'S HEIGHT, and it is why the eyebrow is
     * not under the bar when the Reviews tab is pressed. The header is
     * `h-20` (80px) at the top of the page and `h-16` (64px) once scrolled
     * past 24px — an anchor jump from anywhere lands in the scrolled state,
     * so 80px clears the bar with 16px to spare and the taller state is
     * covered too. Same number on a phone and a laptop because the bar is
     * the same height on both. Matches `#why-iriz` and every other
     * scroll target on this page; do not tune it in isolation.
     *
     * The id comes from the registry, not typed here: lib/routes.js builds
     * REVIEWS_HREF from the same constant, so the masthead link and this
     * element cannot drift apart into a fragment that matches nothing.
     */
    <section
      id={REVIEWS_ANCHOR}
      className="relative scroll-mt-20 border-b border-border-subtle bg-black-soft pb-20 pt-24 min-[700px]:pt-28"
    >
      {/*
        NOT `.section-container` below md, for the same reason the carousel in
        components/HighlightCarousel is not inside one: the track's own 11vw
        side padding is what lets the first and last card reach the centre of
        the screen, and a 24px padding outside it would fight that. The header
        and the footer line DO use the site's normal gutters, so the type
        lines up with every other section.
      */}
      <div className="mx-auto w-full max-w-container-xl">
        <Reveal className="mx-auto max-w-[820px] px-6 text-center md:px-10 lg:px-16">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: '#5b9dff' }}
          >
            From IRIZ owners
          </p>

          {/* An H2, like every other section heading on this page. The page's
              one H1 is the hero's, and the card name lines below are not
              headings at all — they are captions on an image, and marking
              them up as H3s would put three people's names into the document
              outline. */}
          <h2
            className="mt-5 font-bold text-white"
            style={{
              fontSize: 'clamp(2.25rem, 4.5vw, 3.75rem)',
              letterSpacing: '-0.035em',
              lineHeight: 1.06,
            }}
          >
            Loved in real living rooms.
          </h2>

          <p
            className="mx-auto mt-6 max-w-[680px] text-[18px] leading-relaxed"
            style={{ color: '#9aa0a9' }}
          >
            Real messages our customers sent us after their first movie night.
          </p>
        </Reveal>

        {/*
          ONE LIST, TWO LAYOUTS — a snapping row below md, a grid from md up.

          Deliberately not two components behind `md:hidden` / `hidden md:*`,
          which is how the highlights board does it: that would put every
          screenshot, and every word of every transcript in its alt text, into
          the page TWICE. Duplicated body copy is a real SEO problem and
          doubles what a screen reader has to wade through.

          NO PAGE-LEVEL HORIZONTAL SCROLL. The track is `w-full` with
          `overflow-x-auto`, so it can never be wider than its parent and the
          cards overflow *inside* it. The side padding is 11vw and the cards
          78vw — 11 + 78 + 11 = 100 — rather than a negative margin, which is
          the usual way this pattern leaks a scrollbar onto <body>.

          `md:overflow-visible` matters: left as `auto` the grid would clip
          the cards' focus rings at its edges.

          `items-start` is the brief's top alignment, and these three
          screenshots genuinely need it — they are 862x1385, 720x545 and
          770x1072, so a stretched row would letterbox two of the three.
        */}
        <div
          ref={trackRef}
          className="hl-track mt-14 flex w-full snap-x snap-mandatory items-start gap-4 overflow-x-auto px-[11vw] pb-2 md:mt-16 md:grid md:grid-cols-2 md:gap-6 md:overflow-visible md:px-10 md:pb-0 lg:grid-cols-3 lg:px-16"
          // A scrollable region with no focusable children of its own is
          // keyboard-operable only if it is itself focusable. It HAS
          // focusable children here (each card is a button), so this is
          // belt-and-braces for the pointer-less case — and the label is what
          // tells a screen reader what the region is.
          role="group"
          aria-label="Customer messages, swipe to browse"
        >
          {reviews.map((review, i) => (
            <div
              key={review.id}
              data-review-card
              className="w-[78vw] shrink-0 snap-center md:w-auto"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${reviews.length}`}
            >
              <ReviewCard review={review} onOpen={openReview} />
            </div>
          ))}
        </div>

        {/* THE DOTS, phone only. The small-mark-in-a-big-button pattern from
            components/HighlightCarousel — the dot keeps its 6px and the
            button around it carries the touch target.

            44px WIDE, NOT THE 28px THAT CAROUSEL USES. Copied verbatim these
            measure 28x44, which is exactly what scripts/ui-audit.mjs already
            reports against `/` at 375 for the highlights dots — a standing
            finding there is not a licence to add three more. Three 44px
            buttons and two 8px gaps is 148px, which fits the 320px floor
            with room to spare. Pointless with one card, so not rendered. */}
        {reviews.length > 1 && (
          <div className="mt-5 flex items-center justify-center gap-2 md:hidden">
            {reviews.map((review, i) => (
              <button
                key={review.id}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Go to message ${i + 1}`}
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

        <Reveal
          y={16}
          delay={0.1}
          className="mx-auto mt-10 flex max-w-[820px] flex-col items-center gap-3 px-6 text-center md:px-10 lg:px-16"
        >
          {/*
            THE DISCLOSURE, AND WHAT IT IS CAREFUL NOT TO CLAIM.

            It does not say our own replies are hidden, because in two of
            these three screenshots they are plainly visible — "Oh okay,
            how's the product" at the top of one and "Yay!! Happy that you
            liked it. Please do refer us!!" in another. A redaction notice
            that the image above it contradicts is worse than none: it is the
            one sentence on the page a sceptical reader can check in a second,
            and failing it costs the three testimonials their credibility.

            What IS true of all three: the customer's phone number never
            appears, and the names are masked in the images themselves (one
            shows a literal "Name hidden" chip, another "IRIZ customer").
          */}
          <p className="text-[13px] leading-relaxed" style={{ color: '#8d939c' }}>
            Unedited customer messages. Only phone numbers and customer names are hidden.
            Shared with permission.
          </p>

          {/* SOCIAL_LINKS, not a typed URL. The same constant feeds the footer
              icon row and `Organization.sameAs` in lib/seo.js, so a handle
              that changes changes in one place. */}
          <a
            href={SOCIAL_LINKS.instagram}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-white underline-offset-4 transition-colors hover:text-white/70 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft"
          >
            See more on our Instagram
            <span aria-hidden="true" className="ml-1.5">
              →
            </span>
          </a>
        </Reveal>
      </div>

      {/* OUTSIDE every Reveal — see the note at the top of ReviewLightbox. A
          transformed ancestor would make its `position: fixed` scrim resolve
          against that ancestor instead of the viewport. */}
      <ReviewLightbox
        reviews={reviews}
        index={openIndex}
        onClose={close}
        onPrev={prev}
        onNext={next}
      />
    </section>
  );
}
