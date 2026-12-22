'use client';

import StoreButtons from './StoreButtons';
import RequestButton from './RequestButton';
import { MARKETPLACE_PRICE_INR, formatInr } from '@/lib/site-config';
import { useDirectOffer } from './DirectOfferContext';

/**
 * THE BUY CARD'S TWO OPTIONS, in one component, used by all five surfaces.
 *
 * The homepage buy card (components/BuySection), /shop/iriz and
 * /where-to-buy all render exactly this block. One copy, because the thing
 * it is easiest to get wrong is also the thing that matters most here: which
 * price sits next to which button. Three hand-written copies of "the offer
 * price in the blue box, ₹16,999 on the store buttons" is three chances to
 * put the direct price next to Flipkart, and a visitor who clicks that and
 * is charged ₹16,999 has been misled by us.
 *
 * NO PRICE IS IMPORTED HERE ANY MORE, only MARKETPLACE_PRICE_INR. The
 * direct figure and every sentence built on it arrive resolved from
 * `useDirectOffer()`, because the offer has an end date and this page is
 * prerendered — see components/buy/DirectOfferContext.
 *
 * ---------------------------------------------------------------------------
 * THE ORDER IS THE ARGUMENT
 * ---------------------------------------------------------------------------
 * Direct first, marketplaces second, and the hierarchy is carried by three
 * things at once rather than by position alone: the direct offer is in a
 * bordered blue panel, its button is the only `.btn-primary` in the block,
 * and the marketplace row is introduced by a sentence that names its price
 * before any button is read.
 *
 * The marketplaces are NOT hidden and NOT made hard to find. A customer who
 * trusts Flipkart's returns more than a phone call from us should be able to
 * act on that in one tap — removing the option would cost a sale to win an
 * argument. What the layout says is "this one is cheaper", which is true.
 *
 * ---------------------------------------------------------------------------
 * EVERY FIGURE IS READ, NONE IS TYPED
 * ---------------------------------------------------------------------------
 * the resolved offer, `MARKETPLACE_PRICE_INR` and the saving — which is
 * computed by `directSavingInr()`, never written down — all come from
 * lib/site-config.js. The struck-through figure and the store buttons' price
 * suffix are the SAME constant, so they cannot disagree, and changing either
 * price changes this block with no edit here.
 *
 * `hasDirectSaving()` guards the saving line, so if the marketplace price
 * were ever set at or below the direct price the card would simply stop
 * claiming a saving rather than print "Save ₹0".
 */
