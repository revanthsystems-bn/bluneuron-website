'use client';

import { useCallback, useId, useRef } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import useDialogBehaviour from '@/lib/useDialogBehaviour';
import BuyOptions from './BuyOptions';
import { BRAND, HERO, PRODUCT, PRODUCT_SHOT, productPlate } from '@/lib/iriz';
import { MARKETPLACE, sellersOr, sellersVerb } from '@/lib/site-config';

/**
 * "Choose where to buy" — one surface behind every Buy button on the site.
 *
 * WHY A SHEET AND NOT A LINK. There are two places to buy and no reason to
 * prefer one, so a "Buy" button cannot simply navigate: it has to ask. The
 * old flow scrolled the homepage to a card further down, which works on the
 * homepage and is meaningless from the masthead of a policy page. This
 * answers the question wherever it is asked.
 *
 * ONE COMPONENT, TWO SHAPES. A bottom sheet under `sm`, a centred dialog
 * above it. Not two components: the content, the focus handling, the
 * analytics and the pending-link rule are identical, and the only real
 * difference is which edge it is anchored to. Tailwind's `sm:` handles the
 * geometry; `useReducedMotion` is not needed because <MotionConfig
 * reducedMotion="user"> in app/layout.jsx already drops the transform and
 * leaves the fade.
 *
 * NO PRICE IS WRITTEN IN THIS FILE AT ALL ANY MORE, and that is stronger
 * than the old rule rather than a relaxation of it. Both prices — and the
 * saving between them — come from components/buy/BuyOptions, which is the
 * same block the homepage card, /shop/iriz and /where-to-buy render. The
 * sheet cannot disagree with the product page about what the thing costs
 * because the sheet no longer has an opinion about it.
 *
 * THE SHEET OPENS THE REQUEST FLOW. The blue panel inside BuyOptions carries
 * a RequestButton, so pressing it here is one dialog handing over to another.
 * BuyProvider holds a single `open` field naming WHICH dialog is up rather
 * than two booleans, precisely so that handover cannot leave both mounted
 * with two focus traps — read the note there.
 *
 * ANALYTICS and the never-render-a-placeholder-href rule both live one level
 * down in components/buy/StoreButtons, which BuyOptions shares with every
 * other marketplace row on the site.
 */
export default function BuySheet({ open, onClose }) {
  const panelRef = useRef(null);
  const titleId = useId();

  // Stable identity: useDialogBehaviour lists onClose in its dependencies,
  // and an inline arrow would re-run the whole effect — re-trapping focus —
  // on every parent render.
  const handleClose = useCallback(() => onClose(), [onClose]);

  useDialogBehaviour({ open, onClose: handleClose, panelRef });


  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6"
          role="presentation"
        >
          {/* Scrim. A real button so a pointer-less user can dismiss, but
              aria-hidden: Escape is the keyboard route and the trap keeps
              focus off it, so announcing a nameless control would be noise. */}
          <motion.button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={handleClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 h-full w-full cursor-default bg-black/70 backdrop-blur-sm"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className={[
              // CENTRED BY THE FLEX PARENT, never by a transform utility.
              // `sm:-translate-y-1/2` was the obvious way to centre this
              // and it silently did nothing: framer-motion writes the `y`
              // animation above as an inline `transform`, which beats a
              // class every time, so the dialog sat half a panel too low.
              // The parent's `items-center` owns position; the spring owns
              // transform; neither touches the other.
              'relative w-full border-t border-border bg-black-surface',
              'rounded-t-sheet px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-16px_48px_-12px_rgba(0,0,0,0.8)]',
              'sm:max-w-[26rem] sm:rounded-3xl sm:border sm:p-6 sm:shadow-[0_32px_64px_-24px_rgba(0,0,0,0.9)]',
            ].join(' ')}
          >
            {/* Grab handle: mobile affordance only. */}
            <div
              aria-hidden="true"
              className="mx-auto mb-5 h-1 w-9 rounded-full bg-white/20 sm:hidden"
            />

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="absolute right-3 top-3 hidden h-11 w-11 items-center justify-center rounded-full border border-border text-white/85 transition-colors duration-300 ease-out hover:bg-white/5 hover:text-white sm:flex"
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>

            {/* `sm:pr-12` keeps the eyebrow clear of the close button,
                which is absolutely positioned in the same corner. Without
                it "Mini projector for home" ran underneath the X at desktop
                widths. */}
            <div className="flex items-start gap-4 sm:pr-12">
              {/* CONTAIN, NOT COVER, and sized for retina.

                  `object-cover` centre-cropped a 3:2 source into this 1:1
                  box, which threw away the product and kept background.
                  `sizes="80px"` then asked the optimiser for an 80px-wide
                  file, so a 1x screen received 80x53 of real pixels — an
                  unreadable smudge. `sizes="160px"` buys the 2x variant and
                  still costs only a few KB as AVIF.

                  NO FADE MASK. It is an elliptical radial mask and this is a
                  rectangular photograph; it would eat the corners.

                  THE TILE CARRIES THE PHOTO'S OWN GROUND instead of
                  `bg-black-elevated`, because PRODUCT.image is an opaque
                  shot on a white seamless (PRODUCT_SHOT in lib/iriz.js).
                  `productPlate()` returns undefined once the asset is
                  transparent, and the `bg-black-elevated` class underneath
                  then shows through again with no edit here. */}
              <div
                className="relative h-20 w-20 flex-none overflow-hidden rounded-xl border border-border bg-black-elevated"
                style={productPlate()}
              >
                <Image
                  src={PRODUCT.image}
                  alt={PRODUCT_SHOT.alt}
                  fill
                  sizes="160px"
                  className="object-contain p-1.5"
                />
              </div>

              {/* THE PRICE IS NO LONGER IN THIS HEADER. It sat here as a
                  28px figure under the product name, and with two prices in
                  play a single figure in a header is the worst place for it:
                  it reads as "the price", above a block that offers two. The
                  header is now identity only — eyebrow, name, tax note — and
                  BuyOptions below owns every figure. */}
              <div className="min-w-0">
                <p className="eyebrow">{HERO.eyebrow}</p>
                <h2 id={titleId} className="mt-1.5 text-xl font-semibold text-white">
                  {BRAND.fullName}
                </h2>
                <p className="mt-2 text-[13px] text-white/60">{MARKETPLACE.priceNote}</p>
              </div>
            </div>

            {/* BOTH WAYS TO BUY, `compact` because a sheet has less room
                than a page: it tightens the panel's padding and drops the
                price one size, and changes nothing about which figure sits
                next to which button. */}
            <div className="mt-6">
              <BuyOptions compact />
            </div>

            <p className="mt-4 text-center text-[13px] leading-relaxed text-white/60">
              {/* "either way" needs two ways. With one listed marketplace the
                  reassurance is that the warranty is ours and not the
                  marketplace's; with two it is additionally that the choice
                  between them does not cost you anything. sellersVerb picks
                  the one that is true. */}
              You&rsquo;ll complete your purchase securely on {sellersOr()}.{' '}
              <span className="text-white/85">
                {sellersVerb(
                  'The warranty is ours, whoever you buy from.',
                  'Warranty is the same either way.'
                )}
              </span>
            </p>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
