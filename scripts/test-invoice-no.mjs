/**
 * The invoice-number rule, unit-tested at the source.
 *
 *   node scripts/test-invoice-no.mjs
 *
 * ===========================================================================
 * WHY THIS EXISTS SEPARATELY FROM scripts/test-codegs.mjs
 * ===========================================================================
 * ONE RULE LIVES IN TWO PLACES, and only one of them deploys with the site.
 * `lib/warranty.js` is the rule the browser and both API routes apply;
 * `Code.gs` is a hand-transcribed copy of it running inside a Google Apps
 * Script deployment that is redeployed by a PERSON, separately, by pasting
 * the file into the Apps Script editor.
 *
 * So the two can disagree, and the failure that produces is the nastiest
 * shape available: the customer gets past the form and the Sheet rejects the
 * row AFTERWARDS. They filled everything in and got an error that mentions
 * nothing they typed. That is exactly what happened to every dealer customer
 * under the old 4-character floor, in reverse.
 *
 * test-codegs.mjs proves Code.gs behaves. THIS proves lib/warranty.js behaves
 * and that the two agree, by reading Code.gs's three constants out of its
 * source and comparing them to the exported ones. A drift between them fails
 * here, in CI, instead of in the Sheet.
 *
 * HOW IT LOADS lib/warranty.js: through scripts/next-resolve-loader.mjs, the
 * same way scripts/test-amazon-switch.mjs does. These files are written for
 * the bundler — extensionless relative imports — so a plain `import` of them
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
 * Load the rule out of lib/warranty.js in a child process.
 * ------------------------------------------------------------------ */

/**
 * Every case is evaluated in the child and the RESULTS come back as JSON.
 *
 * The cases are declared here, serialised in, and answered out — rather than
 * exporting the functions into this process — because the loader is an
 * `--import` hook and only applies to the process it is given to.
 */
const CASES = [
  // --------------------------------------------- the short ones: the point
  ['1', true, 'ONE DIGIT — a dealer bill book starts here'],
  ['57', true, 'two digits'],
  ['A12', true, 'three characters, mixed'],
  ['9', true, 'a single digit at the other end of the range'],

  // ------------------------------------------------------- the boundaries
  ['F'.repeat(40), true, 'forty characters is exactly the ceiling'],
  ['F'.repeat(41), false, 'forty-one characters is over it'],
  ['', false, 'empty is refused'],
  ['   ', false, 'nothing but spaces trims to empty and is refused'],
  [null, false, 'null is refused'],
  [undefined, false, 'undefined is refused'],

  // ------------------------------------------------------- the real shapes
  ['FAABCD2601234567', true, 'a Flipkart invoice number'],
  ['BN/2026-27/0042', true, 'a dealer book number with slashes'],
  ['AB.12', true, 'dots are allowed'],
  ['No. 57', true, 'spaces are allowed'],
  ['BILL #12', true, 'a hash is allowed'],
  ['INV_2026-57', true, 'an underscore is allowed'],
  ['  FAABCD2601  ', true, 'surrounding whitespace is trimmed, not refused'],

  // ------------------------------------------------- still outside the set
  ['FA@ABCD', false, 'an at-sign is refused'],
  ['<script>', false, 'angle brackets are refused'],
  ['INV,57', false, 'a comma is refused'],
];

