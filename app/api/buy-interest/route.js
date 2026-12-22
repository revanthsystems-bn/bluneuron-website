import { NextResponse } from 'next/server';
import { readJsonBody } from '@/lib/request-body';
import {
  BUY_INTEREST_STEPS,
  isValidLeadId,
  isValidStep,
  parseAddress,
  parseCity,
  parseEmail,
  parseMobile,
  parseName,
  parsePincode,
  parseState,
} from '@/lib/buy-interest';
import { primarySupportPhone, resolveDirectOffer } from '@/lib/site-config';
import { BRAND } from '@/lib/iriz';

/**
 * /api/buy-interest — the direct-order request, forwarded to the Sheet.
 *
 * ===========================================================================
 * RUNTIME: the default, NOT 'nodejs'. Same reason as the warranty routes.
 * ===========================================================================
 * The live site runs on Cloudflare Workers through OpenNext, where pinning
 * the Node runtime asks for a container that does not exist. Everything here
 * is Web-standard — `Request`, `crypto.randomUUID`, `Intl.DateTimeFormat`,
 * `fetch` — so the same file runs on Workers, on Vercel and on the GoDaddy
 * Node host. See the runtime note at the top of
 * app/api/warranty-registration/route.js.
 *
 * ===========================================================================
 * THE FIVE DEFENCES, AND WHICH EXISTING ROUTE EACH ONE COMES FROM
 * ===========================================================================
 * This endpoint is public, unauthenticated, and writes a row somebody then
 * telephones. That makes it worth more to a spammer than either warranty form,
 * so it carries the union of what those two and the Club have:
 *
 *   BODY CAP          `readJsonBody`, counted off the stream rather than read
 *                     off `content-length` — see lib/request-body.js for why
 *                     that distinction is the difference between a cap and a
 *                     suggestion. 8 KB; the largest honest body is under 1 KB.
 *
 *   HONEYPOT          `botcheck`, exactly as both warranty routes do. A field
 *                     no human sees and no human fills in.
 *
 *   SAME-ORIGIN       Ported from `isSameOrigin` in lib/club-server.js,
 *                     INCLUDING the reason it reads the `Host` header rather
 *                     than parsing `request.url`: on `next start`, Next
 *                     normalises `request.url` to `localhost` while `Host`
 *                     still says `127.0.0.1`, so comparing against the parsed
 *                     URL rejects every POST on any host reached by an
 *                     address other than the literal word "localhost" — and
 *                     passes in production, which is the worst shape a bug
 *                     can have.
 *
 *   RATE LIMIT        In-memory, per salted IP hash. Read the block above
 *                     `rateLimited` before trusting it: it is best-effort by
 *                     construction and the honest description of what it buys
 *                     is there.
 *
 *   VALIDATION        Every field re-parsed through lib/buy-interest.js — the
 *                     SAME functions the form uses, so the browser and the
 *                     server cannot disagree about what a pincode is. The
 *                     form's checks are a courtesy; these are the rule.
 *
 * ===========================================================================
 * WHAT IS NOT HERE
 * ===========================================================================
 * NO SUPABASE. Deliberately, and it is worth saying because the project has a
 * Supabase client sitting right there. The accounts tables are behind
 * ACCOUNTS_ENABLED and the club tables were never created in the project, so
 * a lead written there would land in a database nobody on the sales side can
 * read, in a schema that does not exist yet. The Sheet is where the team
 * already works a list.
 *
 * NO PAYMENT. No amount is read from the body, no gateway is called, no card
 * field exists anywhere in the flow. `directPriceInr` below is read from
 * config on the SERVER — a client-supplied price on a lead row is a number
 * support would have to second-guess on every call.
 *
 * NO IP ADDRESS IS STORED OR FORWARDED. The rate limiter hashes one in
 * memory; nothing writes it down and it is not in the body sent to the Sheet.
 */

const MAX_REQUEST_BYTES = 8 * 1024;

function errorResponse(message, status, extra = {}) {
  return NextResponse.json({ success: false, error: message, ...extra }, { status });
}

/* ------------------------------------------------------------------ *
 * SAME ORIGIN
 * ------------------------------------------------------------------ */

/** The host of a URL string, or null if it will not parse. */
function safeHost(value) {
  try {
    return new URL(value).host || null;
  } catch {
    return null;
  }
}

