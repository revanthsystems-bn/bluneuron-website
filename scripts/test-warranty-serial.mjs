/**
 * The serial-number rule on the warranty forms, unit-tested at the source.
 *
 *   node scripts/test-warranty-serial.mjs
 *
 * ===========================================================================
 * WHY THIS EXISTS SEPARATELY FROM scripts/test-club-serial.mjs
 * ===========================================================================
 * That file tests the ALGORITHM — the check letter, against vectors produced
 * by the real label script. This file tests the POLICY the warranty forms
 * apply on top of it: the serial is REQUIRED, blank and wrong are different
 * failures with different sentences, and what the customer is shown as an
 * example is a serial they could actually have typed.
 *
 * THE EXAMPLE IS THE ONE THAT MATTERS MOST HERE. `WARRANTY_SERIAL_EXAMPLE`
 * appears in the hint and in the placeholder, so an example with a wrong
 * check letter is a string the site tells people to expect and then refuses
 * when they copy it faithfully. It is arithmetic, so it is checkable, so it
 * is checked.
 *
 * ===========================================================================
 * Code.gs IS DELIBERATELY NOT PART OF THIS
 * ===========================================================================
 * Unlike the invoice rule (scripts/test-invoice-no.mjs), this one is NOT
 * transcribed into Code.gs and must not be. The deployed Apps Script treats
 * the serial as optional and holds one that IS given to the same check
 * letter — so the website is the stricter of the two and everything that
 * gets past it is accepted there. Requiring it in Code.gs as well would
 * reject the registrations already in flight from the live site, for no gain
 * the customer can see. The assertion at the end pins exactly that: Code.gs
 * still accepts a payload with no serial.
 *
 * HOW IT LOADS lib/warranty.js: through scripts/next-resolve-loader.mjs, the
 * same way scripts/test-invoice-no.mjs does. These files are written for the
 * bundler — extensionless relative imports — so a plain `import` of them
 * dies on the first line.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
let checks = 0;

function ok(condition, label, detail = '') {
  checks += 1;
  if (condition) {
    console.log(`  ok  ${label}`);
  } else {
    failures += 1;
    console.log(`  x   ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function eq(actual, expected, label) {
  ok(
    actual === expected,
    label,
    actual === expected ? '' : `got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`
  );
}

/* ------------------------------------------------------------------ *
 * The cases.
 * ------------------------------------------------------------------ *
 * `want` is the normalised serial the rule should yield, or null when it
 * should be refused; `why` is the error discriminator expected alongside a
 * refusal, so "blank" and "wrong" cannot silently swap sentences.
 */
const CASES = [
  // ------------------------------------------------- the one that must pass
  ['IRZT6YA596W', 'IRZT6YA596W', null, 'the example serial is accepted'],

  // --------------------------------------------- the one that must not pass
  ['IRZT6YA596X', null, 'invalid', 'a wrong check letter is refused'],

  // ----------------------------------------------------------- nothing typed
  ['', null, 'missing', 'empty is refused as MISSING, not as invalid'],
  ['   ', null, 'missing', 'nothing but spaces is MISSING'],
  [null, null, 'missing', 'null is MISSING'],
  [undefined, null, 'missing', 'undefined is MISSING'],

  // ------------------------------------------- normalisation, not rejection
  ['irzt6ya596w', 'IRZT6YA596W', null, 'lower case is upper-cased, not refused'],
  ['IRZ T6Y A596 W', 'IRZT6YA596W', null, 'spaces are stripped'],
  ['irz-t6y-a596-w', 'IRZT6YA596W', null, 'dashes are stripped, and case with them'],
  ['  IRZT6YA596W  ', 'IRZT6YA596W', null, 'surrounding whitespace is trimmed'],
  ['iRz T6y-A596 w', 'IRZT6YA596W', null, 'a mixture of all three'],

  // ------------------------------------------------------------- the shapes
  ['IRZT6XA001D', 'IRZT6XA001D', null, "the Club's example also checks out"],
  ['IRZT6YA596', null, 'invalid', 'ten characters — the check letter is missing'],
  ['IRZT6YA596WW', null, 'invalid', 'twelve characters is refused'],
  ['IRZT6YA59.W', null, 'invalid', 'a character outside the alphabet is refused'],
  ['IRZT6YA596I', null, 'invalid', 'I is not in the check alphabet'],
  ['IRZT6YA596O', null, 'invalid', 'nor is O'],
  ['IRZT6YA596Q', null, 'invalid', 'nor is Q'],
];

