import LegalPage from '@/components/LegalPage';
import { BRAND } from '@/lib/iriz';
import { ROUTES, routeRobots } from '@/lib/routes';
import { pageMetadata } from '@/lib/seo';
import {
  COMPANY,
  DIRECT_OFFER,
  DIRECT_PRICE_AFTER_OFFER_INR,
  SUPPORT,
  WARRANTY,
  formatInr,
  formatOfferDate,
  sellersAnd,
  sellersOr,
  sellersPossessive,
  sellersVerb,
} from '@/lib/site-config';

/**
 * Terms of service — the supplied Terms & Conditions, adapted to how the
 * product is actually sold.
 *
 * WHAT WAS KEPT, and it is most of it: eligibility, service modifications,
 * accuracy of information, intellectual property, prohibited uses,
 * limitation of liability, indemnification, governing law, changes, and the
 * contact block. The structure and, wherever it survives the adaptation, the
 * wording are the source document's.
 *
 * WHAT WAS CHANGED, and why. The source was written for a storefront on this
 * domain: orders "placed through bluneuron.com", acceptance or cancellation
 * of those orders, payment processing "via certified third-party payment
 * gateways (including Razorpay)", card and UPI handling, SSL on our
 * transactions, and our own shipping timelines. None of that exists. There is
 * no checkout here, no payment gateway, and nothing this site can dispatch —
 * the IRIZ sells on Amazon and Flipkart, and the contract of sale is between
 * the buyer and the marketplace. Terms describing a sale we do not make are
 * not merely redundant: they are a representation that we accept orders and
 * take payments, which is a claim a buyer could rely on.
 *
 * So those clauses are rewritten to say where the sale really happens, and
 * the section on prices says the listing price governs. A placeholder for
 * direct selling is kept, because the right answer to "what if you sell
 * direct later" is to publish terms for it then, not to leave terms for it
 * standing now.
 *
 * Two clauses the source did not have are added, both for the same reason a
 * liability cap has to be bounded in India: a savings clause for the
 * Consumer Protection Act 2019 under limitation of liability, and the named
 * jurisdiction (COMPANY.jurisdiction) rather than the source's unqualified
 * "competent courts in India".
 */
/**
 * This page's own date, split out of POLICY_LAST_UPDATED.
 *
 * The shared constant dates the four documents written together on
 * 14 October 2026. These Terms have been revised since — the Sale Invoice
 * terms added an errors-and-omissions clause and the dealer-liability
 * clause — so the shared date is now a lie about this page, and leaving it
 * would misstate the one line a reader uses to decide whether to re-read.
 *
 * `lastUpdated` rather than `effectiveFrom`, and the difference is real:
 * /legal/returns and /legal/warranty were REPLACED and need an effective
 * date, while this document was amended and still governs continuously.
 *
 * Same precedent as PRIVACY_LAST_UPDATED in app/legal/privacy, and exactly
 * what the note on POLICY_LAST_UPDATED says to do. That constant now holds
 * /legal/shipping alone.
 */
const TERMS_LAST_UPDATED = '29 October 2026';

