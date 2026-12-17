// Dates transcribed from the supplied Serving Foxes Holidays Calendar PDF.
export const COMPANY_HOLIDAYS = [
  { day: '2026-12-25', name: 'Christmas Day', observed: true },
  { day: '2026-12-26', name: 'Boxing Day · observed 28 December', observed: false },
  { day: '2026-12-28', name: 'Boxing Day (substitute)', observed: true },
  { day: '2027-01-01', name: 'New Year’s Day', observed: true },
  { day: '2027-03-26', name: 'Good Friday', observed: true },
  { day: '2027-03-29', name: 'Easter Monday', observed: true },
  { day: '2027-05-03', name: 'Early May bank holiday', observed: true },
  { day: '2027-05-31', name: 'Spring bank holiday', observed: true },
  { day: '2027-08-30', name: 'Summer bank holiday', observed: true },
  { day: '2027-12-25', name: 'Christmas Day · observed 27 December', observed: false },
  { day: '2027-12-26', name: 'Boxing Day · observed 28 December', observed: false },
  { day: '2027-12-27', name: 'Christmas Day (substitute)', observed: true },
  { day: '2027-12-28', name: 'Boxing Day (substitute)', observed: true },
] as const;
export function companyHoliday(day: string) { return COMPANY_HOLIDAYS.find(h => h.day === day); }