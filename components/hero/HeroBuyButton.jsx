'use client';

import { useState } from 'react';
import { trackBuyClick } from '@/lib/buy-click';
import { buyDestinations } from '@/lib/buy-destinations';
import { heroActions } from '@/lib/hero-actions';
import RequestButton from '@/components/buy/RequestButton';
import { MARKETPLACE_PRICE_INR, formatInr } from '@/lib/site-config';
import { useDirectOffer } from '@/components/buy/DirectOfferContext';

/**
 * The hero's buy row: the direct offer, then every listed store.
 *
 * ===========================================================================
 * WHICH BUTTON LEADS IS A FUNCTION OF THE DATE. IT IS NOT DECIDED HERE.
 * ===========================================================================
 * While the Christmas & New Year offer runs, "Request at ₹14,999 (direct)"
 * leads, because it is the cheaper price and the path we control, and the
 * store buttons keep their labels and become `.btn-secondary`.
 *
 * WHEN THE OFFER ENDS, FLIPKART TAKES THE LEAD BACK AND THE REQUEST GOES
 * SECONDARY — on its own, at midnight, on a page cached weeks earlier. The
 * direct price becomes the marketplace price the moment the offer is over,
 * so a hero still pushing "Request at ₹16,999 (direct)" ahead of a Flipkart
 * button at the same ₹16,999 would be asking people to take the slower path
 * (we call you, you pay on a link) in exchange for nothing.
 *
 * THE ORDER COMES FROM lib/hero-actions.js AND NOT FROM THIS FILE, because
 * components/hero/HeroAlsoOn has to reach the same answer: it lists
 * everything that did NOT become the button, and if the two worked it out
 * separately the hero could end up offering Flipkart twice and the request
 * nowhere. Read that module before changing the order.
 *
 * THE LABEL IS QUALIFIED "(direct)" HERE AND NOWHERE ELSE. Everywhere else
 * the request button sits inside a blue panel that has already said
 * "Direct-only price"; in this row it sits beside two buttons naming
 * marketplaces, with no panel around it, so the word is what tells a reader
 * that the ₹14,999 belongs to this button and not to the two under it. It
 * comes from `heroCta` on the resolved offer, so the
 * figure on it cannot drift from the figure in the card below the fold.
 *
 * ===========================================================================
 * BELOW lg EXACTLY ONE ACTION IS A BUTTON, AND THAT IS A FOLD DECISION
 * ===========================================================================
 * THREE 52px BUTTONS DO NOT FIT ON THE FIRST SCREEN, and nor do two. So
 * below lg this row renders the LEAD action alone and everything else is a
 * text link on the row below, drawn by components/hero/HeroAlsoOn —
 * "Also on Flipkart · Amazon (₹16,999)", sharing its row with "See specs"
 * so the collapse costs no vertical space at all.
 *
 * Measured on the live build at exact viewport sizes, no browser chrome,
 * with one button and that shared links row:
 *
 *   | | button | links row |
 *   | --- | --- | --- |
 *   | 320x568 |  +1px |  -57px |
 *   | 360x640 | +79px |  +21px |
 *   | 375x667 | +98px |  +40px |
 *   | 390x844 | +267px | +209px |
 *
 * THE 21px AT 360x640 IS THE WHOLE BUDGET. A second 52px button costs 62px
 * with its gap and a second row of links costs 44px; either one puts the
 * links row under the fold. That is why the lead SWAPS below lg rather than
 * the request staying a button beside Flipkart — "secondary" on a phone is
 * a text link, because a second button is not affordable here.
 *
 * WHAT WAS NOT ALLOWED TO GIVE WAY, consistent with the note the previous
 * layout left: the buttons' 52px height, and every way of buying being
 * reachable from the first screen. Nothing is one-tap-further than it was —
 * the stores used to be behind a scroll to the buy card and are now direct
 * links.
 *
 * From 1024px up all three are buttons again, side by side, where the column
 * has always had room.
 *
 * ---------------------------------------------------------------------------
 * EVERY DESTINATION, NOT JUST THE FIRST
 * ---------------------------------------------------------------------------
 * It used to render `buyDestinations()[0]` alone — one button, with "See
 * specs" beside it — on the reasoning that the sheet and /where-to-buy were
 * where every marketplace got offered. That reasoning held while there was
 * one store. With two listed, the hero was naming one of them and the buy
 * card below was naming both, so the first screen quietly understated where
 * the product is on sale.
 *
 * NO LABEL IS TYPED HERE. The store buttons are `buyDestinations()`, in
 * MARKETPLACES order, so the registry in lib/site-config.js decides what
 * they say and which marketplace comes first. Switching Amazon off removes
 * its button from this row with no edit here, exactly as it removes it from
 * the buy card — and the lead falls to whichever marketplace is left.
 *
 * ---------------------------------------------------------------------------
 * STACKED ON PHONES, SIDE BY SIDE FROM sm
 * ---------------------------------------------------------------------------
 * A phone gets ONE button, full width, and from lg the row is buttons side
 * by side. `w-full` under `sm` is what makes the phone's single button span
 * the column; it also still governs the shape at `sm` and `md`, where the
 * lg buttons are hidden and only the lead shows.
 *
 * The full-width rule replaced an earlier arrangement that kept two buttons
 * side by side at 375 by shrinking the padding to `px-5` and splitting the
 * row with `flex-1 basis-0` — which fit, but only by making both buttons
 * narrower than a button anywhere else on the site, in the one place where
 * the tap target matters most.
 *
 * Full width also removes the measurement the squeeze depended on. The old
 * note recorded that at 375 the column is 327px and the two labels want
 * 333px with the gap, so the pair missed by 6px; none of that signifies now,
 * because neither button has to share a row with anything.
 *
 * From `sm` up `w-auto` returns them to their label widths, side by side,
 * where the column has always been wide enough.
 *
 * ---------------------------------------------------------------------------
 * IT IS NEVER DISABLED AND NEVER HIDDEN
 * ---------------------------------------------------------------------------
 * The hero's entrance animation is a CSS keyframe on an ancestor (`.hero-in-text`
 * in app/globals.css) and these buttons are normal, hit-testable, focusable
 * elements from the first paint — there is no `pointer-events: none`, no
 * `disabled`, no gate waiting on hydration. The anchors are server-rendered
 * with their real `href`, so they work before any JavaScript arrives; the
 * click handler only adds the analytics.
 *
 * `trackBuyClick(d.id)` is unchanged and is the same call the buy card, the
 * sheet and components/hero/HeroAlsoOn make — one event, `buy_click`, with
 * `store` as its only property. Neither the hero's buttons nor its phone
 * links get a tracking path of their own; see lib/buy-click.js.
 *
 * The PENDING branch below is the same contract StoreButtons enforces: a URL
 * still carrying the PLACEHOLDER marker never reaches the DOM as an `href`,
 * not as `#` and not disabled-but-present. It is unreachable in production
 * (scripts/check-production.js refuses a deploy while any placeholder
 * remains) and exists so a preview shows the buttons that actually ship.
 */

