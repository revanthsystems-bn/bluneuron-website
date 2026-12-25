@AGENTS.md

# What is live, and where

**`https://www.bluneuron.com` is served by Cloudflare Workers, deployed by
hand with wrangler.** That is the production site. Read this before
believing any sentence elsewhere in this file that says the live site runs
on Vercel — several do, they describe how it used to be, and they are being
corrected section by section rather than all at once.

**`cloudflare` IS THE RELEASE BRANCH BY CONVENTION, NOT BY MECHANISM, AND
IT IS NOT ALWAYS WHAT IS LIVE.** Four of the last several deploys were
built from a feature branch instead, this one included. All three branches were
brought level afterwards and currently match the live code — see the branch
note further down for exactly how far that goes — but nothing enforces it.
`npx wrangler deployments list` is the ONLY authority on what is actually
out there; a branch name is a guess.

**What is live right now: THE REVIEW WALL DIRECTLY UNDER THE HERO, WITH
FIVE GOOGLE REVIEWS AND A RATING BADGE, ON TOP OF THE CHRISTMAS & NEW YEAR
OFFER.** Worker version `337533e1-6284-40b2-9a74-6561575d0ed5`, deployed
26 December 2026 from the `reviews-top` branch (`npx wrangler deployments
list` is the authority). It carries everything `cb45ff1f` did — the offer
below is unchanged and still ends by itself on 31 December — and changes
the reviews section in four ways:

- **THE SECTION MOVED FROM LAST-BEFORE-THE-ASK TO FIRST-AFTER-THE-HERO.**
  It sat roughly nine screens down, past Highlights, the throw dial, the
  spec table, the showcase, the comparison and the long-form read. Most of
  this site's traffic is a phone arriving from an ad, so the one section
  not written by us was the one most often never reached. The order of the
  argument is now: here is the product, here are eight people who are not
  us saying it is good, and only then our own case for it.

- **FIVE GOOGLE REVIEWS JOIN THE THREE WHATSAPP MESSAGES, INTERLEAVED.**
  `lib/reviews.js` now carries a `type`, and THE TWO KINDS ARE DELIBERATELY
  NOT SYMMETRIC. A WhatsApp message is private and stays gated on a
  required, revocable `consent` boolean. A Google review is a PUBLIC post
  its author already published under their own name, so it carries NO
  `consent` key at all — not `true`, which would read as though somebody
  had been asked. `scripts/test-reviews.mjs` asserts the asymmetry from
  both sides: a Google entry that acquires a `consent` key fails, and so
  does a WhatsApp one that loses it.

  **THE `text` FIELD IS A QUOTATION. DO NOT EDIT IT.** Not the doubled full
  stop in vigneshwari's, not the missing apostrophe in vidyaraman's, not
  the mid-sentence capitals in saravanan's. The footer line promises the
  words are "shown exactly as posted" and anyone can open the profile and
  check in four seconds. The test holds its own independent copy of all
  five strings and fails on any difference; if it fails after an edit
  there, the edit is what is wrong.

- **A GOOGLE RATING BADGE IN THE HERO** — "G 4.9 ★★★★★ 43 Google reviews"
  — under the stats on a laptop and last in the phone column. It is
  `order-8`, BELOW the buy button and the links row, so it cannot cost
  either of them a pixel of the fold: measured at 320/360/375/390 after
  the deploy, the button and the links row land on the same pixel they did
  under `cb45ff1f`. See the GOOGLE_RATING note below — that number is
  hand-maintained.

- **ON A PHONE THE WALL IS A PINNED HORIZONTAL SCROLL.** The section sticks
  under the masthead and vertical scrolling slides the cards sideways, with
  the eyebrow, heading and rating pill pinned above them and a counter and
  progress bar below. Four screens for eight cards; scrolling settles on
  the nearest card. From 1024px it is an ordinary three-column CSS masonry
  with no pinning and nothing hijacked. Under `prefers-reduced-motion` the
  pinning is refused outright and the fallback is a native snap-scroll row
  with dots — which is ALSO the server-rendered and no-JavaScript state,
  built as the base rather than as a branch so none of the three is an
  afterthought.

  Google cards show the CAPTURE on a laptop and the post as REAL TEXT on a
  phone, because the captures are 606px of ~13px Roboto and that is about
  6px type in a 280px card. The words are in the DOM exactly once: the
  capture is `alt=""` + `aria-hidden` and the text block is `lg:sr-only`.

**`GOOGLE_RATING` IS A SNAPSHOT OF SOMEBODY ELSE'S LIVE NUMBER, AND NOTHING
UPDATES IT BUT A PERSON.** `lib/site-config.js` holds `rating: 4.9`,
`count: 43`, `asOf: '2026-12-25'`. Every route is prerendered and never
revalidated, so what is written there is what a visitor reads in February —
the page cannot discover that the count has moved and nothing will tell us
it has. **When Google's numbers change, edit those three fields by hand and
redeploy**, moving `asOf` to the day somebody actually looked. `asOf` is not
rendered; it exists so the next person can tell a number checked last week
from one that has been drifting since launch.

Three surfaces quote it — the hero badge, the section's pill and the "See
all 43 reviews on Google" link — and all three read it from that one
object. No component may type the figures: `test:reviews` fails any of them
containing `4.9`, `43` or `share.google` outside a comment.

**STILL NO `Review` OR `AggregateRating` JSON-LD, AND THE VISIBLE STARS ARE
NOT AN EXCEPTION TO THAT RULE.** Drawing a rating a named person gave on
Google is reporting; marking it up is asking Google to treat our page as
the authority for Google's own data, and self-serving testimonial markup is
called out as spam in its structured-data guidance. The full argument is at
GOOGLE_RATING in `lib/site-config.js`.

Verified against the live domain after the deploy: all 19 routes fetched
twice, **0 non-200 of 38**; `npm run test:reviews -- --rendered
https://www.bluneuron.com` passing **407 checks**, `test:offer` 99,
`test:amazon` 69; the hero badge present on phone and laptop with the right
href, `rel="noopener noreferrer"` and a 44px target; the masonry three
columns and eight cards at 1440 with all five captures drawn; the masthead
"Reviews" tab landing on `/#reviews` with the section top at y=80 against a
64px bar, from `/` and from `/specs`, phone and laptop; and the pinned wall
driven end to end at 320/360/375/390/768 — header visible at every step,
every card centred to within 1px, no page-level horizontal scroll, and the
page continuing cleanly after the last card.

**WHAT `cb45ff1f` CARRIED, AND WHICH THIS KEEPS**, is below. The consent
machinery, the masthead tab and the `?reviews=all` override are unchanged
in substance; the section they gate has moved and grown:

