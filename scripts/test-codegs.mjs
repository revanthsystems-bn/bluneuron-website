/**
 * Code.gs, unit-tested — WITHOUT Google.
 *
 *   node scripts/test-codegs.mjs
 *
 * ===========================================================================
 * WHY THIS EXISTS: the live site and this repository are deployed separately.
 * ===========================================================================
 * www.bluneuron.com is a Worker deployed by hand from `cloudflare` and still
 * posts the OLD field name (`orderId`), while this branch posts the new one
 * (`invoiceNo`). Code.gs has to accept both, write them into the same column,
 * and rename that column's header in place without moving or losing anything.
 * None of that is observable from the site, and all of it is one mistake away
 * from a column of customer data landing in the wrong place — so it is tested
 * here rather than discovered in the Sheet.
 *
 * HOW IT RUNS THE SCRIPT. Code.gs is plain JavaScript that happens to call
 * five Google services. It is evaluated in a `node:vm` context with a FAKE
 * SpreadsheetApp / PropertiesService / LockService / Utilities /
 * ContentService underneath it — see the stubs below. The fake sheet is an
 * array of arrays and the assertions read it directly, so what is checked is
 * the actual values that would land in actual cells.
 *
 * WHAT IT CANNOT CATCH, stated plainly: anything about the real Sheets API
 * that the stubs get wrong — a range off by one, a number format that does
 * not behave as assumed. The stubs implement the handful of calls Code.gs
 * makes and nothing else. After the Apps Script is redeployed, one
 * registration and one claim should still be walked through by hand.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createContext, Script } from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
let checks = 0;

function ok(condition, label, detail) {
  checks += 1;
  if (condition) {
    console.log(`  ok  ${label}`);
    return;
  }
  failures += 1;
  console.log(`  x   ${label}${detail ? `\n        ${detail}` : ''}`);
}

function eq(actual, expected, label) {
  ok(
    JSON.stringify(actual) === JSON.stringify(expected),
    label,
    `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
  );
}

/**
 * Recorders the sheet stubs write into. Reset by `resetRecorders()` before
 * each scenario so one test's checkbox calls are not read by the next.
 */
const SHEET_IDS = {};
let checkboxCalls = [];

function resetRecorders() {
  checkboxCalls = [];
}

/* ------------------------------------------------------------------ *
 * THE FAKE SPREADSHEET
 * ------------------------------------------------------------------ *
 * A sheet is `cells`, a dense array of rows. getLastRow/getLastColumn are
 * computed from it the way Sheets computes them — the last row and column
 * holding anything — because ensureSheetHeaders branches on both and a stub
 * that returned the array's raw dimensions would hide the empty-sheet path.
 */
function makeSheet(name, cells = []) {
  const sheet = {
    name,
    cells,
    frozenRows: 0,
    // Distinct per sheet so the alert's "#gid=" link can be asserted.
    sheetId: 1000 + Object.keys(SHEET_IDS).length,
    setFrozenRows(n) { sheet.frozenRows = n; },
    getSheetId() { return sheet.sheetId; },
    /*
     * insertRowBefore is what puts a new lead at the top, so the stub has to
     * actually SHIFT the array rather than pretend. A stub that returned
     * without moving anything would let an append-instead-of-insert
     * regression pass, which is the single behaviour "newest on top" is.
     */
    insertRowBefore(row) {
      cells.splice(row - 1, 0, []);
      return sheet;
    },
    getLastRow() {
      let last = 0;
      cells.forEach((row, i) => {
        if ((row ?? []).some((v) => v !== '' && v !== null && v !== undefined)) last = i + 1;
      });
      return last;
    },
    getLastColumn() {
      let last = 0;
      for (const row of cells) {
        (row ?? []).forEach((v, j) => {
          if (v !== '' && v !== null && v !== undefined) last = Math.max(last, j + 1);
        });
      }
      return last;
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      return {
        setNumberFormat() { return this; },
        /*
         * A checkbox is a data-validation rule in real Sheets; the only thing
         * this suite needs to know is WHETHER it was applied and to which
         * cell, because applying it on an update is what would clear a tick
         * the team had already made. Recorded, not simulated.
         */
        insertCheckboxes() {
          checkboxCalls.push({ sheet: name, row, col });
          const target = (cells[row - 1] ??= []);
          if (target[col - 1] === undefined || target[col - 1] === '') target[col - 1] = false;
          return this;
        },
        clearContent() {
          for (let r = 0; r < numRows; r += 1) {
            const target = (cells[row - 1 + r] ??= []);
            for (let c = 0; c < numCols; c += 1) target[col - 1 + c] = '';
          }
          return this;
        },
        getValues() {
          const out = [];
          for (let r = 0; r < numRows; r += 1) {
            const source = cells[row - 1 + r] ?? [];
            const line = [];
            for (let c = 0; c < numCols; c += 1) line.push(source[col - 1 + c] ?? '');
            out.push(line);
          }
          return out;
        },
        getDisplayValues() {
          return this.getValues().map((line) => line.map((v) => String(v ?? '')));
        },
        setValues(values) {
          values.forEach((line, r) => {
            const target = (cells[row - 1 + r] ??= []);
            line.forEach((v, c) => { target[col - 1 + c] = v; });
          });
          return this;
        },
        // Used only for the registration de-duplication scan.
        createTextFinder(needle) {
          return {
            matchEntireCell() { return this; },
            findNext() {
              for (let r = 0; r < numRows; r += 1) {
                const value = (cells[row - 1 + r] ?? [])[col - 1];
                if (value !== undefined && String(value) === String(needle)) {
                  return { getRow: () => row + r };
                }
              }
              return null;
            },
          };
        },
      };
    },
  };
  return sheet;
}

