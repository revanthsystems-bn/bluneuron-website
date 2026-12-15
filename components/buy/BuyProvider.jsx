'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import RequestSheet from './RequestSheet';

/**
 * One request flow for the whole document, opened from anywhere.
 *
 * WHY A PROVIDER RATHER THAN A DIALOG PER BUTTON. There are four buy
 * affordances on a typical page — masthead, hero, the buy card, and the
 * mobile sticky bar — and a dialog mounted beside each would mean four
 * copies of a modal in the DOM, four focus traps, and an id collision on
 * every `aria-labelledby`. One instance at the root is also what makes the
 * dialog survive the button that opened it being scrolled away or unmounted.
 *
 * It renders NOTHING until something opens it: <RequestSheet> is wrapped in
 * AnimatePresence and returns null while closed, so the cost of the
 * provider on a page nobody buys from is the context object alone.
 *
 * ---------------------------------------------------------------------------
 * THERE USED TO BE A SECOND DIALOG HERE, AND IT IS GONE
 * ---------------------------------------------------------------------------
 * `BuySheet` was the "choose where to buy" modal, opened by `BuyButton`. Both
 * are deleted. The surfaces that used to open it either carry the whole buy
 * card inline now (components/buy/BuyOptions, on #buy, /shop/iriz and
 * /where-to-buy) or go straight to the request flow (the masthead CTA and
 * both sticky bars) — so nothing was left that opened it, and a mounted
 * modal with no opener is dead weight that still ships to every visitor.
 *
 * If a "choose where to buy" surface is ever wanted again, BuyOptions is the
 * content it should hold: the direct panel and both marketplace buttons, each
 * with the price that applies to it.
 */
const BuyContext = createContext(null);

/**
 * Named for what it does rather than for what used to be here.
 *
 * It was `useBuySheet` while this provider owned two dialogs. With one left,
 * that name pointed at the half that no longer exists — and the one consumer
 * (components/buy/RequestButton) only ever wanted `openRequestFlow`.
 */
export function useRequestFlow() {
  const ctx = useContext(BuyContext);
  if (!ctx) {
    // A request button outside the provider would silently do nothing, which
    // is the kind of bug that ships. Fail loudly in development instead.
    throw new Error('useRequestFlow must be used inside <BuyProvider>');
  }
  return ctx;
}

export default function BuyProvider({ children }) {
  const [open, setOpen] = useState(false);

  const openRequestFlow = useCallback(() => setOpen(true), []);
  const closeRequestFlow = useCallback(() => setOpen(false), []);

  const value = useMemo(
    () => ({ open, openRequestFlow, closeRequestFlow }),
    [open, openRequestFlow, closeRequestFlow],
  );

  return (
    <BuyContext.Provider value={value}>
      {children}
      <RequestSheet open={open} onClose={closeRequestFlow} />
    </BuyContext.Provider>
  );
}
