import { LEARNING_COMPANIES } from './learning-companies';
import { PAYMENT_SECTION } from './learning-payments';

export const LOGIN_LEARNING_START = '2026-11-26';
export const LOGIN_LEARNING_SECONDS = 45;

export function loginLearningProduct(day: string) {
  const elapsed = Math.floor((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${LOGIN_LEARNING_START}T00:00:00Z`)) / 86400000);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;
  const section = elapsed % 2 === 0 ? 'Funding' : PAYMENT_SECTION;
  const firstId = section === 'Funding' ? 'youlend' : 'teya';
  const providers = LEARNING_COMPANIES.filter(item => item.section === section);
  const start = providers.findIndex(item => item.id === firstId);
  return providers[(start + Math.floor(elapsed / 2)) % providers.length] ?? null;
}

export function loginReadingRemaining(visibleMilliseconds: number) {
  return Math.max(0, LOGIN_LEARNING_SECONDS - Math.floor(visibleMilliseconds / 1000));
}