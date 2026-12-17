// Research references are retained here for maintenance, never rendered as provider links.
export const PAYMENT_SECTION = 'Payment Terminals/POS' as const;
export type PaymentRate = { percent?: number; fixedPence?: number; description?: string };
export type PaymentPlan = {
  name: string;
  basis: 'Published pricing' | 'Supplied PDF example' | 'Serving Foxes proposal' | 'Quote-based';
  source: string;
  pci: string;
  authorisation: string;
  rental: string;
  debit: PaymentRate;
  credit: PaymentRate;
  remote: string;
  extras: string;
};
export type PaymentGuide = { services: { name: string; detail: string }[]; plans: PaymentPlan[] };

const training = 'Serving Foxes — Card Machine Details, UK training examples';
const quotedRate: PaymentRate = { description: 'Quote-based; no general rate published' };
const quotePlan = (source: string): PaymentPlan => ({
  name: 'Bespoke merchant pricing', basis: 'Quote-based', source,
  pci: 'Quote-based; confirm compliance and non-compliance charges separately',
  authorisation: 'Quote-based; confirm any per-authorisation charge',
  rental: 'Quote-based; device, POS software and contract priced separately',
  debit: quotedRate, credit: quotedRate,
  remote: 'MOTO, payment links and gateway pricing quoted separately',
  extras: 'No fees assumed to be zero where a tariff is not published.',
});

