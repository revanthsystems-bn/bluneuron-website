/**
 * ===========================================================================
 * WHAT THE HERO OFFERS, IN ORDER, AND WHO LEADS.
 * ===========================================================================
 * Two components render this row and they must not be able to disagree:
 * components/hero/HeroBuyButton draws the buttons, and
 * components/hero/HeroAlsoOn draws the phone's text links for everything
 * that did NOT become the button. If each worked the order out for itself,
 * the day the offer ends one of them would promote Flipkart and the other
 * would still be listing it as an alternative — and the hero would offer
 * Flipkart twice and the direct request nowhere.
 *
 * So the order is decided once, here, and both read it.
 *
 * ---------------------------------------------------------------------------
 * WHY THE LEAD CHANGES WHEN THE OFFER ENDS
 * ---------------------------------------------------------------------------
 * While the Christmas & New Year offer runs, the direct request is the
 * cheapest way to buy and the path we control, so it leads and the
 * marketplaces follow it.
 *
 * It stops being cheapest the moment the offer does —
 * DIRECT_PRICE_AFTER_OFFER_INR is the marketplace price — and a hero that
 * went on pushing "Request at ₹16,999 (direct)" ahead of a Flipkart button
 * at the same ₹16,999 would be asking people to take the slower path (we
 * call you, you pay on a link) for nothing in return. So the marketplace
 * MARKETPLACES puts first takes the lead back, and the request drops to
 * second.
 *
 * IT HAPPENS ON ITS OWN. `offerActive` comes from the resolved offer, which
 * is worked out in the visitor's browser from the Indian date — so this
 * reorders at midnight on a page that was built and cached weeks earlier,
 * with no deploy. See lib/site-config.js and
 * components/buy/DirectOfferContext.
 *
 * ---------------------------------------------------------------------------
 * THE LEAD IS NOT HARD-CODED TO FLIPKART
 * ---------------------------------------------------------------------------
 * It is `destinations[0]`, which is MARKETPLACES order — the same array that
 * decides which store is loud on every other buy surface. Reordering that
 * array moves the hero's lead with it, and switching a marketplace off
 * removes it from here with no edit. The one thing that is guaranteed is
 * that the request is always present: a config with no live marketplace at
 * all still returns a complete, single-action hero rather than nothing.
 */

/** The id the request action carries, for keys and for nothing else. */
export const HERO_REQUEST_ID = 'request';

/**
 * ---------------------------------------------------------------------------
 * NOTHING IS IMPORTED HERE, DELIBERATELY
 * ---------------------------------------------------------------------------
 * `destinations` is passed in rather than fetched, so this module has no
 * imports at all. Both callers already hold `buyDestinations()`, so nothing
 * is duplicated by handing it over — and the pay-off is that
 * scripts/test-offer.mjs can import this file straight into plain Node and
 * check the ordering without a bundler. A `@/lib/...` import here would
 * resolve under Next and fail under Node, which is exactly how this rule
 * got written down.
 *
 * @param {boolean} offerActive  is the direct offer still running
 * @param {Array}   destinations buyDestinations(), from the caller
 * @returns {Array<{kind:'request'|'store', id:string, destination:object|null}>}
 *          every hero action, LEAD FIRST.
 */
export function heroActions(offerActive, destinations) {
  const stores = (destinations || []).map((d) => ({ kind: 'store', id: d.id, destination: d }));
  const request = { kind: 'request', id: HERO_REQUEST_ID, destination: null };

  if (offerActive) return [request, ...stores];

  const [lead, ...rest] = stores;
  return lead ? [lead, request, ...rest] : [request];
}

/**
 * The same list as text links for the phone, which gets ONE button.
 *
 * STORES FIRST, THE REQUEST LAST, and that is a sentence-grammar decision
 * rather than a ranking one. The row reads "Also on Flipkart · Amazon" while
 * the offer runs and "Also on Amazon · direct" after it, and putting the
 * request first would produce "Also on direct · Amazon" — which is not
 * English. The button above it is what carries the ranking; by the time a
 * reader is on this line they are looking at alternatives, and the order
 * within them is worth nothing next to the line being readable.
 */
export function heroAlsoActions(actions) {
  const rest = actions.slice(1);
  return [...rest.filter((a) => a.kind === 'store'), ...rest.filter((a) => a.kind === 'request')];
}
