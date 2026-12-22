/**
 * Edits the numbers on the ORIGINAL 09-screen-size.png, leaving the artwork
 * — the photographic screens, the projector, the perspective floor and the
 * headline — alone.
 *
 * Five kinds of edit, because the image has five kinds of text:
 *
 *   PERSPECTIVE  the four distance labels lie on the diagram's floor plane,
 *                each rotated, sheared and scaled differently. A six-
 *                parameter affine is FITTED to each label's own pixels by
 *                maximising overlap with the old string rendered flat; the
 *                new string then inherits that affine, so it sits on the
 *                plane the same way. The fitted parameters agree closely
 *                across all four labels (rotation 5-7 degrees, shear -0.84,
 *                aspect 0.63-0.72), which is what a real shared floor plane
 *                looks like and is the evidence the fit is not noise.
 *
 *   OVER ART     the 35" screen tag sits on a translucent band with the game
 *                artwork showing through. Laplace inpainting handles it
 *                because glyph strokes are narrow and the show-through under
 *                them is a soft gradient rather than structure.
 *
 *   TRANSLATED   in the sub-head and the badge only part of the line
 *                changes. The unchanged words are MOVED rather than
 *                re-rendered — a lossless copy on a flat ground — so the
 *                original's own type stays pixel-exact and only the number
 *                is new.
 *
 *   COPIED      the 75" tag was missing the second stroke of its double
 *                prime. Nothing is rendered for it at all: the tag's own
 *                first stroke is lifted as a coverage map and composited
 *                6px to its right, so the glyph is the artwork's.
 *
 *   SOFTENED     every redraw gets a small blur. The original labels are
 *                visibly soft (the artwork was composited at a smaller size
 *                and scaled up); crisp type dropped into them reads as
 *                pasted.
 */
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';

const SRC = process.argv[2];
const OUT = process.argv[3];
const WORK = process.argv[4] || 'scratchpad/throw-values';
fs.mkdirSync(WORK, { recursive: true });

/**
 * The fitted floor-plane affines, frozen here rather than re-solved on every
 * run: [centreX, centreY, scale, rotation, shear, aspect] per label, with
 * the IoU the fit reached against the original's own pixels.
 *
 * They were found by scripts in this folder's history (see the README) by
 * maximising overlap between the OLD string rendered flat and the artwork.
 * The agreement between the four — rotation 5-7 degrees, shear about -0.84,
 * aspect 0.63-0.72 — is one floor plane seen four times, which is the
 * evidence they are a fit and not four lucky guesses.
 */
const FIT_TABLE = {
  '5m': { p: [702.539548, 613.302765, 0.336977, 0.09146, -0.835828, 0.717056], weight: 500, iou: 0.796 },
  '2.5m': { p: [630.489108, 672.702994, 0.331166, 0.114862, -0.85315, 0.682238], weight: 600, iou: 0.657 },
  '1.5m': { p: [566.144398, 732.483408, 0.28776, 0.097582, -0.83037, 0.68064], weight: 600, iou: 0.657 },
  '0.9m': { p: [483.467336, 808.673392, 0.308012, 0.113763, -0.851235, 0.63152], weight: 500, iou: 0.632 },
};
const FIT = Object.entries(FIT_TABLE).map(([id, v]) => ({ id, p: v.p, weight: v.weight, score: v.iou }));

const LABELS = [
  { id: '5m', old: '5m', next: '5.1m', box: { x0: 648, y0: 604, x1: 744, y1: 636 } },
  { id: '2.5m', old: '2.5m', next: '3.2m', box: { x0: 572, y0: 660, x1: 676, y1: 694 } },
  { id: '1.5m', old: '1.5m', next: '1.9m', box: { x0: 518, y0: 720, x1: 606, y1: 752 } },
  { id: '0.9m', old: '0.9m', next: '1.0m', box: { x0: 434, y0: 790, x1: 528, y1: 826 } },
];

const img = sharp(SRC);
const { width: W, height: H } = await img.metadata();
const px = await img.raw().toBuffer();
const buf = Float64Array.from(px);
const idx = (x, y) => (y * W + x) * 3;
const lumAt = (x, y) => {
  const i = idx(x, y);
  return px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
};

