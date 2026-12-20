/**
 * Edits the three value strings in the bottom row of the ORIGINAL
 * 02-spec-sheet.png, leaving every other pixel alone.
 *
 * Two steps per tile:
 *
 *   1. INPAINT. The old glyphs are masked (bright pixels, dilated to catch
 *      the antialiasing) and the hole is filled by solving Laplace's
 *      equation from the mask's own boundary. A linear gradient is harmonic,
 *      so the tile's soft navy ramp is reproduced rather than approximated —
 *      which is why there is no visible box or smudge where a flat fill
 *      would leave one.
 *
 *   2. REDRAW. The replacement is rendered by Chromium in Montserrat at the
 *      size, weight and tracking measured off each tile's own original text
 *      (they differ per tile — the artwork sized each string to fit), then
 *      composited with its baseline on the old baseline and its ink centred
 *      on the old ink's centre.
 *
 * The baseline is transferred rather than computed: the OLD string is
 * rendered with the same spec as the new one, and the offset that lands it
 * on the artwork's own pixels is the offset the new string inherits. Same
 * font, same size, same origin — so the baselines coincide by construction.
 */
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
const OUT = process.argv[3];
const WORK = process.argv[4] || path.dirname(OUT);
fs.mkdirSync(WORK, { recursive: true });

/**
 * Per tile: the old string, the new one, the measured type spec, and the
 * box the inpaint is allowed to touch.
 *
 * `box` is deliberately tight around the value line — it must not reach the
 * label below it, the tile border, or the panel above.
 */
const TILES = [
  {
    id: 'distance',
    old: '0.9M-5M',
    next: '1.0M-5.1M',
    size: 28.5, weight: 540, tracking: 0.6,
    box: { x0: 208, y0: 534, x1: 352, y1: 572 },
  },
  {
    id: 'size',
    old: '35-200 Inch',
    next: '40-200 Inch',
    // 26.75, not the 27.25 the glyph-group fit first picked. Measured
    // against the original's own letterforms: at 26.75 the unchanged word
    // "Inch" comes out 4,15,14,15 px per glyph against the original's
    // 3,14,14,15, and the string sits 8px/7px off the tile borders against
    // the original's 9/9. At 27.25 it was 6/6 and every glyph a pixel wide.
    size: 26.75, weight: 540, tracking: 0,
    // THE WORD SPACE IS TIGHTENED BY 5px, and that is measured, not taste:
    // the original sets 6px between the second "0" and the "I" of Inch (ink
    // ends at 481, resumes at 488) where Montserrat's own space at this size
    // gives 11. Left alone, "40" being wider than "35" plus a space 5px too
    // wide pushes the "h" to within 3px of the tile border, which no other
    // value on this row comes close to doing.
    wordSpacing: -5,
    box: { x0: 382, y0: 533, x1: 548, y1: 571 },
  },
  {
    id: 'ratio',
    old: '1:1',
    next: '1.15:1',
    size: 28, weight: 540, tracking: 0,
    box: { x0: 600, y0: 536, x1: 690, y1: 574 },
  },
];

const lum = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;

/* ------------------------------------------------------------------ *
 * 1. Render every string we need, once, in one browser.
 * ------------------------------------------------------------------ */