- **THREE REAL CUSTOMER MESSAGES, GATED ON CONSENT.** (They sat between
  `#why-iriz` and `#buy` when this was written; they are the first section
  after the hero now, interleaved with the five Google reviews — see the
  top of this file.) `lib/reviews.js` holds the messages and every rule
  about them; `components/reviews/ReviewsSection` draws them. Each WhatsApp
  review carries a REQUIRED `consent` boolean, `publishedReviews()` is the
  only way a component may reach the list, and the section returns `null`
  when that list is empty — no eyebrow, no heading, no frame, so the hero
  would butt straight onto Highlights. **That empty branch is now
  unreachable in practice**: the five Google reviews have no consent flag
  to withdraw, so the frame can no longer outlive its contents. It is kept
  for the rule it states, which is still about the WhatsApp three.

  **THAT IS NOT DECORATION. THESE ARE PRIVATE MESSAGES FROM NAMED PEOPLE.**
  Setting `consent: true` on a review is the act of publishing it. All three
  are `true` today because all three customers agreed; a fourth must not be
  added with `true` on the assumption that it will be fine. `verified` is a
  SEPARATE claim — it means we matched the sender to an order — and must
  never be set because a message merely sounds genuine. It is a
  WHATSAPP-ONLY field: a Google review is attributed by Google, and a
  "verified buyer" tick we awarded ourselves on top of that would be a
  claim about Google's data that we cannot support.

  **THE MASTHEAD "Reviews" TAB IS GATED ON THE SAME FACT**,
  `hasPublishedReviews()`, so the two cannot disagree. It is the only ANCHOR
  in `NAV_ITEMS` rather than a page, which is why it is `/#reviews` and not
  `#reviews`: a bare fragment scrolls to nothing from `/specs`. An
  unconditional tab would link to an id that is not on the page, and that
  fails SILENTLY — pressing it does nothing at all. `REVIEWS_HREF` is
  declared ABOVE `NAV_ITEMS` in `lib/routes.js` because `NAV_ITEMS` reads it
  during module evaluation; moved below, it is in its temporal dead zone and
  every page 500s on import.

  **`?reviews=all` SHOWS WITHHELD REVIEWS ON A PREVIEW AND IS REFUSED ON
  `bluneuron.com` AND `www.bluneuron.com`.** It is a HOSTNAME check read from
  `window.location` after mount, and it has to be both of those things. It
  cannot be a build flag, because deploys here are PROMOTIONS — the preview
  bytes and the production bytes are the same bytes. It cannot be
  `searchParams`, because that is a request-time API and would opt `/` back
  into dynamic rendering. It is moot while all three have consent; it exists
  for the next one that does not. What it does NOT do is keep withheld text
  off a visitor's machine: the module is imported by a client component, so
  every transcript is in the bundle, and the images are fetchable by URL
  whether or not anything links to them.

  **NO `Review` OR `AggregateRating` JSON-LD, AND NO STARS.** Deliberate.
  An aggregate rating derived from three hand-picked messages is a claim
  about every buyer made from evidence about three, and Google treats
  self-serving testimonial markup as spam. The words are indexed through the
  alt text, which carries the entire transcript.

  **THE IMAGES ARE A `<picture>`, NOT `next/image`.**
  `design-src/images/review-images.mjs` already strips every scrap of
  metadata, caps at 900px and encodes WebP + JPEG at q80, so an optimiser
  has nothing to add — and `next/image` on Cloudflare bills a unique
  transformation per (source x width x format) against a 5,000/month free
  allowance. Lazy, with intrinsic `width`/`height`: measured, the section
  adds no CLS.

  **THE FOOTER LINE DOES NOT CLAIM OUR REPLIES ARE HIDDEN**, because in two
  of the three screenshots they are plainly visible. A redaction notice that
  the image above it contradicts is the one sentence on the page a sceptic
  can check in a second. It now reads "WhatsApp messages shared with
  permission; numbers and names hidden. Google reviews shown exactly as
  posted." — and the second sentence is the harder promise of the two,
  which is why `text` in `lib/reviews.js` carries a do-not-edit banner.

  Measured on the live domain after the deploy: the nav is ONE ROW with no
  overlap at 1024/1152/1280/1440 — including the six-item case a Club member
  sees — "Reviews" is one line in the hamburger at 320/360/375/390, and
  pressing it from `/` and from `/specs`, on a phone and a laptop, lands the
  section top at y=80 against a masthead bottom of 65. `scroll-mt-20` is the
  bar's own 80px height; do not tune it in isolation.

  **REDUCED MOTION NOW ACTUALLY GETS NO SMOOTH SCROLL, SITEWIDE.**
  `components/SmoothScroll` already refused to mount Lenis under the
  preference, which was half the job — `html { scroll-behavior: smooth }` is
  CSS and applied anyway, so turning Lenis off is precisely what left the
  NATIVE smooth scroll running for the people who asked for less motion.
  `app/globals.css` now carries the matching
  `@media (prefers-reduced-motion: reduce)` override.

  `npm run test:reviews` is 130 checks — the consent gate from both ends,
  the nav order and its TDZ ordering, the reduced-motion rule, the name,
  date and alt lines, and the image files themselves (dimensions, EXIF, size).
  `--rendered <base-url>` adds the served-HTML part.

Verified against the live domain after the deploy, not only the preview:
`npm run test:reviews -- --rendered https://www.bluneuron.com` passing **130
checks** (including Part E, which confirms the tab is on `/`, `/specs`,
`/support` and `/legal/privacy` while `#reviews` is on `/` alone, that all
three messages and their transcripts are in the SERVER HTML, and that no
`aggregateRating` or `Review` schema is emitted), `npm run test:amazon --
--rendered` passing 69 assertions, `npm run test:offer -- --rendered`
passing 99, `assert:footer-links` clean over all 19 routes, `206 Partial
Content` still answered for both hero video files, and the nav and scroll
behaviour driven in a real browser at 320/360/375/390 and
1024/1152/1280/1440 — from `/` and from `/specs`, phone and laptop, with and
without `prefers-reduced-motion`.

`ui-audit` against this build is IDENTICAL to the run before it — same 21
layout entries, no new tap-target or overflow findings, and no serious or
critical axe violations — even though the homepage now carries a section
that was not there before.

**`0d3b04c2` IS STILL THE WHOLE OF THE COMMERCE BEHAVIOUR**, unchanged by
the deploy above, and it carried three changes of its own:

- **THE DIRECT PRICE IS A FUNCTION OF THE DATE, NOT A CONSTANT.**
  `DIRECT_OFFER` in `lib/site-config.js` holds three facts — `priceInr`
  14999, `label` "Christmas & New Year offer", `endsOn` `'2026-12-31'`
  (INCLUSIVE) — and `DIRECT_PRICE_AFTER_OFFER_INR` is 16999.
  `MARKETPLACE_PRICE_INR` is unchanged at 16999 and the ₹2,000 saving is
  computed, never typed. **`DIRECT_PRICE_INR` IS DELETED**, deliberately:
  eight surfaces imported it, and a single exported number cannot express
  an offer with an end date — every one of those imports would be right
  today and wrong on 1 January. `resolveDirectOffer(today)` replaces it and
  returns the price AND every sentence built from it.

  **THE BROWSER DECIDES, NOT THE BUILD, AND THAT IS THE WHOLE POINT.** Every
  route is prerendered and never revalidated, so a page built on 22 December
  is still served byte for byte in February. `app/layout.jsx` renders
  `istToday()` into the HTML as a prop so the first client render matches
  the server's exactly — reading the clock during render is a hydration
  mismatch on every day after the offer ends — and an effect then swaps in
  the real `Asia/Kolkata` date, re-checked when the tab regains focus.
  **So nobody has to deploy anything on the 31st.** At midnight IST the
  offer label, the strike-through, the "Save ₹2,000" line and the "Offer
  valid till 31 December 2026" line all disappear on a cached page.

  **FROM 1 JANUARY THERE IS NO DIRECT DISCOUNT AT ALL** — the after-offer
  price IS the marketplace price. Every surface drops the comparison rather
  than restating it smaller: `hasSaving` hides the strike-through, the
  saving line and the screen-reader sentence explaining them, and the panel
  relabels itself from "Direct-only price" to "Buy direct from BluNeuron",
  because "DIRECT-ONLY PRICE ₹16,999" above "Or buy on a marketplace at
  ₹16,999" contradicts itself in two adjacent lines.

  **PAGE TITLES AND META QUOTE THE AFTER-OFFER PRICE, NEVER THE OFFER**, and
  that is not an oversight. A `<title>` is baked by `next build` and nothing
  corrects it in a browser, so one quoting ₹14,999 would still quote it in
  February — the exact bait-and-switch the price rule exists to prevent.
  Understating the discount costs a few clicks and misleads nobody.

- **THE PHONE HERO NAMES THE STORES, AND THE LEAD SWAPS WITH THE OFFER.**
  Below `lg`, "Other stores" (a link that scrolled to the buy card) is
  replaced by `components/hero/HeroAlsoOn` — "Also on Flipkart · Amazon
  (₹16,999)", each store a direct link with the same `trackBuyClick`, the
  same `target="_blank"` and the same `rel="noopener noreferrer"` as the buy
  card. It shares one row with "See specs".

  `lib/hero-actions.js` owns the running order because two components need
  the same answer — `HeroBuyButton` draws the buttons, `HeroAlsoOn` lists
  whatever did not become one. While the offer runs the direct request
  leads; once `endsOn` has passed the first marketplace takes the lead back
  and the request drops to second, on its own, at midnight, on a cached
  page. The module imports nothing so `test:offer` can check the order in
  plain Node.

