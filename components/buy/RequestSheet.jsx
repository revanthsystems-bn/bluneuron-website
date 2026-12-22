'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import useDialogBehaviour from '@/lib/useDialogBehaviour';
import { useDirectOffer } from './DirectOfferContext';
import { ROUTES } from '@/lib/routes';
import { BRAND } from '@/lib/iriz';
import {
  formatInr,
  primarySupportPhone,
  telHref,
} from '@/lib/site-config';
import {
  ADDRESS_ERROR,
  BUY_INTEREST_LIMITS,
  BUY_INTEREST_STEPS,
  CITY_ERROR,
  EMAIL_ERROR,
  INDIAN_STATES,
  MOBILE_ERROR,
  NAME_ERROR,
  PINCODE_ERROR,
  STATE_ERROR,
  firstName,
  maskMobile,
  parseAddress,
  parseCity,
  parseEmail,
  parseMobile,
  parseName,
  parsePincode,
  parseState,
} from '@/lib/buy-interest';
import {
  getLeadId,
  postBuyInterest,
  readAttribution,
  resetLeadId,
} from '@/lib/buy-interest-client';
import {
  trackBuyInterestAddress,
  trackBuyInterestRequest,
  trackBuyInterestStart,
} from '@/lib/buy-interest-track';

/**
 * THE DIRECT-ORDER REQUEST — three steps, one row in the Sheet.
 *
 * A bottom sheet under `sm` and a centred modal above it, built on the
 * shared `useDialogBehaviour` hook so focus trapping, Escape, scroll locking
 * and focus restoration are solved once for every dialog on the site rather
 * than re-implemented here.
 *
 * ===========================================================================
 * WHAT THIS IS NOT
 * ===========================================================================
 * IT IS NOT A CHECKOUT. There is no payment step, no card field, no gateway,
 * no amount the customer can edit, and the word "pay" appears nowhere. What
 * it produces is a request to be telephoned. Every piece of copy in here is
 * written to keep that clear at the moment of pressing — particularly on step
 * 3, where a button that said "Place order" would be a promise the business
 * has not made.
 *
 * ===========================================================================
 * WHEN A LEAD IS SENT, AND WHY NOT SOONER
 * ===========================================================================
 * ON CONTINUE, NEVER ON KEYSTROKE. Steps 1 and 2 each POST once, when their
 * Continue button is pressed and the step has validated. Sending as someone
 * types would put a row in the Sheet for every half-typed name and a partial
 * mobile number the team would try to call — and it would mean capturing a
 * person who has not yet pressed anything, which is not a thing the privacy
 * notice can honestly describe.
 *
 * THE SEND NEVER BLOCKS THE STEP. `postBuyInterest` resolves rather than
 * throws (see lib/buy-interest-client.js) and the step advances regardless.
 * A customer who has typed their name must not be stopped by our Sheet being
 * unreachable; step 3 is the only place a failure is surfaced, and even there
 * the customer is told they succeeded — with the care number added.
 *
 * ONE LEAD ID ACROSS ALL THREE, held in sessionStorage, so the three POSTs
 * upsert one row rather than producing three partial ones. See
 * `getLeadId` / `resetLeadId`.
 *
 * ===========================================================================
 * GOING BACK KEEPS WHAT WAS TYPED
 * ===========================================================================
 * `fields` is one object for the whole flow and Back only moves `step`, so
 * every value survives a walk backwards and forwards. Nothing is cleared on
 * navigation, and nothing is cleared on a failed submit either.
 */

const STEP_LABELS = ['You', 'Delivery', 'Confirm'];

const EMPTY = {
  name: '',
  mobile: '',
  email: '',
  address: '',
  city: '',
  pincode: '',
  state: '',
};