export const PAYMENT_GUIDES: Record<string, PaymentGuide> = {
  sumup: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Virtual-terminal availability and current tariff need account confirmation; payment links are the documented remote option.' },
      { name: 'Payment links', detail: 'Send a secure checkout link by text, email or messaging; no website needed.' },
      { name: 'Online payments', detail: 'Online store, invoices and bookings; online rates differ from reader payments.' },
      { name: 'POS / in person', detail: 'Solo readers, smart terminals, Tap to Pay and retail/hospitality POS; paid software upgrades available.' },
    ],
    plans: [
      { name: 'Pay as you go', basis: 'Published pricing', source: 'https://www.sumup.com/en-gb/pricing/', pci: 'Included in the flat processing fee; no separate listed PCI fee', authorisation: 'Included in the flat processing fee', rental: 'No hardware rental on the standard purchase setup; buy the device separately', debit: { percent: 1.69 }, credit: { percent: 1.69 }, remote: 'Payment links / online: 2.50%. Virtual-terminal tariff not confirmed.', extras: '£0 base monthly plan. The standard in-person rate includes Amex and premium cards.' },
      { name: 'Payments Plus / Max', basis: 'Published pricing', source: 'https://www.sumup.com/en-gb/pricing/', pci: 'Included in the flat processing fee', authorisation: 'Included in the flat processing fee', rental: 'Device purchased separately; Plus £19/month, Max £49/month (plan fees, not rental)', debit: { percent: 0.99, description: 'Plus domestic consumer cards; Max 0.69%' }, credit: { percent: 0.99, description: 'Plus domestic consumer cards; Max 0.69%' }, remote: 'Payment links / online: 2.50% on both plans.', extras: 'Premium, international and Amex in-person cards: 1.69%. Confirm plan commitment and card eligibility.' },
    ],
  },
  square: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Browser Virtual Terminal or manual entry in the POS app; also supports card-on-file payments.' },
      { name: 'Payment links', detail: 'Online Checkout links; send by email/text or add to social channels.' },
      { name: 'Online payments', detail: 'Online store, ecommerce integrations, invoices and recurring billing.' },
      { name: 'POS / in person', detail: 'Reader, Terminal, Register and Tap to Pay; retail inventory, restaurant tables and appointment tools.' },
    ],
    plans: [{ name: 'Standard UK processing', basis: 'Published pricing', source: 'https://squareup.com/gb/en/legal/general/fees', pci: 'Security and compliance included', authorisation: 'Included in processing; no separate standard authorisation fee', rental: 'Buy hardware separately; Free POS £0/month, Plus from £29/month (software)', debit: { percent: 1.75, description: 'UK-issued, in person' }, credit: { percent: 1.75, description: 'UK-issued, in person' }, remote: 'MOTO / manual entry / invoices: 2.50%. Online Checkout links: UK 1.40% + 25p; non-UK 2.50% + 25p.', extras: 'Non-UK cards carry a separate 1.50% international fee under the fee schedule. Instant transfers cost extra.' }],
  },
  zettle: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Manual card entry is listed in current PayPal POS pricing; availability depends on account setup.' },
      { name: 'Payment links', detail: 'POS-app links for Zettle accounts; PayPal Business accounts use the PayPal app or website.' },
      { name: 'Online payments', detail: 'PayPal Checkout, QR payments and payment links; payment-method-specific remote rates.' },
      { name: 'POS / in person', detail: 'PayPal Reader, Terminal, Tap to Pay, inventory and digital receipts.' },
    ],
    plans: [{ name: 'PayPal Point of Sale', basis: 'Published pricing', source: 'https://securepayments.paypal.com/uk/business/pos-system/pricing', pci: 'No separate PCI fee listed on the POS pricing page; confirm account terms', authorisation: 'No separate authorisation fee listed on standard POS pricing', rental: 'Hardware purchased separately; no standard POS monthly/setup fee', debit: { percent: 1.75 }, credit: { percent: 1.75 }, remote: 'Manual card entry: 3.40% + 20p. Links: cards/alternative wallets 1.20% + 30p; PayPal/guest payments 2.90% + 30p.', extras: 'Pay Later with PayPal: 3.90% + 30p. Payment-link access differs between Zettle and PayPal Business accounts.' }],
  },
  mypos: {
    services: [
      { name: 'MOTO / phone payments', detail: 'MO/TO Virtual Terminal available by application; process from an internet-connected device.' },
      { name: 'Payment links', detail: 'Payment Request links and QR codes; share by SMS, email or messaging.' },
      { name: 'Online payments', detail: 'Hosted checkout and ecommerce integrations; funds arrive in the myPOS e-money account.' },
      { name: 'POS / in person', detail: 'Go 2, Flex, Ultra and Tap to Pay; standalone 4G/Wi-Fi devices, with purchase or quoted rental options.' },
    ],
    plans: [{ name: 'Under £10,000 monthly card turnover', basis: 'Published pricing', source: 'https://www.mypos.com/en-gb/pricing-and-fees', pci: 'No separate PCI charge in the published summary; check the full tariff', authorisation: 'Fixed 7p is part of in-person processing, not a separately labelled auth fee', rental: 'Purchase separately or request rental pricing; £0 fixed monthly processing cost', debit: { percent: 1.1, fixedPence: 7, description: 'Domestic consumer cards' }, credit: { percent: 1.1, fixedPence: 7, description: 'Domestic consumer cards' }, remote: 'Domestic consumer online/links: 1.30% + 15p. MOTO adds 0.50 percentage points to the online rate.', extras: 'In person: EEA consumer 2.20% + 7p; Amex 2.45% + 7p; other consumer/commercial 2.85% + 7p. External bank transfers have separate fees; higher turnover is quote-based.' }],
  },
  teya: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Manual terminal entry requires Teya activation; Pay by Link is a separate, customer-entered checkout option.' },
      { name: 'Payment links', detail: 'Create in the portal, app or card machine; share by SMS/email or QR, with secure hosted checkout.' },
      { name: 'Online payments', detail: 'Hosted checkout and ecommerce integrations; confirm rates separately from the supplied in-person proposal.' },
      { name: 'POS / in person', detail: 'Pro: printer, tips, split bills and 200+ ePOS integrations. Lite: digital receipts, standalone or Counter Mode; no all-in-one till software on Lite.' },
    ],
    plans: [
      { name: 'Teya Pro — supplied Serving Foxes offer', basis: 'Serving Foxes proposal', source: 'Serving Foxes Teya Proposal, pages 1–3', pci: '£0 in this proposal', authorisation: '£0 per transaction in this proposal', rental: '£15/month per Pro terminal', debit: { percent: 0.79, description: 'Supplied blended proposal' }, credit: { percent: 0.79, description: 'Supplied blended proposal' }, remote: 'MOTO and payment-link rates are not separately stated; do not assume the proposal rate applies.', extras: 'The proposal states the same blended rate across cards/wallets and £0 statement, minimum service and exit fees. This is a Serving Foxes-specific proposal, not a general SME tariff; confirm current written terms.' },
      { name: 'Teya Lite — supplied device literature', basis: 'Supplied PDF example', source: 'Teya Lite — Literature Serving Foxes, pages 1–3', pci: 'Not stated in Lite literature; confirm merchant agreement', authorisation: 'Not stated in Lite literature; confirm merchant agreement', rental: '£10/month + VAT OR £89 once + VAT (device options)', debit: { description: 'Not stated in Lite literature; quote-based' }, credit: { description: 'Not stated in Lite literature; quote-based' }, remote: 'Not priced in Lite literature; confirm MOTO/link availability and fees for the account.', extras: '12-hour battery, 4G and NFC/SMS/email digital receipts. No printed-receipt specification or all-in-one POS support. Do not transfer the Pro proposal’s 0.79% rate to Lite.' },
    ],
  },
  takepayments: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Phone payments through configured terminals or virtual terminal; setup depends on the acquiring agreement.' },
      { name: 'Payment links', detail: 'Pay-by-link and beepaidGO options for deposits, invoices and remote orders.' },
      { name: 'Online payments', detail: 'Payment gateway and ecommerce checkout, with remote pricing separate from terminal rates.' },
      { name: 'POS / in person', detail: 'PAX A920 Pro and tPOS retail/hospitality; stock, cash reconciliation, sales reports and integrated payments.' },
    ],
    plans: [{ name: 'PAX A920 Pro via Elavon', basis: 'Supplied PDF example', source: `${training}, pages 28 & 36`, pci: '£2.50/month', authorisation: '1p per authorisation', rental: 'PAX from £20/month. tPOS Counter £45 retail / £55 hospitality; Complete £55 / £65 per month', debit: { percent: 0.4, description: 'Training average, consumer debit' }, credit: { percent: 0.69, description: 'Training average, consumer credit' }, remote: 'MOTO / links / gateway tariff not specified in this terminal example.', extras: 'PDF lists 3p interchange and £10 minimum monthly service charge (MMSC); confirm how these apply. tPOS: £250 setup, 18-month term and peripherals extra. Settlement stated as seven-day availability, not a seven-day payout delay.' }],
  },
  worldpay: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Virtual Terminal in the dashboard or configured terminal MOTO; product-specific access and pricing.' },
      { name: 'Payment links', detail: 'Pay-by-Link in ecommerce/gateway packages; no website required for links.' },
      { name: 'Online payments', detail: 'Hosted checkout, tokenisation, recurring payments and fraud/3DS tools; fees depend on the package.' },
      { name: 'POS / in person', detail: 'DX8000 mobile 4G/Wi-Fi, DX4000 countertop/Wi-Fi and Worldpay 360 Lite/Standard/Pro POS with reporting and stock tools.' },
    ],
    plans: [
      { name: 'DX8000 / DX4000 UK terminal example', basis: 'Supplied PDF example', source: `${training}, pages 24–25`, pci: '£5/month; non-compliance minimum £22.50/month after 60 days if assessment incomplete', authorisation: '2.5p per authorisation', rental: 'DX8000 £29.50/month; DX4000 £22.50/month. PDF promo: half rental or £1/month for first 12 months, full rental for last 6', debit: { percent: 0.35, description: 'Training average' }, credit: { percent: 0.77, description: 'Training average' }, remote: 'Premium dashboard with VT: first 3 months free, then £10/month in the PDF; standard dashboard £0. Remote transaction fees separate.', extras: '18-month example contract. Promotional validity is not dated; not presented as a currently available deal.' },
      { name: 'UK online pay-as-you-go example', basis: 'Supplied PDF example', source: `${training}, page 27`, pci: '£5/month', authorisation: 'No separate auth charge specified; 20p is the fixed processing component', rental: 'No terminal rental for this online-only package; PDF states no gateway monthly fee', debit: { percent: 1.3, fixedPence: 20, description: 'Domestic consumer, online' }, credit: { percent: 1.3, fixedPence: 20, description: 'Domestic consumer, online' }, remote: 'VT / Pay-by-Link bundled; commercial and Amex 2.90% + 20p in the PDF. Custom gateway alternative £19.95/month + VAT, plus processing/tool fees.', extras: 'Online package, not the DX terminal tariff. Confirm international card treatment and current package inclusions.' },
      { name: 'Worldpay 360 POS examples', basis: 'Supplied PDF example', source: `${training}, pages 30–32`, pci: 'Not restated for 360; confirm package PCI charges', authorisation: 'Not restated for 360; confirm package auth charges', rental: 'Lite £49 / Standard £74 / Pro £89 per month; extra DX8000 £24/month (18 months)', debit: { description: 'Quote-based for standard 360 packages' }, credit: { description: 'Quote-based for standard 360 packages' }, remote: 'Confirm remote acceptance and rates for the selected 360 package.', extras: 'Separate limited Lite promo: £15/month for 18 months, 0.90% consumer debit/credit, minimum £150,000 card turnover. PDF says valid 3 months without a start date; availability unverified.' },
    ],
  },
  elavon: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Browser Virtual Terminal and configured terminal MOTO for telephone/mail orders.' },
      { name: 'Payment links', detail: 'Hosted payment links for invoices, deposits and remote orders.' },
      { name: 'Online payments', detail: 'Ecommerce checkout and gateway integrations; acquiring and gateway costs may be separate.' },
      { name: 'POS / in person', detail: 'Castle Saturn and PAX terminals; compatible till integration, contactless and digital wallets.' },
    ],
    plans: [{ name: 'Elavon Direct — Castle Saturn', basis: 'Supplied PDF example', source: `${training}, pages 9 & 29`, pci: '£4/month', authorisation: '2p per authorisation', rental: 'From £18/month for Castle Saturn', debit: { percent: 0.38, description: 'Training average' }, credit: { percent: 0.665, description: 'Training average' }, remote: 'Remote transaction and gateway fees not specified in this terminal example.', extras: 'PDF lists 1p interchange, £10 MMSC and 30p per settlement batch. Next-day gross settlement including weekends in the training example; confirm current agreement.' }],
  },
  'global-payments': {
    services: [
      { name: 'MOTO / phone payments', detail: 'Virtual-terminal solutions are offered; confirm the applicable UK merchant package.' },
      { name: 'Payment links', detail: 'Pay by Link through hosted gateway products, with customer-entered secure checkout.' },
      { name: 'Online payments', detail: 'Hosted payment pages, digital wallets, one-off and recurring payments; ecommerce integrations.' },
      { name: 'POS / in person', detail: 'Card machines, integrated POS and Genius mobile pay on compatible phones.' },
    ],
    plans: [quotePlan('https://www.globalpayments.com/en-gb/payments/online/payment-gateway')],
  },
  dna: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Merchant Portal Virtual Terminal; MOTO requires express provider approval.' },
      { name: 'Payment links', detail: 'Branded checkout links shared by email, mobile messaging or social media; e-receipts.' },
      { name: 'Online payments', detail: 'Website checkout, digital wallets and recurring payments; methods depend on enabled products.' },
      { name: 'POS / in person', detail: 'axept PRO terminals and Zash hospitality ePOS; integrated payments and compatible third-party tills.' },
    ],
    plans: [quotePlan('https://www.dnapayments.com/payment-solutions/virtual-terminal; https://www.dnapayments.com/payment-solutions/pay-by-link')],
  },
  evo: {
    services: [
      { name: 'MOTO / phone payments', detail: 'Terminal MOTO/CNP can be enabled; the PDF specifies risk approval, with no setup premium in that example.' },
      { name: 'Payment links', detail: 'Remote links via a separately arranged partner gateway; not assumed to be bundled with terminal rental.' },
      { name: 'Online payments', detail: 'Gateway/checkout options through partners; recurring and ecommerce capability depends on the selected gateway.' },
      { name: 'POS / in person', detail: 'PAX A920 Pro, EVO retail dual-monitor POS and hospitality Register Lite/Sunmi packages. PDF also lists tips, pre-authorisation, cashback and DCC where configured.' },
    ],
    plans: [{ name: 'EVO UK — PAX A920 Pro', basis: 'Supplied PDF example', source: `${training}, pages 15–16, 22, 34–35 & 53`, pci: '£0 compliance, support and non-compliance fees in this PDF example', authorisation: '£0', rental: 'From £15/month on 18 months OR £18/month on 12 months. Retail POS £65/month; hospitality Register Lite £35 or Sunmi £70/month', debit: { percent: 0.4, description: 'Training average' }, credit: { percent: 0.6, description: 'Training average' }, remote: 'Gateway and remote processing quoted separately; terminal MOTO has no setup fee/premium in the PDF, subject to activation.', extras: '£10 MMSC; £4/month next-working-day settlement, no weekend settlement. Hospitality printer/cash drawer each +£5/month on Register Lite. PDF dates and promotions may be historical.' }],
  },
};

export function formatPaymentRate(rate: PaymentRate): string {
  const amount = rate.percent === undefined ? '' : `${rate.percent}%${rate.fixedPence === undefined ? '' : ` + ${rate.fixedPence}p`}`;
  return [amount, rate.description].filter(Boolean).join(' — ');
}

export function paymentSearchText(guide: PaymentGuide | undefined): string {
  if (!guide) return '';
  return [...guide.services.map(item => `${item.name} ${item.detail}`), ...guide.plans.map(plan => `${plan.name} ${plan.pci} ${plan.authorisation} ${plan.rental} ${formatPaymentRate(plan.debit)} ${formatPaymentRate(plan.credit)} ${plan.remote} ${plan.extras}`)].join(' ');
}