/**
 * Was this POST made by a page served from this same host?
 *
 * A request with NO `Origin` is refused. Every browser sends one on a POST,
 * so its absence means the caller is not a browser — which is exactly the
 * caller this check is for.
 *
 * `Origin` is compared against the request's OWN host rather than against
 * SITE_URL, because one build serves www.bluneuron.com, every *.workers.dev
 * preview version and localhost; pinning the production origin would make
 * every preview impossible to test. A non-browser caller can set both headers
 * to whatever it likes — and so nothing is lost, because it could equally set
 * them to match any other comparison. What this stops is a cross-site page
 * POSTing on a real visitor's behalf.
 */
function isSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;

  const host = request.headers.get('host') || safeHost(request.url);
  if (!host) return false;

  return safeHost(origin) === host;
}

/* ------------------------------------------------------------------ *
 * RATE LIMIT
 * ------------------------------------------------------------------ */

/**
 * ===========================================================================
 * BEST-EFFORT, AND HERE IS EXACTLY WHAT THAT MEANS.
 * ===========================================================================
 * This is an in-memory sliding window held in a module-scope Map. On
 * Cloudflare Workers that memory belongs to ONE ISOLATE: a determined caller
 * spread across enough colos, or arriving after an isolate recycles, gets a
 * fresh allowance. It is therefore NOT a guarantee and must not be described
 * as one.
 *
 * WHAT IT ACTUALLY BUYS, which is still worth having: it stops the ordinary
 * cases — a stuck retry loop, a double-tapped button, a script someone points
 * at the endpoint from one machine — from filling the Sheet with hundreds of
 * rows the team would have to delete by hand. Those are the failures this
 * endpoint will actually see.
 *
 * WHY NOT THE CLUB'S APPROACH. lib/club-server.js rate-limits in Postgres,
 * which is durable and shared across isolates. That table is in Supabase, and
 * this route is explicitly not to use Supabase — and adding a Cloudflare
 * rate-limiting binding would make the route Cloudflare-only, which this
 * repository does not allow (see the "must keep working on all three" rule in
 * CLAUDE.md). A shared, durable limiter here needs a decision about where it
 * lives; until then this is honest about being a speed bump.
 *
 * THE WINDOW IS GENEROUS ON PURPOSE. One customer legitimately sends three
 * requests in a couple of minutes — one per step — and may redo a step after
 * a correction. Eight in ten minutes accommodates a careful customer who
 * walks back through the flow twice; it does not accommodate a loop.
 */
const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const attempts = new Map();

/**
 * A stable, NON-REVERSIBLE key for the window — never the address itself.
 *
 * Salted with GOOGLE_APPS_SCRIPT_TOKEN, which is already a server-only secret
 * on this deployment. The salt matters: an unsalted hash of an IPv4 address is
 * reversible by brute force in seconds, because there are only four billion of
 * them. This value exists in memory for at most the window length and is never
 * written, logged or forwarded.
 *
 * FNV-1a rather than SHA-256 because `crypto.subtle` is async and this runs on
 * the hot path of every request. The output is not a security token — it is a
 * bucket key for a Map in this process — so collision resistance matters only
 * enough to keep two unrelated callers out of one bucket.
 */