function runScript({
  sheets = {},
  token = 'test-token',
  spreadsheetId = 'SHEET_ID',
  /* Make MailApp.sendEmail throw, to prove an alert failure cannot cost the
     row. See the "an email failure never costs the row" check. */
  mailThrows = false,
} = {}) {
  const store = { API_TOKEN: token, SPREADSHEET_ID: spreadsheetId };
  const logs = [];
  const mails = [];

  const spreadsheet = {
    getId: () => spreadsheetId,
    getUrl: () => `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    getSheetByName: (name) => sheets[name] ?? null,
    insertSheet: (name) => (sheets[name] = makeSheet(name)),
  };

  const sandbox = {
    console: { log: (m) => logs.push(m), error: (m) => logs.push(String(m)) },
    JSON,
    Date,
    String,
    Number,
    Math,
    isNaN,
    RegExp,
    Object,
    Array,
    Error,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      openById: () => spreadsheet,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => store[k] ?? null,
        setProperty: (k, v) => { store[k] = v; },
      }),
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} }),
    },
    Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
    Utilities: {
      getUuid: () => '00000000-0000-4000-8000-000000000000',
      // Only the two patterns Code.gs asks for.
      formatDate(date, _tz, pattern) {
        const iso = new Date(date).toISOString();
        return pattern === 'yyyy-MM-dd' ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
      },
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType: () => ({ text }) }),
    },
    MailApp: {
      sendEmail(options) {
        if (mailThrows) throw new Error('Service invoked too many times: email.');
        mails.push(options);
      },
    },
  };

  const context = createContext(sandbox);
  new Script(readFileSync(join(root, 'Code.gs'), 'utf8')).runInContext(context);

  return {
    sheets,
    logs,
    mails,
    post(body) {
      const out = sandbox.doPost({ postData: { contents: JSON.stringify(body) } });
      return JSON.parse(out.text);
    },
    fn: sandbox,
  };
}

const UUID = '11111111-2222-4333-8444-555555555555';
const REG_HEADERS_OLD = [
  'Registration ID', 'Full name', 'Email', 'Phone number', 'Where you bought it',
  'Order ID', 'Purchase date', 'Serial number', 'Needs verification', 'Registered at',
];
const REG_HEADERS_NEW = [
  'Registration ID', 'Full name', 'Email', 'Phone number', 'Where you bought it',
  'Invoice No', 'Purchase date', 'Serial No', 'Needs verification', 'Registered at',
];

/** A registration body in the shape the UPDATED site posts. */
function registration(extra = {}) {
  return {
    apiToken: 'test-token',
    registrationId: UUID,
    fullName: 'Test Person',
    email: 'test@example.test',
    phoneNumber: '+919876543210',
    purchaseSource: 'Flipkart',
    purchaseDate: '2026-01-15',
    invoiceNo: 'FAABCD2601234567',
    orderId: 'FAABCD2601234567',
    serialNumber: 'IRZT6XA001D',
    needsVerification: false,
    ...extra,
  };
}

/** A registration body in the shape the LIVE site posts — no `invoiceNo`. */
function legacyRegistration(extra = {}) {
  const body = registration(extra);
  delete body.invoiceNo;
  return body;
}

console.log('\nCode.gs — registrations, claims and the column rename\n');

/* --- 1. The updated site: invoiceNo and a check-lettered serial. */
console.log('The updated site (invoiceNo):');
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(registration());
  ok(result.saved === true, 'a registration with invoiceNo is saved', JSON.stringify(result));

  const rows = sheets['Warranty Registrations'].cells;
  eq(rows[0], REG_HEADERS_NEW, 'the header row was renamed in place');
  eq(rows[1][5], 'FAABCD2601234567', 'the invoice number landed in column 6, where Order ID was');
  eq(rows[1][7], 'IRZT6XA001D', 'the serial landed in column 8, where Serial number was');
  ok(rows[0].length === 10, 'still ten columns — nothing was appended', `got ${rows[0].length}`);
}

/* --- 2. The LIVE site: orderId only, and it must keep working. */
console.log('\nThe live site (orderId, unchanged):');
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(legacyRegistration());
  ok(result.saved === true, 'a registration with only orderId is saved', JSON.stringify(result));
  eq(sheets['Warranty Registrations'].cells[1][5], 'FAABCD2601234567',
    'the legacy orderId landed in the SAME column as invoiceNo');
}
{
  // The rule that would have broken the live site: an order ID with a space
  // in it, which the old script accepted and the new strict rule does not.
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(legacyRegistration({ orderId: '407-1234567 8901234' }));
  ok(result.saved === true, 'a legacy order ID containing a space is still accepted',
    JSON.stringify(result));
  eq(sheets['Warranty Registrations'].cells[1][5], '407-1234567 8901234',
    'and is stored verbatim');
}
{
  // The live site's serial is free text and has never been check-lettered.
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(legacyRegistration({ serialNumber: 'BNA510SH2026000917' }));
  ok(result.saved === true, 'a legacy serial in another format is still accepted');
  eq(sheets['Warranty Registrations'].cells[1][7], 'BNA510SH2026000917', 'and is stored verbatim');
}

/* --- 3. The invoice number: ANY LENGTH FROM 1 TO 40.
 *
 * THE SHORT ONES ARE THE POINT OF THIS BLOCK. A dealer's bill book starts at
 * 1, and under the old 4-character floor every one of those customers was
 * refused by a form that offered them nothing they could type instead. If
 * this script is redeployed with the old floor still in it, "1" fails HERE
 * while the website accepts it — the customer fills the form in and the row
 * is rejected afterwards. That is what these first three cases catch. */
console.log('\nThe invoice number, 1-40 characters (updated site only):');
{
  const cases = [
    ['1', true, 'ONE DIGIT — a dealer bill book starts here'],
    ['57', true, 'two digits'],
    ['A12', true, 'three characters, mixed'],
    ['F'.repeat(40), true, 'forty characters is exactly the ceiling'],
    ['FAABCD2601234567', true, 'a Flipkart invoice number'],
    ['BN/2026-27/0042', true, 'a dealer book number with slashes'],
    ['AB.12', true, 'dots are allowed'],
    ['No. 57', true, 'spaces are allowed now'],
    ['BILL #12', true, 'a hash is allowed now'],
    ['INV_2026-57', true, 'an underscore is allowed now'],
    ['', false, 'empty is refused'],
    ['   ', false, 'nothing but spaces trims to empty and is refused'],
    ['F'.repeat(41), false, 'forty-one characters is over the ceiling'],
    ['FA@ABCD', false, 'a character outside the set is still refused'],
    ['  FAABCD2601  ', true, 'surrounding whitespace is trimmed, not refused'],
  ];
  for (const [value, expected, label] of cases) {
    const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
    const run = runScript({ sheets });
    const result = run.post(registration({ invoiceNo: value, orderId: value }));
    ok(result.saved === expected, label, `saved=${result.saved} for ${JSON.stringify(value)}`);
  }
}

/* --- 4. The serial number is OPTIONAL, and checked when given. */
console.log('\nThe serial number (optional):');
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(registration({ serialNumber: '' }));
  ok(result.saved === true, 'a registration with NO serial is saved', JSON.stringify(result));
  eq(sheets['Warranty Registrations'].cells[1][7], '', 'and the Serial No cell is empty');
}
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(registration({ serialNumber: undefined }));
  ok(result.saved === true, 'a registration with the serial key absent is saved');
}
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(registration({ serialNumber: 'irz-t6x-a001-d' }));
  ok(result.saved === true, 'a lower-case dashed serial is accepted');
  eq(sheets['Warranty Registrations'].cells[1][7], 'IRZT6XA001D',
    'and is normalised to upper case without spaces or dashes');
}
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  // IRZT6XA001D is the valid one; Y is the wrong check letter.
  const result = run.post(registration({ serialNumber: 'IRZT6XA001Y' }));
  ok(result.saved === false, 'a wrong check letter is REFUSED, not stored');
  ok(sheets['Warranty Registrations'].cells.length === 1, 'and no row was written');
}

/* --- 5. The check letter agrees with lib/club-serial.js. */
console.log('\nThe check letter agrees with the site:');
{
  /*
   * lib/club-serial.js is ESM in a package that declares no `"type":
   * "module"`, so Node's loader reads it as CommonJS and chokes on its first
   * `export`. The REAL FILE's bytes are copied to a temporary `.mjs` and
   * imported from there — the same trick, for the same reason, as
   * scripts/test-club-serial.mjs. See the long note there.
   */
  const tempDir = mkdtempSync(join(tmpdir(), 'codegs-serial-'));
  const tempModule = join(tempDir, 'club-serial.mjs');
  writeFileSync(tempModule, readFileSync(join(root, 'lib', 'club-serial.js'), 'utf8'));
  const { isValidSerial } = await import(pathToFileURL(tempModule).href);
  rmSync(tempDir, { recursive: true, force: true });

  const run = runScript();
  const vectors = ['IRZT6XA001D', 'IRZT6XA002P', 'IRZT6XA003A', 'IRZT6XA500L', 'IRZT6XA001Y', 'IRZT6XA006N'];
  const agree = vectors.every((s) => run.fn.isValidSerial(s) === isValidSerial(s));
  ok(agree, 'Code.gs and lib/club-serial.js give the same answer for every vector');
}

/* --- 6. De-duplication on Registration ID still works. */
console.log('\nDe-duplication:');
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  run.post(registration());
  run.post(registration({ fullName: 'Test Person Again' }));
  const rows = sheets['Warranty Registrations'].cells;
  ok(rows.length === 2, 'a resubmitted registration id overwrites its own row', `${rows.length} rows`);
  eq(rows[1][1], 'Test Person Again', 'with the newer values');
}

/* THE KEY IS THE REGISTRATION ID, NOT THE INVOICE NUMBER — and this is the
 * assertion that keeps it that way.
 *
 * Now that `1` and `57` are acceptable invoice numbers, two unrelated
 * customers WILL collide on the invoice number alone: a dealer's bill book
 * hands out `1` once a year, and two different people will register against
 * it. If anything in this script ever starts de-duplicating on the invoice
 * number, the second of those customers silently overwrites the first — one
 * row where there should be two, and a registration that vanished without an
 * error anybody saw. Different serial, different registration id, same
 * invoice number: BOTH rows must survive. */
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  run.post(registration({
    registrationId: '11111111-2222-4333-8444-555555555555',
    invoiceNo: '1',
    orderId: '1',
    serialNumber: 'IRZT6XA001D',
    fullName: 'First Customer',
  }));
  run.post(registration({
    registrationId: '99999999-8888-4777-8666-555555555555',
    invoiceNo: '1',
    orderId: '1',
    serialNumber: 'IRZT6XA002P',
    fullName: 'Second Customer',
  }));
  const rows = sheets['Warranty Registrations'].cells;
  ok(rows.length === 3,
    'the SAME invoice number with a different serial keeps BOTH registrations',
    `${rows.length} rows (want 3: a header and two registrations)`);
  eq(rows[1][1], 'First Customer', 'the first customer is still there');
  eq(rows[2][1], 'Second Customer', 'and the second did not overwrite them');
}

/* --- 7. A sheet already on the NEW headers is left alone. */
console.log('\nIdempotence:');
{
  const sheets = { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_NEW]]) };
  const run = runScript({ sheets });
  const result = run.post(registration());
  ok(result.saved === true, 'a sheet already renamed accepts a registration');
  eq(sheets['Warranty Registrations'].cells[0], REG_HEADERS_NEW, 'and its headers are untouched');
}

/* --- 8. Existing rows survive the rename. */
console.log('\nExisting rows survive the rename:');
{
  const existing = [
    'old-id-0001', 'Earlier Customer', 'earlier@example.test', '+919000000000',
    'Amazon', 'ORDER-123', '2025-12-01', 'BNA510SH0001', '', '2025-12-01T00:00:00.000Z',
  ];
  const sheets = {
    'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD], existing]),
  };
  const run = runScript({ sheets });
  run.post(registration());
  const rows = sheets['Warranty Registrations'].cells;
  eq(rows[0], REG_HEADERS_NEW, 'the headers are renamed');
  eq(rows[1], existing, 'the pre-existing row is byte-for-byte where it was');
  eq(rows[2][5], 'FAABCD2601234567', 'and the new row went underneath it');
}

/* --- 9. Claims: the same two renames, the same two spellings. */
console.log('\nClaims:');
const CLAIM_HEADERS_OLD = [
  'Timestamp', 'Claim reference', 'Full name', 'Email', 'Phone number',
  'Order ID', 'Serial number', 'Issue type', 'Description', 'Status',
];
const CLAIM_HEADERS_NEW = [
  'Timestamp', 'Claim reference', 'Full name', 'Email', 'Phone number',
  'Invoice No', 'Serial No', 'Issue type', 'Description', 'Status',
];

function claim(extra = {}) {
  return {
    apiToken: 'test-token',
    type: 'claim',
    claimRef: 'CLM-2345-6789',
    fullName: 'Test Person',
    email: 'test@example.test',
    phoneNumber: '+919876543210',
    invoiceNo: 'FAABCD2601234567',
    orderId: 'FAABCD2601234567',
    serialNumber: 'IRZT6XA001D',
    issueType: 'Picture',
    description: 'The picture has a green cast across the whole frame since last week.',
    ...extra,
  };
}

{
  const sheets = { Claims: makeSheet('Claims', [[...CLAIM_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(claim());
  ok(result.saved === true, 'a claim with invoiceNo is saved', JSON.stringify(result));
  eq(sheets.Claims.cells[0], CLAIM_HEADERS_NEW, 'the Claims headers were renamed in place');
  eq(sheets.Claims.cells[1][5], 'FAABCD2601234567', 'the invoice number is in column 6');
  eq(sheets.Claims.cells[1][9], 'New', 'the status column still defaults to New');
}
{
  const sheets = { Claims: makeSheet('Claims', [[...CLAIM_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const body = claim();
  delete body.invoiceNo;
  const result = run.post(body);
  ok(result.saved === true, 'a claim with only orderId is saved');
  eq(sheets.Claims.cells[1][5], 'FAABCD2601234567', 'into the same column');
}
{
  const sheets = { Claims: makeSheet('Claims', [[...CLAIM_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  const result = run.post(claim({ serialNumber: '' }));
  ok(result.saved === true, 'a claim with no serial is saved');
  eq(sheets.Claims.cells[1][6], '', 'and the Serial No cell is empty');
}
{
  const sheets = { Claims: makeSheet('Claims', [[...CLAIM_HEADERS_OLD]]) };
  const run = runScript({ sheets });
  run.post(claim());
  run.post(claim({ claimRef: 'CLM-3456-789A' }));
  ok(sheets.Claims.cells.length === 3, 'claims append rather than de-duplicate',
    `${sheets.Claims.cells.length} rows`);
}
{
  const sheets = { Claims: makeSheet('Claims') };
  const run = runScript({ sheets });
  const result = run.post(claim());
  ok(result.saved === true, 'an empty Claims tab is created with the new headers');
  eq(sheets.Claims.cells[0], CLAIM_HEADERS_NEW, 'with the new names from the start');
}

/* --- 10. Refusals that must stay refusals. */
console.log('\nStill refused:');
{
  const run = runScript({ sheets: { 'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_OLD]]) } });
  eq(run.post({ ...registration(), apiToken: 'wrong' }).error, 'Unauthorized request.',
    'a wrong API token');
  ok(run.post(registration({ invoiceNo: undefined, orderId: undefined })).saved === false,
    'no invoice number under either name');
  ok(run.post(registration({ purchaseSource: 'Shady Reseller' })).saved === false,
    'a purchase source off the allow-list');
  ok(run.post(registration({ purchaseDate: '2099-01-01' })).saved === false,
    'a future purchase date');
  ok(run.post(registration({ registrationId: 'not-a-uuid' })).saved === false,
    'a malformed registration id');
  ok(run.post(claim({ claimRef: 'nope' })).saved === false, 'a malformed claim reference');
  ok(run.post(claim({ description: 'too short' })).saved === false, 'a one-line claim description');
}

/* ==================================================================== *
 * BUY INTEREST
 * ==================================================================== *
 * The direct-order request from the website. Three POSTs per customer,
 * carrying one lead id, which must land as ONE row that fills out as they
 * progress — and two columns ("Called?" and "Notes") that the website must
 * never touch because the sales team owns them.
 */

const BUY_HEADERS_EXPECTED = [
  'Lead ID',
  'First seen',
  'Last updated',
  'Name',
  'Mobile',
  'Email',
  'Address',
  'City',
  'Pincode',
  'State',
  'Reached',
  'Came from',
  'Campaign',
  'Page',
  'Called?',
  'Notes',
];

const LEAD_A = 'aaaaaaaa-1111-4222-8333-444444444444';
const LEAD_B = 'bbbbbbbb-1111-4222-8333-444444444444';

/** A step-1 body. `extra` overrides anything. */
function started(extra = {}) {
  return {
    apiToken: 'test-token',
    type: 'buy_interest',
    leadId: LEAD_A,
    step: 'started',
    name: 'Priya Raman',
    mobile: '+919150094099',
    email: '',
    address: '',
    city: '',
    pincode: '',
    state: '',
    product: 'BluNeuron IRIZ',
    directPriceInr: 14999,
    pagePath: '/',
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    referrerDomain: '',
    at: '2026-12-15 10:00:00',
    ...extra,
  };
}

/** A step-2 or step-3 body — same lead, with the address filled in. */
function addressed(extra = {}) {
  return started({
    step: 'address',
    email: 'priya@example.com',
    address: '12 Gandhi Street, Peelamedu',
    city: 'Coimbatore',
    pincode: '641004',
    state: 'Tamil Nadu',
    at: '2026-12-15 10:04:00',
    ...extra,
  });
}

/**
 * The Buy interest tab's rows, minus the header.
 *
 * RETURNS [] WHEN THE TAB DOES NOT EXIST, and that case is real rather than
 * defensive: every refusal in isValidBuyInterest happens BEFORE the sheet is
 * opened, so a run that only ever posted invalid bodies never creates the tab
 * at all. "No tab" is the strongest possible form of "no row was written".
 */
function buyRows(run) {
  const sheet = run.sheets['Buy interest'];
  if (!sheet) return [];
  return sheet.cells.slice(1).filter((r) => (r ?? []).some((v) => v !== '' && v != null));
}

console.log('\nBuy interest — the tab:');
{
  resetRecorders();
  const run = runScript();
  const result = run.post(started());

  ok(result.saved === true, 'a first "started" lead is saved');
  eq(result.leadId, LEAD_A, 'and the lead id comes back');

  const sheet = run.sheets['Buy interest'];
  ok(Boolean(sheet), 'the "Buy interest" tab is created if missing');
  eq(sheet.cells[0], BUY_HEADERS_EXPECTED, 'with all sixteen headers, in order');
  eq(sheet.frozenRows, 1, 'and a frozen header row');

  const row = sheet.cells[1];
  eq(row[0], LEAD_A, 'Lead ID is column 1');
  eq(row[1], '2026-12-15 10:00:00', 'First seen is the posted timestamp');
  eq(row[2], '2026-12-15 10:00:00', 'Last updated is too, on the first write');
  eq(row[3], 'Priya Raman', 'Name');
  /*
   * THE LEADING APOSTROPHE IS THE FORMULA-INJECTION GUARD, and it is correct.
   *
   * asPlainText() prefixes any value starting with = + @ or -, and a mobile
   * number starts with "+". In Sheets that apostrophe is a DISPLAY directive,
   * not content: the cell shows +919150094099 and getDisplayValues() returns
   * it without the quote. The warranty tab has stored phone numbers this way
   * all along — it was simply never asserted, which is why this check is
   * written out rather than normalised away.
   */
  eq(row[4], "'+919150094099", 'Mobile is stored with the formula-injection guard');
  eq(
    run.sheets['Buy interest'].getRange(2, 5).getDisplayValues()[0][0],
    "'+919150094099",
    'and the stub stores it verbatim — real Sheets hides the quote on display'
  );
  eq(row[10], 'Started', 'Reached is the human label, not the wire value');
  eq(row[11], 'Direct', 'Came from falls back to "Direct"');
  eq(row[13], '/', 'Page');
  eq(checkboxCalls.length, 1, 'a checkbox is inserted');
  eq(checkboxCalls[0].col, 15, 'in the "Called?" column');
}

console.log('\nBuy interest — one row per lead (the upsert):');
{
  resetRecorders();
  const run = runScript();
  run.post(started());
  run.post(addressed());
  run.post(addressed({ step: 'requested', at: '2026-12-15 10:06:00' }));

  eq(buyRows(run).length, 1, 'three steps of one lead are ONE row');

  const row = run.sheets['Buy interest'].cells[1];
  eq(row[1], '2026-12-15 10:00:00', 'First seen still says when they arrived');
  eq(row[2], '2026-12-15 10:06:00', 'Last updated moves with each step');
  eq(row[5], 'priya@example.com', 'the email arrives at step 2');
  eq(row[6], '12 Gandhi Street, Peelamedu', 'and the address');
  eq(row[8], '641004', 'and the pincode, as text');
  eq(row[9], 'Tamil Nadu', 'and the state');
  eq(row[10], 'Requested order', 'Reached ends at "Requested order"');
  eq(
    checkboxCalls.filter((c) => c.sheet === 'Buy interest').length,
    1,
    'the checkbox is inserted ONCE, not on every step'
  );
}

console.log('\nBuy interest — newest on top:');
{
  resetRecorders();
  const run = runScript();
  run.post(started());
  run.post(started({ leadId: LEAD_B, name: 'Arun Kumar', at: '2026-12-15 11:00:00' }));

  const rows = buyRows(run);
  eq(rows.length, 2, 'two leads, two rows');
  eq(rows[0][0], LEAD_B, 'the NEWER lead is row 2 — newest on top');
  eq(rows[1][0], LEAD_A, 'and the older one moved down');

  // And an update must NOT re-order: a row being annotated has to stay put.
  run.post(addressed({ at: '2026-12-15 11:05:00' }));
  const after = buyRows(run);
  eq(after[0][0], LEAD_B, 'updating the older lead does not jump it to the top');
  eq(after[1][10], 'Address', 'it is updated in place');
}

console.log('\nBuy interest — the step never walks backwards:');
{
  resetRecorders();
  const run = runScript();
  run.post(started());
  run.post(addressed({ step: 'requested', at: '2026-12-15 10:06:00' }));
  // The slow "started" write, arriving last. Furthest must win.
  run.post(started({ at: '2026-12-15 10:07:00' }));

  eq(buyRows(run).length, 1, 'still one row');
  eq(
    run.sheets['Buy interest'].cells[1][10],
    'Requested order',
    'a late "started" does not reset Reached to "Started"'
  );

  // Forwards still works, obviously.
  const forward = runScript();
  forward.post(started());
  eq(forward.sheets['Buy interest'].cells[1][10], 'Started', 'a new lead reads "Started"');
  forward.post(addressed());
  eq(forward.sheets['Buy interest'].cells[1][10], 'Address', 'and advances to "Address"');
}

console.log('\nBuy interest — the team’s two columns survive:');
{
  resetRecorders();
  const run = runScript();
  run.post(started());

  // Somebody ticks "Called?" and types a note, then the customer finishes.
  const sheet = run.sheets['Buy interest'];
  sheet.cells[1][14] = true;
  sheet.cells[1][15] = 'Rang at 10:02, asked to call back after 6pm';

  run.post(addressed({ step: 'requested', at: '2026-12-15 18:30:00' }));

  eq(sheet.cells[1][14], true, '"Called?" is not cleared by a later step');
  eq(
    sheet.cells[1][15],
    'Rang at 10:02, asked to call back after 6pm',
    '"Notes" is not cleared either'
  );
  eq(sheet.cells[1][10], 'Requested order', 'and the website’s own columns still updated');
}

console.log('\nBuy interest — "Came from" precedence:');
{
  resetRecorders();
  const run = runScript();

  run.post(started({ leadId: LEAD_A, utmSource: 'google', referrerDomain: 'facebook.com' }));
  eq(run.sheets['Buy interest'].cells[1][11], 'google', 'utm_source wins over a referrer');

  run.post(started({ leadId: LEAD_B, utmSource: '', referrerDomain: 'facebook.com' }));
  eq(run.sheets['Buy interest'].cells[1][11], 'facebook.com', 'the referrer is next');

  const third = 'cccccccc-1111-4222-8333-444444444444';
  run.post(started({ leadId: third, utmSource: '', referrerDomain: '' }));
  eq(run.sheets['Buy interest'].cells[1][11], 'Direct', 'and "Direct" when there is neither');

  const fourth = 'dddddddd-1111-4222-8333-444444444444';
  run.post(started({ leadId: fourth, utmCampaign: 'diwali-2026' }));
  eq(run.sheets['Buy interest'].cells[1][12], 'diwali-2026', 'Campaign is its own column');
}

console.log('\nBuy interest — the alert rules:');
{
  resetRecorders();
  const run = runScript();

  run.post(started());
  eq(run.mails.length, 1, '"started" on a NEW lead sends one alert');
  ok(
    run.mails[0].subject.includes('New buyer interest')
      && run.mails[0].subject.includes('Priya Raman')
      && run.mails[0].subject.includes('+919150094099')
      && run.mails[0].subject.includes('came from Direct'),
    'with the name, the mobile and the source in the subject'
  );
  eq(run.mails[0].to, 'systems@bluneuron.com', 'to BUY_ALERT_EMAILS');
  ok(run.mails[0].body.includes('/edit#gid='), 'and a link to the sheet in the body');

  run.post(addressed());
  eq(run.mails.length, 1, '"address" sends NOTHING');

  run.post(addressed({ step: 'requested', at: '2026-12-15 10:06:00' }));
  eq(run.mails.length, 2, '"requested" sends an alert');
  ok(
    run.mails[1].subject.includes('Order request')
      && run.mails[1].subject.includes('₹14,999')
      && run.mails[1].subject.includes('Coimbatore'),
    'with the price and the city in the subject'
  );
  // The price in that subject is FORMATTED FROM THE PAYLOAD, not typed into
  // Code.gs — so a different price must produce a different subject.
  {
    const other = runScript();
    other.post(
      addressed({ step: 'requested', directPriceInr: 15499, at: '2026-12-15 10:06:00' })
    );
    ok(
      other.mails[0]?.subject.includes('₹15,499'),
      'and the price is read from the payload, not hard-coded'
    );
  }
  // THE PRICE MOVES WITH THE OFFER, and the subject has to move with it.
  // From 1 January the site resolves the direct price to ₹16,999 and sends
  // that instead; nothing in Code.gs changes, and nothing has to.
  {
    const after = runScript();
    after.post(
      addressed({ step: 'requested', directPriceInr: 16999, at: '2027-01-02 10:06:00' })
    );
    ok(
      after.mails[0]?.subject.includes('₹16,999'),
      'the after-offer price reaches the subject with no change to Code.gs'
    );
  }
  // Indian digit grouping, which is not every-three.
  {
    const lakh = runScript();
    lakh.post(
      addressed({ step: 'requested', directPriceInr: 113999, at: '2026-12-15 10:06:00' })
    );
    ok(
      lakh.mails[0]?.subject.includes('₹1,13,999'),
      'formatted with Indian digit grouping (₹1,13,999, not ₹113,999)'
    );
  }
  ok(
    !run.mails[1].body.includes('12 Gandhi Street'),
    'and NO street address in the email body'
  );

  // A repeat "started" on an existing lead must not re-alert.
  run.post(started({ at: '2026-12-15 10:09:00' }));
  eq(run.mails.length, 2, 'a repeat "started" on an existing lead does not re-alert');
}

console.log('\nBuy interest — an email failure never costs the row:');
{
  resetRecorders();
  const run = runScript({ mailThrows: true });
  const result = run.post(started());

  ok(result.saved === true, 'the lead is still saved when MailApp throws');
  eq(buyRows(run).length, 1, 'and the row is actually there');
  ok(
    run.logs.some((l) => String(l).includes('Buy interest alert failed')),
    'with the failure logged'
  );
}

console.log('\nBuy interest — refusals:');
{
  resetRecorders();
  const run = runScript();

  eq(run.post({ ...started(), apiToken: 'wrong' }).error, 'Unauthorized request.',
    'a wrong API token');
  ok(run.post(started({ leadId: 'not-a-uuid' })).saved === false, 'a malformed lead id');
  ok(run.post(started({ step: 'finished' })).saved === false, 'a step off the list');
  ok(run.post(started({ step: undefined })).saved === false, 'no step at all');
  ok(run.post(started({ name: 'A' })).saved === false, 'a one-character name');
  ok(run.post(started({ name: 'x'.repeat(61) })).saved === false, 'a name over 60 characters');
  ok(run.post(started({ mobile: '+915150094099' })).saved === false,
    'a mobile that does not start 6-9');
  ok(run.post(started({ mobile: '915009409' })).saved === false, 'a short mobile');
  ok(run.post(started({ email: 'not-an-email' })).saved === false, 'a malformed email');
  ok(run.post(addressed({ address: '' })).saved === false, 'step 2 with no address');
  ok(run.post(addressed({ city: '' })).saved === false, 'step 2 with no city');
  ok(run.post(addressed({ state: '' })).saved === false, 'step 2 with no state');
  ok(run.post(addressed({ pincode: '41004' })).saved === false, 'a five-digit pincode');
  ok(run.post(addressed({ pincode: '041004' })).saved === false, 'a pincode starting 0');
  ok(run.post(addressed({ pincode: '6410041' })).saved === false, 'a seven-digit pincode');

  eq(buyRows(run).length, 0, 'and NONE of them wrote a row');
  ok(!run.sheets['Buy interest'], 'in fact the tab was never even created');
  eq(run.mails.length, 0, 'and nothing was emailed about any of them');

  // Step 1 legitimately has no address — that is the whole point of the step.
  ok(run.post(started()).saved === true, 'but step 1 with no address IS accepted');
  eq(run.mails.length, 1, 'and that one alerted');
}

console.log('\nBuy interest — it is a separate tab:');
{
  resetRecorders();
  const run = runScript({
    sheets: {
      'Warranty Registrations': makeSheet('Warranty Registrations', [[...REG_HEADERS_NEW]]),
    },
  });

  run.post(registration());
  run.post(started());
  run.post(claim());

  eq(run.sheets['Warranty Registrations'].cells.length, 2,
    'a registration still goes to its own tab');
  eq(buyRows(run).length, 1, 'the lead goes to "Buy interest"');
  ok(Boolean(run.sheets.Claims), 'and the claim to "Claims"');
  eq(
    run.sheets['Warranty Registrations'].cells[1][0],
    UUID,
    'the registration row is untouched by any of it'
  );
}

/*
 * A GUARD, NOT A TEST OF BEHAVIOUR.
 *
 * The three constants below are the contract between Code.gs and
 * lib/buy-interest.js: the site sends exactly these step values and this
 * script maps exactly these keys. A rename on one side without the other
 * makes every lead at that step fail validation silently — the customer sees
 * success (the route answers 200 and the flow shows the care number only on a
 * transport failure), and the row never appears. So the two lists are
 * compared here rather than trusted.
 */
console.log('\nBuy interest — Code.gs and lib/buy-interest.js agree:');
{
  const source = readFileSync(join(root, 'Code.gs'), 'utf8');
  const lib = readFileSync(join(root, 'lib', 'buy-interest.js'), 'utf8');

  const labels = source.match(/const BUY_STEP_LABELS = \{([\s\S]*?)\};/);
  ok(Boolean(labels), 'BUY_STEP_LABELS is declared in Code.gs');
  const keys = [...(labels?.[1] ?? '').matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  eq(keys, ['started', 'address', 'requested'], 'with the three steps as its keys');

  const steps = lib.match(/export const BUY_INTEREST_STEPS = \{([\s\S]*?)\};/);
  ok(Boolean(steps), 'BUY_INTEREST_STEPS is declared in lib/buy-interest.js');
  const libValues = [...(steps?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  eq(libValues, keys, 'and the site sends exactly the keys Code.gs maps');

  const rank = source.match(/const BUY_STEP_RANK = \[([\s\S]*?)\];/);
  const rankValues = [...(rank?.[1] ?? '').matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  eq(rankValues, keys, 'and BUY_STEP_RANK ranks exactly those three');

  ok(
    /const BUY_ALERT_EMAILS = \["systems@bluneuron\.com"\]/.test(source),
    'BUY_ALERT_EMAILS is systems@bluneuron.com'
  );
}

if (failures > 0) {
  console.log(`\n${failures} of ${checks} checks FAILED.\n`);
  process.exit(1);
}
console.log(`\nAll ${checks} checks passed.\n`);