/* ---- whole-image bright components, to tell a label from its tick ---- */
const bright = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lumAt(x, y) > 95) bright[y * W + x] = 1;
const compId = new Int32Array(W * H).fill(-1);
const comps = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (!bright[y * W + x] || compId[y * W + x] >= 0) continue;
  const id = comps.length;
  const st = [[x, y]];
  compId[y * W + x] = id;
  let x0 = x, x1 = x, y0 = y, y1 = y;
  while (st.length) {
    const [cx, cy] = st.pop();
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
    if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (!bright[ny * W + nx] || compId[ny * W + nx] >= 0) continue;
      compId[ny * W + nx] = id;
      st.push([nx, ny]);
    }
  }
  comps.push({ x0, x1, y0, y1 });
}

/* ---- Laplace inpaint over an arbitrary mask ------------------------- */
function inpaint(mask, box, iterations = 4000) {
  const todo = [];
  for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
    if (mask[y * W + x]) todo.push([x, y]);
  }
  if (!todo.length) return 0;
  const seed = [0, 1, 2].map((c) => {
    const v = [];
    for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
      if (!mask[y * W + x]) v.push(px[idx(x, y) + c]);
    }
    v.sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  });
  for (const [x, y] of todo) for (let c = 0; c < 3; c++) buf[idx(x, y) + c] = seed[c];
  for (let it = 0; it < iterations; it++) {
    let d = 0;
    for (const [x, y] of todo) for (let c = 0; c < 3; c++) {
      const v = (buf[idx(x - 1, y) + c] + buf[idx(x + 1, y) + c]
        + buf[idx(x, y - 1) + c] + buf[idx(x, y + 1) + c]) / 4;
      d += Math.abs(v - buf[idx(x, y) + c]);
      buf[idx(x, y) + c] = v;
    }
    if (d / todo.length < 1e-4) break;
  }
  return todo.length;
}

/**
 * Grow a mask, then pull it back off the box edge so the solve has a
 * boundary — and off the TICK LINES.
 *
 * `protectEscaping` is the fix for a real defect in the first pass: every
 * label sits a few pixels under its tick line, so growing the glyph mask by
 * 3px reached the line and the inpaint erased 324 pixels of it, leaving
 * visible gaps. A component that runs outside the box is part of the
 * diagram, never part of the label, so it is cleared from the mask after
 * the grow rather than before it.
 */
function grow(mask, box, n, protectEscaping = true) {
  for (let g = 0; g < n; g++) {
    const next = Uint8Array.from(mask);
    for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
      if (mask[y * W + x]) continue;
      if (mask[(y - 1) * W + x] || mask[(y + 1) * W + x]
        || mask[y * W + x - 1] || mask[y * W + x + 1]) next[y * W + x] = 1;
    }
    mask.set(next);
  }
  if (protectEscaping) {
    for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
      const id = compId[y * W + x];
      if (id < 0) continue;
      const c = comps[id];
      if (c.x0 < box.x0 || c.x1 > box.x1 || c.y0 < box.y0 || c.y1 > box.y1) mask[y * W + x] = 0;
    }
  }
  for (let x = box.x0; x <= box.x1; x++) { mask[box.y0 * W + x] = 0; mask[box.y1 * W + x] = 0; }
  for (let y = box.y0; y <= box.y1; y++) { mask[y * W + box.x0] = 0; mask[y * W + box.x1] = 0; }
  return mask;
}

/* ---- flat text renders ---------------------------------------------- */
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 760, height: 160 }, deviceScaleFactor: 2 });
await page.setContent(`<!doctype html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@100..900&display=block" rel="stylesheet">
<style>html,body{margin:0;background:transparent}
#t{position:absolute;left:40px;top:40px;white-space:pre;line-height:1;font-family:"Montserrat";
   -webkit-font-smoothing:antialiased;}</style></head><body><div id="t"></div></body></html>`);
await page.waitForLoadState('networkidle');
await page.evaluate(() => document.fonts.ready);

