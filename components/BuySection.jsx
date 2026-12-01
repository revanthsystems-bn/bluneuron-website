import Image from 'next/image';
import Reveal from './Reveal';
import StoreButtons from './buy/StoreButtons';
import { BRAND, HERO, PRODUCT_SHOT, productPlate } from '@/lib/iriz';
import { BUY_ANCHOR, ROUTES } from '@/lib/routes';
import {
  COMPANY,
  MARKETPLACE,
  WARRANTY,
  WHATSAPP_NUMBER,
  formatInr,
  primarySupportPhone,
  sellersAnd,
  sellersOr,
  sellersVerb,
  telHref,
} from '@/lib/site-config';

/**
 * The tick, 16px on lucide's 24x24 grid at its 1.75 stroke, so it sits at the
 * same weight as the icons in TrustBadges and SupportTiles.
 *
 * INLINE SVG, not `lucide-react`, and the reason is the same one
 * components/ProductShowcase documents: in v1.47 every lucide icon renders
 * through `Icon.mjs`, which is marked `"use client"` — importing one here
 * would turn this server component into a client boundary to draw one static
 * shape three times. The price, the copy and these three lines ship no
 * JavaScript at all.
 *
 * `aria-hidden`, because each tick sits beside its own sentence. A reader
 * hearing "tick: 1 year BluNeuron warranty" learns nothing the sentence did
 * not already say, and the <ul> is what carries "these are three separate
 * assurances" to a screen reader.
 */
function Tick() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 h-4 w-4 shrink-0 text-accent"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/**
 * The buy card — the closing section of the homepage once SHOW_BUY is on.
 *
 * It takes the slot components/Newsletter holds pre-launch, and inherits that
 * section's `id` (BUY_ANCHOR = "buy") rather than inventing one: `#buy` is
 * already the masthead CTA's target, the mobile sticky bar's target, and the
 * second entry in components/ConsentNotice's landmark list. Exactly one of the
 * two sections is ever mounted, so the anchor resolves in both states and
 * none of those three callers has to know which. See app/page.jsx.
 *
 * NOT a client component. The only thing here that needs the browser is the
 * click tracking on the two buttons, and that is sealed inside
 * components/MarketplaceButtons — so the photo, the price and the copy all
 * render on the server and ship no JavaScript.
 *
 * WHY THE PRICE IS STATED AT ALL, given the sale happens elsewhere: a visitor
 * deciding whether to click through needs to know roughly what this costs, and
 * sending them to Amazon to find out is the thing a brand site exists to
 * avoid. What it must not do is pretend to be the authority on a number
 * Amazon changes during a sale — hence the line under the buttons.
 *
 * The product name/tagline/photo come from lib/iriz.js, where the product's
 * copy already lives, so this card cannot drift from the hero. Only the price
 * and the listing URLs come from lib/site-config.js.
 */