function loadRule() {
  const dir = mkdtempSync(join(tmpdir(), 'invoice-no-'));
  const probe = join(dir, 'probe.mjs');
  const url = JSON.stringify(pathToFileURL(join(ROOT, 'lib/warranty.js')).href);

  writeFileSync(
    probe,
    `
      const w = await import(${url});
      const cases = ${JSON.stringify(CASES.map(([value]) => value))};
      process.stdout.write(JSON.stringify({
        MIN: w.INVOICE_NO_MIN,
        MAX: w.INVOICE_NO_MAX,
        PATTERN: String(w.INVOICE_NO_PATTERN),
        HINT: w.INVOICE_NO_HINT,
        PLACEHOLDER: w.INVOICE_NO_PLACEHOLDER,
        EXAMPLE: w.INVOICE_NO_EXAMPLE,
        parsed: cases.map((v) => w.parseInvoiceNo(v)),
        errors: cases.map((v) => w.invoiceNoError(v)),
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

console.log('\nThe invoice-number rule (lib/warranty.js)\n');

/* --- 1. The rule itself. */
console.log('The constants:');
eq(rule.MIN, 1, 'the floor is ONE character');
eq(rule.MAX, 40, 'the ceiling is forty');

/* --- 2. Every case, accepted or refused. */
console.log('\nparseInvoiceNo:');
CASES.forEach(([value, expected, label], i) => {
  const accepted = rule.parsed[i] !== null;
  ok(accepted === expected, label, `parseInvoiceNo(${JSON.stringify(value)}) = ${JSON.stringify(rule.parsed[i])}`);
});

/* --- 3. Trimming is part of the rule, and does not eat inner spaces. */
console.log('\nTrimming:');
{
  const i = CASES.findIndex(([v]) => v === '  FAABCD2601  ');
  eq(rule.parsed[i], 'FAABCD2601', 'the ends come off');
}
{
  const i = CASES.findIndex(([v]) => v === 'No. 57');
  eq(rule.parsed[i], 'No. 57', 'and an inner space is kept verbatim');
}

/* --- 4. The copy. Three states, two sentences.
 *
 * The error sentence is asserted LITERALLY rather than by a keyword. It is
 * the one string a blocked customer reads, and "An invoice number is 4-40
 * characters." was wrong in a way that read as correct — a specific,
 * confident instruction that no dealer customer could act on. A literal
 * assertion is what makes a quiet edit back to that shape fail here. */
console.log('\nThe copy:');
eq(rule.HINT, 'The bill or invoice number printed on your receipt.', 'the hint');
eq(rule.PLACEHOLDER, 'e.g. 1234 or FAABCD2601234567', 'the placeholder shows a short AND a long shape');
ok(!/\b4\s*[-–]\s*40\b/.test(JSON.stringify(rule)), 'nothing still says "4-40"');
{
  const errorFor = (value) => rule.errors[CASES.findIndex(([v]) => v === value)];
  eq(errorFor(''), 'Enter the invoice number from your bill.', 'empty gets the plain instruction');
  eq(errorFor('F'.repeat(41)), 'Enter the invoice number from your bill.', 'and so does over-long');
  eq(
    errorFor('FA@ABCD'),
    'Use letters, digits, and / - _ . # only.',
    'a character outside the set gets the one sentence that is actionable'
  );
}

/* --- 5. THE TWO COPIES OF THE RULE AGREE.
 *
 * Code.gs is pasted into the Apps Script editor by hand, so this is the
 * assertion that catches the website being updated and the script not. It
 * reads the three constants straight out of the source text — the script
 * itself is exercised by scripts/test-codegs.mjs. */
console.log('\nCode.gs carries the same rule:');
{
  const gs = readFileSync(join(ROOT, 'Code.gs'), 'utf8');
  const constant = (name) => {
    const m = gs.match(new RegExp(`^const ${name} = (.+);$`, 'm'));
    return m ? m[1] : null;
  };
  eq(constant('INVOICE_NO_MIN'), String(rule.MIN), 'INVOICE_NO_MIN matches lib/warranty.js');
  eq(constant('INVOICE_NO_MAX'), String(rule.MAX), 'INVOICE_NO_MAX matches lib/warranty.js');
  eq(constant('INVOICE_NO_PATTERN'), rule.PATTERN, 'INVOICE_NO_PATTERN matches lib/warranty.js');
}

console.log(
  failures === 0
    ? `\nAll ${checks} checks passed.\n`
    : `\n${failures} of ${checks} checks FAILED.\n`
);
process.exit(failures === 0 ? 0 : 1);