- **THE 75" TAG ON THE THROW GRAPHIC IS FIXED.** `09-screen-size.png`'s
  third screen read `75'` — a single prime, feet — where the other three
  use a double prime. Section 3 of `design-src/images/screen-size-values.mjs`
  copies the tag's OWN prime stroke 6px to its right (the pitch the `125"`
  and `200"` tags both use), so the new glyph is the artwork's own at its
  own size and softness: nothing re-rendered, nothing inpainted, **16 pixels
  changed**. `design-src/README.md` listed this as unfixable alongside two
  real geometry defects; that was right about the geometry and wrong about
  this, and the entry is corrected.

**`Code.gs` CHANGED IN A COMMENT ONLY, AND NEEDED NO REDEPLOY.** It already
formatted whatever `directPriceInr` arrived in the payload and typed no
price of its own, which is exactly what an offer with an end date needs — so
the deployed Web App is still correct and still matches this repository. The
website resolves the price per request (`app/api/buy-interest`) and per
event (`lib/buy-interest-track.js`), so the Sheet row, the alert subject and
the reported conversion value all follow the offer across the 31st with no
hand deployment. The header sentence that named ₹13,999 now names no price
at all, so it cannot go stale again. A copy of the file is on the Desktop as
`Code.gs - offer 14999.txt`; pasting it buys only the comment.

**THE FOLD, RE-MEASURED 22 DECEMBER 2026 WITH THE NEW HERO**, at exact
viewport sizes, no browser chrome, and identical in BOTH offer states:

| | button | links row |
| --- | --- | --- |
| 320x568 | +1px | -67px |
| 360x640 | **+79px** | **+21px** |
| 375x667 | **+98px** | **+40px** |
| 390x844 | +267px | +209px |

Unchanged at 360 and above from the measurement before this change. **The
right-hand column is the one to quote** — it is where the page runs out.
"See specs" and the store links now clear the fold at 360x640 and 375x667,
which they did not under the two-button hero. 320x568 loses 10px because the
line wraps there; it was already 57px under.

That +21px at 360x640 is the whole budget, and it is why the phone keeps
exactly ONE button in both states: a second 52px button costs 62px and a
second row of links costs 44px. "Secondary" on a phone is therefore a text
link. It is also why the "Also on" line is 13px while "See specs" stays
`text-sm` — measured, the pair is 302px against 312px of column at 360; at
14px it is 327px and does not fit. Every tap target is at least 44x44
("direct" is 36px of text, so `min-w-[44px]` pads it out).

Verified against the live domain after the deploy, not just the preview:
`npm run test:offer -- --rendered https://www.bluneuron.com` passing **99
checks** (including Part C, which drives ONE prerendered page with the
browser clock set either side of `endsOn`, and Part D, which does the same
to the phone hero at 360 and 375), `npm run test:amazon -- --rendered`
passing 69 assertions including Part C over all 19 routes, `206 Partial
Content` still answered for both hero video files, and the fixed
`09-screen-size.png` served at 754,361 bytes.

**ONE STALE EDGE COPY WAS SEEN IMMEDIATELY AFTER THE DEPLOY** — `/shop/iriz`
served the old `<title>` for a minute or two while the new body was already
being served elsewhere. A cache-busting query returned the correct title at
once and the plain URL followed. Expect it; it is propagation, not a bad
deploy. Check with `?cb=$RANDOM` before concluding anything is wrong.

Everything `fd2fcb3f` carried is still live and unchanged, and it carried
everything `96f84e0b` did:

- **THE SERIAL NUMBER IS REQUIRED, AND CHECK-LETTERED.** Label "Serial
  number" with the required asterisk, no "(optional)", hint "Printed on the
  sticker under the projector and on the box, e.g. IRZT6YA596W.". The rule
  is `parseRequiredSerial` in `lib/warranty.js`, which calls the Club's
  `parseSerial` (`lib/club-serial.js`) — one algorithm, so the warranty
  forms and the Club door cannot disagree about what a serial is. Two
  sentences, because there are two failures: "Enter the serial number from
  the sticker on your projector." for a blank and "That serial number
  doesn't look right — check the sticker and try again." for one that fails
  the check letter. Input is upper-cased and stripped of spaces and dashes
  as it is typed. **Enforced in `app/api/warranty-registration` and
  `app/api/warranty-claim` as well**, not only in the browser: both are
  public endpoints and both 400 a missing or failing serial before
  forwarding anything.

  **`Code.gs` IS NOT CHANGED BY THIS, DELIBERATELY.** The deployed script
  treats the serial as optional and holds one that IS given to the same
  check letter, so the website is strictly the stricter of the two and
  nothing gets past it that the Sheet would refuse.
  `scripts/test-warranty-serial.mjs` asserts that as a rule rather than an
  omission — `Code.gs` acquiring a required-serial flag fails the suite.

  **WHAT IT COSTS:** units sold before the carton labels existed have no
  printed serial, and their owners can no longer register on the website at
  all. That is the case the field was made optional for on 27 October. What
  they have is the care number the form offers on a failed submit, and the
  FAQ answer that used to call the serial optional now says the same.

