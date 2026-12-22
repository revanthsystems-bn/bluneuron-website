'use client';

import { useState } from 'react';
import { trackBuyClick } from '@/lib/buy-click';
import { buyDestinations } from '@/lib/buy-destinations';
import RequestButton from '@/components/buy/RequestButton';
import { MARKETPLACE_PRICE_INR, formatInr } from '@/lib/site-config';
import { useDirectOffer } from '@/components/buy/DirectOfferContext';

/**
 * The hero's buy row: the direct offer, then every listed store.
 *
 * ===========================================================================
 * THE PRIMARY BUTTON IS THE DIRECT REQUEST, AND THE STORES ARE SECONDARY
 * ===========================================================================
 * "Request at ₹14,999 (direct)" leads, because it is the cheaper price and
 * the path we control. The two store buttons keep their place and their
 * labels and become `.btn-secondary`.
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
 * BELOW lg THE STORES COLLAPSE TO ONE LINK, AND THAT IS A FOLD DECISION
 * ===========================================================================
 * THREE 52px BUTTONS DO NOT FIT ON THE FIRST SCREEN. The measured headroom at
 * 375x667 with two buttons was 36px; a third button plus its 10px gap needs
 * 62px. So on a phone this row renders the request button ALONE, and the
 * marketplaces are reached through an "Other stores" link that scrolls to the
 * buy card — which carries both store buttons with their ₹16,999 on them.
 * That link lives in components/Hero.jsx beside "See specs", sharing one row
 * so the collapse costs no vertical space at all.
 *
 * WHAT WAS NOT ALLOWED TO GIVE WAY, consistent with the note the previous
 * layout left: the buttons' 52px height, and both store buttons' presence
 * SOMEWHERE on the first screen's reachable path. The stores are one tap
 * away, not removed — and the tap lands on the surface that prices them.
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
 * NO LABEL IS TYPED HERE. The buttons are `buyDestinations()`, in that
 * order, so the registry (MARKETPLACES in lib/site-config.js) decides both
 * what they say and which is primary — index 0 is Flipkart and gets
 * `.btn-primary`, the rest get `.btn-secondary`. Switching Amazon off
 * removes its button from this row with no edit here, exactly as it removes
 * it from the buy card.
 *
 * ---------------------------------------------------------------------------
 * STACKED ON PHONES, SIDE BY SIDE FROM sm
 * ---------------------------------------------------------------------------
 * A phone gets one button per row, each full width: Flipkart on top because
 * it is the primary, Amazon under it. That replaced an earlier arrangement
 * that kept them side by side at 375 by shrinking the padding to `px-5` and
 * splitting the row with `flex-1 basis-0` — which fit, but only by making
 * both buttons narrower than a button anywhere else on the site, in the one
 * place where the tap target matters most.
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
 * `trackBuyClick(d.id)` is unchanged and is the same call the buy card and
 * the sheet make — one event, `buy_click`, with `store` as its only property.
 * The hero does not get a tracking path of its own; see lib/buy-click.js.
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

  return (
    <>
      {/* THE DIRECT REQUEST, FIRST AND PRIMARY — at every width, and the one
          button that is never collapsed away. It does not depend on
          `destinations` at all: the direct offer exists whether or not a
          marketplace listing does, so a config with no live marketplace still
          renders a complete hero rather than nothing.

          That is why the old `if (!destinations.length) return null` guard is
          gone. It was right when this component rendered only stores. */}
      <RequestButton className={`btn-primary ${SHARED}`}>
        {offer.heroCta}
      </RequestButton>

      {destinations.map((d) => {
        // SECONDARY, ALL OF THEM. Index 0 no longer wins `.btn-primary` —
        // the request button above holds it. `MARKETPLACES`' order still
        // decides which store is drawn first, which is what it was always
        // for; it no longer decides which one is loud. (Hence no index
        // parameter here any more: nothing in this row varies by position.)
        //
        // `hidden lg:inline-flex` is the fold collapse described above.
        // `hidden` rather than not rendering at all: the markup is in the DOM
        // at every width, so the buttons are there for a 1024px resize with no
        // hydration, and — more importantly — a crawler reading the homepage
        // still finds both marketplace links.
        const className = `btn-secondary hidden lg:inline-flex ${SHARED}`;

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
