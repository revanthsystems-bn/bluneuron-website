'use client';

import { useCallback, useEffect, useRef } from 'react';
import useDialogBehaviour from '@/lib/useDialogBehaviour';
import { Stars } from '@/components/GoogleRatingBadge';
import {
  isGoogleReview,
  reviewAlt,
  reviewInitial,
  reviewMetaParts,
  reviewerName,
} from '@/lib/reviews';

/**
 * The screenshot, full size, over a scrim.
 *
 * WHY A DIALOG AND NOT A LINK TO THE IMAGE. These are screenshots of text,
 * and on a phone the card renders them at about 290px wide — legible as a
 * shape, not as sentences. Opening the file itself would work and would also
 * drop the reader out of the page onto a bare image with no way back but the
 * back button, no name under it, and no way to reach the next one.
 *
 * THE FOUR MODAL BEHAVIOURS ARE NOT WRITTEN HERE. `useDialogBehaviour` locks
 * the page (both halves — `overflow: hidden` plus telling Lenis to stand
 * down, which is the part everyone forgets on this site), traps Tab inside
 * the panel, closes on Escape, and puts focus back on the card that opened
 * it. It is the same hook the cart drawer and the newsletter popup use; a
 * second focus trap would be a second thing to get subtly wrong.
 *
 * WHAT THIS FILE ADDS on top of that: the left/right arrow keys, and the
 * horizontal swipe that does the same job with a thumb.
 *
 * IT IS NOT RENDERED INSIDE A `Reveal`, and that is load-bearing rather than
 * tidy. Reveal animates with `transform`, and a transformed ancestor makes a
 * `position: fixed` descendant resolve against that ancestor instead of the
 * viewport — the scrim would cover the section rather than the screen. The
 * caller mounts this as a direct child of the <section>.
 */
export default function ReviewLightbox({ reviews, index, onClose, onPrev, onNext }) {
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const touchStartX = useRef(null);

  const open = index !== null && index >= 0;
  const review = open ? reviews[index] : null;

  useDialogBehaviour({ open, onClose, panelRef, initialFocusRef: closeRef });

  // ---- Arrow keys -----------------------------------------------------
  // Escape and Tab belong to the hook above; these two do not, so they get
  // their own listener rather than a second copy of the hook's.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onNext();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onPrev, onNext]);

  // ---- Swipe ----------------------------------------------------------
  const onTouchStart = useCallback((e) => {
    touchStartX.current = e.changedTouches[0]?.clientX ?? null;
  }, []);

  const onTouchEnd = useCallback(
    (e) => {
      const start = touchStartX.current;
      touchStartX.current = null;
      if (start === null) return;
      const dx = (e.changedTouches[0]?.clientX ?? start) - start;
      // 48px, so that a tap with a shaky thumb is still a tap. Swiping left
      // (a negative delta) moves forward, matching the direction the card row
      // scrolls on the page behind.
      if (dx <= -48) onNext();
      else if (dx >= 48) onPrev();
    },
    [onNext, onPrev]
  );

  if (!open || !review) return null;

  const name = reviewerName(review);
  const meta = reviewMetaParts(review);
  const many = reviews.length > 1;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm sm:p-6"
      // The scrim closes, the panel does not — the click lands here only when
      // it missed everything inside, because the panel stops propagation.
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={
          isGoogleReview(review) ? `Google review from ${name}` : `Customer message from ${name}`
        }
        className="relative flex max-h-full w-full max-w-[520px] flex-col"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {/* The close control sits above the image rather than over it: laid
            on top it covers the first line of a chat, which on two of these
            three screenshots is the beginning of the message. */}
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-xs text-white/50">
            {many ? `${index + 1} of ${reviews.length}` : ''}
          </p>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border-strong bg-white/[0.06] text-xl leading-none text-white/80 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        {isGoogleReview(review) ? (
          /*
            A GOOGLE REVIEW OPENS AS TEXT, NOT AS ITS SCREENSHOT.
            It is reached from "Read more" on a phone card, which exists
            precisely because the post was too long to read in place — and
            answering that with a 606px-wide capture shrunk into a phone
            would be the same problem in a modal. The capture is the right
            artefact on a laptop, where it renders near its native size and
            carries Google's own chrome; here the words are the point.

            Set on white, like the card it came from, because this is a
            quotation from somebody else's page and it should not be
            re-skinned into our dark surface as if we had written it.
          */
          <div className="min-h-0 overflow-y-auto rounded-2xl bg-white px-5 py-5">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold text-white"
                style={{ background: '#1a73e8' }}
              >
                {reviewInitial(review)}
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold leading-tight text-[#202124]">
                  {review.name}
                </p>
                {review.localGuide && (
                  <p className="text-[12px] leading-tight text-[#5f6368]">Local Guide</p>
                )}
              </div>
            </div>

            <Stars value={review.stars} size={15} empty="#dadce0" className="mt-3" />

            {/* 16px here rather than the card's 15px: this view exists to be
                read, and it has the whole panel to do it in. */}
            <p className="mt-3 text-[16px] leading-[1.6] text-[#202124]">{review.text}</p>
          </div>
        ) : (
          <div className="min-h-0 overflow-y-auto rounded-2xl border border-border-subtle bg-black-surface">
            {/* `eager` here, unlike the card: by the time this mounts the
                visitor has asked for this exact image, so there is nothing to
                defer. Intrinsic width/height again, so the panel does not
                resize under them as it decodes. */}
            <picture>
              <source srcSet={review.webp} type="image/webp" />
              <img
                src={review.jpg}
                alt={reviewAlt(review)}
                width={review.width}
                height={review.height}
                decoding="async"
                className="h-auto w-full"
              />
            </picture>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{name}</p>
            {meta.length > 0 && (
              <p className="mt-0.5 truncate text-xs text-white/50">{meta.join(' · ')}</p>
            )}
          </div>

          {many && (
            <div className="flex shrink-0 gap-2">
              {/* Real buttons, 44px, rather than chevrons drawn on the scrim:
                  scripts/ui-audit.mjs measures every interactive element
                  against the 44x44 floor and these would fail it as icons. */}
              <button
                type="button"
                onClick={onPrev}
                aria-label="Previous message"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-border-strong bg-white/[0.06] text-white/80 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft"
              >
                <span aria-hidden="true">‹</span>
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Next message"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-border-strong bg-white/[0.06] text-white/80 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft"
              >
                <span aria-hidden="true">›</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
