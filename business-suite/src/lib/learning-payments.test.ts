import { describe, expect, it } from 'vitest';
import { PAYMENT_GUIDES, formatPaymentRate, paymentSearchText } from './learning-payments';

function planFor(id: string, index = 0) {
  const plan = PAYMENT_GUIDES[id]?.plans[index];
  if (!plan) throw new Error(`Missing plan ${id}/${index}`);
  return plan;
}

describe('Payment fee source boundaries', () => {
  it('keeps the Teya Pro 0.79% and £15 proposal separate from general pricing', () => {
    const plan = planFor('teya');
    expect(plan.basis).toBe('Serving Foxes proposal');
    expect(plan.debit.percent).toBe(0.79);
    expect(plan.credit.percent).toBe(0.79);
    expect(plan.rental).toBe('£15/month per Pro terminal');
    expect(plan.authorisation).toBe('£0 per transaction in this proposal');
    expect(plan.pci).toBe('£0 in this proposal');
  });
  it('does not invent a Lite processing rate or copy the Pro rate', () => {
    const plan = planFor('teya', 1);
    expect(plan.debit.percent).toBeUndefined();
    expect(plan.credit.percent).toBeUndefined();
    expect(plan.rental).toBe('£10/month + VAT OR £89 once + VAT (device options)');
  });
  it('preserves Worldpay training rates and separates auth from fixed processing fees', () => {
    const plan = planFor('worldpay');
    expect(plan.basis).toBe('Supplied PDF example');
    expect(plan.debit.percent).toBe(0.35);
    expect(plan.credit.percent).toBe(0.77);
    expect(plan.authorisation).toBe('2.5p per authorisation');
    expect(planFor('worldpay', 1).debit.fixedPence).toBe(20);
  });
  it('keeps takepayments and direct Elavon tariffs distinct', () => {
    expect(planFor('takepayments').credit.percent).toBe(0.69);
    expect(planFor('takepayments').authorisation).toBe('1p per authorisation');
    expect(planFor('takepayments').pci).toBe('£2.50/month');
    expect(planFor('elavon').credit.percent).toBe(0.665);
    expect(planFor('elavon').authorisation).toBe('2p per authorisation');
    expect(planFor('elavon').pci).toBe('£4/month');
  });
  it('retains EVO PDF rates, rental alternatives and zero auth fees', () => {
    const plan = planFor('evo');
    expect(plan.debit.percent).toBe(0.4);
    expect(plan.credit.percent).toBe(0.6);
    expect(plan.authorisation).toBe('£0');
    expect(plan.rental).toContain('£15/month on 18 months OR £18/month on 12 months');
  });
  it('does not invent rates for quote-based providers', () => {
    for (const id of ['global-payments', 'dna']) {
      const plan = planFor(id);
      expect(plan.basis).toBe('Quote-based');
      expect(plan.debit.percent).toBeUndefined();
      expect(plan.credit.percent).toBeUndefined();
      expect(plan.pci).not.toBe('£0');
    }
  });
  it('keeps published blended rates separate from remote transaction rates', () => {
    expect(planFor('sumup').debit.percent).toBe(1.69);
    expect(planFor('square').credit.percent).toBe(1.75);
    expect(planFor('zettle').credit.percent).toBe(1.75);
    expect(planFor('mypos').debit).toEqual({ percent: 1.1, fixedPence: 7, description: 'Domestic consumer cards' });
    expect(planFor('mypos').remote).toContain('1.30% + 15p');
  });
  it('preserves fee precision and exposes service/fee data to search without website references', () => {
    expect(formatPaymentRate({ percent: 0.665 })).toBe('0.665%');
    expect(formatPaymentRate({ percent: 1.3, fixedPence: 20 })).toBe('1.3% + 20p');
    const search = paymentSearchText(PAYMENT_GUIDES['dna']);
    expect(search).toContain('MOTO');
    expect(search).toContain('Payment links');
    expect(search).not.toContain('https://');
    expect(paymentSearchText(undefined)).toBe('');
  });
});