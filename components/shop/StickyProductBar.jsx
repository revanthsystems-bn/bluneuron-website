'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import RequestButton from '@/components/buy/RequestButton';
import { BRAND } from '@/lib/iriz';
import { useDirectOffer } from '@/components/buy/DirectOfferContext';

/**
 * The product page's sticky buy bar.
 *
 * WHEN IT APPEARS: only once the real buy panel has scrolled out of view,
 * and that is measured with an IntersectionObserver on the panel itself
 * rather than against a scroll threshold. A hardcoded "after 600px" is wrong
 * at the first breakpoint change and wrong again on a phone whose browser
 * chrome resizes the viewport mid-scroll. Observing the element means the
 * bar appears exactly when the thing it duplicates is no longer usable —
 * which is the only moment a duplicate CTA is justified.
 *
 * DESKTOP TOO, not just mobile. The site's older StickyBuyBar is
 * `lg:hidden`, on the reasoning that the masthead already carries a buy CTA.
 * That holds on the homepage; it does not hold here, where the page is long
 * and the masthead's CTA is a generic one. So this one spans all widths and
 * carries the price and the action together.
 *
 * ---------------------------------------------------------------------------
 * IT CARRIES THE DIRECT OFFER NOW, AND IT USED TO CARRY A DEAD BUTTON
 * ---------------------------------------------------------------------------
 * Until this change the bar showed `MARKETPLACE.priceInr` beside an "Add to
 * cart" button that called `addItem` — on a site where `CART_ENABLED` is
 * false and components/shop/AddToCart renders nothing. The panel's own
 * add-to-cart correctly disappeared; this duplicate of it did not, because it
 * was never gated. It is reachable today: the bar is hidden on first paint
 * and revealed by an IntersectionObserver, so it is absent from the server
 * HTML and present the moment a visitor scrolls past the buy panel.
 *
 * So the action was replaced rather than gated. The bar now shows
 * `stickyLabel` on the resolved offer ("₹14,999 direct", never typed)
 * and opens the three-step request flow — the same pair
 * components/StickyBuyBar carries, for the same reason: one price and one
 * action fit here, and they have to be the SAME offer or the bar quotes one
 * price for a button that honours another.
 *
 * The cart imports went with it. This component no longer touches
 * CartContext, which is what makes the dead path unreachable rather than
 * merely hidden.
 *
 * It renders ABOVE the page's own content but is `hidden` to the
 * accessibility tree while invisible, so a screen reader never meets two
 * "Add to cart" buttons at once.
 */
export default function StickyProductBar({ watchId = 'buy-panel' }) {
  const offer = useDirectOffer();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const panel = document.getElementById(watchId);
    if (!panel) return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      // A little margin at the bottom so the bar does not flicker in and out
      // while the panel sits exactly on the viewport edge.
      { rootMargin: '0px 0px -80px 0px', threshold: 0 }
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, [watchId]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
          className="fixed inset-x-0 bottom-0 z-50 border-t border-border-subtle bg-black/95 backdrop-blur-glass"
        >
          <div className="section-container flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              {/* `truncate` matters at 390: the full name plus the price in
                  one row is wider than the viewport, and the price is the
                  half that must survive. */}
              <p className="truncate text-sm font-semibold text-white">{BRAND.fullName}</p>
              <p className="truncate text-xs text-white/50">
                {offer.stickyLabel}
                <span className="hidden sm:inline"> · we call you to confirm</span>
              </p>
            </div>

            {/* "Request" alone: the price is already in this bar, and at 390
                the label plus the price truncates both. */}
            <RequestButton className="btn-primary shrink-0 px-6 py-2.5 text-xs">
              Request
            </RequestButton>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
