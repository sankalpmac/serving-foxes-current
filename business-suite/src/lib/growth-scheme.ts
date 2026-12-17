import { z } from 'zod';

export const GROWTH_SCHEME_SECONDS = 5 * 60;
export const GROWTH_WEEK_START = '2026-11-24T00:00:00Z';
export const GROWTH_WEEK_END = '2026-12-01T00:00:00Z';
export function isGrowthWeek(now: number) { return now >= Date.parse(GROWTH_WEEK_START) && now < Date.parse(GROWTH_WEEK_END); }
export const GROWTH_SHIFT_HOURS = 9;
export function isGrowthShiftWindow(startedAt: string | undefined, now: number) {
  if (!startedAt) return false;
  const started = Date.parse(startedAt);
  return Number.isFinite(started) && now >= started && now < started + GROWTH_SHIFT_HOURS * 60 * 60 * 1000;
}
export const GROWTH_SCHEME_URL = 'https://www.british-business-bank.co.uk/finance-options/debt-finance/growth-guarantee-scheme';
export const GROWTH_ANNOUNCEMENT_URL = 'https://www.gov.uk/government/news/chancellor-to-unlock-billions-in-finance-for-small-businesses--2';
export const GROWTH_ACKNOWLEDGED_DESTINATION = '/dashboard' as const;
export const growthNoticeSchema = z.object({
  id: z.string().uuid(),
  startedAt: z.string(),
  acknowledgedAt: z.string().nullable(),
  remainingSeconds: z.number().min(0),
}).nullable();
export const growthReportSchema = z.object({
  total: z.number(),
  rows: z.array(z.object({
    id: z.string().uuid(), full_name: z.string().nullable(), email: z.string(),
    started_at: z.string().nullable(), acknowledged_at: z.string().nullable(),
    acknowledgement_count: z.number(),
  })),
});

export function growthSecondsRemaining(initial: number, elapsedMilliseconds: number) {
  return Math.max(0, Math.ceil(initial - Math.max(0, elapsedMilliseconds) / 1000));
}
export function canAcknowledgeGrowth(remaining: number) { return remaining === 0; }

// Plain-language summary of the user's supplied British Business Bank text.
export const GROWTH_SCHEME_SECTIONS = [
  { title: 'More possibilities for smaller businesses', text: 'The Growth Guarantee Scheme (GGS) helps accredited lenders consider finance for viable UK businesses they might otherwise turn down. It can support cashflow, investment and other legitimate business purposes — as long as the business can afford the repayments.' },
  { title: 'Up to £2 million of support', text: 'The usual maximum is £2 million per business group, or £1 million for businesses in scope of the Northern Ireland Protocol. Minimum facilities start at £1,000 for asset finance, invoice finance and asset-based lending, and £25,001 for term loans and overdrafts.' },
  { title: 'Five ways to finance growth', text: 'GGS can support business term loans, overdrafts, asset finance, invoice finance and asset-based lending. Not every accredited lender offers every product. A Green GGS pilot also supports businesses investing in sustainable assets.' },
  { title: 'Repayment terms that fit the facility', text: 'Term loans and asset finance normally run from three months to six years. Some lenders can offer up to 10 years for facilities up to £1.1 million (£550,000 in Northern Ireland). Overdrafts, invoice finance and asset-based lending run from three months to three years.' },
  { title: 'Who can qualify?', text: 'The scheme is for viable smaller and medium-sized businesses with group turnover up to £54 million. Businesses must trade in the UK and, for most, earn more than half their income from trading. They must not be in relevant insolvency proceedings or be a business in difficulty, and must confirm they stay within applicable subsidy limits.' },
  { title: '70% guarantee — to the lender, not the borrower', text: 'The Government guarantees 70% of the outstanding balance to the lender after normal recovery procedures. The business still owes 100% of its debt. Personal guarantees may be required at the lender’s discretion, but a principal private residence cannot be taken as security within the scheme.' },
  { title: 'A helpful scheme, not guaranteed approval', text: 'The accredited lender makes every lending decision and carries out its normal credit, fraud and affordability checks. Rates and fees vary by proposal. If a comparable commercial loan is available without the guarantee, the lender will offer that instead. Previous CBILS, CLBILS, BBLS or RLS borrowing and earlier subsidies may reduce the amount available; they do not automatically rule a business out.' },
] as const;

export const GROWTH_ANNOUNCEMENT_SECTIONS = [
  { title: 'A bigger opportunity by 2028/29', text: 'The Chancellor’s announcement sets out plans for an extra £2 billion of SME lending each year by 2028/29, taking total annual GGS-supported lending from £1.35 billion to £3.35 billion. The British Business Bank estimates support for 12,000 additional businesses a year — 20,000 in total, compared with 8,000 currently. These are expansion targets, not individual lending promises.' },
  { title: 'Longer terms. More businesses in scope.', text: 'The announced reforms extend possible loan terms from six to 10 years for loans up to £1.1 million, and raise the eligible annual group-turnover limit from £45 million to £54 million. An accredited lender still decides whether a business and its proposed facility qualify.' },
  { title: '£500 million for innovation', text: 'The British Business Bank has allocated £500 million of ENABLE Guarantee capacity to help unlock lending to innovative SMEs and scale-ups rich in intellectual property — including creative industries and life sciences. This is a separate programme from GGS, intended to help firms commercialise ideas, invest and grow.' },
  { title: 'Community lenders: another route to explore', text: 'Community Development Finance Institutions (CDFIs) support businesses that can struggle to access mainstream finance. The announcement reports £10 million in philanthropic funding to build community-finance capacity, with wider efforts aiming to unlock an additional £1 billion of SME lending over five years. Seven CDFIs were accredited under Community ENABLE Funding, with nearly £120 million committed and an ambition to grow the programme to at least £500 million.' },
  { title: 'New support for exporters', text: 'A joint UK Export Finance and British Business Bank portfolio guarantee scheme is planned for spring 2027. Its aim is to help smaller firms access lending for export activity and international growth; the announcement describes a planned launch, not an already available facility.' },
  { title: 'A stronger finance ecosystem', text: 'The wider package includes a financial-readiness programme through the Business Growth Service, an Open Finance consultation planned for 2027 with an initial SME-lending focus, proposed removal of legislative barriers for building societies lending to SMEs, and ring-fencing reforms including a proposed New Growth Allowance for scale-up finance.' },
] as const;