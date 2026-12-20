/**
 * The throw geometry, asserted at the source.
 *
 *   node scripts/test-throw-spec.mjs
 *
 * ===========================================================================
 * WHY THIS EXISTS
 * ===========================================================================
 * The screen-size range and the throw ratio were typed out in a dozen places
 * — spec table, scroll dial, prose, FAQ answers, comparison rows, image alt
 * text, two pages' metadata — with a comment over THROW_RANGE in lib/iriz.js
 * listing five of them and warning they must agree. They disagreed anyway,
 * for months: the site said 35" at 0.9 m on a 1:1 throw while the printed
 * carton said 40" - 200", and nothing failed.
 *
 * On 20 December 2026 the figures were corrected to 40"-200" over 1.0-5.1 m
 * at a 1.15:1 ratio and every surface was made to DERIVE from three
 * constants. This test is what stops them being retyped again.
 *
 * THREE THINGS ARE CHECKED, and they fail for different reasons:
 *
 *   1. THE CONSTANTS are what the spec says they are. A one-line canary: if
 *      someone changes 40 to 35 in lib/iriz.js, this is the first thing that
 *      goes red, before any of the derivation checks confuse the issue.
 *
 *   2. THE DISTANCES FOLLOW FROM THE RATIO. Recomputed here from first
 *      principles — a 16:9 picture's width is its diagonal x 16/hypot(16,9),
 *      and the throw ratio multiplies that width — rather than compared to a
 *      table copied out of lib/iriz.js, which would only prove the file
 *      equals itself. A distance typed in by hand anywhere fails here.
 *
 *   3. NO USER-FACING STRING STILL CARRIES THE OLD FIGURES. Two passes: every
 *      string reachable from lib/iriz.js's exports (which is where the copy,
 *      the alt text, the FAQ answers and the spec rows live), and the JSX
 *      text of app/ and components/ with comments stripped. Comments are
 *      exempt on purpose — several of them exist to record what the numbers
 *      used to be and why they changed, and that history is worth keeping.
 *
 * WHAT IT DOES NOT CHECK: the pixels. `02-spec-sheet.png` and
 * `09-screen-size.png` have these figures burned into them and are rendered
 * by hand from design-src/images/ — nothing here can read a PNG's text. The
 * rendered-page equivalent is scripts/content-audit.mjs, whose FACTS table
 * carries the same figures and runs against a live server.
 *
 * HOW IT LOADS lib/iriz.js: through scripts/next-resolve-loader.mjs, the same
 * way test-invoice-no.mjs and test-amazon-switch.mjs do. lib/iriz.js imports
 * './launch' with no extension, so a plain `import` dies on the first line.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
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
 * Load lib/iriz.js in a child process, under the resolver hook.
 * ------------------------------------------------------------------ */

/**
 * Returns the constants plus EVERY STRING reachable from the module's
 * exports, each tagged with the path it was found at so a failure names the
 * thing to fix rather than just the string.
 *
 * Serialised out as JSON rather than imported into this process, because the
 * loader is an `--import` hook and only applies to the process it is given.
 */
function loadIriz() {
  const dir = mkdtempSync(join(tmpdir(), 'throw-spec-'));
  const probe = join(dir, 'probe.mjs');
  const url = JSON.stringify(pathToFileURL(join(ROOT, 'lib/iriz.js')).href);

  writeFileSync(
    probe,
    `
      const m = await import(${url});

      // Every string in the export graph, with the path that reached it.
      // Cycles are impossible in this module (it is all plain data) but the
      // seen-set is cheap insurance against one being introduced.
      const strings = [];
      const seen = new WeakSet();
      function walk(value, path) {
        if (typeof value === 'string') { strings.push([path, value]); return; }
        if (typeof value !== 'object' || value === null) return;
        if (seen.has(value)) return;
        seen.add(value);
        if (Array.isArray(value)) {
          value.forEach((v, i) => walk(v, path + '[' + i + ']'));
          return;
        }
        for (const [k, v] of Object.entries(value)) walk(v, path + '.' + k);
      }
      for (const [k, v] of Object.entries(m)) {
        if (typeof v === 'function') continue;
        walk(v, k);
      }

      process.stdout.write(JSON.stringify({
        SCREEN_MIN_IN: m.SCREEN_MIN_IN,
        SCREEN_MAX_IN: m.SCREEN_MAX_IN,
        THROW_RATIO: m.THROW_RATIO,
        INCHES_PER_METRE: m.INCHES_PER_METRE,
        THROW_RATIO_LABEL: m.THROW_RATIO_LABEL,
        SCREEN_RANGE_LABEL: m.SCREEN_RANGE_LABEL,
        THROW_DISTANCE_LABEL: m.THROW_DISTANCE_LABEL,
        THROW_TABLE: m.THROW_TABLE,
        THROW_RANGE: m.THROW_RANGE,
        distances: m.THROW_TABLE.map((r) => m.throwDistance(r.size)),
        strings,
      }));
    `
  );

  const out = execFileSync(
    process.execPath,
    // `--import` takes a file:// URL, not a bare Windows path: node's ESM
    // loader reads `C:\...` as a URL with the scheme `c:` and refuses it.
    ['--import', pathToFileURL(join(ROOT, 'scripts/next-resolve-loader.mjs')).href, probe],
    { encoding: 'utf8', cwd: ROOT }
  );
  return JSON.parse(out);
}

