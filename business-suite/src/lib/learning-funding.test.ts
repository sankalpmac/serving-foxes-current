import { describe, expect, it } from 'vitest';
import { LEARNING_COMPANIES } from './learning-companies';
import { FUNDING_CATEGORIES, FUNDING_CLASSIFICATIONS, fundingMatches } from './learning-funding';
import { dailyLearningCompanies } from './learning-daily';

describe('Funding classifications', () => {
  it('offers the requested four funding categories', () => {
    expect(FUNDING_CATEGORIES).toEqual(['Business Loans', 'MCA', 'Invoice Finance', 'Asset Finance']);
  });
  it('classifies every existing funding partner without removing any', () => {
    const partners = LEARNING_COMPANIES.filter(company => company.section === 'Funding');
    expect(partners).toHaveLength(15);
    for (const partner of partners) expect(FUNDING_CLASSIFICATIONS[partner.id]?.categories.length).toBeGreaterThan(0);
  });
  it('includes YouLend, SAPI and 365 Finance as MCA, not term loans', () => {
    for (const id of ['youlend', 'sapi', '365-finance']) {
      expect(fundingMatches(id, 'MCA')).toBe(true);
      expect(fundingMatches(id, 'Business Loans')).toBe(false);
    }
  });
  it('supports multiple products for Funding Circle and Tide', () => {
    expect(FUNDING_CLASSIFICATIONS['funding-circle']?.categories).toEqual(['Business Loans', 'Asset Finance']);
    expect(FUNDING_CLASSIFICATIONS['tide']?.categories).toEqual([...FUNDING_CATEGORIES]);
  });
  it('distinguishes invoice payables and overdraft credit in their classifications', () => {
    expect(FUNDING_CLASSIFICATIONS['playter']?.categories).toEqual(['Business Loans', 'Invoice Finance']);
    expect(FUNDING_CLASSIFICATIONS['playter']?.detail).toContain('not factoring');
    expect(FUNDING_CLASSIFICATIONS['zempler']?.detail).toContain('not a fixed-term business loan');
  });
  it('does not misclassify an equipment-purpose loan as asset finance', () => {
    expect(fundingMatches('nationwide', 'Asset Finance')).toBe(false);
    expect(fundingMatches('cubefunder', 'Asset Finance')).toBe(false);
  });
  it('filters the daily selection without unlocking other providers', () => {
    const daily = dailyLearningCompanies('2026-11-24').filter(company => company.section === 'Funding');
    expect(daily.filter(company => fundingMatches(company.id, 'MCA')).map(company => company.id)).toEqual(['youlend']);
    expect(daily.filter(company => fundingMatches(company.id, 'Invoice Finance'))).toEqual([]);
  });
});