import { LEARNING_COMPANIES } from './learning-companies';
import { FUNDING_CLASSIFICATIONS } from './learning-funding';
import { PAYMENT_GUIDES, PAYMENT_SECTION } from './learning-payments';
import { dailyLearningCompanies, londonLearningDay } from './learning-daily';
import { SECTOR_FUNDING_REFERENCE } from './business-sector-funding';
import { ASSISTANT_PLAYBOOK } from './follow-up-assistant-playbook';
import { ZEXT_PRO_LEARNING_URL } from './links';

export function assistantLearning(topic: string, admin: boolean, now = new Date()) {
  const companies = LEARNING_COMPANIES.filter(c => admin || c.section !== 'Energy');
  const product = (c: typeof LEARNING_COMPANIES[number]) => ({
    name: c.name, section: c.section, products: c.products, details: c.details,
    suitable_for: c.fit, ...(c.note ? { note: c.note } : {}),
    ...(FUNDING_CLASSIFICATIONS[c.id] ? { funding: { categories: FUNDING_CLASSIFICATIONS[c.id]?.categories, detail: FUNDING_CLASSIFICATIONS[c.id]?.detail } } : {}),
  });
  switch (topic) {
    case 'funding': return companies.filter(c => c.section === 'Funding').map(product);
    case 'payments': return companies.filter(c => c.section === PAYMENT_SECTION).map(c => ({
      ...product(c), services: PAYMENT_GUIDES[c.id]?.services,
      plans: PAYMENT_GUIDES[c.id]?.plans.map(({ source: _source, ...plan }) => plan),
    }));
    case 'sectors': return SECTOR_FUNDING_REFERENCE;
    case 'energy': return admin ? companies.filter(c => c.section === 'Energy').map(product) : { unavailable: 'Energy learning is paused pending approval.' };
    case 'daily': return { day: londonLearningDay(now), products: dailyLearningCompanies(londonLearningDay(now)).map(product) };
    case 'coaching': return {
      examples: ASSISTANT_PLAYBOOK.filter(item => item.title !== 'Follow-up cadence'),
      guidance: 'These are adaptable wording examples, not recorded customer messages or automatic actions. Follow saved dates and configured schedules; never close a conversation merely for no reply. Respect consent and opt-outs.',
    };
    case 'courses': return { page: '/lms', courses_url: ZEXT_PRO_LEARNING_URL, description: 'Courses and tests are in ZEXT PRO. Assistant knows the Suite product guides, not the private contents or progress of external courses.' };
    default: return { error: 'Choose funding, payments, sectors, daily, coaching, courses or energy.' };
  }
}