/**
 * Shared geometry. The tone (`.btn-primary` / `.btn-secondary`) is added per
 * button.
 *
 * `h-[52px]` and `text-base` apply at EVERY width — the hero's buttons are
 * deliberately a size up from the site's stock button, which is `min-h-44px`
 * and `text-sm`. `w-full` under `sm` is what puts one per row; `sm:w-auto`
 * hands sizing back to the label from tablet up. `px-8` overrides the `px-7`
 * on `.btn-primary` / `.btn-secondary`, and wins because Tailwind's utilities
 * layer is emitted after its components layer — not because of class order.
 *
 * The explicit height overrides nothing it should not: `min-h-[44px]` on the
 * tone classes is a floor, and 52 clears it, so the WCAG 2.2 target size is
 * still satisfied by a wider margin than before.
 */
const SHARED = 'h-[52px] w-full px-8 text-base sm:w-auto';

export default function HeroBuyButton() {
  const offer = useDirectOffer();
  const [pendingNote, setPendingNote] = useState(null);
  const destinations = buyDestinations();

  /* LEAD FIRST. While the offer runs that is the direct request; after it
     ends it is the first marketplace. See lib/hero-actions.js. */
  const actions = heroActions(offer.active, destinations);

  return (
    <>
      {actions.map((action, index) => {
        /* THE LEAD IS THE ONLY BUTTON BELOW lg — see the fold table above.
           The rest stay in the DOM at `hidden lg:inline-flex` rather than
           being dropped: the markup is then correct for a 1024px resize with
           no hydration, and a crawler reading the homepage still finds every
           marketplace link. components/hero/HeroAlsoOn renders the same
           non-lead actions as the phone's text links. */
        const isLead = index === 0;
        const tone = isLead ? 'btn-primary' : 'btn-secondary hidden lg:inline-flex';

        if (action.kind === 'request') {
          /* THE DIRECT REQUEST DOES NOT DEPEND ON `destinations` AT ALL —
             the direct offer exists whether or not a marketplace listing
             does, so a config with no live marketplace still renders a
             complete hero rather than nothing. That is why the old
             `if (!destinations.length) return null` guard is gone; it was
             right when this component rendered only stores. */
          return (
            <RequestButton key={action.id} className={`${tone} ${SHARED}`}>
              {offer.heroCta}
            </RequestButton>
          );
        }

        const d = action.destination;
        const className = `${tone} ${SHARED}`;

        /*
         * THE PRICE GOES ON THESE BUTTONS TOO, and it is not optional.
         *
         * They sit beside a primary button reading "Request at ₹14,999
         * (direct)". An unpriced "Buy on Flipkart" next to that reads as "buy
         * this at ₹14,999 on Flipkart" — false by ₹2,000 — and "(direct)" on
         * the other button is too quiet a thing to carry the distinction on
         * its own. Part D of scripts/test-amazon-switch.mjs asserts this
         * against the rendered homepage; it is how the gap was found.
         *
         * Same construction as the `withPrice` branch in
         * components/buy/StoreButtons: an aria-hidden separator so a screen
         * reader hears "Buy on Flipkart, ₹16,999" rather than "… dot …".
         */
        const label = (
          <>
            {d.label}
            <span aria-hidden="true" className="mx-1.5 text-white/35">
              ·
            </span>
            <span className="font-semibold">{formatInr(MARKETPLACE_PRICE_INR)}</span>
          </>
        );

        // A placeholder destination renders the SAME button — the live state
        // is what ships, so it is the state worth reviewing — and the CLICK
        // is what differs: the note says when the link opens, and nothing
        // navigates. Announced through `aria-live` on the button itself
        // rather than a note beside it, so the row cannot reflow when it
        // fires.
        if (!d.ready) {
          return (
            <button
              key={d.id}
              type="button"
              aria-live="polite"
              onClick={() => {
                trackBuyClick(d.id);
                setPendingNote(d.id);
              }}
              className={className}
            >
              {pendingNote === d.id ? `${d.name} link goes live on sale day` : label}
            </button>
          );
        }

        return (
          <a
            key={d.id}
            href={d.href}
            target="_blank"
            // `noopener` stops the marketplace tab reaching back through
            // window.opener; `noreferrer` keeps our URL out of their
            // referrer log. Identical to every other buy link on the site.
            rel="noopener noreferrer"
            onClick={() => trackBuyClick(d.id)}
            className={className}
          >
            {label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        );
      })}
    </>
  );
}
