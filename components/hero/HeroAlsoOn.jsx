'use client';

import { Fragment } from 'react';

import RequestButton from '@/components/buy/RequestButton';
import { useDirectOffer } from '@/components/buy/DirectOfferContext';
import { trackBuyClick } from '@/lib/buy-click';
import { buyDestinations } from '@/lib/buy-destinations';
import { heroActions, heroAlsoActions } from '@/lib/hero-actions';
import { MARKETPLACE_PRICE_INR, formatInr } from '@/lib/site-config';

/**
 * ===========================================================================
 * THE PHONE'S OTHER WAYS TO BUY: "Also on Flipkart · Amazon (₹16,999)"
 * ===========================================================================
 * BELOW lg THE HERO HAS ROOM FOR ONE BUTTON. Everything else that can be
 * bought from is listed here, as text links, on the row that already
 * carries "See specs".
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS REPLACED, AND WHY THE LINK WAS NOT GOOD ENOUGH
 * ---------------------------------------------------------------------------
 * It used to be one link, "Other stores", that scrolled to the buy card
 * further down the page. That was honest — the card prices both stores —
 * but it cost a tap and a scroll to learn something that fits in a line,
 * and it named neither store, so the first screen did not say where else
 * the product is sold. A visitor who wanted Flipkart had to take it on
 * trust that "Other stores" meant Flipkart.
 *
 * These links go to the marketplaces directly. Same `trackBuyClick`, same
 * `target="_blank"`, same `rel="noopener noreferrer"` as the buy card and
 * the hero's own lg buttons — there is no second tracking path and no
 * weaker link hygiene for being small. The buy card is still there and
 * still the fuller answer; this is the shortcut.
 *
 * ---------------------------------------------------------------------------
 * THE PRICE IS ON THIS LINE AND IT IS NOT DECORATION
 * ---------------------------------------------------------------------------
 * While the offer runs this line sits directly under a button reading
 * "Request at ₹14,999 (direct)". Unpriced store names under that read as
 * "₹14,999, also on Flipkart and Amazon" — false by ₹2,000, and the same
 * trust failure Part D of scripts/test-amazon-switch.mjs exists to catch on
 * the buttons. So the marketplace price is stated on the line.
 *
 * ONE TRAILING PRICE, NOT ONE PER LINK, while every link on the line costs
 * the same — which today they all do, because DIRECT_PRICE_AFTER_OFFER_INR
 * and MARKETPLACE_PRICE_INR are both ₹16,999. Set them apart and the line
 * prices each link individually instead, because a single trailing figure
 * would then be quietly wrong about one of them. That branch is not
 * defensive coding for its own sake: it is the one way this line could tell
 * a lie, and it costs four lines to make impossible.
 *
 * ---------------------------------------------------------------------------
 * 13px, AND THAT IS A FOLD MEASUREMENT
 * ---------------------------------------------------------------------------
 * This line and "See specs" MUST share one row below lg. A second row costs
 * 44px of the first screen, and at 360x640 the links row clears the fold by
 * 21px — so a second row would put it under, and the hero would lose the
 * one thing this change was for.
 *
 * Measured in Chromium at the real font: the line is 221px at 13px against
 * 312px of column at 360px wide, which leaves room for "See specs" (70px)
 * and the 12px gap. At `text-sm` it is 237px and the row totals 327px,
 * which is 15px over at 360 and exactly on the limit at 375 — so 14px does
 * not fit and 13px does. "See specs" keeps `text-sm`; only this line is
 * stepped down.
 *
 * `flex-wrap` is the safety net rather than the plan: if a device's font
 * renders wider than Chromium's, this wraps to a second line instead of
 * pushing the page sideways. There is no width at which it can cause a
 * horizontal scrollbar.
 *
 * ---------------------------------------------------------------------------
 * 44px TAP TARGETS, INCLUDING THE SHORT ONE
 * ---------------------------------------------------------------------------
 * Each link is `min-h-[44px] min-w-[44px]`. The height is what makes the row
 * tappable; the width matters for exactly one label — "direct" is 36px of
 * text at 13px, under the 44px floor, and `min-w` pads it out to 44 without
 * changing what is drawn. "Flipkart" (47px) and "Amazon" (51px) already
 * clear it and are unaffected.
 *
 * These are standalone links in a list, not links inside running prose, so
 * the WCAG 2.2 inline-target exemption does not apply to them and the floor
 * is the real requirement rather than a nicety.
 */
export default function HeroAlsoOn() {
  const offer = useDirectOffer();
  const destinations = buyDestinations();
  const also = heroAlsoActions(heroActions(offer.active, destinations));

  if (!also.length) return null;

  const marketplacePrice = formatInr(MARKETPLACE_PRICE_INR);
  const priceOf = (action) => (action.kind === 'request' ? offer.price : marketplacePrice);
  const sharedPrice = also.every((a) => priceOf(a) === priceOf(also[0])) ? priceOf(also[0]) : null;

  /* Shared geometry for every item on the line — see the 44px note above. */
  const LINK = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center '
    + 'font-medium text-white/70 underline decoration-white/25 underline-offset-4 '
    + 'transition-colors hover:text-white hover:decoration-white/60';

  return (
    <p className="flex min-h-[44px] flex-wrap items-center text-[13px] text-white/55 lg:hidden">
      <span className="mr-1">Also on</span>

      {also.map((action, index) => (
        <Fragment key={action.id}>
          {index > 0 ? (
            <span aria-hidden="true" className="mx-1 text-white/35">
              ·
            </span>
          ) : null}

          {action.kind === 'request' ? (
            /* The direct request is a BUTTON that opens the request dialog,
               not a link — RequestButton carries the aria-haspopup that says
               so. It is only ever on this line when the offer is over and
               the marketplace button has taken the lead; while the offer
               runs it IS the button above. */
            <RequestButton className={LINK}>
              <>
                direct
                <span className="sr-only"> from BluNeuron — request this order</span>
                {sharedPrice ? null : <> ({priceOf(action)})</>}
              </>
            </RequestButton>
          ) : action.destination.ready ? (
            <a
              href={action.destination.href}
              target="_blank"
              /* Identical to the buy card and the hero's lg buttons:
                 `noopener` stops the marketplace tab reaching back through
                 window.opener, `noreferrer` keeps our URL out of their
                 referrer log. */
              rel="noopener noreferrer"
              onClick={() => trackBuyClick(action.id)}
              className={LINK}
            >
              {action.destination.name}
              {sharedPrice ? null : <> ({priceOf(action)})</>}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            /* A destination with no real URL yet never reaches the DOM as an
               href — the same contract lib/buy-destinations.js enforces
               everywhere. Here it is simply not a link: the name still
               appears, so the line still says where the product will be
               sold, and nothing navigates. Unreachable in production;
               scripts/check-production.js refuses a deploy with a
               placeholder in it. */
            <span className="inline-flex min-h-[44px] items-center text-white/40">
              {action.destination.name}
            </span>
          )}
        </Fragment>
      ))}

      {sharedPrice ? <span className="ml-1">({sharedPrice})</span> : null}
    </p>
  );
}
