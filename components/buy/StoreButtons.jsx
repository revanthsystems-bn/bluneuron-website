'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { trackBuyClick } from '@/lib/buy-click';
import { buyDestinations } from '@/lib/buy-destinations';
import { MARKETPLACE_PRICE_INR, formatInr } from '@/lib/site-config';

/**
 * The two store buttons, and the one rule about them.
 *
 * Shared by the buy card (components/buy/BuyOptions, on #buy, /shop/iriz
 * and /where-to-buy) and the "Available on" row in
 * components/ComparisonTable, so that every one of them obeys the same rule
 * and there is one place to check it:
 *
 *   A URL still carrying the PLACEHOLDER marker never reaches the DOM as an
 *   href. The button looks identical — the live state is what ships, so it
 *   is the state worth reviewing — and the CLICK is what differs: a short
 *   note saying the link goes live on sale day, and no navigation.
 *
 * It replaces the previous arrangement, where a placeholder rendered as a
 * REAL clickable link to the marketplace's front page so the flow could be
 * exercised in a preview. That was defensible while the site was not for
 * sale and indefensible now: the same build is what goes live, and a
 * visitor sent to amazon.in's homepage is a visitor shopping for someone
 * else's projector.
 *
 * `scripts/test-buy-links.mjs` asserts all of this against a real build.
 */
export default function StoreButtons({
  className = 'flex flex-col gap-2.5',
  buttonClassName = 'w-full',
  /** Primary tone for the first store, secondary for the rest. */
  tones = ['btn-primary', 'btn-secondary'],
  /**
   * Append the marketplace price to each label: "Buy on Flipkart · ₹16,999".
   *
   * OFF BY DEFAULT, because the two rows that use this component want
   * different things. On the buy card (components/buy/BuyOptions) the store
   * buttons sit directly under a blue panel quoting ₹14,999, and an unpriced
   * "Buy on Flipkart" beside it reads as "buy this at ₹14,999 on Flipkart" —
   * which is false by ₹2,000. There, the price goes ON the button, so the
   * figure and the destination cannot be separated by a skim.
   *
   * THE PRICE IS READ FROM CONFIG, never passed in. A caller supplying its
   * own figure is a caller that can supply the wrong one, which is the entire
   * failure this prop exists to prevent. `MARKETPLACE_PRICE_INR` is what the
   * listings charge; see the two-prices block in lib/site-config.js.
   *
   * The separator is a real middle dot in a `aria-hidden` span, with the
   * price given its own text, so a screen reader reads "Buy on Flipkart,
   * ₹16,999" rather than "Buy on Flipkart dot ₹16,999".
   */
  withPrice = false,
}) {
  const [pendingNote, setPendingNote] = useState(null);
  const destinations = buyDestinations();

  /**
   * The four analytics calls now live in lib/buy-click.js, because the
   * homepage hero has a buy button of its own and a second hand-written copy
   * of them is how one vendor eventually goes missing from one surface.
   * WHAT IS SENT DID NOT CHANGE — same four calls, same order, same payload;
   * read the note there for what that payload is and what it deliberately
   * never contains.
   */
  const fire = trackBuyClick;

  /** "Buy on Flipkart" or "Buy on Flipkart · ₹16,999". See `withPrice`. */
  const renderLabel = (d) =>
    withPrice ? (
      <>
        {d.label}
        <span aria-hidden="true" className="mx-1.5 text-white/35">
          ·
        </span>
        <span className="font-semibold">{formatInr(MARKETPLACE_PRICE_INR)}</span>
      </>
    ) : (
      d.label
    );

  return (
    <div>
      <div className={className}>
        {destinations.map((d, i) => {
          const tone = tones[Math.min(i, tones.length - 1)];
          const cls = `${tone} ${buttonClassName}`;

          if (d.ready) {
            return (
              <a
                key={d.id}
                href={d.href}
                target="_blank"
                // `noopener` stops the marketplace tab reaching back through
                // window.opener; `noreferrer` keeps our URL out of their
                // referrer log.
                rel="noopener noreferrer"
                onClick={() => fire(d.id)}
                className={cls}
              >
                {renderLabel(d)}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            );
          }

          // A <button>, not an <a>: there is no URL, so there is nothing to
          // put in an href, and `href="#"` is a lie that a crawler and a
          // middle-click would both believe.
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                fire(d.id);
                setPendingNote(d.name);
              }}
              className={cls}
            >
              {renderLabel(d)}
            </button>
          );
        })}
      </div>

      {/* aria-live, so the note is announced without stealing focus — the
          button that was just pressed is still the right place to be. */}
      <div aria-live="polite">
        <AnimatePresence>
          {pendingNote && (
            <motion.p
              initial={{ opacity: 0, height: 0, marginTop: 0 }}
              animate={{ opacity: 1, height: 'auto', marginTop: 12 }}
              exit={{ opacity: 0, height: 0, marginTop: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-[13px] text-white/85"
            >
              {pendingNote} link goes live on sale day.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