const SECTIONS = [
  {
    heading: 'Who these terms are between',
    body: `This website (bluneuron.com) is owned and operated by ${COMPANY.legalName} ("${BRAND.name}", "we", "us", "our"). By accessing or using this website, or by using our support and warranty services, you agree to be bound by these Terms & Conditions. If you do not agree to all of them, please do not use the site.`,
    note: 'These terms govern your use of this website and our support services. They are not a contract of sale — see the next section.',
  },
  {
    /*
     * THE HEADING CHANGED WITH THE REQUEST FLOW, and the distinction it now
     * has to carry is a legal one, not a marketing one.
     *
     * The site still has NO CHECKOUT. What it has is a form that asks us to
     * telephone you — components/buy/RequestSheet, three steps, no payment
     * field anywhere in it. So "nothing here is an offer to sell" is still
     * exactly true: a request is an invitation to treat, the contract forms
     * when we confirm it and you pay the link we send.
     *
     * The old wording ("We do not sell on this website", "there is no
     * checkout here to accept or decline an order") would read as a denial
     * that the request form exists, which it plainly does. Saying what the
     * form is, and what it is not, is the honest version.
     */
    heading: 'How buying works',
    body: [
      `You can buy the ${BRAND.fullName} on ${sellersAnd()}, or you can ask us to sell it to you directly. If you buy on a marketplace, your purchase contract, payment, invoicing, delivery and marketplace return rights are with the marketplace you bought from and are governed by their terms, not these.`,
      'If you use the request form on this site, you are asking us to contact you about an order — you are not placing one. There is no checkout and no payment on this website. We will telephone you to confirm what you want, tell you the price and delivery, and send a payment link separately. No contract of sale exists until we have confirmed your order and your payment has been received.',
      'A request creates no obligation on either side. You are free not to proceed, and we may decline or be unable to fulfil a request — for example where we cannot deliver to your address, where stock has run out, or where a published price was wrong (see Errors and omissions, and Offers and the direct price, below).',
    ],
    note: `What we provide directly either way is the manufacturer's warranty on a genuine unit, and support for it — set out at ${ROUTES.warranty}. Where we sell to you directly, we invoice you ourselves and the sale is between you and ${COMPANY.legalName}.`,
  },
  {
    heading: 'Eligibility',
    body: 'By agreeing to these Terms, you represent that you are at least the age of majority in your state or territory of residence, or that you have given us your consent to allow any of your minor dependents to use this site.',
  },
  {
    heading: 'Changes to the site and the product range',
    body: 'We reserve the right to modify or discontinue products, and to change or withdraw any part of this website, at any time and without prior notice.',
  },
  {
    heading: 'Accuracy of product information',
    body: `We make every effort to display product specifications, images and colours accurately. Actual visual output and features may vary with display settings, screen or wall surface, throw distance, and ambient lighting. Specifications on this site come from the manufacturer's own documentation and are published in good faith; brightness is stated in ANSI lumens, and display resolution as native 1080p — where supplied material used "4K" to describe video decoding rather than display resolution, this site says so explicitly. Full specifications are at ${ROUTES.specs}.`,
    note: 'Product photography is representative. Bundled accessories can change between production runs.',
  },
  {
    /*
     * ERRORS AND OMISSIONS EXCEPTED — the clause the sale invoice carries as
     * "E.&O.E." and the site did not have at all.
     *
     * It is not the same clause as "Accuracy of product information" above,
     * which is about how a projector's output varies with the room. This one
     * is about US being wrong: a mistyped price, a wrong figure in a table, a
     * stale image. Spelled out in plain words first and the abbreviation
     * given second, because "E.&O.E." on an invoice means nothing to most
     * readers and this is the page where it can be explained.
     */
    heading: 'Errors and omissions',
    body: `Prices, specifications, descriptions and images published on this site may contain inadvertent errors, omissions or inaccuracies, and may be out of date. We may correct them at any time without prior notice, including after an order has been placed on a marketplace listing. Errors and omissions excepted (E.&O.E.).`,
    note: 'Where a published error is material — a wrong price or a wrong specification — correcting it does not create an obligation to supply on the mistaken terms. If something here looks wrong, tell us and we will check it.',
  },
  {
    /*
     * DEALER LIABILITY, from the sale invoice. It belongs on this page as
     * well as on /legal/warranty: the warranty page is read by someone with
     * a fault, and this one is read by someone working out who they are
     * contracting with.
     */
    heading: 'Dealers and distributors',
    body: WARRANTY.soleProvider,
    note: `A dealer or distributor selling an IRIZ does so as an independent seller. They are not our agent, and nothing they say or promise binds us. Warranty terms are at ${ROUTES.warranty}.`,
  },
  {
    /*
     * TWO PRICES NOW, AND THEY ARE GOVERNED DIFFERENTLY — which is the whole
     * reason this section was split in two.
     *
     * The MARKETPLACE price is not ours to set, so the paragraph about it is
     * unchanged: whatever the listing says at the moment of ordering is what
     * applies. The DIRECT price IS ours, and a price we set is a price we can
     * be held to — so the section below says plainly how long it stands,
     * which is "while it is shown here", and what happens when it changes.
     *
     * It deliberately does NOT promise to honour a price that was shown
     * yesterday: the request flow puts hours or a day between the customer
     * seeing a price and us confirming it, and a term that guaranteed the
     * seen price indefinitely would be a term we could not keep through a
     * component-cost move. What it DOES promise is that we tell them the
     * price on the confirmation call before anything is payable — which is
     * the protection that actually matters, and is what the flow does.
     */
    heading: 'Prices shown on this site',
    body: `Prices are shown in Indian Rupees (INR) and are inclusive of applicable taxes unless stated otherwise. A marketplace price on this site is indicative and published for information only: ${sellersAnd()} ${sellersVerb('sets its', 'set their')} own prices and ${sellersVerb('runs its', 'run their')} own offers, so the price on the listing at the time you order is the price that applies, and it may differ from the one shown here.`,
  },
  {
    heading: 'Offers and the direct price',
    body: [
      `Our ${DIRECT_OFFER.label} price of ${formatInr(DIRECT_OFFER.priceInr)} applies to direct orders placed through the request form on this site up to and including ${formatOfferDate(DIRECT_OFFER.endsOn)}. After that date the direct price is ${formatInr(DIRECT_PRICE_AFTER_OFFER_INR)}. The price shown on this site at the time you place your request is the one that applies to it.`,
      `A direct price is available only on orders placed with us directly through that form. It is not available on ${sellersAnd()}, and ${sellersVerb('that marketplace is', 'those marketplaces are')} under no obligation to match it.`,
      `We may change, suspend or withdraw the direct price at any time, and doing so does not affect an order we have already confirmed. Where a saving is shown against a marketplace price, that comparison is to the price published on this site at the time and not to any particular listing at any particular moment — ${sellersVerb('the marketplace runs its', 'the marketplaces run their')} own offers, and a marketplace price can fall below the direct price during one.`,
      'If the direct price changes between your request and our call, we will tell you the current price on that call. Nothing is payable until you have been told the price that applies to your order and have agreed to it.',
    ],
    note: 'Direct orders are invoiced by us and carry the same warranty as a marketplace purchase. Delivery on a direct order is free within India.',
  },
  {
    heading: 'Cancellations, returns, refunds and warranty',
    body: [
      `Cancellations, returns, replacements and refunds for a marketplace order are governed by ${sellersPossessive()} policies and are handled in your orders list there. Our own replacement windows and what they cover are set out at ${ROUTES.returns}.`,
      `Warranty claims for manufacturing defects on IRIZ projectors are processed in accordance with the warranty policy at ${ROUTES.warranty} and the warranty card supplied in the box.`,
      `What we ship, and who pays for which leg of a service shipment, is at ${ROUTES.shipping}.`,
    ],
  },
  {
    heading: 'Intellectual property',
    body: `All content on bluneuron.com — including trademarks, logos, product design aesthetics, software code, graphic elements, user interfaces, text, audio clips and media downloads — is the exclusive intellectual property of ${COMPANY.legalName} and is protected by Indian and international copyright and trademark law. You may not reproduce, duplicate, copy, sell or exploit any portion of this website or our brand assets without our explicit written permission.`,
  },
  {
    heading: 'Your account',
    body: [
      'An account is optional. You can browse the site, read every policy and contact support without one; it exists so a warranty registration, the units you own and any claim you raise are kept in one place.',
      'Signing in uses a six-digit code sent to your email address. There is no password. Anyone with access to that inbox can sign in, so keep it secure and tell us if you lose control of it.',
      'You are responsible for the accuracy of what you put in — in particular the invoice number, purchase date and serial number of a registered unit. A claim is assessed against the invoice, so a registration that does not match one cannot be honoured.',
      "One account per person. Do not register a unit you do not own, and do not file a claim on someone else's behalf without telling us that is what you are doing.",
    ],
    note: 'You can delete your account, and everything in it, from your account settings at any time. Doing so does not cancel a warranty: cover runs from the invoice date and belongs to the unit, not to the account.',
  },
  {
    heading: 'Suspending or closing an account',
    body: `We may suspend or close an account that is used to submit false registrations or fraudulent claims, or to abuse our support channels. Where we do, we will say why, to the email address on the account. ${COMPANY.legalName} does not close accounts for raising a complaint or for disagreeing with us.`,
  },
  {
    heading: 'Prohibited uses',
    body: [
      'Using the site for any unlawful purpose, or to solicit others to perform unlawful acts.',
      'Violating any international, federal, state or local regulation, rule or law.',
      'Transmitting viruses, malware or any destructive code.',
      'Scraping, crawling or harvesting data or intellectual assets from bluneuron.com without prior written authorisation, or at a rate that degrades the site for other visitors.',
      "Attempting unauthorised access to our customer records, support systems or server infrastructure — including another person's account.",
      'Automating sign-in requests, or requesting sign-in codes for an email address that is not yours.',
    ],
  },
  {
    heading: 'Links to other sites',
    body: `This site links to ${sellersAnd()}, and to the services named in our privacy policy. We do not control those sites and are not responsible for their content, their availability or their terms.`,
  },
  {
    heading: 'Limitation of liability',
    body: `To the maximum extent permitted by applicable law, ${COMPANY.legalName}, its founders, officers, employees and suppliers shall not be liable for any indirect, incidental, punitive, special or consequential damages arising from your use of, or inability to use, this website or our products; from unauthorised access to or alteration of your transmissions or data; or from temporary site downtime caused by third-party infrastructure. In no event shall our total cumulative liability exceed the amount you paid for the specific product giving rise to the claim.`,
    note: 'Nothing in this clause limits or excludes any liability that cannot be limited or excluded under Indian law, including your rights under the Consumer Protection Act, 2019.',
  },
  {
    heading: 'Indemnification',
    body: `You agree to indemnify, defend and hold harmless ${COMPANY.legalName} and its officers, partners, employees and service providers from any claim, demand or damages (including reasonable legal fees) brought by a third party arising out of your breach of these Terms, or your violation of any law or of the rights of a third party.`,
  },
  {
    heading: 'Governing law and jurisdiction',
    body: `These Terms are governed by and construed in accordance with the laws of India. Any dispute or legal proceeding arising out of or relating to bluneuron.com, or to products purchased from our authorised listings, is subject to the exclusive jurisdiction of the competent courts at ${COMPANY.jurisdiction}.`,
  },
  {
    heading: 'Changes to these Terms',
    body: `We may update, modify or replace any part of these Terms at our discretion by posting the updated version at ${ROUTES.terms}. The version on this page is always the current one, and the date below shows when it last changed. Your continued use of the site after a change constitutes acceptance of it.`,
  },
  {
    heading: 'Electronic record',
    body: 'This document is an electronic record generated in accordance with the Information Technology Act, 2000 and the rules made under it. It does not require a physical or digital signature.',
  },
  {
    heading: 'Contact',
    body: [
      `Brand: ${COMPANY.brandName} — a brand of ${COMPANY.legalName}`,
      `Registered and service address: ${COMPANY.registeredAddress}`,
      `Customer support: ${SUPPORT.email}`,
      `Sales and partnerships: ${SUPPORT.salesEmail}`,
      `Support hours: ${SUPPORT.hours}`,
    ],
    note: `You can also use the contact form at ${ROUTES.contact}.`,
  },
];

export const metadata = {
  ...pageMetadata({
    title: 'Terms & Conditions — BluNeuron',
    description:
      `Terms governing use of the BluNeuron website and our support services. The IRIZ is sold on ${sellersAnd()} under their terms.`,
    path: ROUTES.terms,
  }),
  robots: routeRobots(ROUTES.terms),
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms & Conditions"
      path={ROUTES.terms}
      intro={`These terms cover your use of this website and our support services. The sale itself happens on ${sellersOr()}, under their terms.`}
      sections={SECTIONS}
      lastUpdated={TERMS_LAST_UPDATED}
    />
  );
}
