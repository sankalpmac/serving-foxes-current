export const FUNDING_CATEGORIES = ['Business Loans', 'MCA', 'Invoice Finance', 'Asset Finance'] as const;
export type FundingCategory = typeof FUNDING_CATEGORIES[number];
type FundingClassification = { categories: FundingCategory[]; detail: string; sources?: string[] };

export const FUNDING_CLASSIFICATIONS: Record<string, FundingClassification> = {
  bizcap: { categories: ['Business Loans'], detail: 'Business loans, credit lines and short-term bridging finance.' },
  'funding-circle': { categories: ['Business Loans', 'Asset Finance'], detail: 'Term loans and FlexiPay; asset finance through specialist partners, rather than the term-loan product.' },
  iwoca: { categories: ['Business Loans'], detail: 'Flexi-Loan working-capital borrowing.' },
  playter: { categories: ['Business Loans', 'Invoice Finance'], detail: 'PlayterBoost business loans; PlayterPay finances supplier invoices/payables. This is bill spreading, not factoring or discounting the business’s unpaid customer invoices.', sources: ['https://www.playter.co/products/pay'] },
  youlend: { categories: ['MCA'], detail: 'Merchant cash advance / revenue-based funding through partner platforms.' },
  capify: { categories: ['Business Loans'], detail: 'Secured and unsecured short-term business loans.' },
  '365-finance': { categories: ['MCA'], detail: 'Revenue-based advance repaid from future card sales.' },
  fleximize: { categories: ['Business Loans'], detail: 'Flexiloan and Flexiloan Lite secured/unsecured borrowing.' },
  tide: { categories: ['Business Loans', 'MCA', 'Invoice Finance', 'Asset Finance'], detail: 'Funding Options by Tide is a broker, not the lender: business loans, MCA, customer-invoice finance and asset refinance through its lender panel. The Tide current account itself is not a finance product.', sources: ['https://www.tide.co/business-loans/', 'https://www.tide.co/business-loans/invoice-finance/', 'https://www.tide.co/business-loans/merchant-cash-advance/', 'https://www.tide.co/business-loans/asset-finance/asset-refinance/'] },
  sapi: { categories: ['MCA'], detail: 'Payment-linked merchant cash advance against future revenue.' },
  'got-capital': { categories: ['MCA'], detail: 'Revenue advance / royalty-based investment; grouped with sales-linked advances, not a conventional loan or necessarily card-only MCA.' },
  zempler: { categories: ['Business Loans'], detail: 'Related business credit: eligible account customers can apply for an overdraft. This is revolving short-term credit, not a fixed-term business loan; the bank accounts themselves are not funding.', sources: ['https://www.zemplerbank.com/business/overdraft/'] },
  cubefunder: { categories: ['Business Loans'], detail: 'Unsecured small-business loans with tailored repayments.' },
  swishfund: { categories: ['Business Loans'], detail: 'Business loans with an arrangement fee and monthly interest.' },
  nationwide: { categories: ['Business Loans'], detail: 'Business and start-up loans. A loan used to buy equipment is not automatically a dedicated asset-finance product.' },
};

export function fundingMatches(id: string, category: string): boolean {
  return category === 'All' || (FUNDING_CLASSIFICATIONS[id]?.categories.some(item => item === category) ?? false);
}