const iriz = loadIriz();

/* --- 1. THE CONSTANTS.
 *
 * Written out as literals here, deliberately. This is the one place in the
 * repository allowed to retype them, because its whole job is to notice when
 * they change. */
console.log('\nThe three constants:');
eq(iriz.SCREEN_MIN_IN, 40, 'SCREEN_MIN_IN is 40');
eq(iriz.SCREEN_MAX_IN, 200, 'SCREEN_MAX_IN is 200');
eq(iriz.THROW_RATIO, 1.15, 'THROW_RATIO is 1.15');

/* --- 2. THE DISTANCE TABLE FOLLOWS FROM THE FORMULA.
 *
 * Recomputed from first principles, not read back out of lib/iriz.js:
 *
 *   width    = diagonal x 16 / hypot(16, 9)      (a 16:9 picture)
 *   distance = width x THROW_RATIO               (what a throw ratio means)
 *
 * The expected metres are spelled out too, because the arithmetic and the
 * intention are two different claims and a typo in the formula would satisfy
 * only one of them. */
console.log('\nDistances are the formula, to the tenth of a metre:');
{
  const expected = { 40: 1.0, 75: 1.9, 125: 3.2, 200: 5.1 };
  const widthFraction = 16 / Math.hypot(16, 9);

  for (const { size, distance } of iriz.THROW_TABLE) {
    const metres = size * widthFraction * 0.0254 * iriz.THROW_RATIO;
    const rounded = Math.round(metres * 10) / 10;
    eq(distance, rounded, `${size}" sits at the computed ${rounded} m`);
    eq(distance, expected[size], `${size}" sits at the stated ${expected[size]} m`);
  }

  eq(iriz.THROW_TABLE.length, 4, 'the table has the four rungs the artwork draws');
  eq(iriz.THROW_TABLE[0].size, iriz.SCREEN_MIN_IN, 'the table starts at SCREEN_MIN_IN');
  eq(iriz.THROW_TABLE.at(-1).size, iriz.SCREEN_MAX_IN, 'the table ends at SCREEN_MAX_IN');
}

/* --- 3. THE DERIVED LABELS AND THE DIAL'S ENDPOINTS. */
console.log('\nThe labels every surface reads:');
eq(iriz.THROW_RATIO_LABEL, '1.15:1', 'THROW_RATIO_LABEL');
eq(iriz.SCREEN_RANGE_LABEL, '40" – 200"', 'SCREEN_RANGE_LABEL');
eq(iriz.THROW_DISTANCE_LABEL, '1.0m – 5.1m', 'THROW_DISTANCE_LABEL');
eq(iriz.INCHES_PER_METRE, 40, 'INCHES_PER_METRE is the rate, (200-40)/(5.1-1.0) to the nearest ten');
eq(iriz.THROW_RANGE.min.size, 40, 'the scroll dial starts at 40 inches');
eq(iriz.THROW_RANGE.min.distance, 1, 'the scroll dial starts at 1.0 m');
eq(iriz.THROW_RANGE.max.size, 200, 'the scroll dial ends at 200 inches');
eq(iriz.THROW_RANGE.max.distance, 5.1, 'the scroll dial ends at 5.1 m');

/* ------------------------------------------------------------------ *
 * 4. NOTHING USER-FACING STILL CARRIES THE OLD FIGURES.
 * ------------------------------------------------------------------ */

