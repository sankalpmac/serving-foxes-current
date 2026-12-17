/**
 * Guard for the bulk "delete all filtered" action.
 *
 * Deleting every lead that matches the current filters is irreversible, so the
 * UI walks the admin through three confirmations and only lets the mutation run
 * once the confirmation word has been typed.
 */

/** The exact word an admin must type on the final confirmation screen. */
export const BULK_DELETE_CONFIRM_WORD = "DELETE";

/** How many confirmations a bulk delete always asks for. */
export const BULK_DELETE_STEP_COUNT = 3;

/** True only when `text` is exactly the confirmation word (ignoring case/spaces). */
export function isBulkDeleteConfirmed(text: string): boolean {
  return text.trim().toUpperCase() === BULK_DELETE_CONFIRM_WORD;
}

/** "Step 2 of 3" — shown on every confirmation screen so none can be skipped. */
export function bulkDeleteStepLabel(step: number): string {
  return `Step ${step} of ${BULK_DELETE_STEP_COUNT}`;
}
