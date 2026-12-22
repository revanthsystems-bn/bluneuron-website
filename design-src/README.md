# design-src

Editable sources for things that would otherwise be un-editable baked artwork.

## Why this folder exists

Several product images on this site are **pictures of text** — a headline, a
spec figure and a caption burned into a PNG by whoever supplied the listing
artwork. When one of those figures turns out to be wrong (a 35" screen size
that contradicts the retail box, a Google TV screenshot we have no right to
publish), there is nothing to edit: the only fix is to open a design tool and
redraw it, which is why they stayed wrong.

`images/` holds the source for those PNGs. Change it, re-run, get a corrected
image at the same size and in the same style. The fix is a diff.

There are TWO KINDS of source in there, and the difference is the whole
subject of the next section: an `.html` file REDRAWS an image from nothing,
and a `-values.mjs` script EDITS the original artwork in place.

## Layout

```
design-src/
  tokens.css      the site's own colours, type and spacing, copied from
                  tailwind.config.js — NOT a second palette
  render.mjs      HTML -> PNG at 2x, via Playwright
  mocks/          proposed page designs, for review only; never shipped
  images/         sources for real assets in public/media/
```

## 02-spec-sheet.png AND 09-screen-size.png ARE THE ORIGINAL ARTWORK

**Both are the supplier's own boards with their VALUES edited, not redraws.**
This is the thing to know before touching either file.

They were briefly replaced (20 December 2026) by clean redraws built from
`spec-sheet.html` and `screen-size.html` in this folder. Those redraws were
correct and legible and they threw away the artwork: the macro photograph
behind the resolution tile, the prism, the chip render, the four
photographic screens receding into the perspective floor. **The redraws are
withdrawn and their two HTML files are deleted** — recover them from git
history if they are ever wanted (they were last present at `4334473`).

What ships instead is the original PNG with only its numbers changed:

| | was | now |
|---|---|---|
| `02-spec-sheet.png` | `0.9M-5M`, `35-200 Inch`, `1:1` | `1.0M-5.1M`, `40-200 Inch`, `1.15:1` |
| `09-screen-size.png` | `1.4–5 meters`, `Throw Ratio 1 : 1`, `35"`, ticks `0.9/1.5/2.5/5m` | `1.0–5.1 meters`, `Throw Ratio 1.15 : 1`, `40"`, ticks `1.0/1.9/3.2/5.1m` |

The two `-values.mjs` scripts are what made those edits, and they are the
editable source now. Each one takes the ORIGINAL board as input and writes
the edited one — so to change a figure again, change the string in the
script and re-run it against the original, never against the edited file:

```bash
# recover the untouched originals (they are not in the working tree)
git show 21d172e:public/media/iriz/detail/02-spec-sheet.png > /tmp/02.png
git show 21d172e:public/media/iriz/detail/09-screen-size.png > /tmp/09.png

node design-src/images/spec-sheet-values.mjs  /tmp/02.png public/media/iriz/detail/02-spec-sheet.png
node design-src/images/screen-size-values.mjs /tmp/09.png public/media/iriz/detail/09-screen-size.png
```

Both scripts END BY COUNTING PIXELS: every pixel they changed must lie
inside the regions they declare, and the spec board reports zero changed
anywhere else. That count is the guarantee that "only the values changed"
is true rather than intended — read it, do not skip it.

**Two things the edits do NOT fix, on purpose.** `09-screen-size.png` is a
SCALE DIAGRAM whose geometry is the supplier's: the smallest rectangle is
drawn at 35:200 against the 200" one while now labelled 40", and the tick
spacing along the floor was never metric. Both are in the original artwork,
and fixing either means moving drawn geometry — which is a redraw, which is
the thing that was withdrawn.

**THE THIRD SCREEN'S `75'` IS FIXED, and this paragraph used to say it
could not be.** It listed the single prime as a third unfixable defect
alongside those two, on the same reasoning: fixing it means a redraw. That
reasoning was right about the geometry and wrong about this. The tag is
TYPE, not drawn geometry — the same kind of thing the `35"` tag beside it
already is — so it needed one more stroke, not a rebuilt diagram. Section 3
of `screen-size-values.mjs` copies the tag's OWN prime stroke 6px to its
right (the pitch the `125"` and `200"` tags both use), so the second prime
is the artwork's own glyph at its own size and softness, with nothing
re-rendered and nothing inpainted. It changes **16 pixels**, and the
pixel-count check above is what says so.

## Rendering

Only `apps.html` is still rendered this way; the other two sources in
`images/` are the `-values.mjs` scripts above, which do not go through
`render.mjs` at all.

```bash
# a mock, full height, 1x for review
node design-src/render.mjs design-src/mocks/support.html scratchpad/support.png 1440 full 1

# a replacement asset, straight into public/. NOTE 1x, not the 2x this
# section used to say: every file in images/ declares its own output size on
# `html, body`, so the canvas IS the pixel size and a 2x render doubles it.
node design-src/render.mjs design-src/images/apps.html public/media/iriz/detail/11-apps-10000.png 1014 1551 1
```

The renderer serves the repo over a local HTTP server rather than opening
`file://`, because these documents reference real photographs up in
`public/media/` and Chromium will not load those cross-origin from a file URL.
It waits on `document.fonts.ready` and reports any 404 or page error, so a
missing photo fails loudly instead of rendering a hole.

## Rules

- **Only real photography.** Every product image must come from
  `public/media/`. Nothing here invents a render of the product.
- **Only claims the retail box makes.** 40"–200", 500 ANSI lumens, native
  1080p, Android 14, 4Ω 5W, AC 90–240V. If the box does not say it,
  it does not go in an image.
- **The throw ratio and the distances are not the box's.** The carton prints
  the screen range and no ratio, so `1.15:1` and the `1.0 m – 5.1 m` scale
  come from `SCREEN_MIN_IN` / `SCREEN_MAX_IN` / `THROW_RATIO` in
  `lib/iriz.js` — the THROW GEOMETRY block there is the source, and every
  distance in an image is its arithmetic, never a chosen number. Change a
  figure there and both `-values.mjs` scripts must be updated and re-run
  against the ORIGINAL boards: nothing binds them automatically, and
  `npm run test:throw` checks only that the scripts say the right thing, not
  that anyone ran them.
- **No third-party marks.** No Google TV, no Hey Google, no Netflix, Disney+,
  Prime Video, Spotify, YouTube or Play. An Android launcher drawn here uses
  generic tiles.
- **Match the original canvas.** A replacement keeps the file name, the pixel
  dimensions and the visual weight of what it replaces, so no layout
  downstream has to change.
- `tokens.css` is a copy. If it disagrees with `tailwind.config.js`, the
  config is right — re-copy rather than reconcile.
