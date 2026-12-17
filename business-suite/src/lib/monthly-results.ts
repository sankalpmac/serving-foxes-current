export const MONTHLY_DEAL_TARGET = 6;
export const MONTHLY_FUNDING_TARGET = 250000;
export function canEditMonthlyResults(role: string) { return role === 'admin'; }