async function renderFlat(text, weight, size, colour = '#fff', tracking = 0) {
  await page.evaluate((o) => {
    const el = document.getElementById('t');
    el.textContent = o.text;
    el.style.fontWeight = String(o.weight);
    el.style.fontVariationSettings = `"wght" ${o.weight}`;
    el.style.fontSize = `${o.size}px`;
    el.style.color = o.colour;
    el.style.letterSpacing = `${o.tracking}px`;
  }, { text, weight, size, colour, tracking });
  await page.evaluate(() => document.fonts.ready);
  const f = `${WORK}/flat-${text.replace(/[^\w]/g, '_')}-${size}-${weight}.png`;
  await page.screenshot({ path: f, omitBackground: true });
  const im = sharp(f);
  const m = await im.metadata();
  const raw = await im.ensureAlpha().raw().toBuffer();
  const A = (x, y) => raw[(y * m.width + x) * 4 + 3] / 255;
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (A(x, y) > 0.05) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const a = new Float64Array(w * h);
  const rgb = new Float64Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = ((y + y0) * m.width + (x + x0)) * 4;
    a[y * w + x] = raw[si + 3] / 255;
    rgb[(y * w + x) * 3] = raw[si];
    rgb[(y * w + x) * 3 + 1] = raw[si + 1];
    rgb[(y * w + x) * 3 + 2] = raw[si + 2];
  }
  return { a, rgb, w, h, scale: 2 };
}

function sample(flat, u, v) {
  if (u < 0 || v < 0 || u > flat.w - 1 || v > flat.h - 1) return 0;
  const x0 = Math.floor(u), y0 = Math.floor(v);
  const x1 = Math.min(flat.w - 1, x0 + 1), y1 = Math.min(flat.h - 1, y0 + 1);
  const fx = u - x0, fy = v - y0;
  return flat.a[y0 * flat.w + x0] * (1 - fx) * (1 - fy)
    + flat.a[y0 * flat.w + x1] * fx * (1 - fy)
    + flat.a[y1 * flat.w + x0] * (1 - fx) * fy
    + flat.a[y1 * flat.w + x1] * fx * fy;
}

/* ================================================================== *
 * 1. The four perspective labels.
 * ================================================================== */
console.log('perspective labels:');
const pending = [];
let tagDraw = null;
for (const L of LABELS) {
  const fit = FIT.find((f) => f.id === L.id);
  const mask = new Uint8Array(W * H);
  for (let y = L.box.y0; y <= L.box.y1; y++) for (let x = L.box.x0; x <= L.box.x1; x++) {
    const id = compId[y * W + x];
    if (id < 0) continue;
    const c = comps[id];
    if (c.x0 < L.box.x0 || c.x1 > L.box.x1 || c.y0 < L.box.y0 || c.y1 > L.box.y1) continue;
    mask[y * W + x] = 1;
  }
  grow(mask, L.box, 3);
  const n = inpaint(mask, L.box);

  const flat = await renderFlat(L.next, fit.weight, 40);
  // Supersample 3x3 per destination pixel: the affine squeezes a 2x render
  // down by ~0.3, and point sampling at that ratio aliases badly.
  const [cx, cy, s, th, sh, asp] = fit.p;
  const cos = Math.cos(th), sin = Math.sin(th);
  const cover = [];
  for (let y = L.box.y0; y <= L.box.y1; y++) {
    for (let x = L.box.x0; x <= L.box.x1; x++) {
      let acc = 0;
      for (let oy = 0; oy < 3; oy++) for (let ox = 0; ox < 3; ox++) {
        const dx = x + (ox - 1) / 3 - cx, dy = y + (oy - 1) / 3 - cy;
        let u = dx * cos + dy * sin;
        let v = -dx * sin + dy * cos;
        u = (u - sh * v) / s;
        v = v / (s * asp);
        acc += sample(flat, u + flat.w / 2, v + flat.h / 2);
      }
      const a = acc / 9;
      if (a > 0.002) cover.push([x, y, a]);
    }
  }
  pending.push({ id: L.id, cover });
  console.log(`  ${L.id.padEnd(5)} -> "${L.next}"  IoU(fit)=${fit.score.toFixed(3)}`
    + `  inpainted ${n}px, drew ${cover.length}px`);
}

