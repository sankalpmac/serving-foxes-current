// Isolates the approval handler from the page compiler so its real branch can be tested with test-only delivery substitutes.
export default { resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } }, test: { include: ['src/lib/lead-email-approval.functions.check.ts'] } };
