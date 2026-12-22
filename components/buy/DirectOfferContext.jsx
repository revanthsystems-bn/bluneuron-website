'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';

import { istToday, resolveDirectOffer } from '@/lib/site-config';

/**
 * ===========================================================================
 * THE DIRECT PRICE, DECIDED IN THE BROWSER.
 * ===========================================================================
 * Every visible price on this site comes from here. The long version of why
 * is in lib/site-config.js under "WHY THE BROWSER DECIDES THE PRICE"; the
 * short version is that the Christmas & New Year offer has an end date and
 * every route is prerendered and never revalidated, so a price chosen at
 * build time would still be the offer price in February.
 *
 * ===========================================================================
 * WHY THE BUILD DATE IS A PROP AND NOT JUST READ HERE.
 * ===========================================================================
 * The obvious version of this file calls `istToday()` during render and is
 * wrong. On a prerendered page the server runs that at BUILD time and the
 * browser runs it at VISIT time, so on 1 January the server-rendered HTML
 * says ₹14,999 and React's first client render says ₹16,999 — a hydration
 * mismatch, which React logs as an error and which the visitor sees as the
 * price changing under them.
 *
 * So the date arrives as `buildToday`, rendered into the HTML by the server
 * component in app/layout.jsx. The first client render uses that same
 * string, which makes it identical to the server's by construction, and the
 * effect below is the only thing that ever moves it. On every day up to the
 * 31st the two agree and the effect is a no-op.
 *
 * WHY IT ALSO RE-CHECKS ON FOCUS. The effect runs once on mount, which
 * covers a cached page loaded after the offer ended — the case this whole
 * mechanism exists for. It does not cover a tab left open ACROSS midnight on
 * the 31st, which is a real way to spend New Year's Eve. Re-reading the date
 * when the tab is brought back to the front costs nothing, needs no timer,
 * and closes that gap. `setToday` is given a function that returns the
 * previous string when the date has not changed, so an unchanged date is a
 * bail-out inside React rather than a re-render.
 */
const DirectOfferContext = createContext(null);

export default function DirectOfferProvider({ buildToday, children }) {
  const [today, setToday] = useState(buildToday);

  useEffect(() => {
    const sync = () => setToday((previous) => {
      const now = istToday();
      return now === previous ? previous : now;
    });

    sync();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', sync);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', sync);
    };
  }, []);

  /* Memoised on the date, not rebuilt per render: the resolved offer is a
     fresh object every call, and an unstable context value re-renders every
     buy surface on the page for nothing. */
  const offer = useMemo(() => resolveDirectOffer(today), [today]);

  return (
    <DirectOfferContext.Provider value={offer}>{children}</DirectOfferContext.Provider>
  );
}

/**
 * The resolved offer: price, saving, and every sentence built from them.
 *
 * FALLS BACK RATHER THAN THROWING when there is no provider above it. A buy
 * surface rendered outside the tree should show a correct price, not take
 * the page down — and the fallback is correct, just not hydration-safe,
 * which is a trade worth making for a case that should not arise. Everything
 * on this site renders inside app/layout.jsx, so the provider is always
 * there in practice.
 */
export function useDirectOffer() {
  return useContext(DirectOfferContext) ?? resolveDirectOffer(istToday());
}
