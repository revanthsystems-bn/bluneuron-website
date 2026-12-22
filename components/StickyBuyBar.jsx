'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import PriceTag from './PriceTag';
import BuyButtons from './BuyButtons';
import NotifyButton from './NotifyButton';
import { NOTIFY_SOURCES } from '@/lib/web3forms';
import { COMMERCE_ENABLED } from '@/lib/launch';
import { BRAND } from '@/lib/iriz';
import RequestButton from '@/components/buy/RequestButton';
import { SHOW_BUY } from '@/lib/site-config';
import { useDirectOffer } from '@/components/buy/DirectOfferContext';

// Mobile-only sticky bottom bar, shown once the user scrolls past the hero —
// the same pattern most consumer-hardware product pages use. Desktop already
// has a persistent "Buy Now" in the header, so this stays hidden at lg+.
export default function StickyBuyBar() {
  const offer = useDirectOffer();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > window.innerHeight * 0.8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 340, damping: 32 }}
          className="fixed inset-x-0 bottom-0 z-50 border-t border-border-subtle bg-black/95 px-4 py-3 backdrop-blur-glass lg:hidden"
        >
          {SHOW_BUY ? (
            /* THE BAR LEADS WITH THE DIRECT PRICE AND OPENS THE REQUEST FLOW.

               It used to show MARKETPLACE.priceInr and open the buy sheet.
               Both halves had to change together: the bar has room for ONE
               price and ONE action, so showing the marketplace price beside a
               button that starts a direct order would quote ₹16,999 for a
               ₹14,999 request — and showing the direct price beside a button
               that opens a store picker would do the reverse.

               So it carries the direct offer, whole: `stickyLabel` from
               `useDirectOffer()` ("₹14,999 direct", resolved so it cannot
               drift) over "best price" as the second line, and the button
               opens the same three-step flow the blue card does.

               THE MARKETPLACES ARE NOT LOST FROM THIS SURFACE. The bar only
               appears once the hero is scrolled past, on a page whose buy card
               — with both store buttons and their ₹16,999 — is below it. The
               bar is a shortcut back to the cheapest action, not a replacement
               for the choice.

               "Request" ALONE ON THE BUTTON, not "Request at ₹14,999": the
               price is already in the same bar, two inches away, and a 360px
               row cannot hold it twice without truncating the label. */
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {offer.stickyLabel}
                </p>
                <p className="truncate text-xs text-white/50">Best price · we call you</p>
              </div>
              <RequestButton className="btn-primary shrink-0 whitespace-nowrap px-5 py-2.5 text-xs">
                Request
              </RequestButton>
            </div>
          ) : COMMERCE_ENABLED ? (
            <div className="flex items-center justify-between gap-3">
              <PriceTag size="sm" />
              <BuyButtons
                className="flex shrink-0 gap-2"
                primaryClassName="btn-primary px-4 py-2.5 text-xs whitespace-nowrap"
                secondaryClassName="btn-secondary px-4 py-2.5 text-xs whitespace-nowrap"
                strength={0}
              />
            </div>
          ) : (
            /* Pre-launch the bar keeps its job — a persistent action once the
               hero is behind you — but the action is the launch list, and the
               price goes with the buy pair. See lib/launch.js. */
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{BRAND.fullName}</p>
                <p className="text-xs text-white/50">Launching soon</p>
              </div>
              <NotifyButton
                source={NOTIFY_SOURCES.stickyBar}
                className="btn-primary shrink-0 whitespace-nowrap px-5 py-2.5 text-xs"
                strength={0}
              />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