function loadRule() {
  const dir = mkdtempSync(join(tmpdir(), 'warranty-serial-'));
  const probe = join(dir, 'probe.mjs');
  const url = JSON.stringify(pathToFileURL(join(ROOT, 'lib/warranty.js')).href);
  const clubUrl = JSON.stringify(pathToFileURL(join(ROOT, 'lib/club-serial.js')).href);

  writeFileSync(
    probe,
    `
      const w = await import(${url});
      const c = await import(${clubUrl});
      const cases = ${JSON.stringify(CASES.map(([value]) => value))};
      process.stdout.write(JSON.stringify({
        EXAMPLE: w.WARRANTY_SERIAL_EXAMPLE,
        HINT: w.SERIAL_HINT,
        MISSING: w.SERIAL_MISSING_ERROR,
        INVALID: w.SERIAL_INVALID_ERROR,
        CLUB_EXAMPLE: c.SERIAL_EXAMPLE,
        LENGTH: c.SERIAL_LENGTH,
        exampleChecks: c.isValidSerial(w.WARRANTY_SERIAL_EXAMPLE),
        parsed: cases.map((v) => w.parseRequiredSerial(v)),
        errors: cases.map((v) => w.serialError(v)),
        stillExportsOptional: typeof w.parseOptionalSerial,
      }));
    `
  );

  try {
    // stderr captured, not inherited: the child prints a
    // MODULE_TYPELESS_PACKAGE_JSON warning for every lib/ file it loads.
    // A real failure still surfaces — execFileSync throws and carries it.
    const out = execFileSync(
      process.execPath,
      ['--import', pathToFileURL(join(ROOT, 'scripts/next-resolve-loader.mjs')).href, probe],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    return JSON.parse(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const rule = loadRule();

console.log('\nThe warranty serial-number rule (lib/warranty.js)\n');

/* --- 1. The example the site shows people. */
console.log('The example:');
eq(rule.EXAMPLE, 'IRZT6YA596W', 'WARRANTY_SERIAL_EXAMPLE is the one the copy was written around');
ok(rule.exampleChecks, 'its check letter is CORRECT — a customer could type it');
eq(rule.EXAMPLE.length, rule.LENGTH, `it is ${rule.LENGTH} characters`);
ok(
  rule.EXAMPLE !== rule.CLUB_EXAMPLE,
  'it is deliberately not the Club example',
  `both are ${rule.EXAMPLE}`
);

/* --- 2. Every case: accepted and normalised, or refused and WHY. */
console.log('\nparseRequiredSerial:');
CASES.forEach(([value, want, why, label], i) => {
  const got = rule.parsed[i];
  const matches = want === null
    ? got.ok === false && got.value === null && got.error === why
    : got.ok === true && got.value === want && got.error === null;
  ok(matches, label, `parseRequiredSerial(${JSON.stringify(value)}) = ${JSON.stringify(got)}`);
});

/* --- 3. The two sentences, asserted literally.
 *
 * Literally, for the same reason the invoice test does it: these are the
 * strings a blocked customer reads, and the failure mode worth catching is
 * a quiet edit, not an absent export. "Missing" must not drift into telling
 * someone their serial is wrong — they have not typed one. */
console.log('\nThe copy:');
eq(
  rule.MISSING,
  'Enter the serial number from the sticker on your projector.',
  'blank gets the plain instruction'
);
eq(
  rule.INVALID,
  "That serial number doesn't look right — check the sticker and try again.",
  'a failing check letter gets the one that says where to look'
);
eq(
  rule.HINT,
  'Printed on the sticker under the projector and on the box, e.g. IRZT6YA596W.',
  'the hint names both places and carries the example'
);
ok(
  rule.HINT.includes(rule.EXAMPLE),
  'the hint interpolates the example rather than typing it'
);
ok(
  !/optional|leave it blank/i.test(`${rule.HINT} ${rule.MISSING} ${rule.INVALID}`),
  'nothing in the copy still invites a blank'
);
{
  const errorFor = (value) => rule.errors[CASES.findIndex(([v]) => v === value)];
  eq(errorFor(''), rule.MISSING, 'serialError("") is the missing sentence');
  eq(errorFor('IRZT6YA596X'), rule.INVALID, 'serialError(wrong check letter) is the invalid one');
  eq(errorFor('IRZT6YA596W'), null, 'serialError(valid) is null');
}

/* --- 4. The old function is GONE, not shadowed.
 *
 * `parseOptionalSerial` returned `{ ok: true, value: null }` for a blank.
 * A caller left on it would accept exactly the registrations this change
 * exists to refuse, and would do it silently. */
console.log('\nThe optional rule is gone:');
eq(rule.stillExportsOptional, 'undefined', 'lib/warranty.js no longer exports parseOptionalSerial');
{
  const sources = [
    'components/SupportForm.jsx',
    'app/api/warranty-registration/route.js',
    'app/api/warranty-claim/route.js',
  ];
  sources.forEach((file) => {
    const text = readFileSync(join(ROOT, file), 'utf8');
    ok(!/parseOptionalSerial\s*\(/.test(text), `${file} does not call it`);
    ok(/parseRequiredSerial\s*\(/.test(text), `${file} calls parseRequiredSerial`);
  });
}

/* --- 5. Code.gs IS NOT CHANGED, and that is the assertion, not an omission.
 *
 * The website is the stricter of the two on purpose — see the header. What
 * would be a bug is Code.gs having quietly acquired a required-serial rule,
 * because the live site posts registrations without one until this deploy
 * reaches every cached page. */
console.log('\nCode.gs still treats the serial as optional:');
{
  const gs = readFileSync(join(ROOT, 'Code.gs'), 'utf8');
  ok(
    /serial/i.test(gs),
    'Code.gs does handle the serial at all (guards the next two assertions)'
  );
  ok(
    !/SERIAL_REQUIRED|serialRequired/.test(gs),
    'and has acquired no required-serial flag'
  );
  ok(
    /readSerialNumber/.test(gs),
    'readSerialNumber is still the function that owns it there'
  );
}

console.log(
  failures === 0
    ? `\nAll ${checks} checks passed.\n`
    : `\n${failures} of ${checks} checks FAILED.\n`
);
process.exit(failures === 0 ? 0 : 1);
