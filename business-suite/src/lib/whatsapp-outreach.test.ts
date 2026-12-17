import { expect, it } from 'vitest';
import { companyBankParameters, useWorkbookSequence, validBankCompanyNumber } from './whatsapp-outreach';
it('never starts the funding workbook for a Warm Flow company', () => {
  expect(useWorkbookSequence(true, true)).toBe(false);
  expect(useWorkbookSequence(false, true)).toBe(true);
});
it('never sends an internal manual lead identifier as a company registration number', () => {
  expect(validBankCompanyNumber('12345678')).toBe(true);
  expect(validBankCompanyNumber('SC123456')).toBe(true);
  expect(validBankCompanyNumber('MANUAL-fd45c440')).toBe(false);
});
it('fills the four approved bank-account parameters in Meta order', () => {
  expect(companyBankParameters()).toEqual(['{client_name}', '{agent_name}', '{company}', '{company_number}']);
});