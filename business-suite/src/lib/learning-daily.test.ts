import { describe, expect, it } from 'vitest';
import { dailyLearningCompanies, londonLearningDay } from './learning-daily';
import { PAYMENT_SECTION } from './learning-payments';

describe('Daily member learning', () => {
  it('starts with YouLend and Teya on 24 November 2026', () => {
    expect(dailyLearningCompanies('2026-11-24').map(company => company.id)).toEqual(['youlend', 'teya']);
  });
  it('advances to one new provider per section on the next calendar day', () => {
    expect(dailyLearningCompanies('2026-11-25').map(company => company.id)).toEqual(['capify', 'takepayments']);
    expect(dailyLearningCompanies('2026-11-26').map(company => company.id)).toEqual(['365-finance', 'worldpay']);
  });
  it('never includes Energy in member learning while approval is pending', () => {
    for (let offset = 0; offset < 50; offset++) {
      const day = new Date(Date.UTC(2026, 10, 24 + offset)).toISOString().slice(0, 10);
      const companies = dailyLearningCompanies(day);
      expect(companies.map(company => company.section)).toEqual(['Funding', PAYMENT_SECTION]);
    }
  });
  it('cycles each section independently after all its providers', () => {
    expect(dailyLearningCompanies('2026-12-05')[1]?.id).toBe('teya');
    expect(dailyLearningCompanies('2026-12-09')[0]?.id).toBe('youlend');
  });
  it('uses London midnight, including British Summer Time', () => {
    expect(londonLearningDay(new Date('2026-11-24T23:59:59Z'))).toBe('2026-11-24');
    expect(londonLearningDay(new Date('2026-11-25T00:00:00Z'))).toBe('2026-11-25');
    expect(londonLearningDay(new Date('2027-07-01T23:00:00Z'))).toBe('2027-07-02');
  });
  it('does not show a random selection for an invalid day', () => {
    expect(dailyLearningCompanies('')).toEqual([]);
  });
});