export default function BuySection() {
  /*
   * THE SUPPORT NUMBER, AND THE ONE STATE WHERE THERE ISN'T ONE.
   *
   * `primarySupportPhone()` returns null while every configured number is
   * still a placeholder, and `telHref()` returns null for anything it cannot
   * dial. So the city half of that line is unconditional and the number half
   * is not: "Support from Coimbatore" on its own is true, where "Support from
   * Coimbatore · [TBD]" would be an apology printed under a price.
   */
  const phone = primarySupportPhone();
  const phoneHref = phone ? telHref(phone.number) : null;

  /*
   * `https://wa.me/` TAKES DIGITS WITH THE COUNTRY CODE AND NOTHING ELSE —
   * no `+`, no spaces, no dashes. `telHref()` is deliberately not reused:
   * it keeps the leading `+`, which wa.me treats as part of the number and
   * resolves to no account at all. See WHATSAPP_NUMBER in lib/site-config.
   */
  const whatsappHref = WHATSAPP_NUMBER
    ? `https://wa.me/${WHATSAPP_NUMBER.replace(/\D/g, '')}`
    : null;

  return (
    <section
      id={BUY_ANCHOR}
      className="relative scroll-mt-20 overflow-hidden border-b border-border-subtle bg-black py-20"
    >
      <div className="pointer-events-none absolute inset-0 bg-radial-fade" />
      <div className="pointer-events-none absolute inset-0 bg-noise" />

      <div className="section-container relative">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          {/* THE FRAME CARRIES THE PHOTO'S OWN GROUND.

              The source is an opaque photograph on a flat #FEFEFE seamless,
              not the transparent cutout this comment used to describe. So
              the card is filled with that exact colour — `productPlate()`,
              which reads PRODUCT_SHOT.plate in lib/iriz.js — and the seam
              between card and photo is invisible, letterbox bands included.

              `fill` + `object-contain` is what keeps it honest: the source is
              3:2 and the frame is square, so the product is letterboxed at
              its own ratio rather than cropped. The frame declares its own
              aspect-square, so nothing reflows when the image decodes.

              When a transparent cutout arrives, `plate: null` in lib/iriz.js
              turns this background off here and everywhere else at once —
              `.product-stage` keeps the ambient lighting either way. */}
          <Reveal
            className="product-stage relative mx-auto aspect-square w-full max-w-[520px] overflow-hidden rounded-3xl border border-border-subtle"
            style={productPlate()}
          >
            <Image
              src={PRODUCT_SHOT.src}
              alt={PRODUCT_SHOT.alt}
              fill
              sizes="(min-width: 1024px) 520px, 92vw"
              className="object-contain p-10"
            />
          </Reveal>

          <Reveal delay={0.08} className="max-w-xl">
            <p className="bento-chip">Available now</p>

            <h2 className="mt-5 text-3xl font-bold tracking-tighter text-white sm:text-4xl">
              {BRAND.fullName}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/60 sm:text-base">{HERO.body}</p>

            {/* Price and tax line as one block: the note is part of the price,
                not a footnote, so it must never be separated from it by a
                responsive wrap. */}
            <div className="mt-7">
              <p className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
                {formatInr(MARKETPLACE.priceInr)}
              </p>
              <p className="mt-1.5 text-xs text-white/50">{MARKETPLACE.priceNote}</p>
            </div>

            {/* THE THREE THINGS A BUYER CHECKS BEFORE LEAVING FOR A
                MARKETPLACE, between the price and the buttons because that is
                the moment they are asked: how long is it covered, who
                actually ships it, and who answers if it goes wrong.

                NOT ONE OF THE THREE IS TYPED HERE.

                  the period   WARRANTY.label — the tenure "as a reader says
                               it", which is the field lib/site-config says to
                               use in prose, always. `months` is the
                               arithmetic and must not appear in a sentence.
                               It is quoted on seven other surfaces from this
                               same field.
                  the sellers  sellersOr(), off the SELLERS array the
                               announcement bar reads. Switch AMAZON.live off
                               and this line says "Flipkart" with no edit
                               here — which is the whole point of it being a
                               list. `Or` rather than `And`: one order is
                               delivered by ONE of them, and it is the same
                               form MARKETPLACE.fulfilmentNote already uses.
                  the number   primarySupportPhone() and telHref(), the two
                               functions every other surface dials through,
                               so the readable form and the dialled form
                               cannot drift. The city is COMPANY.city.

                A <ul>, because these are three parallel claims rather than a
                paragraph — and `role` is untouched: `list-none` removes the
                markers, not the semantics.

                QUIET ON PURPOSE. 14px at white/70 against a 36-48px price:
                reassurance sits under the number, it does not compete with
                it, and the brand blue is spent on the three ticks alone. */}
            <ul className="mt-5 space-y-2 text-sm leading-snug text-white/70">
              <li className="flex items-start gap-2.5">
                <Tick />
                <span>{WARRANTY.label} BluNeuron warranty</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Tick />
                <span>Delivered by {sellersOr()}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Tick />
                <span>
                  Support from {COMPANY.city}
                  {phone ? (
                    <>
                      {' '}
                      <span aria-hidden="true" className="text-white/35">
                        ·
                      </span>{' '}
                      {/* A LINK WHEN IT CAN BE DIALLED, PLAIN TEXT WHEN IT
                          CANNOT. `telHref` returns null for a masked number,
                          and an <a href="tel:+91"> would place a real call to
                          a two-digit prefix. */}
                      {phoneHref ? (
                        <a
                          href={phoneHref}
                          className="whitespace-nowrap text-white underline decoration-white/25 underline-offset-2 transition-colors hover:decoration-white/60"
                        >
                          {phone.number}
                        </a>
                      ) : (
                        <span className="whitespace-nowrap text-white">{phone.number}</span>
                      )}
                    </>
                  ) : null}
                </span>
              </li>
            </ul>

            <div className="mt-8">
              {/* StoreButtons, NOT MarketplaceButtons.

                  The old row rendered a real, clickable link to the
                  marketplace's HOME PAGE whenever the listing URL was still a
                  PLACEHOLDER — so a visitor pressing "Buy on Amazon" in a
                  preview landed on amazon.in with no IRIZ in sight. That is a
                  fake destination wearing a real button.

                  StoreButtons withholds the href entirely until a genuine
                  listing URL exists, and renders only the marketplaces that
                  HAVE one: MARKETPLACES in lib/site-config.js drops Amazon
                  while AMAZON.url is empty, so today this is a single
                  Flipkart button rather than one button and one apology. See
                  lib/buy-destinations.js. */}
              <StoreButtons />
            </div>

            {/* WHATSAPP, OR NOTHING AT ALL.
                WHATSAPP_NUMBER is '' today and this renders no element — not
                a disabled link, not "WhatsApp coming soon". A channel that
                does not answer is worse than one that is not advertised, and
                `wa.me` with no account behind it lands the visitor on an
                "invalid number" screen that reads as the site being broken.
                Put a number in that constant and this line appears. */}
            {whatsappHref ? (
              <p className="mt-3 text-xs text-white/50">
                Questions?{' '}
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-white/25 underline-offset-2 transition-colors hover:text-white/70 hover:decoration-white/60"
                >
                  WhatsApp us
                </a>
              </p>
            ) : null}

            <p className="mt-6 text-xs leading-relaxed text-white/55">
              Prices on {sellersAnd()} move with {sellersVerb('its', 'their')} own offers — the
              price shown on the listing is the one that applies to your order.{' '}
              <a
                href={ROUTES.whereToBuy}
                className="underline underline-offset-2 transition-colors hover:text-white/70"
              >
                More on where to buy
              </a>
              .
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
