/**
 * ===========================================================================
 * THE CHRISTMAS & NEW YEAR OFFER, BEFORE AND AFTER IT ENDS.
 * ===========================================================================
 * The offer has an end date, and every route on this site is prerendered and
 * served from the edge with no revalidation. So the property that actually
 * matters is not "the card renders ₹14,999 today" — it is:
 *
 *   THE SAME DEPLOYED BYTES MUST RENDER THE OFFER BEFORE THE 31st AND NOT
 *   RENDER IT AFTER, WITH NO REBUILD IN BETWEEN.
 *
 * Nothing about that can be checked by looking at the markup on one day, so
 * this suite fakes the clock rather than waiting for one. Part C is the one
 * that earns its keep: it loads ONE prerendered page and drives it twice in
 * a real browser, with the browser's clock set either side of midnight on
 * the 31st, and asserts the card changes. If that passes, the offer expires
 * on its own on a page cached weeks earlier.
 *
 *   node scripts/test-offer.mjs                        A and B (source only)
 *   node scripts/test-offer.mjs --rendered <base-url>  all three
 *
 * NEEDS NODE 22, like every other script here that imports lib/site-config.js
 * — see "Building locally on this machine" in CLAUDE.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DIRECT_OFFER,
  DIRECT_PRICE_AFTER_OFFER_INR,
  MARKETPLACE_PRICE_INR,
  formatInr,
  formatOfferDate,
  isOfferActive,
  istToday,
  resolveDirectOffer,
} from '../lib/site-config.js';
import { heroActions, heroAlsoActions } from '../lib/hero-actions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let checks = 0;
const failures = [];
function check(label, pass, detail = '') {
  checks += 1;
  if (pass) {
    console.log(`   ✓ ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
    console.log(`   ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

const OFFER = formatInr(DIRECT_OFFER.priceInr);
const AFTER = formatInr(DIRECT_PRICE_AFTER_OFFER_INR);
const MARKET = formatInr(MARKETPLACE_PRICE_INR);

/** The day after `endsOn`, derived rather than typed, so the date can move. */
function dayAfter(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}
const ENDS = DIRECT_OFFER.endsOn;
const AFTER_DAY = dayAfter(ENDS);

/* ====================================================================== *
 * PART A: the resolver, on both sides of the end date
 * ====================================================================== */
console.log('\nA. resolveDirectOffer() across the end date');

check(
  'the offer price is below the marketplace price',
  DIRECT_OFFER.priceInr < MARKETPLACE_PRICE_INR,
  `${DIRECT_OFFER.priceInr} is not below ${MARKETPLACE_PRICE_INR}`
);
check(
  'endsOn is an ISO calendar date',
  /^\d{4}-\d{2}-\d{2}$/.test(ENDS),
  `endsOn is ${JSON.stringify(ENDS)}`
);
check('the offer has a label', Boolean(DIRECT_OFFER.label));

/* The day before, the last day, and the day after. The middle one is the
   one that regresses: an exclusive comparison ends the offer a day early,
   and nobody notices until the 31st. */
for (const day of ['2026-12-22', ENDS]) {
  const o = resolveDirectOffer(day);
  check(`${day} — offer is active`, o.active === true);
  check(`${day} — price is ${OFFER}`, o.price === OFFER, o.price);
  check(
    `${day} — saving is computed, not typed`,
    o.savingInr === MARKETPLACE_PRICE_INR - DIRECT_OFFER.priceInr && o.hasSaving,
    `savingInr ${o.savingInr}`
  );
  check(`${day} — the offer is named`, o.offerLabel === DIRECT_OFFER.label, o.offerLabel);
  check(
    `${day} — "valid till" names the end date`,
    o.validTill === `Offer valid till ${formatOfferDate(ENDS)}`,
    o.validTill
  );
  check(`${day} — the CTA carries the offer price`, o.cta === `Request at ${OFFER}`, o.cta);
}

for (const day of [AFTER_DAY, '2027-03-01']) {
  const o = resolveDirectOffer(day);
  check(`${day} — offer is over`, o.active === false);
  check(`${day} — price is ${AFTER}`, o.price === AFTER, o.price);
  check(`${day} — the offer label is gone`, o.offerLabel === '', o.offerLabel);
  check(`${day} — the "valid till" line is gone`, o.validTill === '', o.validTill);
  check(`${day} — the CTA carries the after price`, o.cta === `Request at ${AFTER}`, o.cta);
  check(
    `${day} — no saving is claimed when there is none`,
    DIRECT_PRICE_AFTER_OFFER_INR >= MARKETPLACE_PRICE_INR
      ? o.hasSaving === false && o.savingNote === ''
      : o.hasSaving === true,
    `hasSaving ${o.hasSaving}, savingNote ${JSON.stringify(o.savingNote)}`
  );
  check(
    `${day} — the panel stops calling the price direct-only`,
    DIRECT_PRICE_AFTER_OFFER_INR >= MARKETPLACE_PRICE_INR
      ? !/direct-only/i.test(o.eyebrow)
      : true,
    o.eyebrow
  );
}