/**
 * Each pattern is a shape the retired figures actually took in this
 * repository, not a guess at what one might look like.
 *
 * `1:1` is bounded on both sides against digits and dots, because `1.91:1`
 * (the Open Graph card's aspect ratio) and `1500:1` (the contrast ratio)
 * both contain the characters and are both correct.
 *
 * `0.9` is only caught when a metre unit follows it. Bare 0.9 is an opacity,
 * a scale and a sitemap priority all over this codebase.
 *
 * `35` is only caught against an inch mark, a hyphenated "inch", or the
 * other end of the old range, AND only when no slash or digit precedes it.
 * Bare 35 is an alpha channel in dozens of places, and Tailwind's
 * `className="text-white/35"` puts one directly against a double quote —
 * which is an inch mark to a regex and a closing attribute delimiter to
 * everybody else.
 */
const BANNED = [
  { name: '35 inches', re: /(?<![\d/.])35\s*(?:["”″]|-?\s*inch(?:es)?\b)/i },
  { name: 'the 35–200 range', re: /(?<![\d/.])35\s*["”″]?\s*[-–—]\s*200/i },
  { name: '0.9 metres', re: /\b0\.9\s*(?:m\b|metre|meter)/i },
  { name: 'a 1:1 ratio', re: /(?<![\d.])1\s*:\s*1(?![\d.])/ },
];

function offences(text) {
  return BANNED.filter((b) => b.re.test(text)).map((b) => b.name);
}

/* --- 4a. The data: every string lib/iriz.js exports.
 *
 * This is the pass that matters most — the copy, the image alt text, the FAQ
 * answers, the spec rows and the comparison cells are all values in here, so
 * a retired figure anywhere in the site's content is a failure in this loop
 * no matter which component renders it. */
console.log(`\nNo retired figure in any of lib/iriz.js's ${iriz.strings.length} exported strings:`);
{
  const bad = [];
  for (const [path, value] of iriz.strings) {
    const hits = offences(value);
    if (hits.length) bad.push(`${path}: ${hits.join(', ')} — ${JSON.stringify(value.slice(0, 90))}`);
  }
  ok(bad.length === 0, 'every exported string is clean', bad.join('; '));
}

/* --- 4b. The JSX: app/ and components/, with comments stripped.
 *
 * Comments are exempt BY DESIGN. Several of them exist to record that the
 * figures used to be 35"/0.9m/1:1 and why they are not any more, and a test
 * that forbade saying so would delete the explanation along with the error. */
console.log('\nNo retired figure in the JSX of app/ and components/:');
{
  const files = [];
  (function collect(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { collect(full); continue; }
      if (/\.(jsx?|mjs)$/.test(entry.name)) files.push(full);
    }
  })(join(ROOT, 'app'));
  (function collect(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { collect(full); continue; }
      if (/\.(jsx?|mjs)$/.test(entry.name)) files.push(full);
    }
  })(join(ROOT, 'components'));

  const stripComments = (src) =>
    src
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, '$1');

  const bad = [];
  for (const file of files) {
    const hits = offences(stripComments(readFileSync(file, 'utf8')));
    if (hits.length) bad.push(`${relative(ROOT, file).split(sep).join('/')}: ${hits.join(', ')}`);
  }
  ok(bad.length === 0, `all ${files.length} files are clean`, bad.join('; '));
}

/* --- 4c. The two boards whose figures are in their PIXELS.
 *
 * `02-spec-sheet.png` and `09-screen-size.png` are the supplier's artwork
 * with their values edited in place by the two `-values.mjs` scripts in
 * design-src/images/. Nothing here can read a PNG's text, but it can read
 * the replacement strings those scripts write — so a script left on a stale
 * figure fails here. A script corrected but never RE-RUN still passes; that
 * gap is a person's job and the design-src README says so.
 *
 * Only the replacement side is checked. Each script states the string it
 * replaces as well, because knowing what a number used to be is most of
 * understanding why it changed. */
console.log('\nThe two artwork editors write the current figures:');
{
  const editors = {
    'spec-sheet-values.mjs': ['1.0M-5.1M', '40-200 Inch', '1.15:1'],
    'screen-size-values.mjs': ['5.1m', '3.2m', '1.9m', '1.0m', '1.15 : 1', '1.0–5.1', '40"'],
  };
  for (const [name, expected] of Object.entries(editors)) {
    const src = readFileSync(join(ROOT, 'design-src/images', name), 'utf8');
    const missing = expected.filter((e) => !src.includes(e));
    ok(missing.length === 0, `${name} writes every corrected figure`, missing.join(', '));
  }
}

console.log(
  failures === 0
    ? `\nAll ${checks} checks passed.\n`
    : `\n${failures} of ${checks} checks FAILED.\n`
);
process.exit(failures === 0 ? 0 : 1);