export default function BuyOptions({
  /** Tighter spacing for the sheet, which has less room than a page. */
  compact = false,
}) {
  /* THE PRICE AND EVERY SENTENCE AROUND IT, resolved for today in the
     viewer's browser. Nothing in this component knows what the price is —
     see components/buy/DirectOfferContext for why it cannot be a constant. */
  const offer = useDirectOffer();

  return (
    <div>
      {/* ================= THE DIRECT OFFER =================
          A panel, not just a coloured heading: it has to read as a distinct
          offer rather than as a styled line inside the card, because the
          price inside it is only available through the button inside it. */}
      <div
        className={[
          'rounded-2xl border border-accent/40 bg-accent/10 ring-1 ring-inset ring-white/[0.06]',
          compact ? 'p-4' : 'p-5',
        ].join(' ')}
      >
        {/* THE OFFER'S NAME, ABOVE THE PANEL'S OWN LABEL — and only while
            there is an offer. Two lines rather than one combined string:
            "Christmas & New Year offer" is a reason the price is low and
            "Direct-only price" is a statement of where it applies, and
            collapsing them would lose whichever half the other replaced.
            Both disappear on their own; see resolveDirectOffer(). */}
        {offer.offerLabel ? (
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
            {offer.offerLabel}
          </p>
        ) : null}
        <p
          className={[
            'text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-soft',
            offer.offerLabel ? 'mt-0.5' : '',
          ].join(' ')}
        >
          {offer.eyebrow}
        </p>

        {/* THE TWO PRICES ON ONE BASELINE.
            `items-baseline` rather than `items-center`: the struck figure is
            two sizes down, and centring it would float it mid-way up the
            large number instead of sitting it on the same line.

            <s> IS THE RIGHT ELEMENT and <del> is not. `<del>` means "removed
            from the document" and carries an editorial meaning this is not —
            the ₹16,999 has not been deleted, it is still what a marketplace
            charges today. `<s>` is "no longer accurate or relevant", which is
            exactly the claim: not the price you pay here.

            THE SCREEN-READER LINE IS NOT DECORATION. Strike-through has no
            audible equivalent, so a reader hears "₹14,999 ₹16,999" — two
            prices, no relationship. The `sr-only` span says which is which;
            `aria-hidden` on the visual pair stops it being read twice. */}
        <p className="sr-only">
          {offer.hasSaving
            ? `${offer.price} when you buy direct, instead of ${formatInr(MARKETPLACE_PRICE_INR)} on a marketplace.`
            : `${offer.price} when you buy direct.`}
        </p>
        <p aria-hidden="true" className="mt-1.5 flex items-baseline gap-2.5">
          <span
            className={[
              'font-bold tracking-tight text-white',
              compact ? 'text-[28px]' : 'text-4xl sm:text-[42px]',
            ].join(' ')}
          >
            {offer.price}
          </span>
          {/* white/60, NOT white/40, AND IT IS A MEASURED VALUE.

              The first draft used white/40 and scripts/ui-audit.mjs reported
              it as a SERIOUS axe color-contrast failure on /shop/iriz and
              /where-to-buy. The repository already had the finding written
              down elsewhere — the note on the fulfilment line in
              components/ComparisonTable records that on black, white/45 at
              12px is 4.42:1 and fails AA while white/55 is 6.2:1 — and this
              is 16px text on a slightly lighter blue-tinted panel, so white/60
              is the value that clears 4.5:1 with room to spare.

              It still reads as secondary: the struck figure is two sizes down
              from the price beside it, and size plus the strike carry the
              hierarchy. Contrast was never what was doing that work. */}
          {/* GATED ON THE SAVING, not rendered unconditionally. Once the
              offer ends the direct price IS the marketplace price, and a
              strike-through over a figure identical to the one beside it
              reads as a rendering fault rather than as a discount. */}
          {offer.hasSaving ? (
            <s className="text-base font-medium text-white/60 decoration-white/50">
              {formatInr(MARKETPLACE_PRICE_INR)}
            </s>
          ) : null}
        </p>

        {offer.savingNote ? (
          <p className="mt-1.5 text-[13px] font-medium leading-snug text-accent-soft">
            {offer.savingNote}
          </p>
        ) : null}

        {/* WHEN IT RUNS OUT. Small and quiet on purpose: it is a condition
            on the offer above, not a second selling point, and the panel
            already has one bold line and one accent line competing. It
            removes itself the day after, with the label and the saving. */}
        {offer.validTill ? (
          <p className="mt-1 text-[11px] leading-snug text-white/55">{offer.validTill}</p>
        ) : null}

        <div className="mt-4">
          <RequestButton className="btn-primary w-full justify-center" />
        </div>

        {/* WHAT HAPPENS NEXT, under the button that causes it. The flow takes
            no payment, so the button cannot be allowed to imply one — this
            line is the only thing standing between "Request at ₹14,999" and a
            customer who thinks they have just bought a projector. */}
        <p className="mt-2.5 text-center text-xs leading-relaxed text-white/60">
          {offer.smallPrint}
        </p>
      </div>

      {/* ================= THE MARKETPLACES =================
          The lead sentence carries the price, so it is read before either
          button. The buttons then repeat it — see the note on `withPrice` in
          StoreButtons — because a button is the thing people read first and
          skipping the sentence must not leave them with an unpriced choice. */}
      <div className={compact ? 'mt-5' : 'mt-6'}>
        <p className="mb-3 text-center text-[13px] text-white/55">
          {offer.marketplaceLead}
        </p>
        <StoreButtons withPrice tones={['btn-secondary', 'btn-secondary']} />
      </div>
    </div>
  );
}
