import { useEffect, useState } from 'react';
import { Banknote, Building2, Search, Zap, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LEARNING_COMPANIES } from '@/lib/learning-companies';
import { PAYMENT_SECTION, PAYMENT_GUIDES, formatPaymentRate, paymentSearchText } from '@/lib/learning-payments';
import { dailyLearningCompanies, londonLearningDay } from '@/lib/learning-daily';
import { FUNDING_CATEGORIES, FUNDING_CLASSIFICATIONS, fundingMatches } from '@/lib/learning-funding';

const SECTIONS = [
  { name: 'Funding', icon: Banknote, description: 'Business finance and banking', accent: 'text-success' },
  { name: 'Energy', icon: Zap, description: 'Business gas, electricity and energy services', accent: 'text-chart-5' },
  { name: PAYMENT_SECTION, icon: CreditCard, description: 'In-person, phone and online payments · SME services and fee breakdowns', accent: 'text-primary' },
] as const;

export function LearningCompanyDirectory({ daily = false }: { daily?: boolean }) {
  const [section, setSection] = useState('All');
  const [search, setSearch] = useState('');
  const [day, setDay] = useState('');
  const [fundingCategory, setFundingCategory] = useState('All');
  useEffect(() => {
    if (!daily) return;
    const refresh = () => setDay(londonLearningDay(new Date()));
    refresh();
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [daily]);
  const available = daily ? dailyLearningCompanies(day) : LEARNING_COMPANIES;
  const sections = daily ? SECTIONS.filter(item => item.name !== 'Energy') : SECTIONS;
  const query = search.trim().toLowerCase();
  const filtered = available.filter(company =>
    (section === 'All' || section === company.section) &&
    (company.section !== 'Funding' || fundingMatches(company.id, fundingCategory)) &&
    `${company.name} ${company.products} ${company.details} ${company.fit} ${paymentSearchText(PAYMENT_GUIDES[company.id])}`.toLowerCase().includes(query),
  );
  return (
    <section aria-labelledby="company-guide" className="mt-10 space-y-6 border-t border-border pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 id="company-guide" className="text-xl font-semibold">{daily ? 'Today’s products' : 'SME company & product guide'}</h2>
          {daily ? <p className="text-sm text-muted-foreground">{day ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Europe/London' }).format(new Date(`${day}T12:00:00Z`)) : 'Loading today’s products…'}</p> : <p className="max-w-3xl text-sm text-muted-foreground">SME products, how they work and the business needs they suit.</p>}
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">{filtered.length} companies</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Company sections">
          {['All', ...sections.map(item => item.name)].map(name => (
            <Button key={name} variant={section === name ? 'default' : 'outline'} size="sm" aria-pressed={section === name} onClick={() => setSection(name)}>{name}</Button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Search companies and products" placeholder="Search companies and products" value={search} onChange={event => setSearch(event.target.value)} className="pl-9" />
        </div>
      </div>
      {section === 'All' || section === 'Funding' ? <div className="flex flex-wrap items-center gap-3">
        <label id="funding-category-label" className="text-sm font-medium">Funding category</label>
        <Select value={fundingCategory} onValueChange={setFundingCategory}>
          <SelectTrigger aria-labelledby="funding-category-label" className="w-full sm:w-64"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="All">All funding</SelectItem>{FUNDING_CATEGORIES.map(category => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent>
        </Select>
      </div> : null}
      {sections.map(({ name, icon: Icon, description, accent }) => {
        const companies = filtered.filter(company => company.section === name);
        if (!companies.length) return null;
        return (
          <section key={name} aria-labelledby={`companies-${name.replace(/[^a-z0-9]/gi, '-')}`} className="space-y-4">
            <div className="flex items-center gap-3 border-b border-border pb-3">
              <Icon className={`size-5 shrink-0 ${accent}`} aria-hidden="true" />
              <div className="min-w-0"><h3 id={`companies-${name.replace(/[^a-z0-9]/gi, '-')}`} className="text-lg font-semibold">{name} <span className="text-sm font-normal text-muted-foreground">({companies.length})</span></h3><p className="text-sm text-muted-foreground">{description}</p></div>
            </div>
            {name === PAYMENT_SECTION ? <p className="border-l-2 border-primary pl-3 text-sm leading-relaxed text-muted-foreground">Generalised rates are for the stated card type and channel. Supplied PDF examples and the Serving Foxes Teya proposal are labelled separately from published pricing; they are not universal or confirmed live offers. Quote-based means no verified general tariff is available, not that the fee is zero. UK pricing is shown; VAT is specified where stated in the source.</p> : null}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {companies.map(company => (
                <article key={company.id} className="flex min-w-0 flex-col rounded-lg border border-border bg-card p-5">
                  <div className="mb-4 flex min-h-16 items-center gap-3">
                    {company.logo ? <img src={company.logo} alt={`${company.name} logo`} className="h-14 w-28 shrink-0 rounded-md object-contain" /> : <Building2 className={`size-8 shrink-0 ${accent}`} aria-hidden="true" />}
                    <h4 className="min-w-0 text-base font-bold">{company.name}</h4>
                  </div>
                  <p className={`mb-2 text-sm font-semibold ${accent}`}>{company.products}</p>
                  {company.section === 'Funding' && FUNDING_CLASSIFICATIONS[company.id] ? <div className="mb-3 space-y-2">
                    <p className="text-xs font-semibold text-success">{FUNDING_CLASSIFICATIONS[company.id]?.categories.join(' · ')}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">{FUNDING_CLASSIFICATIONS[company.id]?.detail}</p>
                  </div> : null}
                  <p className="text-sm leading-relaxed text-muted-foreground">{company.details}</p>
                  <p className="mt-4 text-sm leading-relaxed"><span className="font-semibold">Suitable for: </span>{company.fit}</p>
                  {PAYMENT_GUIDES[company.id] ? <PaymentDetails companyId={company.id} /> : null}
                  {company.note ? <p className="mt-3 border-l-2 border-border pl-3 text-xs leading-relaxed text-muted-foreground">{company.note}</p> : null}
                </article>
              ))}
            </div>
          </section>
        );
      })}
      {!filtered.length && (!daily || day) ? <p className="py-6 text-sm text-muted-foreground" role="status">No companies match your search.</p> : null}
      <p className="text-xs leading-relaxed text-muted-foreground">Product information checked 24 November 2026. Suitability depends on the business; rates, eligibility and availability can change. Company inclusion is for training and does not confirm a Serving Foxes partnership.</p>
    </section>
  );
}

function PaymentDetails({ companyId }: { companyId: string }) {
  const guide = PAYMENT_GUIDES[companyId];
  if (!guide) return null;
  return (
    <div className="mt-5 space-y-5 border-t border-border pt-4">
      <div>
        <h5 className="mb-3 text-sm font-semibold">Services available</h5>
        <dl className="space-y-3 text-sm">
          {guide.services.map(service => <div key={service.name}><dt className="font-medium text-foreground">{service.name}</dt><dd className="mt-0.5 leading-relaxed text-muted-foreground">{service.detail}</dd></div>)}
        </dl>
      </div>
      <div className="space-y-4">
        <h5 className="text-sm font-semibold">Pricing breakdown</h5>
        {guide.plans.map(plan => (
          <div key={plan.name} className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1"><p className="text-sm font-semibold">{plan.name}</p><p className="text-xs font-medium text-primary">{plan.basis}</p></div>
            <dl className="divide-y divide-border text-sm">
              {[
                ['PCI DSS fees', plan.pci],
                ['Authorisation fees', plan.authorisation],
                ['Rental / device / plan fees', plan.rental],
                ['Transaction fees — debit', formatPaymentRate(plan.debit)],
                ['Transaction fees — credit', formatPaymentRate(plan.credit)],
                ['MOTO / payment links / online', plan.remote],
              ].map(([label, value]) => <div key={label} className="py-2"><dt className="font-medium">{label}</dt><dd className="mt-1 break-words leading-relaxed text-muted-foreground">{value}</dd></div>)}
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">{plan.extras}</p>
            <p className="text-xs text-muted-foreground">Source: {plan.basis === 'Published pricing' || plan.basis === 'Quote-based' ? 'Official provider information · checked 24 November 2026' : plan.source}</p>
          </div>
        ))}
      </div>
    </div>
  );
}