/* ================================================================== *
 * 2. The 35" screen tag, over artwork.
 * ================================================================== */
{
  // TWO BOXES, and the difference matters. `measure` is tight around the old
  // glyphs: the brightness cut is taken relative to that region's median, so
  // widening it to make room for the new string pulled the translucent
  // band's own edge and the explosion behind it into the mask — which then
  // got inpainted away, and sized the replacement off the box rather than
  // off the glyphs. `draw` is the wider region the new, wider "40"" is
  // allowed to occupy, and nothing is masked or measured inside it.
  const measure = { x0: 358, y0: 642, x1: 404, y1: 668 };
  const draw = { x0: 350, y0: 638, x1: 410, y1: 672 };
  const vals = [];
  for (let y = measure.y0; y <= measure.y1; y++) for (let x = measure.x0; x <= measure.x1; x++) {
    vals.push(lumAt(x, y));
  }
  vals.sort((a, b) => a - b);
  // Relative to the band's own brightness, not an absolute number: this tag
  // sits on a translucent panel over the artwork, not on the black floor.
  const cut = vals[Math.floor(vals.length * 0.5)] + 40;
  let ix0 = Infinity, ix1 = -1, iy0 = Infinity, iy1 = -1;
  const mask = new Uint8Array(W * H);
  for (let y = measure.y0; y <= measure.y1; y++) for (let x = measure.x0; x <= measure.x1; x++) {
    if (lumAt(x, y) > cut) {
      mask[y * W + x] = 1;
      if (x < ix0) ix0 = x; if (x > ix1) ix1 = x;
      if (y < iy0) iy0 = y; if (y > iy1) iy1 = y;
    }
  }
  console.log(`\n35" tag: ink x ${ix0}..${ix1} y ${iy0}..${iy1} (cut ${cut.toFixed(0)})`);
  grow(mask, measure, 3, false);
  const n = inpaint(mask, measure);

  // Match the measured cap height of the original tag.
  const capH = iy1 - iy0 + 1;
  let best = null;
  for (let size = 16; size <= 30; size += 0.5) {
    const f = await renderFlat('40"', 600, size);
    const d = Math.abs(f.h / f.scale - capH);
    if (!best || d < best.d) best = { d, f, size };
  }
  const f = best.f;
  const sc = 1 / f.scale;
  const tw = f.w * sc, thh = f.h * sc;
  const ox = Math.round((ix0 + ix1) / 2 - tw / 2);
  const oy = Math.round((iy0 + iy1) / 2 - thh / 2);
  const cover = [];
  for (let y = 0; y < Math.ceil(thh); y++) for (let x = 0; x < Math.ceil(tw); x++) {
    let acc = 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      acc += sample(f, (x + sx / 2) * f.scale, (y + sy / 2) * f.scale);
    }
    const a = acc / 4;
    if (a > 0.002) cover.push([ox + x, oy + y, a]);
  }
  tagDraw = draw;
  pending.push({ id: '35tag', cover });
  console.log(`  cap ${capH}px -> ${best.size}px type, inpainted ${n}px,`
    + ` drew ${cover.length}px at x ${ox}..${ox + Math.ceil(tw)} y ${oy}..${oy + Math.ceil(thh)}`);
}

/* ================================================================== *
 * 3. The 75" tag's missing second prime.
 *
 * The third screen is tagged `75'` — ONE stroke, a single prime, which
 * means FEET — where the other three tags carry the double prime that
 * means inches. It is the supplier's own typo, and design-src/README.md
 * listed it alongside two other defects it called unfixable "because
 * fixing them means moving drawn geometry, which is a redraw".
 *
 * THAT REASONING IS RIGHT ABOUT THE OTHER TWO AND WRONG ABOUT THIS ONE.
 * The smallest rectangle really is drawn at 35:200 while labelled 40",
 * and the tick spacing along the floor really was never metric: both are
 * drawn geometry and both would need the diagram rebuilt. This tag is
 * not geometry, it is type — the same kind of thing the 35" tag above
 * already is — and the fix is one more stroke beside the one that is
 * there.
 *
 * NOTHING IS RE-RENDERED. The second stroke is the tag's OWN first
 * stroke, lifted as a coverage map and composited 6px to its right, so
 * the finished prime is the artwork's own glyph at the artwork's own
 * size carrying the artwork's own softness — not a Montserrat
 * approximation sitting next to the real thing. It is the same
 * reasoning as the TRANSLATED edits in section 4 below, and it is why
 * this section calls no renderFlat() and takes no soften(): the
 * softness is already in the pixels being copied.
 *
 * THE 6px PITCH IS MEASURED, NOT CHOSEN. The `125"` tag sets its two
 * 3px strokes at x531 and x537, and the `200"` tag its two 4px strokes
 * at x599 and x606 — a 3px gap in both. This tag's stroke is 3px wide,
 * so 3px of gap puts the second one at +6.
 *
 * THERE IS NOTHING TO INPAINT, which is what makes this the cheapest
 * edit in the file. The ground the new stroke lands on is empty: the
 * brightest pixel anywhere in x467..500, y531..544 is 62, against a
 * stroke that peaks at 255, and the screen's own right edge is out at
 * x~487. No glyph is being removed, so no hole is being filled.
 * ================================================================== */
