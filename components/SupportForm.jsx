'use client';

import { useId, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Magnetic from './Magnetic';
import { isValidEmail, normalizePhone, submitSupportRequest } from '@/lib/web3forms';
import { registerWarranty } from '@/lib/warranty-registration';
import {
  SUPPORT,
  SUPPORT_PURCHASE_SOURCES,
  primarySupportPhone,
  telHref,
} from '@/lib/site-config';
import {
  INVOICE_NO_HINT,
  INVOICE_NO_MAX,
  INVOICE_NO_PLACEHOLDER,
  SERIAL_HINT,
  WARRANTY_SERIAL_EXAMPLE,
  invoiceNoError,
  parseInvoiceNo,
  parseRequiredSerial,
  serialError,
} from '@/lib/warranty';
import { SERIAL_LENGTH, normalizeSerial } from '@/lib/club-serial';
import { ROUTES } from '@/lib/routes';

/**
 * Warranty registration and warranty claim — ONE form, two modes.
 *
 * The two differ by exactly one field (a claim describes the problem), so they
 * are one component rather than two files that would drift on validation, on
 * the phone format, or on what counts as success. `kind` is 'registration' or
 * 'claim'; everything else follows from it, including the subject line the
 * inbox sees (see submitSupportRequest in lib/web3forms.js).
 *
 * VALIDATION runs on submit, not on keystroke — a date field and a serial
 * number are both invalid for most of the time you are typing them, and
 * marking them red while someone is mid-entry is a worse experience than a
 * single honest pass when they are done. On failure:
 *
 *   - every bad field gets an inline message tied to it with
 *     `aria-describedby`, below the input, where the fix is;
 *   - a summary appears at the top of the form with a link to each bad field,
 *     and FOCUS MOVES to it, so a keyboard or screen-reader user is told what
 *     is wrong instead of being left at the submit button;
 *   - nothing the visitor typed is cleared, including after a failed send.
 *
 * A FAILED SEND IS NOT A FORM ERROR, and the summary says so differently:
 * no field is marked, and the message hands over the customer care number
 * instead of asking for a retry. See `sendFailed` below.
 *
 * The inline messages and the summary are both present deliberately. The
 * summary alone leaves a sighted user hunting; the inline messages alone are
 * invisible to someone who has just pressed a submit button at the bottom of
 * eight fields.
 */

/**
 * `[color-scheme:dark]` is not cosmetic polish — it is what makes the two
 * NATIVE controls on this form usable. The browser draws the <select> dropdown
 * and the date picker itself, and without this it draws them light: white
 * popup, black text, on a black page. Scoped to the controls rather than set
 * on :root, so nothing else on the site (scrollbars included) changes.
 */
const FIELD_CLASS =
  'w-full rounded-xl border border-border bg-white/[0.04] px-4 py-3 text-sm text-white placeholder-white/30 outline-none transition-colors [color-scheme:dark] focus:border-white/30 focus-visible:ring-2 focus-visible:ring-accent-soft';
const INVALID_CLASS = 'border-red-400/60';

/**
 * One labelled control: label, the control, then either its hint or its error.
 *
 * MODULE LEVEL, not nested inside SupportForm. Declared inside the component
 * it would be a new component type on every render, so React would unmount and
 * remount the input on each keystroke and the field would lose focus after
 * every character typed.
 *
 * The error replaces the hint rather than stacking under it: two lines of
 * small print under a red border is noise, and the error is the only one of
 * the two that is still worth reading at that point.
 *
 * THE HINT IS `text-white/50`, AND THAT IS A FLOOR, NOT A TASTE. At `/35` it
 * measured 3.12:1 against this form's #0b0b0b — axe-core flagged every hint
 * on /support/warranty-registration and /support/warranty-claim, the two
 * pages this component renders. `/50` is 5.3:1, against the 4.5:1 WCAG AA
 * asks of 12px body text. The label stays `/50` and keeps its `font-medium`,
 * which is what separates the two now that the tones match. Do not dim
 * either of them again.
 */
function Field({ label, htmlFor, hint, error, errorId, optional = false, children }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-white/50">
        {label}{' '}
        {optional ? (
          /* UNREACHED TODAY — every field is required, so OPTIONAL_FIELDS
             is empty. Kept, with its reasoning, because the serial was the
             one member until 13 December 2026 and the next optional field
             should not have to rediscover this.

             "(optional)" is WORDS, where the asterisk is a glyph with a
             legend somewhere else. One optional field among seven required
             ones is exactly the case where a missing asterisk is read as an
             oversight rather than as permission to skip it.

             `/50`, NOT `/40`. The note above on the hint applies verbatim:
             anything dimmer than `/50` is under 4.5:1 against this form's
             #0b0b0b, and axe-core flagged `/40` here on both warranty
             pages. `font-normal` against the label's `font-medium` is what
             separates the two now that the tones match. */
          <span className="font-normal text-white/50">(optional)</span>
        ) : (
          <span className="text-accent-soft" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p id={errorId} className="mt-1.5 text-xs font-medium text-red-400">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-white/50">{hint}</p>
      )}
    </div>
  );
}

