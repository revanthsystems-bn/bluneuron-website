import { track } from '@vercel/analytics';
import { trackGaEvent } from './googleAnalytics';
import { trackMetaPixel } from './metaPixel';
import { MARKETPLACE, resolveDirectOffer } from './site-config';

/**
 * "Someone moved through the request flow." The analytics calls, in one place.
 *
 * Same arrangement as lib/buy-click.js, and here for the same reason: the
 * flow fires from three different step transitions inside one component, and
 * three hand-written copies of the calls is three chances for one platform to
 * be forgotten on one step.
 *
 * ===========================================================================
 * NOT ONE BYTE OF PERSONAL DATA LEAVES THIS FILE.
 * ===========================================================================
 * The flow collects a name, a mobile number, an optional email and a full
 * delivery address. NONE of it is sent to GA4, to Vercel Analytics or to the
 * Meta Pixel — not hashed, not truncated, not as a user id, not as a custom
 * parameter. What is sent is the fact that a step happened and, on the
 * request, the order value.
 *
 * This is not only a policy preference. GA4's terms prohibit sending
 * personally identifiable information, and Meta's Advanced Matching is an
 * explicit opt-in feature this site does not use — `trackMetaPixel` sends
 * exactly the object it is given and nothing is reading a form field into it.
 * The privacy page (/legal/privacy) states that no personal data reaches an
 * analytics or advertising platform, and these three functions are what makes
 * that sentence true.
 *
 * ===========================================================================
 * WHY `value` IS THE DIRECT PRICE AND NOT THE MARKETPLACE ONE
 * ===========================================================================
 * `value` is the revenue this request would produce if it converts, and the
 * request is for the direct price by definition — the flow does not exist at
 * any other price. Reporting the marketplace figure instead would overstate
 * every lead and make the funnel's value incomparable with what actually
 * lands in the bank.
 *
 * It is RESOLVED AT THE MOMENT OF THE EVENT, not imported as a constant and
 * not captured at module load. These functions run in the browser when the
 * customer presses a button, so `resolveDirectOffer()` reads the real IST
 * date and reports ₹14,999 during the offer and ₹16,999 after it — on the
 * same cached page, with no redeploy. A literal here is how a conversion
 * value ends up three months stale; a module-level constant is how it ends
 * up stale by one page load, which is harder to notice.
 *
 * Every call is a no-op when its script is absent — ad blocker, consent
 * tooling, localhost, or no measurement ID configured — and none is awaited,
 * so analytics can never delay or block the flow.
 */

/** GA4 + Vercel, for a step that is not yet a conversion. */
function stepEvent(name) {
  trackGaEvent(name, {
    value: resolveDirectOffer().priceInr,
    currency: MARKETPLACE.currency,
  });
  track(name);
}

/** Step 1 completed: we have a name and a number. */
export function trackBuyInterestStart() {
  stepEvent('buy_interest_start');
}

/** Step 2 completed: we have somewhere to deliver to. */
export function trackBuyInterestAddress() {
  stepEvent('buy_interest_address');
}

/**
 * The order was requested. The one step that is a conversion.
 *
 * META FIRES ONLY HERE, and `Lead` is the correct standard event for it: the
 * customer has asked to be contacted about a purchase they have not yet paid
 * for. `Purchase` would be a lie — no money has moved and the order may never
 * be confirmed — and a `Purchase` event is the one Meta's optimisation treats
 * as ground truth, so feeding it unconfirmed requests would train the
 * algorithm on orders that do not exist.
 */
export function trackBuyInterestRequest() {
  stepEvent('buy_interest_request');
  trackMetaPixel('Lead', {
    value: resolveDirectOffer().priceInr,
    currency: MARKETPLACE.currency,
  });
}
