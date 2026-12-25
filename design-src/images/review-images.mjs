#!/usr/bin/env node
/**
 * The review screenshots in public/media/iriz/reviews/ — the WhatsApp
 * conversations, and the Google reviews under reviews/google/.
 *
 * WHY A SCRIPT AND NOT A ONE-OFF. These are screenshots of real WhatsApp
 * conversations, so two properties have to hold for every one of them and
 * neither is visible in the file: no EXIF (a screenshot carries none, but a
 * photo of a screen carries a camera, a timestamp and sometimes a GPS fix),
 * and a width small enough that the full message is legible without shipping
 * a phone-resolution capture. Writing the recipe down means the next review
 * added to the set is processed the same way rather than dropped in at
 * whatever size the sender's phone produced.
 *
 * THE SOURCES ARE NOT IN THE REPOSITORY, deliberately: they are unredacted
 * captures with phone numbers and contact names in them. What ships is the
 * cropped, redacted version the customer approved. Point SOURCE_DIR at
 * wherever those crops currently live and re-run.
 *
 *   node design-src/images/review-images.mjs
 *
 * sharp writes NO metadata unless withMetadata() is called, so EXIF, ICC and
 * XMP are dropped simply by not asking for them — `.rotate()` with no
 * argument first bakes any EXIF orientation into the pixels, so dropping the
 * tag cannot turn an image on its side.
 *
 * BOTH FORMATS ARE WRITTEN, AND WHICH SECOND FORMAT DEPENDS ON THE SOURCE.
 * The WebP is what every current browser gets. The fallback is a JPEG for the
 * WhatsApp captures (photographic chat bubbles, q80, measured at about a
 * third the size of the WebP's source) and a PNG for the Google ones.
 *
 * THAT IS NOT A STYLE CHOICE. A Google review card is black antialiased text
 * on flat white — the exact content JPEG's chroma subsampling smears into
 * coloured fringes around every letter stem, at any quality that is worth
 * shipping. PNG is lossless, and on an image with that few distinct colours
 * it is also SMALLER than the JPEG would be: all five land between 19 KB and
 * 65 KB.
 *
 * Their WebP is lossy, at q90 with chroma subsampling turned OFF, which is
 * the setting that actually fixes the fringing — see the long note beside
 * the encode. LOSSLESS WEBP WAS TRIED AND REJECTED: it is about 1.7x the
 * paletted PNG, so the <picture> would have served modern browsers the
 * larger file.
 */

import sharp from 'sharp';
import os from 'node:os';
import path from 'node:path';
import { readdir, stat, mkdir } from 'node:fs/promises';

/** Where the approved crops are. Change this, do not move the crops. */
const SOURCE_DIR = path.join(os.homedir(), 'Downloads');

const OUT_DIR = 'public/media/iriz/reviews';

/**
 * THE GOOGLE CAPTURES GET THEIR OWN FOLDER, and it is worth one line to say
 * why. The two sets have different provenance and different rules: a
 * WhatsApp screenshot is a PRIVATE message published under a consent flag
 * that can be revoked, a Google capture is a PUBLIC post that is already
 * published by its author on Google's own property. Keeping them in one
 * directory invites the next person to treat them the same way. See the
 * consent note at the top of lib/reviews.js.
 */
const GOOGLE_OUT_DIR = 'public/media/iriz/reviews/google';

/**
 * [source filename, published basename]. The published name is what
 * lib/reviews.js stores and what check:media verifies, so renaming one here
 * means renaming it there.
 */
const IMAGES = [
  ['full_rema1.jpg', 'rema-photo-chat'],
  ['full_wa.jpg', 'customer-whatsapp'],
  ['full_rema2.jpg', 'rema-family-chat'],
];

/**
 * The Google review cards, captured from the listing at GOOGLE_RATING.url.
 *
 * The source files are named for what they are, so these are the same string
 * twice — written out as a pair anyway, so that the day a capture is retaken
 * under a different filename only this column changes.
 */
const GOOGLE_IMAGES = [
  ['g-vidyaraman.png', 'g-vidyaraman'],
  ['g-vigneshwari.png', 'g-vigneshwari'],
  ['g-saravanan.png', 'g-saravanan'],
  ['g-praveen.png', 'g-praveen'],
  ['g-zakir.png', 'g-zakir'],
];