/**
 * Field order — the order the summary lists problems in, and the order the
 * fields appear on screen, so "the first message" and "the first field" are
 * always the same thing.
 */
const LABELS = {
  name: 'Full name',
  email: 'Email',
  phone: 'Mobile number',
  marketplace: 'Where you bought it',
  invoiceNo: 'Invoice number',
  purchaseDate: 'Purchase date',
  serialNumber: 'Serial number',
  issue: 'What is going wrong',
};

/**
 * The fields that may be left blank. Everything else is required.
 *
 * A SET rather than a flag on each call site, so the asterisk the <Field>
 * draws, the `aria-required` the input carries and the validation rule
 * cannot drift apart — all three read this.
 *
 * IT IS EMPTY, AND THE MACHINERY STAYS. The serial was its one member until
 * the serial became required — see parseRequiredSerial in lib/warranty.js
 * for what that costs and what it buys. An empty set renders every label
 * with its asterisk, which is correct today, and the next optional field is
 * a one-word change here rather than a re-derivation of three call sites.
 */
const OPTIONAL_FIELDS = new Set([]);

const MODES = {
  registration: {
    submitLabel: 'Register warranty',
    busyLabel: 'Registering…',
    successTitle: 'Your product is registered.',
    successBody:
      'We have your purchase details on file. Keep your invoice or purchase confirmation — it is the proof of purchase date a claim is assessed against.',
  },
  claim: {
    submitLabel: 'Submit claim',
    busyLabel: 'Submitting…',
    successTitle: 'Your claim is in.',
    successBody:
      'We have the details and will come back to you on the email address you gave. If your unit is still inside the marketplace return window, opening a return there is usually faster — see the note above.',
  },
};

