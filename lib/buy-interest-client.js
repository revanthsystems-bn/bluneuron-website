'use client';

import { BUY_INTEREST_STEPS } from './buy-interest';

/**
 * THE BROWSER HALF of a buy-interest request: the lead id, the attribution,
 * and the one function that posts a step.
 *
 * Kept apart from lib/buy-interest.js because that module is imported by the
 * API route, which runs on the Cloudflare Workers runtime where there is no
 * `window` and no `sessionStorage`. Everything in here touches one or the
 * other.
 */

/** Where the lead id lives for the length of the visit. */
const LEAD_KEY = 'bn.buyInterest.leadId';

/**
 * sessionStorage, NOT localStorage, and that is a deliberate retention
 * choice rather than a convenience.
 *
 * A lead id is scoped to one shopping session. Keeping it in localStorage
 * would mean a visitor who requested a call in November and came back in
 * March would silently overwrite their own old row with a new enquiry —
 * losing the first one, and losing it from the only record of it. A new
 * visit should be a new lead; sessionStorage is exactly that boundary, and
 * it also means closing the tab leaves nothing behind on a shared phone.
 *
 * WRAPPED IN try/catch BECAUSE IT THROWS. Not "returns null" — Safari in
 * private mode and any browser set to block site data throw on ACCESS, and an
 * unguarded read here would take the whole request flow down rather than
 * degrade it. A failed read means the id is held in memory for this page
 * instead, which still gets all three steps onto one row for as long as the
 * flow is open; only a reload loses the thread, and a reload mid-flow is not
 * the common case.
 */
let memoryLeadId = null;

function readStoredLeadId() {
  try {
    return window.sessionStorage.getItem(LEAD_KEY);
  } catch {
    return null;
  }
}

function writeStoredLeadId(id) {
  try {
    window.sessionStorage.setItem(LEAD_KEY, id);
  } catch {
    // Storage is unavailable. `memoryLeadId` is the fallback and is already set.
  }
}

/**
 * The lead id for this session, creating one on first call.
 *
 * `crypto.randomUUID()` is a global in every browser this site supports and
 * in the Workers runtime, which is why neither side needs a uuid dependency.
 * The `Math.random` branch is not a security fallback — the id is not a
 * secret (see isValidLeadId in lib/buy-interest.js) — it exists only so a
 * non-secure-context preview (plain http on a LAN IP, where `crypto` is
 * partially unavailable) can still exercise the flow.
 */
export function getLeadId() {
  if (memoryLeadId) return memoryLeadId;

  const stored = readStoredLeadId();
  if (stored) {
    memoryLeadId = stored;
    return stored;
  }

  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
        });

  memoryLeadId = id;
  writeStoredLeadId(id);
  return id;
}

/**
 * Forget the lead id, so the next request starts a new row.
 *
 * Called once the order has actually been requested. Without it, a customer
 * who requests a unit and then opens the flow again — to ask about a second
 * one, or because they are not sure the first went through — would overwrite
 * the row our team is already calling them about.
 */
export function resetLeadId() {
  memoryLeadId = null;
  try {
    window.sessionStorage.removeItem(LEAD_KEY);
  } catch {
    // Nothing to clear; the in-memory id is already gone.
  }
}

/* ------------------------------------------------------------------ *
 * ATTRIBUTION
 * ------------------------------------------------------------------ */

/**
 * Where this visitor came from — UTM tags, else the referring domain.
 *
 * THE REFERRER IS REDUCED TO ITS HOSTNAME, never the full URL, and that is
 * the privacy line: "google.com" answers the only question the sales team
 * asks of this column, while the full referrer can carry a search query
 * someone typed, which is not ours to keep.
 *
 * A SAME-SITE REFERRER IS DROPPED. `document.referrer` on an internal
 * navigation is www.bluneuron.com, and recording that as the source would
 * tell the team every lead came from the site they are already on. Dropped to
 * '' here, and Code.gs falls back to "Direct".
 *
 * UTM VALUES ARE READ ONCE AND CAPPED. They arrive from a URL anyone can
 * write, so they are treated as hostile input: trimmed, cut to 80 characters,
 * and never interpolated anywhere but a Sheet cell that Code.gs escapes.
 */
function capped(value) {
  return String(value || '').trim().slice(0, 80);
}

export function readAttribution() {
  if (typeof window === 'undefined') {
    return { utmSource: '', utmMedium: '', utmCampaign: '', referrerDomain: '', pagePath: '' };
  }

  const params = new URLSearchParams(window.location.search);

  let referrerDomain = '';
  try {
    if (document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, '');
      // Same-site referrers tell the team nothing. See the note above.
      if (host && host !== window.location.hostname.replace(/^www\./, '')) {
        referrerDomain = host;
      }
    }
  } catch {
    referrerDomain = '';
  }

  return {
    utmSource: capped(params.get('utm_source')),
    utmMedium: capped(params.get('utm_medium')),
    utmCampaign: capped(params.get('utm_campaign')),
    referrerDomain,
    // The path only — never the query string, which is where a UTM-tagged ad
    // click also parks anything else the ad platform felt like appending.
    pagePath: window.location.pathname || '/',
  };
}

/* ------------------------------------------------------------------ *
 * POSTING A STEP
 * ------------------------------------------------------------------ */

/**
 * Send one step to /api/buy-interest.
 *
 * NEVER THROWS, and never rejects. Every caller in the flow treats a failed
 * send as "carry on" — steps 1 and 2 advance regardless, because a customer
 * who has typed their name should not be stopped by our Sheet being
 * unreachable, and step 3 shows success with the care number appended (see
 * the route and RequestSheet). So the contract here is a resolved
 * `{ ok, carePhone }` in every case and a `console.error` for the cause.
 *
 * `keepalive` matters on the final step: the success screen can be followed
 * immediately by the customer closing the tab, and without it the browser is
 * free to abandon an in-flight fetch on unload. It is capped at 64 KB by the
 * spec, which this body is nowhere near.
 */
export async function postBuyInterest(payload) {
  try {
    const response = await fetch('/api/buy-interest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: payload.step === BUY_INTEREST_STEPS.requested,
    });

    let result = null;
    try {
      result = await response.json();
    } catch {
      result = null;
    }

    if (!response.ok || result?.success !== true) {
      console.error(
        '[BluNeuron] buy-interest step was not saved:',
        typeof result?.error === 'string' ? result.error : `HTTP ${response.status}`
      );
      return { ok: false, carePhone: result?.carePhone ?? null };
    }

    return { ok: true, carePhone: null };
  } catch (error) {
    console.error('[BluNeuron] buy-interest request failed:', error);
    return { ok: false, carePhone: null };
  }
}