check('savingInr never goes negative', resolveDirectOffer('2099-01-01').savingInr >= 0);
check(`endsOn itself is INCLUSIVE`, isOfferActive(ENDS) && !isOfferActive(AFTER_DAY));
check(
  'formatOfferDate renders a readable date',
  formatOfferDate(ENDS) === '31 December 2026',
  formatOfferDate(ENDS)
);

/* istToday() must read Asia/Kolkata, not the machine's zone. 31 December
   20:00 UTC is already 1 January in Kolkata (UTC+5:30), so a resolver that
   used the local or UTC date would still be selling the offer. */
check(
  'istToday() reads Asia/Kolkata, not UTC',
  istToday(new Date('2026-12-31T20:00:00Z')) === '2027-01-01',
  istToday(new Date('2026-12-31T20:00:00Z'))
);
check(
  'istToday() is still on the 31st at 18:00 IST',
  istToday(new Date('2026-12-31T12:30:00Z')) === '2026-12-31',
  istToday(new Date('2026-12-31T12:30:00Z'))
);
check(
  'the offer is live at 23:59 IST on the last day',
  isOfferActive(istToday(new Date('2026-12-31T18:29:00Z'))),
  istToday(new Date('2026-12-31T18:29:00Z'))
);
check(
  'and over one minute later',
  !isOfferActive(istToday(new Date('2026-12-31T18:31:00Z'))),
  istToday(new Date('2026-12-31T18:31:00Z'))
);

/* ----------------------------------------------------------------------
 * The hero's running order, which flips with the same boolean.
 * -------------------------------------------------------------------- */
{
  const stores = [
    { id: 'flipkart', name: 'Flipkart', ready: true, href: 'https://f' },
    { id: 'amazon', name: 'Amazon', ready: true, href: 'https://a' },
  ];
  const on = heroActions(true, stores);
  const off = heroActions(false, stores);

  check('hero: the request leads while the offer runs', on[0].kind === 'request', on[0].kind);
  check(
    'hero: the marketplaces follow it, in registry order',
    on.slice(1).map((a) => a.id).join(',') === 'flipkart,amazon',
    on.map((a) => a.id).join(',')
  );
  check('hero: the first marketplace leads once it is over', off[0].id === 'flipkart', off[0].id);
  check('hero: and the request drops to second, not off', off[1].kind === 'request', off[1].kind);
  check(
    'hero: nothing is lost or duplicated in either state',
    new Set(on.map((a) => a.id)).size === 3 && new Set(off.map((a) => a.id)).size === 3,
    JSON.stringify([on.map((a) => a.id), off.map((a) => a.id)])
  );
  check(
    'hero: the lead is never also on the phone links row',
    !heroAlsoActions(on).some((a) => a.id === on[0].id)
      && !heroAlsoActions(off).some((a) => a.id === off[0].id)
  );
  check(
    'hero: the links row reads "Flipkart · Amazon" during the offer',
    heroAlsoActions(on).map((a) => a.id).join(' · ') === 'flipkart · amazon'
  );
  check(
    'hero: stores come before the request on the links row, for grammar',
    heroAlsoActions(off).map((a) => a.kind).join(',') === 'store,request',
    heroAlsoActions(off).map((a) => a.id).join(',')
  );
  check(
    'hero: a config with no live marketplace still renders the request',
    heroActions(false, []).length === 1 && heroActions(false, [])[0].kind === 'request'
  );
}

/* ====================================================================== *
 * PART B: no price may be written down anywhere else
 * ====================================================================== */
console.log('\nB. the price is written down in exactly one place');

const CONFIG = fs.readFileSync(path.join(ROOT, 'lib/site-config.js'), 'utf8');

