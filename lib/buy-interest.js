import { normalizePhone } from './web3forms';

/**
 * THE BUY-INTEREST FIELD RULES — the one copy, read by the form AND the route.
 *
 * ===========================================================================
 * WHY THIS IS A MODULE AND NOT TWO VALIDATORS
 * ===========================================================================
 * `app/api/buy-interest/route.js` is a PUBLIC endpoint. The form's checks are
 * a courtesy to the customer — they say what is wrong while they are still
 * looking at the field — and the route's checks are the actual rule, because
 * anyone can POST to it without ever loading the form. Two hand-written
 * copies of "a pincode is six digits" is how the browser and the server end
 * up disagreeing about what a pincode is, and the symptom is a customer who
 * gets past the form and then sees a failure they cannot act on.
 *
 * So every rule below is exported and both sides import it. This is the same
 * arrangement `lib/warranty.js` has with the two warranty routes, and for the
 * same reason.
 *
 * ===========================================================================
 * WHAT THIS DELIBERATELY DOES NOT DO
 * ===========================================================================
 * NO PAYMENT, NO CARD FIELDS, NO AMOUNT THE CUSTOMER CAN SET. A buy-interest
 * record is a request to be called back, and the price it quotes is read from
 * resolveDirectOffer() on the server rather than accepted from the body — a
 * client-supplied price on a lead row is a number support would have to
 * second-guess on every call.
 *
 * NO IP ADDRESS. Not stored, not forwarded, not hashed into the row. The
 * route's rate limiter hashes one in memory and never writes it down; see the
 * note there. An IP is personal data under the DPDP Act and nothing about
 * calling a customer back needs it.
 */

/* ------------------------------------------------------------------ *
 * THE STEPS
 * ------------------------------------------------------------------ */

/**
 * How far the customer got. ONE VOCABULARY, shared by the form, the route and
 * the Sheet's "Reached" column.
 *
 * The values are the wire format and must not be reworded casually: Code.gs
 * maps them to the human labels ("Started" / "Address" / "Requested order")
 * and keys its email-alert rules off them, so a rename here is a rename in
 * three places or a lead that silently stops alerting anyone.
 *
 * THE ORDER MATTERS. `STEP_ORDER` is what stops a late-arriving earlier step
 * from overwriting a later one: step 1 and step 2 are separate requests, and
 * on a slow connection the "started" write can land after the "address"
 * write. Code.gs compares the incoming rank against the stored one and keeps
 * the furthest, so the Sheet records how far someone actually got rather than
 * which packet arrived last.
 */
export const BUY_INTEREST_STEPS = {
  started: 'started',
  address: 'address',
  requested: 'requested',
};

/** Furthest-wins ranking. Index is the rank; see the note above. */
export const STEP_ORDER = [
  BUY_INTEREST_STEPS.started,
  BUY_INTEREST_STEPS.address,
  BUY_INTEREST_STEPS.requested,
];

export function isValidStep(value) {
  return STEP_ORDER.includes(value);
}

/* ------------------------------------------------------------------ *
 * FIELD CAPS
 * ------------------------------------------------------------------ */

/**
 * Length ceilings, applied before anything is forwarded.
 *
 * Not because a Sheet cell has a length problem — it does not — but because
 * an unbounded field is an unbounded thing to put in an email alert and read
 * down a column. Each cap is what a real value needs and no more. An Indian
 * street address genuinely runs long, which is why `address` is the generous
 * one.
 */
export const BUY_INTEREST_LIMITS = {
  name: 60,
  email: 160,
  address: 240,
  city: 60,
  state: 60,
};

/* ------------------------------------------------------------------ *
 * NAME
 * ------------------------------------------------------------------ */

/**
 * A name we can read out to the person who calls.
 *
 * TWO CHARACTERS IS THE FLOOR, NOT ONE. A single character is almost always a
 * mis-tap on the way to typing a real name, and the row it produces costs
 * someone a phone call to find out. It is deliberately not a pattern match:
 * Indian names carry dots, hyphens, apostrophes and spaces in combinations no
 * regex gets right, and refusing a real name is a worse failure than storing
 * an odd one.
 *
 * Returns the trimmed value, or null.
 */
export function parseName(raw) {
  const value = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (value.length < 2 || value.length > BUY_INTEREST_LIMITS.name) return null;
  return value;
}

/** What the form says when the name is missing. One sentence, actionable. */
export const NAME_ERROR = 'Enter your full name.';

/* ------------------------------------------------------------------ *
 * MOBILE
 * ------------------------------------------------------------------ */

/**
 * THE MOBILE NUMBER, through `normalizePhone` from lib/web3forms.
 *
 * NOT A SECOND IMPLEMENTATION. That function already encodes exactly the rule
 * asked for — ten digits beginning 6-9, normalised to `+91…` — and it already
 * forgives the three things people actually paste: a `+91` prefix, a trunk
 * zero, and spaces. The launch-notify form, both warranty forms and this one
 * now agree on what an Indian mobile number is because there is one function
 * that decides.
 *
 * Returns `+91XXXXXXXXXX`, or null.
 */