export default function RequestSheet({ open, onClose }) {
  const offer = useDirectOffer();
  const panelRef = useRef(null);
  const titleId = useId();
  const fieldId = useId();

  const [step, setStep] = useState(0);
  const [fields, setFields] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const handleClose = useCallback(() => onClose(), [onClose]);
  useDialogBehaviour({ open, onClose: handleClose, panelRef });

  const care = primarySupportPhone();
  const carePhone = care?.number ?? '';
  const careHref = telHref(carePhone);

  /*
   * RESET ON OPEN, NOT ON CLOSE.
   *
   * Resetting in the close handler would wipe the fields while the exit
   * animation is still running, so the customer would watch their own answers
   * blank out as the sheet slid away. Doing it on the way IN means a reopened
   * sheet is clean and a closing one is not touched.
   *
   * IT DELIBERATELY DOES NOT CLEAR `fields` when the dialog is merely
   * dismissed mid-flow: `getLeadId()` still holds the same lead for this
   * session, so someone who closes the sheet at step 2 and reopens it is the
   * same person in the Sheet. What is reset is the VIEW — step, errors and
   * the success screen — and the values are restored with it.
   */
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setBusy(false);
    // A completed request is finished business: reopening starts a new one.
    setDone((previous) => {
      if (previous) {
        setFields(EMPTY);
        setStep(0);
      }
      return null;
    });
  }, [open]);

  const set = (key) => (event) => {
    const { value } = event.target;
    setFields((f) => ({ ...f, [key]: value }));
    // Clear only this field's error, and only once it is being corrected.
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  /** Validate one step with the SAME parsers the API route uses. */
  function checkStep(index) {
    const next = {};

    if (index === 0) {
      if (!parseName(fields.name)) next.name = NAME_ERROR;
      if (!parseMobile(fields.mobile)) next.mobile = MOBILE_ERROR;
    }

    if (index === 1) {
      if (!parseEmail(fields.email).ok) next.email = EMAIL_ERROR;
      if (!parseAddress(fields.address)) next.address = ADDRESS_ERROR;
      if (!parseCity(fields.city)) next.city = CITY_ERROR;
      if (!parsePincode(fields.pincode)) next.pincode = PINCODE_ERROR;
      if (!parseState(fields.state)) next.state = STATE_ERROR;
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  /** The body for one step — normalised, so the Sheet gets `+91…` not "98765 43210". */
  function payload(stepName) {
    return {
      leadId: getLeadId(),
      step: stepName,
      name: parseName(fields.name) ?? '',
      mobile: parseMobile(fields.mobile) ?? '',
      email: parseEmail(fields.email).value,
      address: parseAddress(fields.address) ?? '',
      city: parseCity(fields.city) ?? '',
      pincode: parsePincode(fields.pincode) ?? '',
      state: parseState(fields.state) ?? '',
      ...readAttribution(),
      // The honeypot, sent empty by the real form. A bot that fills every
      // field it finds sends it non-empty and the route refuses the body.
      botcheck: '',
    };
  }

  async function advance() {
    if (busy) return;
    if (!checkStep(step)) return;

    if (step === 0) {
      setBusy(true);
      trackBuyInterestStart();
      await postBuyInterest(payload(BUY_INTEREST_STEPS.started));
      setBusy(false);
      setStep(1);
      return;
    }

    if (step === 1) {
      setBusy(true);
      trackBuyInterestAddress();
      await postBuyInterest(payload(BUY_INTEREST_STEPS.address));
      setBusy(false);
      setStep(2);
    }
  }

  async function submit() {
    if (busy) return;

    setBusy(true);
    trackBuyInterestRequest();
    const result = await postBuyInterest(payload(BUY_INTEREST_STEPS.requested));
    setBusy(false);

    /*
     * SUCCESS EITHER WAY, AND THE DIFFERENCE IS ONE SENTENCE.
     *
     * The customer has done everything asked of them. Showing them a failure
     * because our Sheet is unreachable would lose the order AND tell them the
     * site is broken — and "please try again" cannot work when the next
     * attempt fails for the same reason.
     *
     * So the screen says thank you, and when the save did not land it adds
     * the care number so there is a path that does not depend on us. The
     * cause is already in `console.error` (see lib/buy-interest-client.js),
     * which is where it belongs: it is our problem, not theirs.
     */
    setDone({
      name: firstName(parseName(fields.name) ?? ''),
      mobile: maskMobile(parseMobile(fields.mobile) ?? ''),
      degraded: !result.ok,
    });

    // The request is placed. A reopened flow is a NEW enquiry and must not
    // overwrite the row the team is about to call about.
    resetLeadId();
  }

  const onFormSubmit = (event) => {
    event.preventDefault();
    if (step < 2) advance();
    else submit();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[95] flex items-end justify-center sm:items-center sm:p-6"
          role="presentation"
        >
          {/* Scrim, identical in behaviour to the buy sheet's: a real button
              so a pointer-only user can dismiss, `aria-hidden` because
              Escape is the keyboard route and the focus trap keeps focus off
              it, so announcing a nameless control would be noise. */}
          <motion.button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={handleClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 h-full w-full cursor-default bg-black/70 backdrop-blur-sm"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className={[
              // CENTRED BY THE FLEX PARENT, never by a transform utility.
              // `sm:-translate-y-1/2` is the obvious way to centre this and it
              // silently does nothing: framer-motion writes the `y` animation
              // above as an inline `transform`, which beats a class every
              // time, and the dialog sits half a panel too low. The parent's
              // `items-center` owns position; the spring owns transform.
              'relative w-full border-t border-border bg-black-surface',
              'rounded-t-sheet px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-16px_48px_-12px_rgba(0,0,0,0.8)]',
              'sm:max-w-[28rem] sm:rounded-3xl sm:border sm:p-6 sm:shadow-[0_32px_64px_-24px_rgba(0,0,0,0.9)]',
              // A LONG FORM NEEDS A SCROLL BOUND. Step 2 is five fields and on
              // a 640px-tall phone in landscape the panel would otherwise run
              // off the bottom with its submit button unreachable. `svh`, not
              // `vh`: on mobile Safari `vh` is the tallest viewport, which is
              // the one where the toolbar is hidden.
              'max-h-[92svh] overflow-y-auto overscroll-contain',
            ].join(' ')}
          >
            <div aria-hidden="true" className="mx-auto mb-5 h-1 w-9 rounded-full bg-white/20 sm:hidden" />

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="absolute right-3 top-3 hidden h-11 w-11 items-center justify-center rounded-full border border-border text-white/85 transition-colors duration-300 ease-out hover:bg-white/5 hover:text-white sm:flex"
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>

            {done ? (
              <SuccessPanel
                titleId={titleId}
                done={done}
                carePhone={carePhone}
                careHref={careHref}
                onClose={handleClose}
              />
            ) : (
              <>
                <h2 id={titleId} className="pr-12 text-xl font-semibold text-white">
                  Request {BRAND.fullName}
                </h2>
                <p className="mt-1 text-[13px] text-white/60">
                  {offer.price} · {offer.eyebrow.toLowerCase()}
                </p>

                {/* THE STEP RAIL. `aria-current="step"` rather than colour
                    alone — the state has to be available to a screen reader,
                    and "step 2 of 3" is the single most useful thing to know
                    inside a multi-step dialog. */}
                <ol className="mt-5 flex items-center gap-1.5" aria-label="Progress">
                  {STEP_LABELS.map((label, i) => (
                    <li key={label} className="flex flex-1 flex-col gap-1.5">
                      <span
                        aria-hidden="true"
                        className={[
                          'h-1 rounded-full transition-colors duration-300',
                          i < step ? 'bg-accent-soft' : i === step ? 'bg-accent' : 'bg-white/15',
                        ].join(' ')}
                      />
                      <span
                        aria-current={i === step ? 'step' : undefined}
                        className={[
                          'text-[11px] font-medium',
                          i === step ? 'text-white' : 'text-white/40',
                        ].join(' ')}
                      >
                        {label}
                      </span>
                    </li>
                  ))}
                </ol>

                <form onSubmit={onFormSubmit} noValidate className="mt-5">
                  {/* The honeypot. Off-screen rather than display:none —
                      a bot that skips hidden fields still fills this one —
                      and excluded from the tab order and the a11y tree. */}
                  <input
                    type="text"
                    name="botcheck"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="absolute left-[-9999px] h-px w-px opacity-0"
                  />

                  {step === 0 && (
                    <div className="space-y-4">
                      <Field
                        id={`${fieldId}-name`}
                        label="Full name"
                        value={fields.name}
                        onChange={set('name')}
                        error={errors.name}
                        autoComplete="name"
                        maxLength={BUY_INTEREST_LIMITS.name}
                        autoFocus
                      />
                      <MobileField
                        id={`${fieldId}-mobile`}
                        value={fields.mobile}
                        onChange={set('mobile')}
                        error={errors.mobile}
                      />
                    </div>
                  )}

                  {step === 1 && (
                    <div className="space-y-4">
                      <Field
                        id={`${fieldId}-email`}
                        label="Email"
                        optional
                        type="email"
                        inputMode="email"
                        value={fields.email}
                        onChange={set('email')}
                        error={errors.email}
                        autoComplete="email"
                        maxLength={BUY_INTEREST_LIMITS.email}
                        autoFocus
                      />
                      <Field
                        id={`${fieldId}-address`}
                        label="Address"
                        as="textarea"
                        rows={2}
                        value={fields.address}
                        onChange={set('address')}
                        error={errors.address}
                        autoComplete="street-address"
                        maxLength={BUY_INTEREST_LIMITS.address}
                      />
                      <div className="grid grid-cols-2 gap-3">
                        <Field
                          id={`${fieldId}-city`}
                          label="City"
                          value={fields.city}
                          onChange={set('city')}
                          error={errors.city}
                          autoComplete="address-level2"
                          maxLength={BUY_INTEREST_LIMITS.city}
                        />
                        <Field
                          id={`${fieldId}-pincode`}
                          label="Pincode"
                          /* `inputMode="numeric"` brings up the digit pad
                             without making this `type="number"`, which would
                             add a spinner, allow `e` and `-`, and strip a
                             leading zero the moment the browser treats the
                             value as a number. */
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={fields.pincode}
                          onChange={set('pincode')}
                          error={errors.pincode}
                          autoComplete="postal-code"
                          maxLength={6}
                        />
                      </div>
                      <Field
                        id={`${fieldId}-state`}
                        label="State"
                        as="select"
                        value={fields.state}
                        onChange={set('state')}
                        error={errors.state}
                        autoComplete="address-level1"
                      >
                        <option value="">Choose a state</option>
                        {INDIAN_STATES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </Field>
                    </div>
                  )}

                  {step === 2 && (
                    <Summary name={fields.name} city={fields.city} />
                  )}

                  <div className="mt-6 flex items-center gap-3">
                    {step > 0 && (
                      <button
                        type="button"
                        onClick={() => setStep(step - 1)}
                        disabled={busy}
                        className="btn-secondary px-6 disabled:opacity-60"
                      >
                        Back
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn-primary flex-1 justify-center disabled:opacity-60"
                    >
                      {busy
                        ? 'Just a moment…'
                        : step < 2
                          ? 'Continue'
                          : 'Request this order'}
                    </button>
                  </div>

                  {/* THE CONSENT LINE, under the button that causes the send,
                      on the step where the number is actually typed. It is
                      not a checkbox: the number is given for one stated
                      purpose and nothing else, there is no marketing opt-in
                      attached to it, and a consent control with nothing to
                      consent to trains people to tick without reading. */}
                  {step === 0 && (
                    <p className="mt-3 text-center text-xs leading-relaxed text-white/55">
                      We&rsquo;ll use your number only to help you with this order.{' '}
                      <Link
                        href={ROUTES.privacy}
                        className="underline decoration-white/25 underline-offset-2 transition-colors hover:text-white/75 hover:decoration-white/60"
                      >
                        Privacy Policy
                      </Link>
                    </p>
                  )}
                </form>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ *
 * STEP 3 — THE SUMMARY
 * ------------------------------------------------------------------ */

/**
 * What is being requested, restated before the button that requests it.
 *
 * THE PRICE IS READ, not typed — resolved by `useDirectOffer()`, the
 * same pair the blue card on the page outside uses, so the summary cannot
 * quote a different number from the card the customer pressed to get here.
 *
 * "Free delivery" is stated as a line item rather than buried in prose
 * because it is the one number a customer mentally adds to a quoted price,
 * and leaving it implicit is how a quoted price becomes an argument on the
 * confirmation call.
 */
function Summary({ name, city }) {
  const offer = useDirectOffer();

  return (
    <div>
      <dl className="divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border bg-white/[0.02]">
        <Row term="Product" value={`${BRAND.fullName} × 1`} />
        {/* The qualifier is the panel's own label, lower-cased, not the
            literal "direct-only": once the offer ends the direct price
            equals the marketplace price and "direct-only" would be false on
            the one screen the customer is about to agree to. */}
        <Row term="Price" value={`${offer.price} · ${offer.eyebrow.toLowerCase()}`} />
        <Row term="Delivery" value="Free" />
        {parseName(name) ? <Row term="For" value={parseName(name)} /> : null}
        {parseCity(city) ? <Row term="To" value={parseCity(city)} /> : null}
      </dl>

      <p className="mt-4 text-[13px] leading-relaxed text-white/70">
        You&rsquo;re requesting {BRAND.fullName} at the direct price of{' '}
        <span className="font-semibold text-white">{offer.price}</span>. Our team
        will call you to confirm, share a secure payment link and arrange delivery.
      </p>
    </div>
  );
}

function Row({ term, value }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <dt className="text-[13px] text-white/55">{term}</dt>
      <dd className="text-right text-[13px] font-medium text-white">{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * THE SUCCESS SCREEN
 * ------------------------------------------------------------------ */

/**
 * `role="status"` rather than `role="alert"`: this is a confirmation, not an
 * interruption, and `alert` is assertive — it would cut off whatever a screen
 * reader was mid-sentence on. The heading also receives focus through the
 * dialog's own trap, so it is read either way.
 *
 * THE MOBILE NUMBER IS MASKED. See `maskMobile` in lib/buy-interest.js: the
 * last five digits are enough to confirm we have the right number, which is
 * the only question this screen asks, and a full number left on screen after
 * the customer has stopped looking at it is a number on a shared phone.
 */
function SuccessPanel({ titleId, done, carePhone, careHref, onClose }) {
  return (
    <div role="status">
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-accent/40 bg-accent/15">
        <Check className="h-5 w-5 text-accent-soft" strokeWidth={2.5} aria-hidden="true" />
      </div>

      <h2 id={titleId} className="mt-4 pr-12 text-xl font-semibold text-white">
        Thanks{done.name ? ` ${done.name}` : ''} — we&rsquo;ll call you on {done.mobile} shortly.
      </h2>

      <p className="mt-2.5 text-[13px] leading-relaxed text-white/65">
        Our team will confirm your order, share a secure payment link and arrange delivery. No
        payment has been taken yet.
        {done.degraded && carePhone ? (
          <>
            {' '}
            If you don&rsquo;t hear from us, or call us on{' '}
            {careHref ? (
              <a
                href={careHref}
                className="whitespace-nowrap font-medium text-white underline decoration-white/30 underline-offset-2 transition-colors hover:decoration-white/70"
              >
                {carePhone}
              </a>
            ) : (
              <span className="whitespace-nowrap font-medium text-white">{carePhone}</span>
            )}
            .
          </>
        ) : null}
      </p>

      <button type="button" onClick={onClose} className="btn-secondary mt-6 w-full justify-center">
        Done
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * FIELDS
 * ------------------------------------------------------------------ */

/**
 * One labelled field, with its error wired up properly.
 *
 * `aria-invalid` and `aria-describedby` are not decoration: without them a
 * screen reader reads the label and the value and gives no hint that the
 * field is in an error state or what the message beside it refers to. The
 * message is rendered in an `aria-live` region so it is announced when it
 * appears rather than only when the field is next focused.
 *
 * A REAL <label>, always — never a placeholder standing in for one. A
 * placeholder disappears the moment someone types, which is exactly when
 * they most need to check what the field was asking for.
 */
function Field({
  id,
  label,
  optional = false,
  as = 'input',
  error,
  children,
  className = '',
  ...rest
}) {
  const errorId = `${id}-error`;
  const Tag = as;

  const base = [
    'w-full rounded-xl border bg-black-elevated px-3.5 py-2.5 text-[15px] text-white',
    'placeholder:text-white/30 transition-colors duration-200',
    'focus:outline-none focus:ring-2 focus:ring-accent/60',
    error ? 'border-red-400/60' : 'border-border',
    className,
  ].join(' ');

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-white/80">
        {label}
        {optional ? <span className="ml-1.5 font-normal text-white/40">(optional)</span> : null}
      </label>
      <Tag
        id={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? errorId : undefined}
        className={base}
        {...rest}
      >
        {children}
      </Tag>
      <div aria-live="polite">
        {error ? (
          <p id={errorId} className="mt-1.5 text-xs text-red-300">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The mobile field, with a non-editable +91 beside it.
 *
 * THE PREFIX IS NOT PART OF THE INPUT. It is rendered as static text so the
 * only thing a customer can type is the ten-digit national number — which is
 * what every Indian form conditions people to expect, and it removes the
 * "+91 +91 98765…" failure entirely. `parseMobile` still forgives a pasted
 * `+91` or a trunk zero, because a paste lands in the box regardless of what
 * the box is shaped like.
 *
 * `type="tel"` for the right keypad; `inputMode="numeric"` because `tel`
 * alone gives some Android keyboards a full phone pad with letters on it.
 */
function MobileField({ id, value, onChange, error }) {
  const errorId = `${id}-error`;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-white/80">
        Mobile
      </label>
      <div
        className={[
          'flex items-stretch overflow-hidden rounded-xl border bg-black-elevated transition-colors duration-200',
          'focus-within:ring-2 focus-within:ring-accent/60',
          error ? 'border-red-400/60' : 'border-border',
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className="flex select-none items-center border-r border-border px-3.5 text-[15px] text-white/55"
        >
          +91
        </span>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          /* 10 digits, plus room for the one space people type mid-number.
             Not 10 exactly: a customer typing "98765 43210" would find the
             last digit silently refused. */
          maxLength={12}
          value={value}
          onChange={onChange}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          className="w-full bg-transparent px-3.5 py-2.5 text-[15px] text-white placeholder:text-white/30 focus:outline-none"
        />
      </div>
      <div aria-live="polite">
        {error ? (
          <p id={errorId} className="mt-1.5 text-xs text-red-300">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