async function renderStrings(jobs) {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 900, height: 160 },
    deviceScaleFactor: 1,
  });
  await page.setContent(`<!doctype html><html><head>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@100..900&display=block" rel="stylesheet">
<style>
  html,body{margin:0;padding:0;background:transparent;}
  #t{position:absolute;left:60px;top:50px;color:#fff;white-space:pre;line-height:1;
     -webkit-font-smoothing:antialiased;}
</style></head><body><div id="t"></div></body></html>`);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);

  const out = {};
  for (const j of jobs) {
    await page.evaluate((s) => {
      const el = document.getElementById('t');
      el.textContent = s.text;
      el.style.fontFamily = '"Montserrat"';
      el.style.fontSize = `${s.size}px`;
      el.style.fontWeight = String(s.weight);
      el.style.fontVariationSettings = `"wght" ${s.weight}`;
      el.style.letterSpacing = `${s.tracking}px`;
      el.style.wordSpacing = `${s.wordSpacing || 0}px`;
    }, j);
    await page.evaluate(() => document.fonts.ready);
    const file = path.join(WORK, `render-${j.id}.png`);
    await page.screenshot({ path: file, omitBackground: true });

    const img = sharp(file);
    const meta = await img.metadata();
    const raw = await img.ensureAlpha().raw().toBuffer();
    const A = (x, y) => raw[(y * meta.width + x) * 4 + 3];
    let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
    for (let y = 0; y < meta.height; y++) {
      for (let x = 0; x < meta.width; x++) {
        if (A(x, y) > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    out[j.id] = { file, raw, w: meta.width, h: meta.height, x0, x1, y0, y1 };
  }
  await browser.close();
  return out;
}

const jobs = [];
for (const t of TILES) {
  const spec = { size: t.size, weight: t.weight, tracking: t.tracking, wordSpacing: t.wordSpacing || 0 };
  jobs.push({ id: `${t.id}-old`, text: t.old, ...spec });
  jobs.push({ id: `${t.id}-new`, text: t.next, ...spec });
}
const rendered = await renderStrings(jobs);

/* ------------------------------------------------------------------ *
 * 2. Load the board and inpaint each tile's old value.
 * ------------------------------------------------------------------ */
const board = sharp(SRC);
const bm = await board.metadata();
const W = bm.width, H = bm.height;
const px = await board.raw().toBuffer();              // RGB, 3 channels
const buf = Float64Array.from(px);                     // work in float

const idx = (x, y) => (y * W + x) * 3;

/**
 * The mask: bright pixels inside the box, grown by `grow` px.
 *
 * The threshold is relative to the box's own dark floor rather than a fixed
 * number, so it finds glyph ink on a tile whose ground is not the same
 * darkness as its neighbour's.
 */
function buildMask(box, grow = 3) {
  const { x0, y0, x1, y1 } = box;
  const vals = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = idx(x, y);
    vals.push(lum(px[i], px[i + 1], px[i + 2]));
  }
  vals.sort((a, b) => a - b);
  const floor = vals[Math.floor(vals.length * 0.4)];   // the tile ground
  const cut = floor + 12;

  const mask = new Uint8Array(W * H);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = idx(x, y);
    if (lum(px[i], px[i + 1], px[i + 2]) > cut) mask[y * W + x] = 1;
  }
  // Grow, clamped to the box so the fill never leaks past it.
  for (let g = 0; g < grow; g++) {
    const next = Uint8Array.from(mask);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (mask[y * W + x]) continue;
      if (mask[(y - 1) * W + x] || mask[(y + 1) * W + x]
        || mask[y * W + x - 1] || mask[y * W + x + 1]) next[y * W + x] = 1;
    }
    mask.set(next);
  }
  // A grown mask must not touch the box edge, or the boundary condition
  // would be a masked pixel and the solve would have nothing to pull from.
  for (let x = x0; x <= x1; x++) { mask[y0 * W + x] = 0; mask[y1 * W + x] = 0; }
  for (let y = y0; y <= y1; y++) { mask[y * W + x0] = 0; mask[y * W + x1] = 0; }
  return { mask, floor, cut };
}

/** Laplace fill: iterate each masked pixel to the mean of its 4 neighbours. */
function inpaint(mask, box, iterations = 3000) {
  const { x0, y0, x1, y1 } = box;
  const todo = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (mask[y * W + x]) todo.push([x, y]);
  }
  // Seed with the box's median colour so the solve starts near the answer.
  const seed = [0, 1, 2].map((c) => {
    const v = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!mask[y * W + x]) v.push(px[idx(x, y) + c]);
    }
    v.sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)];
  });
  for (const [x, y] of todo) for (let c = 0; c < 3; c++) buf[idx(x, y) + c] = seed[c];

  for (let it = 0; it < iterations; it++) {
    let delta = 0;
    for (const [x, y] of todo) {
      for (let c = 0; c < 3; c++) {
        const v = (buf[idx(x - 1, y) + c] + buf[idx(x + 1, y) + c]
          + buf[idx(x, y - 1) + c] + buf[idx(x, y + 1) + c]) / 4;
        delta += Math.abs(v - buf[idx(x, y) + c]);
        buf[idx(x, y) + c] = v;
      }
    }
    if (delta / Math.max(1, todo.length) < 1e-4) {
      console.log(`    converged after ${it + 1} iterations`);
      break;
    }
  }
  return todo.length;
}