let primeDraw = null;
{
  const src = { x0: 464, y0: 535, x1: 466, y1: 540 };
  const PITCH = 6;

  /* The tag's local ground, read from the dark artwork just right of the
     glyph rather than assumed: this stroke sits on the game image, not on
     the black floor, so a fixed threshold would misread its coverage. */
  const ground = [];
  for (let y = src.y0 - 2; y <= src.y1 + 2; y++) {
    for (let x = src.x1 + 2; x <= src.x1 + 14; x++) ground.push(lumAt(x, y));
  }
  ground.sort((a, b) => a - b);
  const bg = ground[Math.floor(ground.length / 2)];

  const cover = [];
  for (let y = src.y0; y <= src.y1; y++) {
    for (let x = src.x0; x <= src.x1; x++) {
      const a = (lumAt(x, y) - bg) / (255 - bg);
      if (a > 0.002) cover.push([x + PITCH, y, Math.min(1, a)]);
    }
  }
  primeDraw = { x0: src.x0 + PITCH, y0: src.y0, x1: src.x1 + PITCH, y1: src.y1 };
  pending.push({ id: '75prime', cover, sigma: 0 });
  console.log(`
75" tag: second prime copied from x${src.x0}..${src.x1}`
    + ` to x${primeDraw.x0}..${primeDraw.x1} (ground ${bg.toFixed(0)},`
    + ` ${cover.length}px drawn, no soften — it is already soft)`);
}

/* ================================================================== *
 * 4 and 5. The sub-head and the badge, by TRANSLATE-AND-PATCH.
 *
 * Both lines are mostly unchanged words — "meters optimal projection
 * distance", "Throw Ratio" — set on a flat ground (pure black, pure white).
 * Moving those pixels is lossless, so the original's own type survives the
 * edit exactly and only the number is newly drawn. Re-rendering the whole
 * line would have put a Montserrat approximation of the artwork's own
 * typeface across half the image for no reason.
 * ================================================================== */

/** Lossless copy of a rect from the ORIGINAL pixels to a new origin. */
function copyBlock(src, dx, dy) {
  const out = [];
  for (let y = src.y0; y <= src.y1; y++) {
    for (let x = src.x0; x <= src.x1; x++) {
      const i = idx(x, y);
      out.push([x + dx, y + dy, px[i], px[i + 1], px[i + 2]]);
    }
  }
  return out;
}

function fillRect(box, r, g, b) {
  for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
    const i = idx(x, y);
    buf[i] = r; buf[i + 1] = g; buf[i + 2] = b;
  }
}

/** Find the font size whose rendered ink is `capH` tall. */
async function sizeForCap(text, weight, capH) {
  let best = null;
  for (let size = capH * 0.8; size <= capH * 2.0; size += 0.25) {
    const f = await renderFlat(text, weight, size);
    const d = Math.abs(f.h / f.scale - capH);
    if (!best || d < best.d) best = { d, f, size };
  }
  return best;
}

/** Downsample a 2x flat render into a cover list at (ox, oy), colour `col`. */
function coverFrom(f, ox, oy, col) {
  const sc = 1 / f.scale;
  const tw = Math.ceil(f.w * sc), th = Math.ceil(f.h * sc);
  const cover = [];
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    let acc = 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      acc += sample(f, (x + sx / 2) * f.scale, (y + sy / 2) * f.scale);
    }
    const a = acc / 4;
    if (a > 0.002) cover.push([ox + x, oy + y, a, col]);
  }
  return { cover, w: tw, h: th };
}

const blocks = [];

