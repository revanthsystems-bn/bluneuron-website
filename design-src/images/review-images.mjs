#!/usr/bin/env node
/**
 * The three customer-message screenshots in public/media/iriz/reviews/.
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
 * BOTH FORMATS ARE WRITTEN. The WebP is what every current browser gets; the
 * JPEG is the <picture> fallback, and it is also what next/image would fall
 * back to. Quality 80 on both — measured, the WebP lands around a third of
 * the JPEG at a size where chat text stays crisp.
 */

import sharp from 'sharp';
import os from 'node:os';
import path from 'node:path';
import { readdir, stat, mkdir } from 'node:fs/promises';

/** Where the approved crops are. Change this, do not move the crops. */
const SOURCE_DIR = path.join(os.homedir(), 'Downloads');

const OUT_DIR = 'public/media/iriz/reviews';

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
 * 900px is the widest any card renders at (the lightbox on a 1440 laptop),
 * so anything larger is bytes nobody sees. `withoutEnlargement` so a source
 * narrower than that is left alone rather than upscaled into mush — all
 * three of the current set are, at 862px, 770px and 720px.
 */
const MAX_WIDTH = 900;

await mkdir(OUT_DIR, { recursive: true });

for (const [source, name] of IMAGES) {
  const pipeline = sharp(path.join(SOURCE_DIR, source))
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true });

  await pipeline.clone().webp({ quality: 80 }).toFile(path.join(OUT_DIR, `${name}.webp`));
  await pipeline.clone().jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(OUT_DIR, `${name}.jpg`));
}

for (const file of (await readdir(OUT_DIR)).sort()) {
  const abs = path.join(OUT_DIR, file);
  const { size } = await stat(abs);
  const meta = await sharp(abs).metadata();
  console.log(
    `${file.padEnd(26)} ${String(meta.width).padStart(4)}x${String(meta.height).padEnd(5)}`
      + ` ${String(Math.round(size / 1024)).padStart(4)} KB`
      + `   exif:${Boolean(meta.exif)} icc:${Boolean(meta.icc)} xmp:${Boolean(meta.xmp)}`
  );
}
