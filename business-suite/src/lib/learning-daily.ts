import { LEARNING_COMPANIES, type LearningCompany } from './learning-companies';
import { PAYMENT_SECTION } from './learning-payments';

export const LEARNING_START_DAY = '2026-11-24';

export function londonLearningDay(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (name: string) => parts.find(item => item.type === name)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function dailyLearningCompanies(day: string): LearningCompany[] {
  const start = Date.parse(`${LEARNING_START_DAY}T00:00:00Z`);
  const current = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(current)) return [];
  const elapsed = Math.max(0, Math.floor((current - start) / 86_400_000));
  return ([['Funding', 'youlend'], [PAYMENT_SECTION, 'teya']] as const).flatMap(([section, firstId]) => {
    const providers = LEARNING_COMPANIES.filter(company => company.section === section);
    const first = providers.findIndex(company => company.id === firstId);
    if (!providers.length || first < 0) return [];
    const selected = providers[(first + elapsed) % providers.length];
    return selected ? [selected] : [];
  });
}