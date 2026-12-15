'use client';

import { useRequestFlow } from './BuyProvider';
import { DIRECT_OFFER } from '@/lib/site-config';

/**
 * The one affordance that opens the request flow.
 *
 * It is the only buy affordance on the site now. There used to be a sibling,
 * `BuyButton`, which opened a "choose where to buy" sheet; both are deleted,
 * because every surface either carries the whole buy card inline
 * (components/buy/BuyOptions) or comes straight here. See the note in
 * components/buy/BuyProvider.
 *
 * A <button>, not a link: it opens a dialog on this page rather than
 * navigating. `aria-haspopup="dialog"` says so before the press happens.
 *
 * THE LABEL DEFAULTS TO THE CONFIGURED ONE — `DIRECT_OFFER.cta`, which is
 * built from DIRECT_PRICE_INR in lib/site-config.js, so "Request at ₹13,999"
 * cannot drift from the price in the box above it. Call sites that need a
 * shorter label (the sticky bar says just "Request", where the price is
 * already in the bar beside it) pass children.
 */
export default function RequestButton({
  className = 'btn-primary',
  children = DIRECT_OFFER.cta,
  onClick,
  ...rest
}) {
  const { openRequestFlow } = useRequestFlow();

  /*
   * `onClick` is COMPOSED, never spread. With `{...rest}` landing after our
   * own handler, a call site's handler would silently replace it and the
   * button would close the mobile menu and open nothing. Caller first, so
   * the menu is already closing as the dialog arrives.
   */
  const handleClick = (event) => {
    onClick?.(event);
    openRequestFlow();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-haspopup="dialog"
      className={className}
      {...rest}
    >
      {children}
    </button>
  );
}
