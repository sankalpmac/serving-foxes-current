export const CH_LIST = "Companies House – New Companies";
export const CH_PAGE_SIZE = 50;
export const CH_STREAM_MS = 45_000;
export const CH_NEW_DAYS = 7;
export const CH_DIRECTORS_BATCH = 40;
export const CH_ENRICH_BATCH = 5;
export type DirectorOfficer = { name: string; appointments_path: string; dob_month?: number; dob_year?: number };
export type OfficerSearchItem = { title?: string; date_of_birth?: { month?: number; year?: number }; links?: { self?: string } };
export type OtherCompanyMatch = 'officer_record' | 'name_and_dob';
export type OtherCompany = { company_number: string; company_name: string; company_status: string; director_name: string; matched_by?: OtherCompanyMatch };
export type Appointment = { resigned_on?: string; appointed_to?: { company_number?: string; company_name?: string; company_status?: string } };
export function activeOtherCompanies(number: string, director: string, appointments: Appointment[], matchedBy: OtherCompanyMatch = 'officer_record'): OtherCompany[] {
  return appointments.flatMap(a => !a.resigned_on && a.appointed_to?.company_number && a.appointed_to.company_number !== number && a.appointed_to.company_status === 'active'
    ? [{ company_number: a.appointed_to.company_number, company_name: a.appointed_to.company_name ?? '', company_status: 'active', director_name: director, matched_by: matchedBy }] : []);
}
export function readDirectorOfficers(value: unknown): DirectorOfficer[] {
  return Array.isArray(value) ? value.filter((v): v is DirectorOfficer => !!v && typeof v.name === 'string' && typeof v.appointments_path === 'string' && /^\/officers\/[A-Za-z0-9_-]+\/appointments$/.test(v.appointments_path)) : [];
}
export function readOtherCompanies(value: unknown): OtherCompany[] {
  return Array.isArray(value) ? value.filter((v): v is OtherCompany => !!v && typeof v.company_number === 'string' && typeof v.company_name === 'string' && typeof v.company_status === 'string' && typeof v.director_name === 'string') : [];
}
const nameTitles = new Set(['MR', 'MRS', 'MS', 'MISS', 'DR', 'PROF', 'SIR']);
function personName(name: string) {
  const tokens = (value: string) => (value.toUpperCase().replace(/[^\p{L}\p{N}\s]/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []).filter(token => !nameTitles.has(token));
  const comma = name.indexOf(',');
  const surnameFirst = comma >= 0;
  const surnameTokens = surnameFirst ? tokens(name.slice(0, comma)) : tokens(name).slice(-1);
  const forenames = surnameFirst ? tokens(name.slice(comma + 1)) : tokens(name).slice(0, -1);
  return { surname: surnameTokens.join(' '), first: forenames[0], tokens: new Set([...surnameTokens, ...forenames]) };
}
export function matchedOfficerPaths(director: DirectorOfficer, items: OfficerSearchItem[]): string[] {
  if (!Number.isInteger(director.dob_month) || !Number.isInteger(director.dob_year) || !director.dob_month || !director.dob_year) return [];
  const own = personName(director.name);
  if (!own.surname || !own.first) return [];
  const paths = items.flatMap(item => {
    const path = item.links?.self;
    if (!path || !/^\/officers\/[A-Za-z0-9_-]+\/appointments$/.test(path) || path === director.appointments_path || item.date_of_birth?.month !== director.dob_month || item.date_of_birth?.year !== director.dob_year) return [];
    const other = personName(item.title ?? '');
    const subset = (a: Set<string>, b: Set<string>) => [...a].every(token => b.has(token));
    return own.surname === other.surname && own.first === other.first && (subset(own.tokens, other.tokens) || subset(other.tokens, own.tokens)) ? [path] : [];
  });
  return [...new Set(paths)].slice(0, 3);
}
export function orderOtherCompanies(companies: OtherCompany[]): OtherCompany[] {
  const sorted = [...companies].sort((a, b) => Number(a.matched_by === 'name_and_dob') - Number(b.matched_by === 'name_and_dob'));
  return sorted.filter((company, i) => sorted.findIndex(other => other.company_number === company.company_number) === i);
}
export function chErrorRetryable(status: string, attempts: number, checkedAt: string | null | undefined, now = Date.now()) {
  return status === 'error' && attempts < 3 && !!checkedAt && new Date(checkedAt).getTime() < now - 30 * 60_000;
}
const ignored = new Set(["LTD", "LIMITED", "UK", "HOLDINGS", "GROUP", "SERVICES", "THE"]);
const blocked = ["gov.uk", "endole", "opencorporates", "companycheck", "dnb", "bizdb", "northdata", "pomanda", "checkcompany", "linkedin", "facebook", "instagram", "x.com", "twitter", "yell", "yelp", "trustpilot", "wikipedia", "192.com", "cylex", "zoominfo", "crunchbase", "findthecompany", "companiesintheuk", "ukcompany", "ukbusiness", "companieslist", "owler", "zaubacorp"];
export function ownWebsite(name: string, results: { url: string; title?: string }[]) {
  const words = (name.toUpperCase().match(/[A-Z0-9]+/g) ?? []).filter(w => !ignored.has(w));
  if (!words.length) return null;
  for (const result of results) {
    try {
      const url = new URL(result.url);
      if (!['http:', 'https:'].includes(url.protocol)) continue;
      const host = url.hostname.toLowerCase();
      if (blocked.some(b => host === b || host.endsWith('.' + b) || (!b.includes('.') && host.split('.').some(p => p.includes(b))))) continue;
      const hay = (host + ' ' + (result.title ?? '')).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (words.every(w => hay.includes(w))) return url.origin;
    } catch { /* Invalid search result. */ }
  }
  return null;
}
export type WebsiteVerification = 'company_number' | 'company_name';
export function websiteVerification(text: string, number: string, name: string): WebsiteVerification | null {
  const normalizedNumber = number.replace(/\s/g, '').toUpperCase();
  if (/^[A-Z]*\d+$/.test(normalizedNumber)) {
    const numeric = /^\d+$/.test(normalizedNumber);
    const digits = numeric ? normalizedNumber.replace(/^0+(?=\d)/, '') : normalizedNumber;
    const pattern = digits.split('').join('\\s*');
    if (new RegExp(`(?<![A-Z0-9])${numeric ? '(?:0\\s*)*' : ''}${pattern}(?![A-Z0-9])`, 'i').test(text)) return 'company_number';
  }
  const normalize = (value: string) => value.toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\bPUBLIC LIMITED COMPANY\b/g, 'PLC').replace(/\bLIMITED LIABILITY PARTNERSHIP\b/g, 'LLP').replace(/\bLIMITED\b/g, 'LTD');
  const registered = normalize(name);
  if (registered && /\b(LTD|PLC|LLP)$/.test(registered) && (` ${normalize(text)} `).includes(` ${registered} `)) return 'company_name';
  return null;
}
export function verificationPages(website: string, links: string[], markdown: string): string[] {
  const domain = new URL(website).hostname.replace(/^www\./, '').toLowerCase();
  const candidates = [...links.map(url => ({ url, text: '' })), ...[...markdown.matchAll(/\[([^\]]*)\]\(([^)]+)\)/g)].map(m => ({ url: m[2] ?? '', text: m[1] ?? '' }))];
  const priorities = ['legal', 'terms', 'privacy', 'contact', 'about', 'imprint', 'company-information', 'company-details', 'cookie', 'disclaimer', 'registered'];
  const ranked = new Map<string, number>();
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate.url, website); url.hash = '';
      if (!['https:', 'http:'].includes(url.protocol) || url.hostname.replace(/^www\./, '').toLowerCase() !== domain || url.href === new URL(website).href) continue;
      const hay = `${url.pathname} ${url.search} ${candidate.text}`.toLowerCase();
      const rank = priorities.findIndex(word => hay.includes(word));
      if (rank >= 0) ranked.set(url.href, Math.min(rank, ranked.get(url.href) ?? rank));
    } catch { /* Ignore invalid links. */ }
  }
  return [...ranked].sort((a, b) => a[1] - b[1]).slice(0, 3).map(([url]) => url);
}
export function ukPhone(value: string) {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('0044')) digits = digits.slice(2);
  if (digits.startsWith('44')) digits = '0' + digits.slice(2).replace(/^0/, '');
  return /^0[1-9]\d{8,9}$/.test(digits) ? '+44' + digits.slice(1) : null;
}
export function websiteContacts(website: string, markdown: string, links: string[]) {
  const domain = new URL(website).hostname.replace(/^www\./, '').toLowerCase();
  const text = markdown + '\n' + links.map(l => { try { return decodeURIComponent(l); } catch { return l; } }).join('\n');
  const emails = [...new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [])]
    .filter(e => !/(sentry|wixpress|example\.|@example|@test\.|\.(png|jpg|jpeg|svg|webp|gif)$)/i.test(e));
  const email = emails.find(e => e.toLowerCase().split('@')[1] === domain) ?? emails[0] ?? null;
  const phones = [...links.filter(l => l.startsWith('tel:')).map(l => l.slice(4)), ...(text.match(/(?:\+44\s*(?:\(0\))?|\b0)[1-9][\d\s().-]{8,18}\d/g) ?? [])];
  return { email, phone: phones.map(ukPhone).find(Boolean) ?? null };
}
export function sameDomainContact(website: string, links: string[], markdown = '') {
  const origin = new URL(website);
  const candidates = [...links, ...[...markdown.matchAll(/\[([^\]]*contact[^\]]*)\]\(([^)]+)\)/gi)].map(m => m[2] ?? '')];
  for (const link of candidates) {
    try {
      const u = new URL(link, website);
      if (u.hostname.replace(/^www\./, '') === origin.hostname.replace(/^www\./, '') && ['https:', 'http:'].includes(u.protocol) && (link.toLowerCase().includes('contact') || markdown.includes(`](${link})`))) {
        if (link.toLowerCase().includes('contact') || new RegExp(`\\[contact[^\\]]*\\]\\(${link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'i').test(markdown)) return u.href;
      }
    } catch { /* Invalid link. */ }
  }
  return null;
}
export function directorContact(name: string) {
  const parts = name.split(',');
  const text = parts.length > 1 ? `${parts.slice(1).join(' ').trim()} ${parts[0]?.trim()}` : name;
  return text.toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());
}