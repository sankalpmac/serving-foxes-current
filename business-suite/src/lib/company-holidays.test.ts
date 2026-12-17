import { expect, it } from 'vitest';
import { companyHoliday, COMPANY_HOLIDAYS } from './company-holidays';
it('matches all ten observed bank holiday dates in the supplied calendar', () => {
  expect(COMPANY_HOLIDAYS.filter(h=>h.observed).map(h=>h.day)).toEqual(['2026-12-25','2026-12-28','2027-01-01','2027-03-26','2027-03-29','2027-05-03','2027-05-31','2027-08-30','2027-12-27','2027-12-28']);
});
it('distinguishes weekend holidays from substitute days off', () => {
  expect(companyHoliday('2026-12-26')?.observed).toBe(false);
  expect(companyHoliday('2026-12-28')?.observed).toBe(true);
  expect(companyHoliday('2027-12-25')?.observed).toBe(false);
  expect(companyHoliday('2027-12-27')?.observed).toBe(true);
  expect(companyHoliday('2026-11-19')).toBeUndefined();
});