const report = [];
for (const t of TILES) {
  const { mask, floor, cut } = buildMask(t.box);
  const n = inpaint(mask, t.box);
  console.log(`  ${t.id}: ground lum ${floor.toFixed(1)}, cut ${cut.toFixed(1)}, ${n} px inpainted`);
  report.push({ id: t.id, inpainted: n });
}

/* ------------------------------------------------------------------ *
 * 3. Composite the new strings.
 * ------------------------------------------------------------------ */
/**
 * Where the ORIGINAL ink sat, measured off the untouched source so the
 * numbers cannot drift with the inpaint: the bright-pixel bounding box
 * inside each tile's value box.
 */
function originalInk(box) {
  const { x0, y0, x1, y1 } = box;
  const vals = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = idx(x, y);
    vals.push(lum(px[i], px[i + 1], px[i + 2]));
  }
  vals.sort((a, b) => a - b);
  const cut = vals[Math.floor(vals.length * 0.4)] + 12;
  let ix0 = Infinity, ix1 = -1, iy0 = Infinity, iy1 = -1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = idx(x, y);
    if (lum(px[i], px[i + 1], px[i + 2]) > cut) {
      if (x < ix0) ix0 = x;
      if (x > ix1) ix1 = x;
      if (y < iy0) iy0 = y;
      if (y > iy1) iy1 = y;
    }
  }
  return { x0: ix0, x1: ix1, y0: iy0, y1: iy1 };
}

for (const t of TILES) {
  const ink = originalInk(t.box);
  const ro = rendered[`${t.id}-old`];
  const rn = rendered[`${t.id}-new`];

  // The old render's ink top maps onto the artwork's ink top. Both renders
  // share an origin and a font, so this offset carries the baseline.
  const dy = ink.y0 - ro.y0;
  // Horizontally, centre the new ink on the old ink's centre.
  const oldCentre = (ink.x0 + ink.x1) / 2;
  const newW = rn.x1 - rn.x0 + 1;
  const dx = Math.round(oldCentre - (newW - 1) / 2) - rn.x0;

  console.log(`  ${t.id}: "${t.old}" ink x ${ink.x0}..${ink.x1} y ${ink.y0}..${ink.y1}`
    + ` -> "${t.next}" at x ${rn.x0 + dx}..${rn.x1 + dx} y ${rn.y0 + dy}..${rn.y1 + dy}`);

  for (let y = 0; y < rn.h; y++) {
    for (let x = 0; x < rn.w; x++) {
      const a = rn.raw[(y * rn.w + x) * 4 + 3] / 255;
      if (a <= 0) continue;
      const tx = x + dx, ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
      for (let c = 0; c < 3; c++) {
        const i = idx(tx, ty);
        buf[i + c] = buf[i + c] * (1 - a) + 255 * a;   // white text
      }
    }
  }
  const r = report.find((q) => q.id === t.id);
  r.from = `${ink.x0}..${ink.x1}`;
  r.to = `${rn.x0 + dx}..${rn.x1 + dx}`;
}

const outBuf = Buffer.from(Uint8Array.from(buf, (v) => Math.max(0, Math.min(255, Math.round(v)))));
await sharp(outBuf, { raw: { width: W, height: H, channels: 3 } })
  .png({ compressionLevel: 9 })
  .toFile(OUT);

console.log(`\nwrote ${OUT} (${W}x${H})`);
/* ------------------------------------------------------------------ *
 * 4. Prove nothing outside the three boxes moved.
 *
 * The whole claim of this edit is "only the values changed", and that is
 * worth a byte comparison rather than a look: every pixel outside the three
 * inpaint boxes must be identical to the source.
 * ------------------------------------------------------------------ */
{
  const inBox = (x, y) => TILES.some((t) =>
    x >= t.box.x0 && x <= t.box.x1 && y >= t.box.y0 && y <= t.box.y1);
  let inside = 0;
  let outside = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      let diff = false;
      for (let c = 0; c < 3; c++) {
        if (Math.max(0, Math.min(255, Math.round(buf[i + c]))) !== px[i + c]) diff = true;
      }
      if (!diff) continue;
      if (inBox(x, y)) inside++; else outside++;
    }
  }
  console.log(`  pixels changed inside the three value boxes: ${inside}`);
  console.log(`  pixels changed anywhere else:                ${outside}`);
  if (outside !== 0) {
    console.error('  *** the edit escaped its boxes ***');
    process.exitCode = 1;
  }
}

console.log(JSON.stringify(report, null, 1));