export function parseMobile(raw) {
  return normalizePhone(raw);
}

export const MOBILE_ERROR = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.';

/**
 * `+919150094099` -> `+91 91509 94099`, for reading back on screen.
 *
 * The success screen shows the number we are about to call, and an
 * unseparated run of ten digits is the hardest possible form to check at a
 * glance — which is the one thing the customer is being asked to do there.
 */
export function formatMobile(e164) {
  const digits = String(e164 || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return String(e164 || '');
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/**
 * `+919150094099` -> `+91 ***** 94099`.
 *
 * WHAT THE SUCCESS SCREEN SHOWS, and the masking is the point. The screen's
 * job is to let someone confirm we have the right number — the last five
 * digits do that — on a page that may be open on a shared or shoulder-surfed
 * phone. Showing all ten buys nothing extra and puts a full mobile number on
 * screen after the customer has stopped paying attention to it.
 */
export function maskMobile(e164) {
  const digits = String(e164 || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return '';
  return `+91 ***** ${digits.slice(5)}`;
}

/** The first word of a name, for "Thanks Priya —". Never more than one. */
export function firstName(name) {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  return first;
}

/* ------------------------------------------------------------------ *
 * EMAIL — OPTIONAL, AND THAT IS LOAD-BEARING
 * ------------------------------------------------------------------ */

/**
 * The email, or '' — and `ok: false` ONLY for something non-empty that is not
 * an address.
 *
 * EMPTY IS VALID. The field is optional and must never block a request: we
 * are going to telephone this person, so an address adds convenience and
 * nothing more. A required email on a form whose entire promise is "we will
 * call you" is a field that costs orders.
 *
 * The pattern is the same shape `lib/web3forms.js` uses. It is deliberately
 * loose — an address is confirmed by sending to it, never by a regex, and a
 * strict pattern's only reliable achievement is refusing valid addresses.
 */
export function parseEmail(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return { ok: true, value: '' };
  if (value.length > BUY_INTEREST_LIMITS.email) return { ok: false, value: '' };
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ? { ok: true, value }
    : { ok: false, value: '' };
}

export const EMAIL_ERROR = 'That email address doesn’t look right — or leave it blank.';

/* ------------------------------------------------------------------ *
 * ADDRESS, CITY, PINCODE, STATE
 * ------------------------------------------------------------------ */

/** The street address. One free-text block, because that is how people write one. */
export function parseAddress(raw) {
  const value = typeof raw === 'string' ? raw.trim().replace(/[ \t]+/g, ' ') : '';
  if (value.length < 6 || value.length > BUY_INTEREST_LIMITS.address) return null;
  return value;
}

export const ADDRESS_ERROR = 'Enter the address we should deliver to.';

export function parseCity(raw) {
  const value = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (value.length < 2 || value.length > BUY_INTEREST_LIMITS.city) return null;
  return value;
}

export const CITY_ERROR = 'Enter your city or town.';

/**
 * AN INDIAN PINCODE: six digits, and the first one is never 0.
 *
 * No postal code in India begins with 0 — the first digit is the postal
 * region, 1 through 8 — so `0` is always a typo, and catching it here saves a
 * courier rejection later. Spaces are stripped because "641 004" is how it is
 * printed on half the letterheads in the country.
 */
export function parsePincode(raw) {
  const value = String(raw ?? '').replace(/[\s-]/g, '');
  return /^[1-9]\d{5}$/.test(value) ? value : null;
}

export const PINCODE_ERROR = 'Enter a 6-digit pincode.';

/**
 * THE STATES AND UNION TERRITORIES, as the dropdown offers them and as the
 * route revalidates them.
 *
 * A CLOSED LIST, not free text, and it is the one address field that is. The
 * state decides the courier serviceability lookup and the GST place of
 * supply, and "TN" / "Tamilnadu" / "Tamil Nadu " are three spellings of one
 * answer that a human then has to reconcile. 36 entries is a long select and
 * a short reconciliation problem; free text is the reverse.
 *
 * Alphabetical, states then union territories, matching the Government of
 * India's own ordering so the list is checkable against a source.
 */
export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

export function parseState(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return INDIAN_STATES.includes(value) ? value : null;
}

export const STATE_ERROR = 'Choose your state.';

/* ------------------------------------------------------------------ *
 * THE LEAD ID
 * ------------------------------------------------------------------ */

/**
 * A v4 UUID, as `crypto.randomUUID()` produces.
 *
 * ONE ID ACROSS ALL THREE STEPS IS WHAT MAKES THIS ONE ROW. The flow posts
 * three times — after step 1, after step 2, and on the final request — and
 * Code.gs upserts on this id. Without it the Sheet would hold three
 * partially-filled rows per customer and nobody could tell they were the same
 * person.
 *
 * MINTED IN THE BROWSER AND TRUSTED BY THE SERVER, exactly as
 * `registrationId` is on the warranty route, and safe for the same reason:
 * the id is not a capability. It grants nothing, reads nothing back, and
 * authorises nothing. The worst a forged one can do is overwrite the forger's
 * own lead row.
 */
export function isValidLeadId(value) {
  return (
    typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}