function rateKey(request) {
  const ip =
    request.headers.get('cf-connecting-ip')
    || request.headers.get('x-real-ip')
    || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown';

  const salted = `${process.env.GOOGLE_APPS_SCRIPT_TOKEN || 'unsalted'}:${ip}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < salted.length; i += 1) {
    hash ^= salted.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

function rateLimited(request) {
  const key = rateKey(request);
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  // Sweep the whole Map, not just this key. Without it the Map is an
  // unbounded memory leak keyed on every caller the isolate has ever seen.
  for (const [k, times] of attempts) {
    const kept = times.filter((t) => t > cutoff);
    if (kept.length) attempts.set(k, kept);
    else attempts.delete(k);
  }

  const recent = attempts.get(key) || [];
  if (recent.length >= RATE_LIMIT_MAX) return true;

  recent.push(now);
  attempts.set(key, recent);
  return false;
}

/* ------------------------------------------------------------------ *
 * THE APPS SCRIPT
 * ------------------------------------------------------------------ */

/**
 * The Apps Script /exec URL, allow-listed by shape.
 *
 * Identical to the check both warranty routes make, and the reason is the
 * same: this value comes from an environment variable, and a route that
 * POSTs a customer's name, number and address to whatever URL it is handed is
 * one mis-set secret away from forwarding them to someone else.
 */
function getAppsScriptUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:'
      || url.hostname !== 'script.google.com'
      || !/^\/macros\/s\/[^/]+\/exec\/?$/.test(url.pathname)
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

/** `2026-12-15 18:42:10`, Asia/Kolkata. */
function nowInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const get = (type) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

/** A capped, trimmed string for the attribution columns. */
function capped(value, max = 80) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return errorResponse('Submission blocked.', 403);
  }

  const read = await readJsonBody(request, MAX_REQUEST_BYTES);
  if (!read.ok) {
    return read.status === 413
      ? errorResponse('That request is too large.', 413)
      : errorResponse('Invalid request data.', 400);
  }
  const body = read.value;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return errorResponse('Invalid request data.', 400);
  }
  if (body.botcheck) {
    return errorResponse('Submission blocked.', 400);
  }

  if (rateLimited(request)) {
    return errorResponse('Too many requests. Please try again in a few minutes.', 429);
  }

  /*
   * THE STEP DECIDES WHICH FIELDS ARE REQUIRED, and that is the whole shape
   * of this endpoint. It is called three times for one customer, and the
   * first call legitimately has no address — refusing it for that would mean
   * the only lead we ever capture is a completed one, which is precisely the
   * lead we did not need help capturing.
   */
  const step = body.step;
  if (!isValidStep(step)) {
    return errorResponse('Invalid request data.', 400);
  }

  const leadId = isValidLeadId(body.leadId) ? body.leadId : crypto.randomUUID();

  const name = parseName(body.name);
  const mobile = parseMobile(body.mobile);
  if (!name || !mobile) {
    return errorResponse('Please check your name and mobile number.', 400);
  }

  const email = parseEmail(body.email);
  if (!email.ok) {
    return errorResponse('Please check the email address.', 400);
  }

  // Address fields are required from step 2 on, and must be absent-or-valid
  // on step 1 — a step-1 body carrying a malformed address is not a customer.
  const needsAddress = step !== BUY_INTEREST_STEPS.started;
  const address = parseAddress(body.address);
  const city = parseCity(body.city);
  const pincode = parsePincode(body.pincode);
  const state = parseState(body.state);

  if (needsAddress && (!address || !city || !pincode || !state)) {
    return errorResponse('Please check the delivery address.', 400);
  }

  const carePhone = primarySupportPhone()?.number ?? null;

  const appsScriptUrl = getAppsScriptUrl(process.env.GOOGLE_APPS_SCRIPT_URL);
  const apiToken = process.env.GOOGLE_APPS_SCRIPT_TOKEN;
  if (!appsScriptUrl || !apiToken) {
    console.error(
      '[BluNeuron] Buy interest cannot be saved: configure GOOGLE_APPS_SCRIPT_URL and GOOGLE_APPS_SCRIPT_TOKEN on the server.'
    );
    return errorResponse('Could not save your request.', 503, { carePhone });
  }

  let response;
  try {
    response = await fetch(appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        apiToken,
        type: 'buy_interest',
        leadId,
        step,
        name,
        mobile,
        email: email.value,
        address: address ?? '',
        city: city ?? '',
        pincode: pincode ?? '',
        state: state ?? '',
        product: BRAND.fullName,
        // READ FROM CONFIG, NEVER FROM THE BODY. See the header note.
        //
        // RESOLVED PER REQUEST, not at build. This route runs on the Worker
        // when the customer presses the button, so its clock is live and
        // `resolveDirectOffer()` defaults to the real IST date — which means
        // the price written to the Sheet and quoted in the alert email is
        // the one that was on the page when they asked, across the end of
        // the offer, with no redeploy. Code.gs formats whatever arrives and
        // types no price of its own, so the two cannot disagree.
        directPriceInr: resolveDirectOffer().priceInr,
        pagePath: capped(body.pagePath, 120) || '/',
        utmSource: capped(body.utmSource),
        utmMedium: capped(body.utmMedium),
        utmCampaign: capped(body.utmCampaign),
        referrerDomain: capped(body.referrerDomain, 120),
        // ONE TIMESTAMP, SENT ONCE. Code.gs decides whether it lands in
        // "First seen" or "Last updated" depending on whether the row already
        // exists — the server cannot know that, and a client clock cannot be
        // trusted to order two steps of the same lead.
        at: nowInIndia(),
      }),
      cache: 'no-store',
    });
  } catch (error) {
    console.error('[BluNeuron] Apps Script buy-interest request failed:', error);
    return errorResponse('Could not save your request.', 502, { carePhone });
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    console.error('[BluNeuron] Apps Script returned a non-JSON response:', error);
    return errorResponse('Could not save your request.', 502, { carePhone });
  }

  if (!response.ok || result?.saved !== true) {
    console.error(
      '[BluNeuron] Apps Script could not save the buy interest:',
      typeof result?.error === 'string' ? result.error : `HTTP ${response.status}`
    );
    return errorResponse('Could not save your request.', 502, { carePhone });
  }

  return NextResponse.json({ success: true, leadId });
}