/** Today, as the `yyyy-mm-dd` a <input type="date"> max attribute wants. */
function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function SupportForm({ kind = 'registration' }) {
  /**
   * PRE-FILL FROM THE ACCOUNT, via the URL.
   *
   * "Raise a claim" on a registered unit (components/account/ProductList)
   * links here with the unit's details as query parameters, so a customer
   * does not retype the invoice number and serial number the account page was
   * just showing them — which is the whole reason registering a unit is worth
   * doing. Query parameters rather than client state so the link survives
   * being opened in a new tab, copied, or followed after a sign-in.
   *
   * `?invoice=` IS READ, AND SO IS THE OLD `?order=`. The parameter was
   * renamed with the field, and a link that is already in somebody's browser
   * history, or in an email support sent last week, still has to fill the
   * form in. The new name wins when both are present.
   *
   * The values are still EDITABLE and still validated. Nothing here trusts
   * them: they arrive from a URL anyone can type, they are only ever used to
   * fill in a form the person then submits, and the claim is checked against
   * our records on the other end.
   */
  const searchParams = useSearchParams();
  const mode = MODES[kind] ?? MODES.registration;
  const isClaim = kind === 'claim';

  const uid = useId();
  const id = (name) => `${uid}-${name}`;
  const errorId = (name) => `${uid}-${name}-error`;

  const [fields, setFields] = useState(() => ({
    name: '',
    email: '',
    phone: '',
    marketplace: searchParams.get('marketplace') ?? '',
    invoiceNo: searchParams.get('invoice') ?? searchParams.get('order') ?? '',
    purchaseDate: searchParams.get('purchased') ?? '',
    serialNumber: normalizeSerial(searchParams.get('serial') ?? ''),
    issue: '',
  }));
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | submitting | success | error
  /**
   * THE SEND ITSELF FAILED — as opposed to the form being wrong.
   *
   * Its own flag, and not a message string, because the two kinds of bad
   * news say completely different things to the person reading them. A
   * field error is "fix this and try again"; this is "there is nothing left
   * for you to fix, here is a human who can finish it for you".
   *
   * IT REPLACES A `formError` STRING that held whatever the submit path
   * threw. Every one of those messages was some phrasing of "Please try
   * again" — "Could not save your registration. Please try again.",
   * "Something went wrong. Please try again." — chosen by a layer that
   * cannot know whether trying again would help. None of them survives to
   * the screen now; they go to the console instead, where the person who
   * can act on them is.
   *
   * EVERY failure after validation passes sets this, whatever the cause:
   * the Apps Script refusing the row, the route 502ing, the network
   * dropping, Web3Forms rejecting a claim. A customer cannot act on the
   * difference between those, and telling them to try again when the server
   * will refuse the next attempt too is the one outcome that loses the
   * registration altogether.
   *
   * IT IS LOAD-BEARING RIGHT NOW. The deployed Apps Script is an older
   * version than Code.gs in this repository (see CLAUDE.md): short invoice
   * numbers and the `Authorised dealer / store` and `Other seller` purchase
   * sources are accepted by this form and refused by the Sheet. Those
   * customers reach this message, and it is the only way they get
   * registered until the script is redeployed.
   */
  const [sendFailed, setSendFailed] = useState(false);
  // What a registration actually achieved: which of the two destinations
  // took it, and whether the person was signed in. Drives the success copy,
  // because "saved to your account" and "saved for our support team" are
  // genuinely different outcomes and the customer should be told which.
  const [outcome, setOutcome] = useState(null);

  const summaryRef = useRef(null);
  const botcheckRef = useRef(null);

  const busy = status === 'submitting';
  const update = (key) => (e) => setFields((f) => ({ ...f, [key]: e.target.value }));

  /**
   * The serial is normalised AS IT IS TYPED, exactly as it is on the Club
   * door (components/club/ClubDoor). Someone copying "irz-t6x-a001-d" off a
   * sticker watches it become "IRZT6XA001D", so the field agrees with the box
   * in front of them rather than quietly accepting something different.
   */
  const updateSerial = (e) =>
    setFields((f) => ({ ...f, serialNumber: normalizeSerial(e.target.value) }));

  const validate = () => {
    const next = {};
    if (!fields.name.trim()) next.name = 'Enter your name.';
    if (!isValidEmail(fields.email)) next.email = 'Enter a valid email address.';
    // Required here, unlike the launch-list signup: a warranty record with no
    // phone number is one we cannot act on when the email bounces.
    if (!normalizePhone(fields.phone)) {
      next.phone = 'Enter a 10-digit Indian mobile number.';
    }
    if (!fields.marketplace) next.marketplace = 'Choose where you bought it.';
    // One rule, shared with both API routes and with Code.gs — see
    // parseInvoiceNo in lib/warranty.js for the charset and the length.
    if (!parseInvoiceNo(fields.invoiceNo)) {
      next.invoiceNo = invoiceNoError(fields.invoiceNo);
    }
    if (!fields.purchaseDate) {
      next.purchaseDate = 'Enter the purchase date.';
    } else if (fields.purchaseDate > todayIso()) {
      next.purchaseDate = 'The purchase date cannot be in the future.';
    }
    // REQUIRED, and held to the Club's check letter. Two different
    // sentences — blank and wrong are different problems. See
    // parseRequiredSerial and serialError in lib/warranty.js.
    const serialMessage = serialError(fields.serialNumber);
    if (serialMessage) {
      next.serialNumber = serialMessage;
    }
    if (isClaim && !fields.issue.trim()) {
      next.issue = 'Describe what is happening so we can help.';
    }
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;

    const next = validate();
    setErrors(next);
    setSendFailed(false);

    if (Object.keys(next).length > 0) {
      setStatus('error');
      // The summary has to exist before it can take focus, and it renders on
      // the same tick this state change schedules — so the move waits a frame.
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }

    setStatus('submitting');
    try {
      const submissionFields = {
        name: fields.name.trim(),
        email: fields.email.trim(),
        phone: fields.phone.trim(),
        marketplace: fields.marketplace,
        invoiceNo: parseInvoiceNo(fields.invoiceNo),
        purchaseDate: fields.purchaseDate,
        // Normalised and upper case. `validate()` has already refused a
        // blank or a failing check letter, so `value` is a real serial by
        // the time this runs.
        serialNumber: parseRequiredSerial(fields.serialNumber).value ?? '',
        botcheck: Boolean(botcheckRef.current?.checked),
      };
      if (isClaim) {
        // Claims are unchanged: Web3Forms email, plus the account's own claim
        // record where there is one. See lib/web3forms.js.
        await submitSupportRequest(kind, {
          ...submissionFields,
          issue: fields.issue.trim(),
        });
      } else {
        // Registration writes to the support Sheet AND, when signed in, to
        // the customer's account — one id across both, neither failure
        // killing the other. See lib/warranty-registration.js.
        const result = await registerWarranty(submissionFields);
        if (!result.ok) throw new Error(result.error);
        setOutcome(result);
      }
      setStatus('success');
    } catch (err) {
      setStatus('error');
      // The cause goes to the console, where a developer can read it, and
      // NOT into the summary: every message the submit path throws is some
      // phrasing of "try again", which is advice this customer cannot use.
      // What they see instead is the phone number — see `sendFailed`.
      // eslint-disable-next-line no-console
      console.error(
        `[BluNeuron] ${kind} submit failed —`,
        err?.message ?? 'unknown error'
      );
      setSendFailed(true);
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  if (status === 'success') {
    return (
      <div className="glass-panel p-6 sm:p-8" role="status">
        <p className="text-base font-semibold text-accent-soft">{mode.successTitle}</p>
        {/* The registration flow says what actually happened rather than one
            fixed sentence: whether it reached the account, the support team,
            or both. A claim has one destination and keeps its static copy. */}
        <p className="mt-2.5 text-sm leading-relaxed text-white/60">
          {outcome?.message ?? mode.successBody}
        </p>

        {/* A GENTLE prompt, and only for someone who is not signed in. It
            offers a reason ("see it, with its warranty end date") rather than
            demanding an account — the registration has already succeeded, and
            nothing here is contingent on them creating one. */}
        {outcome && !outcome.signedIn && (
          <div className="mt-5 rounded-2xl border border-border-subtle bg-white/[0.03] p-5">
            <p className="text-sm font-semibold text-white">Want to see this in one place?</p>
            <p className="mt-1.5 text-sm leading-relaxed text-white/55">
              Sign in with the same email address and this unit appears under My products &amp;
              warranty, with the date its cover ends. You do not need an account for the warranty
              itself — it runs from the invoice date either way.
            </p>
            <a href={ROUTES.signIn} className="btn-secondary mt-4 inline-flex">
              Sign in
            </a>
          </div>
        )}

        {/* Half-landed. The registration is safe, so this is informational
            rather than an error — but staying silent would leave someone
            wondering why the unit is missing from their account. */}
        {outcome && outcome.signedIn && !outcome.savedToAccount && (
          <p className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-xs leading-relaxed text-amber-200/80">
            We could not add this unit to your account just now, though our support team has the
            registration. Try registering it again later and it will appear under My products
            &amp; warranty.
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          {outcome?.savedToAccount && (
            <a href={ROUTES.accountProducts} className="btn-primary inline-flex">
              See it in your account
            </a>
          )}
          <a href={ROUTES.support} className="btn-secondary inline-flex">
            Back to support
          </a>
        </div>
      </div>
    );
  }

  const fieldErrors = Object.keys(LABELS).filter((key) => errors[key]);
  const showSummary = fieldErrors.length > 0 || sendFailed;

  /**
   * The number the fallback sends people to, read from site-config rather
   * than typed here — so it cannot drift from the one every other surface
   * publishes, and so withdrawing it withdraws it from here too.
   * `primarySupportPhone()` already drops a [TBD] or masked row, which is
   * why `telHref` below cannot come back null. When there is no number at
   * all the message falls back to the support inbox: a dead end with no
   * channel in it would be worse than the "try again" it replaced.
   */
  const carePhone = primarySupportPhone();

  /** The props every control shares. Spread FIRST, so a caller can extend. */
  const inputProps = (name, extraClass = '') => ({
    id: id(name),
    value: fields[name],
    onChange: update(name),
    disabled: busy,
    'aria-required': !OPTIONAL_FIELDS.has(name),
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? errorId(name) : undefined,
    className: `${FIELD_CLASS} ${extraClass} ${errors[name] ? INVALID_CLASS : ''}`,
  });

  /** The props <Field> needs for one named field. */
  const fieldProps = (name, hint) => ({
    label: LABELS[name],
    htmlFor: id(name),
    error: errors[name],
    errorId: errorId(name),
    optional: OPTIONAL_FIELDS.has(name),
    hint,
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="glass-panel p-6 sm:p-8">
      {/* Web3Forms' honeypot: a real checkbox, hidden from sight, from the
          accessibility tree and from the tab order. `hidden` alone is not
          enough — some bots skip non-rendered fields — so it is positioned
          out of view instead. */}
      <input
        ref={botcheckRef}
        type="checkbox"
        name="botcheck"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="pointer-events-none absolute left-[-9999px] h-0 w-0 opacity-0"
      />

      {/* `tabIndex={-1}` makes this focusable by script without adding a tab
          stop. `role="alert"` so it is announced when it appears, which is the
          same moment focus arrives. */}
      {showSummary && (
        <div
          ref={summaryRef}
          role="alert"
          tabIndex={-1}
          className="mb-6 rounded-2xl border border-red-400/30 bg-red-400/10 p-4 outline-none focus-visible:ring-2 focus-visible:ring-red-400/60"
        >
          {/* Two different kinds of bad news, and only one of them is
              something the customer can act on in the form. */}
          {sendFailed ? (
            <p className="text-sm font-semibold text-red-300">
              {carePhone ? (
                <>
                  We couldn&apos;t save this right now. Please call or WhatsApp us on{' '}
                  <a href={telHref(carePhone.number)} className="underline underline-offset-2">
                    {carePhone.number}
                  </a>{' '}
                  and we&apos;ll register it for you.
                </>
              ) : (
                <>
                  We couldn&apos;t save this right now. Please email us at{' '}
                  <a
                    href={`mailto:${SUPPORT.email}`}
                    className="underline underline-offset-2"
                  >
                    {SUPPORT.email}
                  </a>{' '}
                  and we&apos;ll register it for you.
                </>
              )}
            </p>
          ) : (
            <p className="text-sm font-semibold text-red-300">
              There is a problem with this form.
            </p>
          )}
          {/* Nothing the visitor typed is cleared by any of this — the form
              below still holds it, so a phone call can read it back or a
              retry costs one click. */}
          {fieldErrors.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-red-200/80">
              {fieldErrors.map((key) => (
                <li key={key}>
                  <a href={`#${id(key)}`} className="underline underline-offset-2">
                    {LABELS[key]}: {errors[key]}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field {...fieldProps('name')}>
          <input type="text" autoComplete="name" {...inputProps('name')} />
        </Field>

        <Field {...fieldProps('email')}>
          <input type="email" autoComplete="email" {...inputProps('email')} />
        </Field>

        <Field {...fieldProps('phone', '10 digits, Indian mobile.')}>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="98765 43210"
            {...inputProps('phone')}
          />
        </Field>

        <Field {...fieldProps('marketplace')}>
          {/* Keep purchase sources controlled so support requests use consistent values. */}
          <select {...inputProps('marketplace')}>
            <option value="" className="bg-black text-white">
              Select…
            </option>
            {SUPPORT_PURCHASE_SOURCES.map((source) => (
              <option key={source} value={source} className="bg-black text-white">
                {source}
              </option>
            ))}
          </select>
        </Field>

        <Field {...fieldProps('invoiceNo', INVOICE_NO_HINT)}>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            maxLength={INVOICE_NO_MAX}
            placeholder={INVOICE_NO_PLACEHOLDER}
            {...inputProps('invoiceNo')}
          />
        </Field>

        <Field {...fieldProps('purchaseDate')}>
          <input type="date" max={todayIso()} {...inputProps('purchaseDate')} />
        </Field>

        <div className="sm:col-span-2">
          <Field {...fieldProps('serialNumber', SERIAL_HINT)}>
            <input
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              /* Room for the grouping people type ("IRZ-T6X-A001-D"); the
                 dashes and spaces are stripped as they go in. */
              maxLength={SERIAL_LENGTH + 4}
              placeholder={WARRANTY_SERIAL_EXAMPLE}
              {...inputProps('serialNumber', 'font-mono uppercase tracking-[0.18em]')}
              onChange={updateSerial}
            />
          </Field>
        </div>

        {isClaim && (
          <div className="sm:col-span-2">
            <Field
              {...fieldProps(
                'issue',
                'What happens, when it started, and anything you have already tried.'
              )}
            >
              <textarea rows={5} {...inputProps('issue', 'resize-none')} />
            </Field>
          </div>
        )}
      </div>

      <Magnetic
        as="button"
        type="submit"
        disabled={busy}
        className="btn-primary mt-7 w-full disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        strength={0.1}
      >
        {busy ? mode.busyLabel : mode.submitLabel}
      </Magnetic>

      {/* `/50`, not `/35`: this paragraph and the link inside it are 12px,
          and `/35` measured 3.12:1 against the form's #0b0b0b — under the
          4.5:1 WCAG AA asks of body text, and flagged by axe-core on both
          warranty pages. The link's hover stays `/60`. */}
      <p className="mt-5 text-xs leading-relaxed text-white/50">
        We use these details only to handle your warranty. They are not used for advertising and
        are never sent to any advertising platform.{' '}
        <a
          href={ROUTES.privacy}
          className="underline underline-offset-2 transition-colors hover:text-white/60"
        >
          Privacy Policy
        </a>
        .
      </p>
    </form>
  );
}
