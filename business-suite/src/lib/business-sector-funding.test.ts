import { describe, expect, it } from 'vitest';
import { BUSINESS_TYPE_OPTIONS, SECTOR_FUNDING_REFERENCE, businessFundingCategories, businessFundingRows } from './business-sector-funding';

describe('uploaded sector funding reference', () => {
  it('retains all 50 source rows and all 12 source sectors', () => {
    expect(SECTOR_FUNDING_REFERENCE).toHaveLength(50);
    expect(new Set(SECTOR_FUNDING_REFERENCE.map(row => row.sector)).size).toBe(12);
    expect(new Set(BUSINESS_TYPE_OPTIONS.map(option => option.sector)).size).toBe(12);
  });
  it('offers construction working capital, stock, equipment, vehicles, expansion and refinancing', () => {
    expect(businessFundingCategories('construction')).toEqual(['Working capital', 'Paying bills', 'Purchase stock', 'Purchase equipment', 'Purchase vehicle', 'Expansion', 'Refinance debt', 'Other']);
  });
  it('maps hotel, cafe and restaurant to the supplied hospitality products', () => {
    for (const id of ['hotel', 'cafe', 'restaurant']) {
      expect(businessFundingCategories(id)).toEqual(['MCA', 'Working capital', 'Refurbishment', 'Purchase equipment', 'Paying bills', 'Expansion', 'Refinance debt']);
    }
  });
  it('maps manufacturing to machinery, stock, working capital, exports and expansion', () => {
    expect(businessFundingCategories('manufacturing')).toEqual(['Purchase equipment', 'Purchase stock', 'Working capital', 'Other', 'Expansion', 'Refinance debt']);
    expect(businessFundingRows('manufacturing')).toHaveLength(5);
  });
  it('keeps each remaining business type within its own spreadsheet categories', () => {
    const expected = {
      retail: ['Purchase stock', 'MCA', 'Working capital', 'Paying bills', 'Marketing', 'Refurbishment', 'Purchase equipment'],
      haulage: ['Purchase vehicle', 'Refinance debt', 'Working capital', 'Paying bills'],
      recruitment: ['Working capital', 'Paying bills', 'Expansion'],
      professional_services: ['Working capital', 'Paying bills', 'Expansion'],
      healthcare: ['Refurbishment', 'Purchase equipment', 'Working capital', 'Paying bills', 'Expansion', 'Refinance debt'],
      agriculture: ['Working capital', 'Purchase equipment', 'Purchase vehicle', 'Expansion', 'Refinance debt', 'Purchase stock'],
      wholesale: ['Purchase stock', 'Paying bills', 'Working capital', 'Expansion', 'Purchase equipment'],
      startup: ['Working capital', 'Other', 'MCA', 'Purchase equipment'],
      any_sector: ['Expansion', 'Working capital', 'Refinance debt'],
    };
    for (const [id, categories] of Object.entries(expected)) expect(businessFundingCategories(id), id).toEqual(categories);
    expect(() => businessFundingRows('unknown')).toThrow();
  });
});