/* ---- the sub-head ------------------------------------------------- */
{
  const band = { x0: 0, y0: 85, x1: W - 1, y1: 125 };
  const numInk = { x0: 88, x1: 157 };       // "1.4-5"
  const restInk = { x0: 170, x1: 656 };     // " meters optimal projection distance"
  const centre = 372;
  const gap = restInk.x0 - numInk.x1 - 1;   // 12px of air after the number

  const best = await sizeForCap('1.0–5.1', 500, 22);
  const newW = Math.round(best.f.w / best.f.scale);
  const total = newW + gap + (restInk.x1 - restInk.x0 + 1);
  const nx0 = Math.round(centre - total / 2);
  const restDx = (nx0 + newW + gap) - restInk.x0;

  blocks.push({
    id: 'subhead',
    clear: { ...band },
    copies: [copyBlock({ x0: restInk.x0 - 6, y0: band.y0, x1: restInk.x1 + 6, y1: band.y1 }, restDx, 0)],
    text: coverFrom(best.f, nx0, 91, [255, 255, 255]).cover,
  });
  console.log(`\nsub-head: "1.4–5" (w70) -> "1.0–5.1" (w${newW}) at ${best.size}px;`
    + ` line ${total}px wide from x${nx0}; rest shifted ${restDx > 0 ? '+' : ''}${restDx}px`);
}

/* ---- the badge ----------------------------------------------------- */
{
  const pill = { x0: 241, y0: 161, x1: 472, y1: 198 };
  const wordInk = { x0: 264, x1: 404 };     // "Throw Ratio"
  const ratioInk = { x0: 415, x1: 450 };    // "1 : 1"
  const pillCentre = (pill.x0 + pill.x1) / 2;
  const pad = wordInk.x0 - pill.x0;         // 23px of pill before the T
  const gap = ratioInk.x0 - wordInk.x1 - 1; // 10px between "Ratio" and "1"

  const best = await sizeForCap('1.15 : 1', 500, 17);
  const newRatioW = Math.round(best.f.w / best.f.scale);
  const textW = (wordInk.x1 - wordInk.x0 + 1) + gap + newRatioW;
  const pillW = textW + pad * 2;
  const pillX0 = Math.round(pillCentre - pillW / 2);
  const textX0 = pillX0 + pad;
  const wordDx = textX0 - wordInk.x0;

  // Black out the whole old pill area, redraw the pill, then put the
  // original "Throw Ratio" pixels back on it and draw the new ratio.
  const clear = { x0: pill.x0 - 4, y0: pill.y0 - 4, x1: pill.x1 + 4, y1: pill.y1 + 4 };
  const newPill = { x0: pillX0, y0: pill.y0, x1: pillX0 + pillW - 1, y1: pill.y1 };
  blocks.push({
    id: 'badge',
    clear: { x0: Math.min(clear.x0, newPill.x0 - 4), y0: clear.y0,
      x1: Math.max(clear.x1, newPill.x1 + 4), y1: clear.y1 },
    pill: newPill,
    copies: [copyBlock({ x0: wordInk.x0 - 2, y0: pill.y0 + 4, x1: wordInk.x1 + 2, y1: pill.y1 - 4 }, wordDx, 0)],
    text: coverFrom(best.f, textX0 + (wordInk.x1 - wordInk.x0 + 1) + gap, 172, [0, 0, 0]).cover,
  });
  console.log(`badge: "1 : 1" (w36) -> "1.15 : 1" (w${newRatioW}) at ${best.size}px;`
    + ` pill ${pill.x1 - pill.x0 + 1}px -> ${pillW}px at x${pillX0}; "Throw Ratio" shifted ${wordDx}px`);
}

await browser.close();

/* ================================================================== *
 * 6. Composite.
 * ================================================================== */

/** A small Gaussian on the coverage map only — never on the background. */
function soften(cover, sigma) {
  if (!sigma) return cover;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of cover) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const pad = 3;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const a = new Float64Array(w * h);
  for (const [x, y, v] of cover) a[(y - y0) * w + (x - x0)] = v;
  const r = Math.max(1, Math.ceil(sigma * 2.5));
  const k = [];
  let ks = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); ks += v; }
  const tmp = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) { const xx = Math.min(w - 1, Math.max(0, x + i)); s += a[y * w + xx] * k[i + r]; }
    tmp[y * w + x] = s / ks;
  }
  const outA = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) { const yy = Math.min(h - 1, Math.max(0, y + i)); s += tmp[yy * w + x] * k[i + r]; }
    outA[y * w + x] = s / ks;
  }
  const out = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (outA[y * w + x] > 0.002) out.push([x + x0, y + y0, Math.min(1, outA[y * w + x])]);
  }
  return out;
}