check(
  'DIRECT_PRICE_INR is no longer exported',
  !/^export const DIRECT_PRICE_INR\b/m.test(CONFIG),
  'a constant direct price is back; it cannot express an offer with an end date'
);
check(
  'DIRECT_OFFER declares priceInr, label and endsOn',
  /export const DIRECT_OFFER = \{[\s\S]*?priceInr:[\s\S]*?label:[\s\S]*?endsOn:/.test(CONFIG)
);
check(
  'the saving is never a literal in the config',
  !new RegExp(`Save ₹${MARKETPLACE_PRICE_INR - DIRECT_OFFER.priceInr}`).test(CONFIG)
    && !/Save ₹[\d,]+ ·/.test(CONFIG.replace(/\$\{formatInr\(savingInr\)\}/g, '')),
  'a saving figure is typed into a string instead of computed'
);

/**
 * NO COMPONENT MAY CONTAIN THE OFFER PRICE AS TEXT.
 *
 * Comments are stripped before the search: this repository explains itself
 * at length and several of those explanations legitimately quote the figure
 * to say what the code does with it. What must not appear is a price in
 * RENDERED text, which is the thing that cannot follow the date.
 */
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(jsx?|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
};

const sources = [...walk(path.join(ROOT, 'components')), ...walk(path.join(ROOT, 'app'))];
const offerDigits = String(DIRECT_OFFER.priceInr);
const offerGrouped = OFFER.replace(/[^\d,]/g, '');
const offenders = [];
for (const file of sources) {
  const code = stripComments(fs.readFileSync(file, 'utf8'));
  if (code.includes(offerDigits) || code.includes(offerGrouped)) {
    offenders.push(path.relative(ROOT, file).replace(/\\/g, '/'));
  }
}
check(
  `no component or page hard-codes ${OFFER}`,
  offenders.length === 0,
  offenders.join(', ')
);

/* The metadata rule: a <title> cannot be corrected in the browser, so it
   must never quote a price that expires. */
for (const page of ['app/shop/page.jsx', 'app/shop/iriz/page.jsx']) {
  const code = stripComments(fs.readFileSync(path.join(ROOT, page), 'utf8'));
  check(
    `${page} metadata does not read the offer price`,
    !/DIRECT_OFFER\.priceInr/.test(code),
    'a baked <title> quoting the offer price goes stale the day it ends'
  );
}

/* ====================================================================== *
 * PART C: one prerendered page, two clocks
 * ====================================================================== */
const argv = process.argv.slice(2);
const renderedAt = argv.includes('--rendered') ? argv[argv.indexOf('--rendered') + 1] : null;

if (!renderedAt) {
  console.log('\nC. the card across midnight — SKIPPED (needs --rendered <base-url>)\n');
} else {
  console.log('\nC. ONE prerendered page, driven on both sides of the end date');
  const { chromium } = await import('playwright');
  const base = renderedAt.replace(/\/+$/, '');
  const url = `${base}/shop/iriz`;

  /* The server's own bytes, with no JavaScript at all. Whatever this
     contains is what every visitor is served on both dates — the page is
     prerendered, so there is no second version of it. */
  const serverHtml = await (await fetch(url)).text();
  check(
    'the prerendered HTML is one fixed document (it carries the build-date price)',
    serverHtml.includes(OFFER) || serverHtml.includes(AFTER),
    'neither price found in the server HTML'
  );

  const browser = await chromium.launch();

  async function readCard(fakeIso, expectPrice) {
    const context = await browser.newContext();
    const page = await context.newPage();
    /* setFixedTime, NOT install(). `clock.install()` fakes the timer
       functions as well and starts them PAUSED, which stalls React's
       scheduler: hydration never flushes, the effect never runs, and the
       page sits on its server-rendered price looking exactly like a bug in
       the feature under test. setFixedTime pins Date.now() and leaves every
       timer alone, which is the whole and only thing this needs. */
    await page.clock.setFixedTime(new Date(`${fakeIso}T12:00:00+05:30`));
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /^Request at ₹/ }).first().waitFor();
    /* WAIT ON THE REQUEST BUTTON, NOT ON THE PAGE TEXT.
       The page is prerendered, so the server's price is already on screen
       before React runs and "wait until the page contains ₹16,999" is
       satisfied instantly on the after-offer run — ₹16,999 is the
       MARKETPLACE price and has been in the markup the whole time. Waiting
       on that read the un-hydrated DOM and reported the feature broken when
       it was not. The direct CTA is the one element whose text only ever
       carries the direct price, so it is the honest readiness signal.

       The timeout is swallowed on purpose: if the correction never lands,
       the assertions below report what was actually rendered, which says far
       more than a bare timeout would. */
    await page
      .waitForFunction(
        (want) => {
          const cta = [...document.querySelectorAll('button')].find((b) =>
            /^Request at ₹/.test((b.textContent || '').trim())
          );
          return Boolean(cta) && cta.textContent.includes(want);
        },
        expectPrice,
        { timeout: 15000 }
      )
      .catch(() => {});
    const main = page.locator('main');
    const text = (await main.innerText()).replace(/\s+/g, ' ');
    const strikes = await main.locator('s').allInnerTexts();
    const cta = await page
      .getByRole('button', { name: /^Request at ₹/ })
      .first()
      .innerText();
    const storeButtons = await page
      .getByRole('link', { name: /Buy on (Flipkart|Amazon)/ })
      .allInnerTexts();
    await context.close();
    return { text, strikes, cta, storeButtons, errors };
  }

  /* --- during the offer --- */
  {
    const r = await readCard(ENDS, OFFER);
    check(`${ENDS} — no page errors`, r.errors.length === 0, r.errors.join(' | '));
    check(`${ENDS} — the card shows ${OFFER}`, r.text.includes(OFFER));
    // `text-transform: uppercase` is CSS, and innerText reports the
    // TRANSFORMED text — so the panel reads CHRISTMAS & NEW YEAR OFFER on
    // screen while the string in the config is sentence case. Compare case-
    // insensitively rather than hard-coding the rendered casing, which would
    // break the day somebody restyles the label.
    check(
      `${ENDS} — the offer is named`,
      r.text.toLowerCase().includes(DIRECT_OFFER.label.toLowerCase()),
      r.text.slice(0, 160)
    );
    check(
      `${ENDS} — "Offer valid till ${formatOfferDate(ENDS)}" is shown`,
      r.text.includes(`Offer valid till ${formatOfferDate(ENDS)}`)
    );
    check(
      `${ENDS} — the saving is shown and computed`,
      r.text.includes(`Save ${formatInr(MARKETPLACE_PRICE_INR - DIRECT_OFFER.priceInr)}`),
      r.text.slice(0, 160)
    );
    check(
      `${ENDS} — ${MARKET} is struck through`,
      r.strikes.some((s) => s.includes(MARKET)),
      JSON.stringify(r.strikes)
    );
    check(`${ENDS} — the button reads "Request at ${OFFER}"`, r.cta.includes(OFFER), r.cta);
    check(
      `${ENDS} — every store button is priced ${MARKET}, never ${OFFER}`,
      r.storeButtons.length > 0
        && r.storeButtons.every((b) => b.includes(MARKET) && !b.includes(OFFER)),
      JSON.stringify(r.storeButtons)
    );
  }

  /* --- after it ends, on the very same document --- */
  {
    const r = await readCard(AFTER_DAY, AFTER);
    check(`${AFTER_DAY} — no page errors`, r.errors.length === 0, r.errors.join(' | '));
    check(
      `${AFTER_DAY} — the offer price ${OFFER} is GONE from the page`,
      !r.text.includes(OFFER),
      r.text.slice(0, 200)
    );
    check(`${AFTER_DAY} — the card shows ${AFTER}`, r.text.includes(AFTER));
    check(
      `${AFTER_DAY} — the offer is no longer named`,
      !r.text.toLowerCase().includes(DIRECT_OFFER.label.toLowerCase())
    );
    check(`${AFTER_DAY} — the "valid till" line is gone`, !/Offer valid till/.test(r.text));
    check(`${AFTER_DAY} — no saving is claimed`, !/Save ₹/.test(r.text), r.text.slice(0, 200));
    check(
      `${AFTER_DAY} — nothing is struck through`,
      DIRECT_PRICE_AFTER_OFFER_INR >= MARKETPLACE_PRICE_INR ? r.strikes.length === 0 : true,
      JSON.stringify(r.strikes)
    );
    check(
      `${AFTER_DAY} — the panel stops saying "direct-only"`,
      DIRECT_PRICE_AFTER_OFFER_INR >= MARKETPLACE_PRICE_INR
        ? !/direct-only/i.test(r.text)
        : true
    );
    check(`${AFTER_DAY} — the button reads "Request at ${AFTER}"`, r.cta.includes(AFTER), r.cta);
  }

  /* ==================================================================== *
   * PART D: the phone hero — one button, and the lead swaps on its own
   * ==================================================================== *
   * Below lg the hero affords ONE 52px button and everything else is a
   * text link sharing a row with "See specs" (components/hero/HeroAlsoOn).
   * Three things have to hold and none of them is visible from the markup
   * on a single day:
   *
   *   1. the lead swaps at midnight — the request leads while the offer
   *      runs, the first marketplace leads after it;
   *   2. whatever did NOT lead is on the links row, so nothing is offered
   *      twice and nothing disappears;
   *   3. the links row stays ONE line at 360 and 375, because a second
   *      line costs 44px and the row only clears the fold by 21px at
   *      360x640.
   */
  console.log('D. the phone hero, either side of the end date');

  async function readHero(fakeIso, width, wantLead) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(`${fakeIso}T12:00:00+05:30`));
    await page.goto(`${base}/`, { waitUntil: 'load' });
    await page
      .waitForFunction(
        (want) => {
          const row = document.querySelector('.hero-buy-row');
          return Boolean(row) && row.innerText.includes(want);
        },
        wantLead,
        { timeout: 15000 }
      )
      .catch(() => {});
    const out = await page.evaluate(() => {
      const shown = (el) => {
        const cs = getComputedStyle(el);
        const b = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0;
      };
      const row = document.querySelector('.hero-buy-row');
      const linkRow = row.nextElementSibling;
      const clean = (el) =>
        (el.textContent || '').replace(/\s+/g, ' ').replace(' (opens in a new tab)', '').trim();
      const targets = [...linkRow.querySelectorAll('a,button')].filter(shown).map((el) => {
        const b = el.getBoundingClientRect();
        return {
          label: clean(el),
          w: Math.round(b.width),
          h: Math.round(b.height),
          href: el.getAttribute('href'),
          rel: el.getAttribute('rel'),
          target: el.getAttribute('target'),
        };
      });
      return {
        buttons: [...row.querySelectorAll('a,button')].filter(shown).map(clean),
        rowText: linkRow.innerText.replace(/\s+/g, ' ').trim(),
        rowHeight: Math.round(linkRow.getBoundingClientRect().height),
        targets,
        hScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    await context.close();
    return out;
  }

  for (const width of [360, 375]) {
    /* --- while the offer runs: the request leads --- */
    {
      const h = await readHero(ENDS, width, OFFER);
      check(
        `${width}px ${ENDS} — exactly one hero button`,
        h.buttons.length === 1,
        JSON.stringify(h.buttons)
      );
      check(
        `${width}px ${ENDS} — and it is the direct request`,
        h.buttons[0]?.includes(`Request at ${OFFER}`),
        h.buttons[0]
      );
      check(
        `${width}px ${ENDS} — both stores are on the links row`,
        /Flipkart/.test(h.rowText) && /Amazon/.test(h.rowText),
        h.rowText
      );
      check(
        `${width}px ${ENDS} — the row carries ${MARKET}, never ${OFFER}`,
        h.rowText.includes(MARKET) && !h.rowText.includes(OFFER),
        h.rowText
      );
      check(
        `${width}px ${ENDS} — store links open in a new tab, rel-protected`,
        h.targets
          .filter((t) => /^(Flipkart|Amazon)$/.test(t.label))
          .every((t) => t.target === '_blank' && t.rel === 'noopener noreferrer' && t.href),
        JSON.stringify(h.targets.map((t) => [t.label, t.target, t.rel]))
      );
    }

    /* --- after it ends: the marketplace leads and the request drops --- */
    {
      const h = await readHero(AFTER_DAY, width, 'Buy on');
      check(
        `${width}px ${AFTER_DAY} — exactly one hero button`,
        h.buttons.length === 1,
        JSON.stringify(h.buttons)
      );
      check(
        `${width}px ${AFTER_DAY} — and the marketplace has taken the lead`,
        /^Buy on /.test(h.buttons[0] || ''),
        h.buttons[0]
      );
      check(
        `${width}px ${AFTER_DAY} — the direct request is still offered, as a link`,
        h.targets.some((t) => /direct/i.test(t.label) && !t.href),
        JSON.stringify(h.targets.map((t) => t.label))
      );
      check(
        `${width}px ${AFTER_DAY} — the store that leads is not ALSO on the links row`,
        !/Flipkart/.test(h.rowText),
        h.rowText
      );
    }

    /* --- the two things that must hold in both states --- */
    for (const [day, want] of [[ENDS, OFFER], [AFTER_DAY, 'Buy on']]) {
      const h = await readHero(day, width, want);
      check(
        `${width}px ${day} — the links row is ONE line`,
        h.rowHeight <= 48,
        `${h.rowHeight}px — a second line costs 44px the fold has not got`
      );
      check(
        `${width}px ${day} — every tap target is at least 44x44`,
        h.targets.every((t) => t.w >= 44 && t.h >= 44),
        JSON.stringify(h.targets.filter((t) => t.w < 44 || t.h < 44))
      );
      check(`${width}px ${day} — no horizontal scroll`, h.hScroll === false);
    }
  }

  await browser.close();
  console.log('');
}

/* ====================================================================== */
if (failures.length) {
  console.error(`FAILED — ${failures.length} of ${checks}\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  console.error('');
  process.exit(1);
}
console.log(`PASSED — ${checks} checks\n`);
