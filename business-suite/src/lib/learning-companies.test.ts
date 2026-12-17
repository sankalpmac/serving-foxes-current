import { describe, expect, it } from 'vitest';
import { LEARNING_COMPANIES } from './learning-companies';
import { PAYMENT_SECTION, PAYMENT_GUIDES, formatPaymentRate } from './learning-payments';

describe('Learning company selection', () => {
  it('excludes Lloyds from the company directory', () => {
    expect(LEARNING_COMPANIES.some(company => company.id === 'lloyds' || /lloyds/i.test(company.name))).toBe(false);
  });

  it('has researched service and pricing data for every payment provider', () => {
    const providers = LEARNING_COMPANIES.filter(company => company.section === PAYMENT_SECTION);
    expect(providers).toHaveLength(11);
    for (const provider of providers) {
      const guide = PAYMENT_GUIDES[provider.id];
      if (!guide) throw new Error(`Missing payment details: ${provider.name}`);
      expect(guide.services.map(service => service.name)).toEqual(['MOTO / phone payments', 'Payment links', 'Online payments', 'POS / in person']);
      expect(guide.plans.length).toBeGreaterThan(0);
      for (const plan of guide.plans) {
        for (const fee of [plan.pci, plan.authorisation, plan.rental, formatPaymentRate(plan.debit), formatPaymentRate(plan.credit)]) expect(fee.length).toBeGreaterThan(0);
      }
    }
  });

  it('excludes Cardstream and its provider details from Learning', () => {
    expect(LEARNING_COMPANIES.some(company => company.id === 'cardstream')).toBe(false);
    expect(PAYMENT_GUIDES['cardstream']).toBeUndefined();
    expect(JSON.stringify(LEARNING_COMPANIES)).not.toMatch(/cardstream/i);
    expect(JSON.stringify(PAYMENT_GUIDES)).not.toMatch(/cardstream/i);
  });
});