/* The four floor labels and the screen tag carry the artwork's own softness:
   they were composited at a smaller size and scaled up, so crisp type
   dropped into them reads as pasted. The sub-head and badge are crisp in the
   original and get none. */
for (const p of pending) {
  /* `sigma` is per-entry now, and the 75" prime passes 0: it is copied
     artwork, already carrying the softness the others have to be given. */
  for (const [x, y, a] of soften(p.cover, p.sigma ?? 0.45)) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = idx(x, y);
    for (let c = 0; c < 3; c++) buf[i + c] = buf[i + c] * (1 - a) + 255 * a;
  }
}

for (const b of blocks) {
  fillRect(b.clear, 0, 0, 0);
  if (b.pill) {
    const rad = (b.pill.y1 - b.pill.y0 + 1) / 2;
    const cyT = b.pill.y0 + rad - 0.5, cxL = b.pill.x0 + rad - 0.5, cxR = b.pill.x1 - rad + 0.5;
    for (let y = b.pill.y0 - 1; y <= b.pill.y1 + 1; y++) {
      for (let x = b.pill.x0 - 1; x <= b.pill.x1 + 1; x++) {
        // Coverage of a stadium shape, antialiased by a half-pixel ramp.
        const px_ = Math.min(Math.max(x, cxL), cxR);
        const d = Math.hypot(x - px_, y - cyT);
        const a = Math.min(1, Math.max(0, rad - d + 0.5));
        if (a <= 0) continue;
        const i = idx(x, y);
        for (let c = 0; c < 3; c++) buf[i + c] = buf[i + c] * (1 - a) + 255 * a;
      }
    }
  }
  for (const copy of b.copies) {
    for (const [x, y, r, g, bl] of copy) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = idx(x, y);
      buf[i] = r; buf[i + 1] = g; buf[i + 2] = bl;
    }
  }
  for (const [x, y, a, col] of b.text) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = idx(x, y);
    for (let c = 0; c < 3; c++) buf[i + c] = buf[i + c] * (1 - a) + col[c] * a;
  }
}

const out = Buffer.from(Uint8Array.from(buf, (v) => Math.max(0, Math.min(255, Math.round(v)))));
await sharp(out, { raw: { width: W, height: H, channels: 3 } })
  .png({ compressionLevel: 9 })
  .toFile(OUT);

/* ---- what moved, and what must not have ---------------------------- */
{
  const regions = [
    ...LABELS.map((l) => l.box),
    tagDraw,
    primeDraw,
    ...blocks.map((b) => b.clear),
  ];
  const inside = (x, y) => regions.some((r) => x >= r.x0 - 2 && x <= r.x1 + 2 && y >= r.y0 - 2 && y <= r.y1 + 2);
  let io = 0, oo = 0;
  const stray = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y);
    let d = false;
    for (let c = 0; c < 3; c++) if (Math.max(0, Math.min(255, Math.round(buf[i + c]))) !== px[i + c]) d = true;
    if (!d) continue;
    if (inside(x, y)) io++; else { oo++; if (stray.length < 6) stray.push(`${x},${y}`); }
  }
  console.log(`\n  pixels changed inside the edited regions: ${io}`);
  console.log(`  pixels changed anywhere else:              ${oo}${stray.length ? ' at ' + stray.join(' ') : ''}`);

  // No tick line may have lost pixels.
  let erased = 0;
  for (const r of regions) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = idx(x, y);
    const after = buf[i] * 0.299 + buf[i + 1] * 0.587 + buf[i + 2] * 0.114;
    const id = compId[y * W + x];
    if (id < 0) continue;
    const c = comps[id];
    const escapes = c.x0 < r.x0 || c.x1 > r.x1 || c.y0 < r.y0 || c.y1 > r.y1;
    if (escapes && lumAt(x, y) > 95 && after < 40) erased++;
  }
  console.log(`  diagram-line pixels erased:                ${erased}`);
}

console.log(`\nwrote ${OUT} (${W}x${H})`);