- **AN INVOICE NUMBER IS ANY LENGTH FROM 1 TO 40**, and may contain spaces
  and `#`. The floor used to be four characters, which refused a dealer's
  bill book — it starts at `1` and reaches `57` before the year is out —
  with a message no customer could satisfy. The rule lives in
  `parseInvoiceNo` in `lib/warranty.js`, is shared by the form and both API
  routes, and is transcribed into `Code.gs`; `scripts/test-invoice-no.mjs`
  reads the three constants out of `Code.gs`'s source and fails if the two
  copies drift. The hint names no seller any more ("The bill or invoice
  number printed on your receipt.") and the placeholder leads with a short
  number.
- **A FAILED SUBMIT HANDS OVER THE CARE NUMBER.** Both support forms —
  registration and claim are one component — answer any post-validation
  failure with "We couldn't save this right now. Please call or WhatsApp us
  on +91 91509 94099 and we'll register it for you.", the number read from
  `primarySupportPhone()` and linked as `tel:`. It replaces a `formError`
  string that relayed whatever the submit path threw, every phrasing of
  which was "Please try again" — advice that cannot work when the server
  will refuse the next attempt for the same reason. The cause goes to
  `console.error` instead. Nothing the customer typed is cleared.

**THE APPS SCRIPT IS UP TO DATE.** It was redeployed by hand on 13 December
2026, so the deployed Web App now matches `Code.gs` in this repository: the
1-to-40 invoice rule and all four purchase sources, `Authorised dealer /
store` and `Other seller` included. The window in which the website accepted
registrations the Sheet refused is closed. Redeploying it is still Deploy →
Manage deployments → ✏️ Edit → Version: New version → Deploy, and still
NEVER "New deployment" — that mints a new `/exec` URL and the site keeps
posting at the old one. `Code.gs - for Yashwanth.txt` and
`How to update.txt` on the Desktop carry the file and those steps.

And everything `3e57b126` carried before that:

- **THE PHONE HERO LEADS WITH THE PRODUCT.** Below 1024px the order is
  eyebrow, wordmark, headline, the product card, the stats, then the two buy
  buttons and the specs link. The card used to be the SECOND grid item, so
  on one column the whole text block laid out above it: at 375x667 its top
  edge was at y=651 on a 667px screen. It is at y=253 now, and the eyebrow,
  wordmark, headline, card, stats and BOTH buy buttons are all above the
  fold.

  **THE FOLD FIGURES, RE-MEASURED 15 DECEMBER 2026, AND WHAT THEY ACTUALLY
  COUNT.** This file used to say "36px to spare at 375x667 and 17px at
  360x640" with nothing saying what was being measured. Both numbers are
  correct and both are BUTTONS ONLY — the bottom of the lowest buy button.
  The "See specs" link sits below them and is NOT on the first screen at
  either size. Measured against the live domain in Chromium at exact
  viewport sizes, no browser chrome:

  | | buttons only | including "See specs" |
  | --- | --- | --- |
  | 320x568 | -61px | -119px |
  | 360x640 | **+17px** | **-41px** |
  | 375x667 | **+36px** | **-22px** |
  | 390x844 | +205px | +147px |

  So the claim this file is entitled to make is the narrow one: the buy
  buttons clear the fold at 360x640 and above. It is not entitled to say the
  first screen is complete, and 320x568 — an iPhone SE 1st gen, 72px shorter
  than the stated floor — has never cleared it under either measure.

  **WHICH NUMBER TO QUOTE IN FUTURE: the right-hand column.** A visitor does
  not see a button boundary, they see where the page runs out; a figure that
  stops at the last button will keep reporting headroom that is not there.
  Re-measure both and write down which is which.
- **THREE TICK LINES UNDER THE PRICE** on the buy card, at every width:
  the warranty period, who delivers, and where support answers with the
  care number as a `tel:` link. All three are read from
  `lib/site-config.js` (`WARRANTY.label`, `sellersOr()`,
  `primarySupportPhone()`, `COMPANY.city`), so switching `AMAZON.live` off
  takes Amazon out of the delivery line with no edit on that component.

And everything `b04019c6` carried before that:

- **`AMAZON.live = true`, ASIN `B0HPL9PKP9`** — it replaces `B0HPG9T21G`,
  which was never public. A second buy button on every buy surface, and
  every "where to buy" sentence naming both sellers. **The listing was
  confirmed public on 1 December 2026** by a person opening it logged out;
  it shipped on 27 November unverified and was the one outstanding
  precondition on this site for four days.
- **A hero with both store buttons** — Flipkart primary, Amazon secondary,
  stacked full width on phones — and "See specs" below them as a text link.
- **A masthead "Buy now" pill**, one size on every device.
- Everything `094f0de3` carried before that: the Google Ads conversion ID on
  the GA4 tag, and the customer care number +91 91509 94099.

**THE HERO CHANGED WITH `0d3b04c2`** and the section below is now HISTORY,
not a description of the live site. It records the two-button hero as it
stood from `3e57b126` until 22 December 2026. The live phone hero has ONE
button whose identity depends on the date, and a row of named store links
under it; the current fold figures are in the table near the top of this
file, and they are the ones to quote. `/` is still prerendered.

**THE LAPTOP AND DESKTOP HERO DID NOT CHANGE**, and that was measured rather
than asserted before the deploy: at 1440x900 the eyebrow, wordmark,
headline, both buttons, the specs link, the stats, the card and the lens all
land on the same pixel they did under `b04019c6`. Every class the phone
layout added is an `order` an `lg:` variant cancels, a margin whose `lg:`
variant restates the shipped value, or a hook with no rule outside one
`max-width: 1023px` block in app/globals.css.

Verified against the live domain after the `fd2fcb3f` deploy, not just the
preview: `npm run test:amazon -- --rendered https://www.bluneuron.com`
passing 37 assertions including Part C over all 19 routes, `206 Partial
Content` still answered for both hero video files, and BOTH warranty forms
driven in a real browser on www.bluneuron.com — 30 assertions covering the
label with no "(optional)", `aria-required`, the hint and the placeholder,
a blank refused as missing, `IRZT6YA596X` refused as invalid, a lower-case
spaced serial normalised in the field, and `IRZT6YA596W` getting past the
form.

**NO TEST ROW EVER REACHED THE LIVE SHEET**, and that is a property of how
it was verified rather than luck: `/api/warranty-**` and `api.web3forms.com`
were intercepted in the browser, so even the accepted case ends at the
care-number fallback instead of writing. The routes' own enforcement was
proved separately, by POSTing seven bodies to the PREVIEW that are each
missing or failing the serial — every one 400s before the route forwards
anything, so none could reach the Sheet either. **Do not verify any of this
by letting a real submit through.**

At source level: test:serial 40 (new), test:invoice 33, test:codegs 62,
test:club-serial 47, test:amazon 32, check:production, validate:seo, and a
clean build with every route still prerendered.

**THE ROLLBACK TARGET IS THE PREVIOUS DEPLOY — AND IT IS ONLY SAFE UNTIL
31 DECEMBER 2026:**

```bash
npx wrangler rollback cb45ff1f-d516-4487-8f52-022dc4570c6f
```

That puts the reviews section back where it was — last before `#buy`, three
WhatsApp screenshots, no Google reviews, no hero rating badge — and leaves
everything else exactly as it is: the Christmas & New Year offer at ₹14,999,
the phone hero, the warranty forms, Amazon, the Ads tag. `cb45ff1f` is the
version this one was built on top of, so nothing else moves.

`0d3b04c2-dce8-41c2-9d09-08e0c82a84e6` is two versions back and removes the
reviews section and the masthead "Reviews" tab entirely. Same offer
machinery, so it is also safe until the 31st.

**THE RISK THIS DEPLOY CARRIES IS PEOPLE, NOT A PRICE, AND THERE ARE NOW
TWO KINDS OF THEM.**

Three real customers' WhatsApp messages are on the homepage, published
because each of them agreed. If any one of them changes their mind, the fix
is ONE FIELD: set `consent: false` on that review in `lib/reviews.js` and
deploy. Do not reach for a rollback for this — a rollback would also remove
the other seven, and from 1 January it would be actively wrong (see below).
The privacy policy promises removal on request at support@bluneuron.com, so
this is a commitment with a name on it rather than a content edit.

Five named Google reviewers are quoted as well. Those posts are public and
were not published by us, so there is no consent flag to withdraw — but a
removal request still gets honoured the same way, by DELETING the entry
from `lib/reviews.js` (and its two image files, and its strings from
`scripts/test-reviews.mjs`, which holds an independent copy). The section
renders whatever is left, so removing one is a one-entry edit; it is only
when the list empties entirely that the whole frame disappears.

**DO NOT ROLL BACK ON OR AFTER 1 JANUARY WITHOUT READING THIS.** The rule
has survived another deploy and the ids have all shifted by one. `cb45ff1f`
and `0d3b04c2` are safe to roll back to only while the offer is running:
both carry the same self-ending offer machinery this version does, so
before the 31st they simply revert the reviews work. The DANGER is going
back further — `fd2fcb3f` and everything before it has NO offer machinery
and a flat ₹13,999 direct price, so rolling back to one of those after the
31st puts a price nobody intends to honour on the live site. After the
31st, the safe correction is a new deploy, not a rollback.

`fd2fcb3f-7eb8-4e83-bdd9-f834376983f7` is three versions back and is the
pre-offer version: a flat ₹13,999 direct price, the old phone hero ("Other
stores" instead of named links) and the `75'` typo on the throw graphic.
Read the paragraph above before using it.

`96f84e0b-339f-4040-ae8f-e01c077a474e` is four versions back and makes the
serial OPTIONAL again on both forms.

`3e57b126-6d25-4049-81bf-af84f94affbb` is five back and takes the
invoice rule and the fallback message with it.
`b04019c6-1417-4680-b308-b5dc9d6ca312` is six back and is the older hero
rollback — the card under the copy on a phone, no tick lines under the
price. Nothing outstanding points at either.

`094f0de3-6ff3-46a7-9749-c5a14e138649` IS NO LONGER AN OUTSTANDING ROLLBACK
TARGET, and this file said for weeks that it was. It is the Flipkart-only
version, kept in reach while nobody had confirmed that ASIN `B0HPL9PKP9`
was public to a logged-out customer — `curl` gets a captcha from Amazon, so
the check could only ever be a person opening
<https://www.amazon.in/dp/B0HPL9PKP9> in a private window. That was done on
1 December 2026 and the listing is public. The version stays listed as
history, not as a plan.

**THIS DEPLOY WAS BUILT AND DEPLOYED FROM `reviews-top`, WHICH IS THE
FOURTH TIME RUNNING A FEATURE BRANCH HAS BEEN THE SOURCE OF PRODUCTION.**
The live Worker came off `reviews-top`, because "approve live" authorises
the deploy and moves nothing into either branch. `cloudflare` and `main`
were therefore BEHIND production until a separate and explicit instruction
fast-forwarded both. That is the intended sequence, not a slip: the deploy
and the branch move are two decisions and they are authorised by two
different phrases. Treat it as the normal shape of a release here rather
than as something to tidy up.

**IT WAS A PROMOTION OF AN ALREADY-VERIFIED PREVIEW, WITH NO REBUILD
BETWEEN CHECKING AND SHIPPING.** `wrangler versions upload` put
`337533e1` up at a preview URL, it was driven there, and `wrangler
versions deploy 337533e1@100` then sent production traffic to those exact
bytes. Prefer that over `wrangler deploy` whenever a preview has already
been checked — a rebuild between verifying and shipping is a rebuild
nobody looked at.

**A PREVIEW VERSION THAT HAS BEEN HAMMERED WILL START RETURNING 500s, AND
IT IS NOT YOUR BUILD.** Worth writing down, because it cost hours to chase.
A `*.workers.dev` preview version degrades under sustained automated load
and begins answering a few percent of requests with a bare `Internal
Server Error`; re-uploading the SAME COMMIT produces a healthy version, and
a control built from `main` degrades in exactly the same way once it has
had the same traffic. Two uploads of one commit measured 5/60 and 0/60 in
the same interleaved run. So: if a preview starts 500ing mid-verification,
re-upload and carry on — and do not conclude anything about the code from
it. Deployed production versions have not shown this.

**WHERE ALL THREE STAND, 26 December 2026:** `reviews-top`, `cloudflare`
and `main` are all on the SAME commit and all pushed to `origin`. Both
moves were genuine fast-forwards — the reflog records `merge reviews-top:
Fast-forward` on each, no merge commit and no force.

NO HEAD SHA IS WRITTEN DOWN HERE, deliberately, because every edit to this
file moves it and a recorded head is stale the moment it is recorded. The
stable number is the DEPLOYED one: version `337533e1` was built from
`d3a56d2`. Everything the branches carry beyond that commit touches **this
file and nothing else**, so the three of them hold the deployed application
code exactly and differ from production only in documentation. Check it
with `git log --oneline d3a56d2..main --name-only` rather than by trusting
a SHA in prose.

THE AGREEMENT IS A SNAPSHOT, NOT A GUARANTEE. Nothing enforces it — Workers
Builds is not connected, every deploy is a hand-run `wrangler` command, and
the next one from a feature branch breaks the match again. If a branch name
and `npx wrangler deployments list` ever disagree, believe the latter. It
has now happened twice (see `f4adc2df` from `club-v1`, below), so treat it
as normal rather than as a mistake to undo.

`reviews-top` was fast-forwarded into both `cloudflare` and `main` AFTER
its deploy, on an explicit instruction — so all three branches carried that
code and all three were pushed to `origin`. `reviews`, `serial-required`,
`invoice-any-length` and `hero-mobile-b` were handled the same way, on 25
December, 20 December, 13 December and 1 December. The deploy itself is authorised separately, as "approve live",
and that phrase moves nothing into either branch.

**Flipkart stays the first and primary button, deliberately.** The order is
`MARKETPLACES` in `lib/site-config.js`, and it is the render order every buy
surface maps over: index 0 gets `.btn-primary` (the white pill) and the rest
`.btn-secondary`, so that array decides which store is the loud one
everywhere at once. `SELLERS` is the other way round ("Amazon and Flipkart")
because the prose wants that order; the two lists are separate on purpose,
and the comment on each says which it is.

It mattered more when `components/hero/HeroBuyButton` rendered
`buyDestinations()[0]` **and nothing else** — one button, so reordering the
array for the prose silently rewrote the homepage hero's only call to
action. **That is no longer how the hero works** (see below), but Flipkart
first is still what makes switching Amazon on additive rather than a
promotion, so the array's order is still load-bearing and still commented.

**THE HERO SHOWS BOTH STORES, and the masthead pill says "Buy now".** Live
since `b04019c6`, and the detail behind the summary above:

- `HeroBuyButton` renders one button per listed marketplace — "Buy on
  Flipkart" primary, "Buy on Amazon" secondary — instead of just the first.
  **Stacked full width, one per row, below `lg`**; side by side from 1024px.
  52px tall, 16px label, at every width. "See specs" moved below them and is
  a text link now, not a third pill. Measured 15 December 2026: both buttons
  sit above the fold at 375x667 (+36px), 360x640 (+17px) and 390x844
  (+205px), and NOT at 320x568 (-61px); the "See specs" link below them is
  below the fold at every size except 390x844. No horizontal scroll at 320.
  The full table, and the note on which figure to quote, is under **THE
  PHONE HERO LEADS WITH THE PRODUCT** above.

  THE BREAKPOINT MOVED FROM `sm` TO `lg` with `3e57b126` — everything under
  1024px is the stacked one-column hero now, so a 768px tablet gets the
  phone layout rather than the row. **The 52px is not negotiable**: when the
  first screen did not fit, what gave way was the card (76% of the column),
  the stats (one row of four instead of a 2x2 grid) and 8px of the section's
  top padding. Never the buttons.
- The masthead CTA is **"Buy now"**, h-46px / `text-sm` bold / `px-[22px]`,
  the same size on a phone as on a laptop. It used to be a `text-xs` chip
  carrying `hidden sm:inline-flex` — i.e. **no buy affordance in the bar on
  a phone at all**, which is the device most visitors arrive on. The label
  is passed from `components/Header.jsx`, not changed in
  `components/buy/BuyButton`, whose `children = 'Buy'` default still serves
  the sticky bar and /shop/iriz.

The one thing not verifiable from here: whether that ASIN is public to a
logged-out customer. `curl` gets a captcha from Amazon, so **somebody has to
open <https://www.amazon.in/dp/B0HPL9PKP9> in a private window**. It shipped
on 27 November without that check and is still unconfirmed; the rollback
target for it is `094f0de3`, above. The block comment on `AMAZON` says the
same thing and says why.

IT WAS PROMOTED, NOT REBUILT — `337533e1` as well as the six before it.
`wrangler versions upload` put the version up as a preview, it was verified
there, and `wrangler versions deploy <id>@100` then sent production traffic
to those exact bytes. That is worth preferring over `wrangler deploy`
whenever a preview has already been checked: a rebuild between verifying and
shipping is a rebuild nobody looked at. `npx wrangler deployments list`
remains the only authority on what is actually out there.

THE PREVIOUS DEPLOY DID NOT COME FROM `cloudflare` — version `f4adc2df` was
built and deployed from `club-v1`, with `cloudflare` brought up to match
afterwards rather than before. That is no longer the live version, but the
lesson holds: if a branch name and `wrangler deployments list` ever disagree,
believe the latter.

- **Vercel no longer serves the domain.** A Vercel deployment may still
  exist and still build, but nothing a visitor sees comes from it.
- **`main` is not live, though it does carry the live code.** It was caught
  up to the live Worker on 2026-12-01, as it was on 2026-10-31 and
  2026-10-30 — but only ever on a separate, explicit "ship to main", because
  the deploy itself was authorised as "approve live" and that phrase moves
  nothing into `main`. Nothing deploys from `main` and merging into it still
  ships nothing. `iriz-launch` is older than all of this and is not live
  either.

  **`main` DOES carry `wrangler.jsonc`, `open-next.config.ts` and
  `custom-worker.js`** — it has since the first fast-forward, because they
  are tracked files like any other. So "nothing deploys from `main`" is a
  rule about who runs what, NOT a thing the repository enforces: a
  `wrangler deploy` run from a `main` checkout would work. See the warning
  under *Connecting the branch (Workers Builds)*.
- **Workers Builds is not connected to the repo.** Pushing to `cloudflare`
  does **not** redeploy. Every deployment is a manual `wrangler deploy` from
  a developer's machine, which means a `wrangler deploy` run here changes
  the live site immediately — treat it as shipping, and confirm before
  running it. `npx wrangler deployments list` shows what is actually out
  there.
- **The Google Apps Script is up to date, and it is still the one thing
  here that deploys by hand.** It was an older version than `Code.gs` for
  weeks — refusing the `Authorised dealer / store` and `Other seller`
  purchase sources with a 502, and refusing an invoice number shorter than
  four characters — and it was redeployed on 13 December 2026, so it now
  matches this repository. Nothing in a `wrangler deploy` touches it:
  changing it means Deploy → Manage deployments → edit → Version: New
  version in the Apps Script editor, never an edit here. `npm run
  test:codegs` and `npm run test:invoice` check what `Code.gs` SAYS; only a
  person can check what is deployed.

## Building locally on this machine

Two things differ from a clean checkout, and both look like project bugs:

- **Node 22 for anything touching wrangler — and for `npm run test:amazon`.**
  The system Node is 20, and wrangler refuses to start below 22. A portable
  Node 22 lives at
  `C:\Users\MEENA\AppData\Local\node22\node-v22.23.3-win-x64\` — prepend
  **that** to `PATH`, not its parent. `node22\` alone is the extraction
  folder and contains no `node.exe`, so putting it on `PATH` fails with
  `Wrangler requires at least Node.js v22.0.0` and looks exactly like Node 22
  not being installed. `next build` itself is fine on Node 20.

  ```bash
  export PATH="/c/Users/MEENA/AppData/Local/node22/node-v22.23.3-win-x64:$PATH"
  ```

  `test:amazon` needs it for a different reason, and the failure does not
  mention Node at all: the test spawns a probe that imports
  `lib/site-config.js`, a `.js` file holding ESM in a package with no
  `"type": "module"`. Node 22 detects the module syntax and loads it; Node 20
  parses it as CommonJS and dies with `SyntaxError: Unexpected token
  'export'` pointing at line 49 of the config. That reads as a broken config
  file, which is why it is written down here. Same `PATH` line fixes it.
- **`.env.local` overrides `.env.production`.** Next loads `.env.local` at
  higher priority, and the local one sets `NEXT_PUBLIC_META_PIXEL_ID` and
  `NEXT_PUBLIC_WEB3FORMS_KEY` to EMPTY — so `scripts/assert-build-env.js`
  aborts a build that would otherwise pass. **Never edit `.env.local`.**
  Source the committed public values for the build instead:

  ```bash
  set -a; . ./.env.production; set +a
  ```

# Working rules

- **Work on feature branches.** Never commit directly to `main`.
- **Never push to `main`**, and never merge into it, without an explicit
  "ship to main". `main` is not the live branch any more, but it is still
  the repository's trunk and still not somewhere to push unasked.
- **Never deploy to production without being asked.** `wrangler deploy` on
  the `cloudflare` branch IS production. Use `wrangler versions upload` for
  a preview URL instead.
- **Never force-push.** Any branch, any time.
- **Never commit `.env.local`**, or any file holding a real secret.
  `.env.example` is committed and holds variable NAMES only.
- **Never commit the launch video** (`Launch video  2.mov`, ~65 MB). It is
  not tracked and must stay that way — it would push the repo past the
  100 MB upload limit GoDaddy enforces. Large media belongs in
  `public/media/` only when it is genuinely needed by a page, and compressed
  (see the existing `iriz-loop.mp4` / `.webm` pair at under 1 MB each).

# Hosting: GoDaddy Node.js (`godaddy` branch)

The live site runs on **Cloudflare Workers from `cloudflare`** — see *What is
live, and where* at the top of this file. The `godaddy` branch is the
GoDaddy Node.js Hosting build, and everything in this section exists because
GoDaddy's deployment model differs from Vercel's in ways that fail silently
rather than loudly. The site must keep working on **both** — nothing here may
be a GoDaddy-only hack that breaks the Vercel deploy.

## Start script, PORT and 0.0.0.0

```json
"start": "next start -H 0.0.0.0"
```

The host assigns a port through the `PORT` environment variable and proxies
to it. Two things make this work:

- **`PORT` is read by Next itself.** In Next 16 the `next start` port option
  is declared `.default(3000).env('PORT')`, so `PORT=4000 npm start` listens
  on 4000 with no flag. **Do not** write `-p ${PORT:-3000}` — that is POSIX
  shell expansion, and npm runs scripts through `cmd.exe` on Windows, where
  it is passed through as the literal string `${PORT:-3000}` and the server
  fails to start. Relying on the env var is the cross-platform spelling.
- **`-H 0.0.0.0` binds all interfaces.** Next's default already binds all
  interfaces, but it is stated explicitly because a server bound to
  `127.0.0.1` is unreachable from the host's proxy and the symptom is a
  502 with nothing in the application log.

`PORT` cannot be set in a `.env` file — the HTTP server binds before any of
them are read.

## dependencies vs devDependencies

**GoDaddy runs `npm install --production`, so `devDependencies` are never
installed.** Anything needed to **build** or **run** the site must be in
`dependencies`, even when every other project in the world calls it a dev
tool:

- `tailwindcss`, `postcss`, `autoprefixer` — `postcss.config.js` requires all
  three by name at build time. Left in `devDependencies` the build fails with
  `Cannot find module 'tailwindcss'`; or worse, on a host that tolerates it,
  succeeds and serves the site with no CSS at all.
- `sharp` — `next/image` optimisation at runtime. Next declares it as an
  *optional* dependency, which is exactly why it is declared here
  *explicitly*: an optional dependency is skipped silently on any install
  that can't build it, and the failure surfaces later as unoptimised images.

`devDependencies` is for things that only ever run on a developer's machine —
`playwright` and test tooling. **Check this before adding any dependency:**
"would `npm install --omit=dev && npm run build` still pass?"

Prove it, don't assume it:

```bash
rm -rf node_modules
npm install --omit=dev
npm run build
PORT=4000 npm start
```

## Build-time environment variables

`NEXT_PUBLIC_*` values are **inlined into the browser bundle by `next build`**
— they are not read at runtime. GoDaddy loads environment variables "when
your app starts", which may be *after* the build, so setting them only in the
GoDaddy panel can produce a build that is already missing them: a site that
boots perfectly and has no pixel and a signup form that rejects every
submission, with nothing in the log to say so.

So the build refuses to run without them. `scripts/assert-build-env.js` is
called from `next.config.js` at `PHASE_PRODUCTION_BUILD` and throws:

- `NEXT_PUBLIC_META_PIXEL_ID` — **required**
- `NEXT_PUBLIC_WEB3FORMS_KEY` — **required**
- `NEXT_PUBLIC_GA_ID` — **optional**; empty means Google Analytics simply
  does not load. A reporting gap is not a broken site.

The intended fallback is a committed `.env.production` on this branch, so the
build carries its own values and does not depend on when the host injects
them. **Public, browser-visible values ONLY** — a `NEXT_PUBLIC_` value is in
the page source of every visitor's browser, so committing one leaks nothing.
A real secret (an API key with privileges, a payment gateway secret, a
database URL) must **never** go in it, and `.env.local` stays gitignored on
every branch.

Note that `.gitignore` lists `.env.production`, so committing it needs a
deliberate negation (`!.env.production`) on this branch — that friction is
the point, and the file must be read line by line before it is added. Until
then, pass the values in the environment at build time:
`NEXT_PUBLIC_META_PIXEL_ID=... NEXT_PUBLIC_WEB3FORMS_KEY=... npm run build`.

## Upload size and what ships

- **Under 100 MB**, excluding `node_modules/`, `.next/` and `.git/`. Tracked
  files are currently ~12 MB; the headroom is for `public/media/`.
- **Never upload `node_modules/`.** The host installs it. Uploading one built
  on Windows ships the wrong native binaries for `sharp` and Next's SWC.
- **Never upload `.next/`.** The host builds it.
- `screenshots/` is a local working folder, gitignored, and ~34 MB. It must
  stay untracked.

## Persistent files and app count

- **Writable, persistent files live in `public/assets/` only.** Anything the
  app writes anywhere else is on ephemeral storage and is lost on the next
  restart or redeploy. This site writes nothing today — it has no backend and
  no uploads — so this is a constraint on future work, not a current
  dependency.
- **One Node application per hosting plan.** There is no second process to
  put a worker, a cron job or a separate API in. Anything like that has to
  live inside this app (a route handler, `instrumentation.js`) or move off
  the host entirely — which is what Web3Forms already does for form delivery.

## Analytics, per host

`@vercel/analytics` only reports to the dashboard of a Vercel deployment, so
`app/layout.jsx` renders `<Analytics />` **only when `process.env.VERCEL` is
set** — a variable Vercel sets itself, read and never configured. Google
Analytics 4 (`components/GoogleAnalytics`) is the host-independent
replacement and runs in **every** place. Keep both — but note which one
carries the live site now: GA4 is the only analytics on Cloudflare Workers,
so **dropping GA would blind production**. The Vercel one reports only from
a Vercel deployment, which no longer serves the domain.

# Hosting: Cloudflare Workers (`cloudflare` branch)

**`cloudflare` is the branch that serves the live site**, via the official
OpenNext adapter (`@opennextjs/cloudflare`). The site must keep working on
**all three** — nothing here may be a Cloudflare-only hack that breaks the
Vercel deploy or the GoDaddy one. `npm run build` and `npm start` remain the
Vercel/Node entry points and are untouched by this section.

Cloudflare Workers is not a Node host. There is no long-lived process and no
filesystem, so `npm start` means nothing here: OpenNext compiles the Next
server into a single Worker script plus a directory of static assets.

`main` in `wrangler.jsonc` points at `custom-worker.js` — a committed
wrapper that imports the generated `.open-next/worker.js` and delegates
everything to it except the range-served video files. Nothing else is source:
the generated worker, the server bundle and the assets are all build output.

## The files, and what each one is for

- **`wrangler.jsonc`** — the Worker's own config: name, entry point,
  compatibility date and flags, bindings. Every field carries a comment
  saying why it is there; read it before changing any of them.
- **`custom-worker.js`** — the Worker entry point, and the only hand-written
  runtime code on this branch. It exists for one reason: answering `Range:`
  requests for the hero video with a real `206`. See **Range requests** below.
  It is invisible to the other two hosts — only `wrangler.jsonc` references
  it, and `wrangler.jsonc` exists only here.
- **`open-next.config.ts`** — the adapter's config. The filename is fixed by
  the CLI, which compiles it with esbuild, so it is TypeScript in a project
  with no `typescript` dependency. Next's TypeScript detection only scans
  `app/`, `pages/` and `src/`, so a root-level `.ts` file does **not** flip
  `next build` into TypeScript mode. Verified; re-verify if it ever moves.
- **`.env.production`** — committed, as on `godaddy`, for the same reason.
  See **Build-time environment variables** above.

`.open-next/` and `.wrangler/` are build output and local state. Both are
gitignored and neither is ever committed or uploaded by hand.

`npm run cf-typegen` writes `cloudflare-env.d.ts` — the binding types, and
~625 KB of generated workerd runtime types with them. It is **gitignored**,
not committed: nothing here consumes it (no TypeScript, no tsconfig), and
committed it would only re-churn on every wrangler bump. Run the script when
you want the types; delete the file when you don't.

## `nodejs_compat` is not optional

```jsonc
"compatibility_flags": ["nodejs_compat", "global_fetch_strictly_public"]
```

Next's server reaches for `node:stream`, `node:buffer`, `node:async_hooks`
and `node:crypto` on every render. Without `nodejs_compat` the Worker throws
at **import** time — before it serves a single request — so the symptom is
every route failing at once, not one slow page. The compatibility date must
also be `2024-09-23` or later, for the same reason. Do not "tidy" either
field.

## Build-time environment variables, again

Same rule as GoDaddy, same reason: `NEXT_PUBLIC_*` values are **inlined by
`next build`**, so they must exist when Cloudflare runs the build, not when
the Worker starts. `scripts/assert-build-env.js` runs inside the OpenNext
build — it calls `next build` internally, at `PHASE_PRODUCTION_BUILD` — and
still refuses a build missing `NEXT_PUBLIC_META_PIXEL_ID` or
`NEXT_PUBLIC_WEB3FORMS_KEY`.

The committed `.env.production` is what satisfies it, so a Workers build
needs **no environment variables configured in the Cloudflare dashboard at
all**. Setting them there too is harmless and makes them visible in the UI,
but a dashboard value is not a substitute: the file is the thing that cannot
be forgotten.

Workers **runtime** variables (`vars`, secrets) are useless for these three.
Nothing reads them at runtime; they are already baked into the bundle.

## Worker size: 64 MiB, not 3 MiB

**Since 2026-09-04 Cloudflare checks only the UNCOMPRESSED bundle size, and
the limit is 64 MiB on both the Free and Paid plans.** The old limits — 3 MiB
gzipped on Free, 10 MiB on Paid — are gone. Any guide or prior instruction
citing 3 MiB is out of date. Wrangler still prints a `gzip:` figure; it is
informational and no longer a limit.

Measured on this site:

```
Total Upload: 5342.68 KiB / gzip: 1119.17 KiB
```

That is ~5.2 MiB against a 64 MiB ceiling — about 8% — and also well under
the retired 3 MiB gzip rule. **The Free plan is sufficient; the $5 Workers
Paid plan buys nothing we need for size.** Nearly all of the 5.2 MiB is
Next's own compiled server runtime and React's server renderers.
`three`, `framer-motion`, `lucide-react` and `sharp` contribute nothing
measurable: they are client-side, or unused on this host.

Re-measure rather than guess:

```bash
npx opennextjs-cloudflare build
npx wrangler deploy --dry-run --outdir .wrangler/dry-run
```

## Large media must stay a static asset

`public/` is ~12 MB, most of it product photography and the hero video in
`public/media/iriz/video/`. OpenNext copies all of it, plus Next's
`/_next/static/**`, into `.open-next/assets/`, which is uploaded **beside**
the Worker and served from the edge:

- Those bytes do **not** count toward the Worker size limit.
- Requests that hit an asset do **not** invoke the Worker. On both plans they
  are free and unmetered, with no egress charge. The one exception is the two
  video files, deliberately routed through the Worker for byte ranges — see
  **Range requests** below. Their *bytes* still live in the assets, so the
  size rule above is unaffected.

So large media belongs in `public/`, exactly as it does today. It must never
be imported into a server component as data or inlined as a `data:` URI —
that moves it into the Worker bundle and bills every request for it.
Verified: no image or video bytes appear in the Worker bundle, and the files
served by the Workers runtime are byte-identical to the originals. The
per-file asset limit is 25 MiB, which the 723 KB video is nowhere near.

## next/image, and what it costs

`next/image` works unchanged — no loader file, no component edits. The
adapter implements Next's `/_next/image` endpoint on top of the Cloudflare
**Images binding** declared in `wrangler.jsonc`, which is the approach
OpenNext recommends. Verified in the Workers runtime: a 799 KB source PNG
comes back as 5.8 KB / 10.6 KB / 17.3 KB AVIF at widths 640 / 1080 / 1920,
honouring the `formats` and `qualities` already set in `next.config.js`.

**It is not unconditionally free.** Cloudflare bills *unique*
transformations: 5,000 per month free, then an Images Paid plan at $0.50 per
1,000. A unique transformation is one (source image x width x format x
quality) combination, cached for 30 days — it is **not** per request, so
traffic volume does not move the number. This site has roughly 20 optimised
images, which at Next's widths and the two configured formats is a few
hundred combinations a month: comfortably inside the free allowance.

What would break that is adding many images at once, or ever accepting
user-supplied image URLs. **If the allowance is exceeded, the free fallback
is to pre-generate the variants at build time** — `sharp` is already a
dependency — and serve them from `public/` via a custom loader. The crude
version is `images.unoptimized = true`, which ships the originals; several
detail PNGs are over 1 MB, so that is a last resort, not a plan. Do not
switch to `/cdn-cgi/image` as a "free" workaround: same product, same bill.

Unsupported by the Images binding, and unused here: `images.minimumCacheTTL`
and `dangerouslyAllowLocalIP`.

## Range requests: the hero video on iOS

**Confirmed on the live deployment, and fixed.** Workers Static Assets
answers a `Range:` request with **`200` and the whole file**, not `206
Partial Content`, and sends no `Accept-Ranges` header. It did this on
www.bluneuron.com for both `iriz-loop.mp4` and `iriz-loop.webm` — a 2-byte
range came back as all 739,869 bytes — so the earlier "only seen in the local
runtime, re-verify once live" note is settled: the local runtime was right.

Chrome and Firefox tolerate it and play the video. **iOS Safari requires
`206` for `<video>`** and shows the poster or a blank player instead.

The fix is `custom-worker.js`, reached through two `run_worker_first` rules in
`wrangler.jsonc`:

- `"run_worker_first": ["/media/*.mp4", "/media/*.webm"]` sends **only** those
  paths to the Worker ahead of the asset worker. The wildcard matches deep
  paths, so `/media/iriz/video/iriz-loop.mp4` is covered.
- The Worker reads the bytes back out of the `ASSETS` binding and slices
  them, so the videos are still ordinary static assets — uploaded beside the
  Worker, out of the Worker size budget, never inlined into the bundle.
- It answers `206` with `Content-Range`, `Accept-Ranges: bytes`, an explicit
  `Content-Type`, a 30-day `Cache-Control`, and the asset's own `ETag`
  passed through; `416` for an unsatisfiable range; and a plain `200` for a
  request with no `Range`, a multi-range header, or a non-matching
  `If-Range`.

Verified live, both files, cold and repeated:

```bash
curl -s -o /dev/null -D - -H "Range: bytes=0-1" \
  https://www.bluneuron.com/media/iriz/video/iriz-loop.mp4 | head -5
# HTTP/1.1 206 Partial Content
# Content-Range: bytes 0-1/739869
# Accept-Ranges: bytes
```

Two consequences worth knowing before touching any of it:

- **Those two paths are now billed Worker invocations**, not free asset
  hits, and `CF-Cache-Status` disappears from their responses — the Worker
  runs ahead of the cache. That is a fine trade for two files and would not
  be fine for all of `public/`, so **keep the `run_worker_first` list
  narrow**. Everything else under `/media/` (the poster frame, the product
  photography) still comes straight off the edge, free and `HIT`.
- The Worker buffers the whole file to slice it. Bounded by Cloudflare's
  25 MiB per-asset limit, and these are 723 KB and 651 KB. A genuinely large
  video would need streaming instead.

`components/HeroBackdrop` still treats poster-only as a supported state, so
the page degrades rather than breaks if this ever regresses.

## No ISR, deliberately

`open-next.config.ts` uses `staticAssetsIncrementalCache` — the free,
read-only cache that reads prerendered pages out of the uploaded assets. It
needs no R2 bucket, no KV namespace, no queue and no `WORKER_SELF_REFERENCE`
service binding.

The cost of that choice: **`revalidate`, `revalidatePath` and on-demand
revalidation do not work.** Nothing today needs them. If ISR is ever added it
will fail *silently* — the page will serve its build-time copy forever.
Switch to `r2IncrementalCache`, add the bucket and the queue, and read
https://opennext.js.org/cloudflare/caching first.

**`/` IS PRERENDERED TOO, AND IS LIVE THAT WAY.** It used to be the one
exception: it read `searchParams` for the `?hero=` override, and a
request-time API opts the whole route into dynamic rendering. That prop is
gone with the hero rework, and the build confirms it — `┌ ○ /` in the route
table, `○` being Static. Every route in the app is prerendered at build time
as of `b04019c6`, and still is under `cb45ff1f`.

**THE REVIEWS SECTION IS THE CLOSEST ANYTHING HAS COME TO BREAKING THAT**,
and it is why `?reviews=all` is read from `window.location` in an effect
rather than from `searchParams`. A query string is exactly the thing that
tempts you back into a request-time API, and one `searchParams` read on `/`
would have undone the whole of this section for a preview-only convenience.
The build is the check: `┌ ○ /` in the route table, every time.

Nothing needs configuring either way, but it changes what a stale page would
mean: an SSR `/` could not serve a stale copy, and a prerendered one can.

## Wrangler needs Node 22

`wrangler` declares `node >= 22` and refuses to start on Node 20 with
`Wrangler requires at least Node.js v22.0.0`. `package.json` still allows
`>=20.9 <23` because the Next build itself is fine on 20 — so `npm run build`
works on Node 20 while `npm run preview` and `npm run deploy` do not. Use
Node 22 locally for anything that touches wrangler.

**`.node-version` pins the hosted build to Node 22**, and it is there because
the two ends disagree: Cloudflare's build image defaults to **Node 24**,
which is outside this project's declared `engines` range (`>=20.9 <23`),
while wrangler's floor is 22. Twenty-two is the only version that satisfies
both, and the Workers build image preinstalls it, so the pin costs no build
time. Without the file the build still runs — `.npmrc` sets no
`engine-strict`, so a version outside `engines` is a warning, not an error —
but it would run on a Node this project does not claim to support. Vercel
reads the same file; GoDaddy ignores it and picks its Node in the panel.

## What this costs the GoDaddy install

`@opennextjs/cloudflare` is a `dependency`, per the rule above: anything a
build needs must survive `npm install --omit=dev`. `wrangler` is a
`devDependency` — but it lands in the production install anyway, because it
is a **peer dependency of `@opennextjs/cloudflare`** and npm installs peers
by default. Measured on this branch, `npm install --omit=dev` goes from
**170 packages to 465**.

That is noise, not a problem, and specifically it does NOT touch the 100 MB
upload rule: `node_modules/` is never uploaded, the host installs it. Proven
on this branch, in a clean tree with no `.env.local`:

```bash
npm install --omit=dev   # 465 packages
npm run build            # passes; all 15 routes
```

If that install ever needs to be lean again, moving
`@opennextjs/cloudflare` to `devDependencies` is safe **for Cloudflare**,
which installs dev dependencies during a build — but it would then be
missing on any host that does not, so do not make that change without
re-reading **dependencies vs devDependencies** above.

## Connecting the branch (Workers Builds)

Workers & Pages -> Create -> Workers -> Import a repository, pick this repo,
and set:

- **Git branch**: `cloudflare`
- **Build command**: `npx opennextjs-cloudflare build`
- **Deploy command**: `npx wrangler deploy`
- **Build variables**: none required; `.env.production` is committed.

Never point Workers Builds at `main` or `godaddy` — but for two DIFFERENT
reasons, and the difference matters because only one of them fails loudly.

`godaddy` has no `wrangler.jsonc`, no `open-next.config.ts` and no
`custom-worker.js`, so the deploy step simply fails. That is the safe
failure.

`main` HAS ALL THREE. This file used to say it did not, and that was true
only until `main` was first fast-forwarded to the live Worker — it has
carried them ever since, which means a Workers Build pointed at `main`
would SUCCEED. It would deploy whatever happened to be on the trunk, from a
branch nothing is supposed to deploy from, with no one having asked. The
reason to keep Workers Builds off `main` is that `main` is not the release
branch, not that the attempt would be refused.

It is also why `wrangler versions upload` works from a feature branch cut
off `main`: the Cloudflare config travels with the trunk now.
