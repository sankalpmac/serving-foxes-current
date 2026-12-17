export const INITIAL_CALL_LIMIT = 13;
export function callApprovalRequired(calls: number, approvedLimit = INITIAL_CALL_LIMIT) {
  return calls >= approvedLimit;
}