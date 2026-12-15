'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import BuySheet from './BuySheet';
import RequestSheet from './RequestSheet';

/**
 * One sheet for the whole document, opened from anywhere.
 *
 * WHY A PROVIDER RATHER THAN A SHEET PER BUTTON. There are four Buy
 * affordances on a typical page — masthead, hero, the buy card, and the
 * mobile sticky bar — and a sheet mounted beside each would mean four
 * copies of a modal in the DOM, four focus traps, and an id collision on
 * every `aria-labelledby`. One instance at the root is also what makes the
 * sheet survive the button that opened it being scrolled away or unmounted.
 *
 * It renders NOTHING until something opens it: <BuySheet> is wrapped in
 * AnimatePresence and returns null while closed, so the cost of the
 * provider on a page nobody buys from is the context object alone.
 *
 * ---------------------------------------------------------------------------
 * TWO DIALOGS NOW, AND NEVER BOTH AT ONCE
 * ---------------------------------------------------------------------------
 *   BuySheet      "choose where to buy" — the direct offer and the two
 *                 marketplaces. Opened by components/buy/BuyButton.
 *   RequestSheet  the three-step direct-order request. Opened by
 *                 components/buy/RequestButton, including the one INSIDE
 *                 BuySheet's direct offer.
 *
 * ONE `open` FIELD HOLDING WHICH, not two booleans. Two independent booleans
 * can both be true, and that state renders two modals with two focus traps
 * fighting over the document — which is exactly what happens the first time
 * someone presses "Request at ₹13,999" inside the buy sheet, because that is
 * one dialog opening another. A single field makes the handover total:
 * opening the request flow closes the buy sheet by construction, with no
 * sequencing to get wrong.
 *
 * AnimatePresence then does the right thing for free — the sheet's exit
 * animation plays as the request flow's entrance does, because the two are
 * separate subtrees keyed by their own `open` test.
 */
const BuyContext = createContext(null);

export function useBuySheet() {
  const ctx = useContext(BuyContext);
  if (!ctx) {
    // A Buy button outside the provider would silently do nothing, which
    // is the kind of bug that ships. Fail loudly in development instead.
    throw new Error('useBuySheet must be used inside <BuyProvider>');
  }
  return ctx;
}

export default function BuyProvider({ children }) {
  // null | 'buy' | 'request'. See the note above on why this is one field.
  const [open, setOpen] = useState(null);

  const openBuySheet = useCallback(() => setOpen('buy'), []);
  const openRequestFlow = useCallback(() => setOpen('request'), []);
  const close = useCallback(() => setOpen(null), []);

  const value = useMemo(
    () => ({
      open,
      openBuySheet,
      openRequestFlow,
      // `closeBuySheet` keeps its name: it is what BuySheet's own props and
      // every existing caller already say, and renaming it would be churn in
      // files this change has no other reason to touch.
      closeBuySheet: close,
      closeRequestFlow: close,
    }),
    [open, openBuySheet, openRequestFlow, close],
  );

  return (
    <BuyContext.Provider value={value}>
      {children}
      <BuySheet open={open === 'buy'} onClose={close} />
      <RequestSheet open={open === 'request'} onClose={close} />
    </BuyContext.Provider>
  );
}