/**
 * 900px is the widest any card renders at (the lightbox on a 1440 laptop),
 * so anything larger is bytes nobody sees. `withoutEnlargement` so a source
 * narrower than that is left alone rather than upscaled into mush — all
 * three of the current set are, at 862px, 770px and 720px.
 */
const MAX_WIDTH = 900;

await mkdir(OUT_DIR, { recursive: true });
await mkdir(GOOGLE_OUT_DIR, { recursive: true });

/**
 * A MISSING SOURCE IS SKIPPED, NOT A CRASH, and that is the normal case
 * rather than a kindness.
 *
 * The sources are deliberately NOT in the repository (see the header), so
 * whoever runs this months later has whichever crops they are adding in
 * Downloads and none of the others. Before this guard, adding one Google
 * capture meant the script died on `full_rema1.jpg` — a file nobody is
 * expected to still have — and the three WhatsApp outputs that are already
 * committed were the reason it looked like a broken script rather than a
 * missing input.
 */
async function present(source) {
  try {
    await stat(path.join(SOURCE_DIR, source));
    return true;
  } catch {
    console.log(`  skipped ${source} — not in ${SOURCE_DIR}`);
    return false;
  }
}

for (const [source, name] of IMAGES) {
  if (!(await present(source))) continue;

  const pipeline = sharp(path.join(SOURCE_DIR, source))
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true });

  await pipeline.clone().webp({ quality: 80 }).toFile(path.join(OUT_DIR, `${name}.webp`));
  await pipeline.clone().jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(OUT_DIR, `${name}.jpg`));
}

for (const [source, name] of GOOGLE_IMAGES) {
  if (!(await present(source))) continue;

  const pipeline = sharp(path.join(SOURCE_DIR, source))
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true });

  // q90 WITH `smartSubsample`, AND THE SECOND HALF IS THE ONE THAT MATTERS.
  //
  // WebP's lossy mode subsamples chroma to 4:2:0 by default, which on black
  // text against white is exactly the setting that puts coloured fringes on
  // every letter stem. `smartSubsample: true` keeps chroma at full
  // resolution, and with that on, q90 is indistinguishable from the source
  // at 3x zoom on the smallest type in the set (g-vidyaraman's body copy —
  // compared pixel band by pixel band before this number was chosen).
  //
  // LOSSLESS WAS TRIED FIRST AND IS WRONG HERE: measured on all five, a
  // lossless WebP is roughly 1.7x the size of the paletted PNG below, so
  // the <picture> would have served every modern browser the BIGGER file
  // and the fallback would have been the optimisation. q90 is about half
  // the PNG, which is the way round a <picture> is supposed to work.
  await pipeline
    .clone()
    .webp({ quality: 90, smartSubsample: true, effort: 6 })
    .toFile(path.join(GOOGLE_OUT_DIR, `${name}.webp`));
  await pipeline
    .clone()
    // `palette` quantises to at most 256 colours. A Google card is near-black
    // text, one grey, one amber star and white — under 256 even with the
    // antialiasing, so this is lossless in practice and roughly halves the
    // file. Measured against the un-paletted encode on all five: identical to
    // the eye, and smaller every time.
    .png({ compressionLevel: 9, palette: true })
    .toFile(path.join(GOOGLE_OUT_DIR, `${name}.png`));
}

async function report(dir) {
  console.log(`\n${dir}`);
  for (const file of (await readdir(dir)).sort()) {
    const abs = path.join(dir, file);
    if ((await stat(abs)).isDirectory()) continue;
    const { size } = await stat(abs);
    const meta = await sharp(abs).metadata();
    console.log(
      `  ${file.padEnd(26)} ${String(meta.width).padStart(4)}x${String(meta.height).padEnd(5)}`
        + ` ${String(Math.round(size / 1024)).padStart(4)} KB`
        + `   exif:${Boolean(meta.exif)} icc:${Boolean(meta.icc)} xmp:${Boolean(meta.xmp)}`
    );
  }
}

await report(OUT_DIR);
await report(GOOGLE_OUT_DIR);
