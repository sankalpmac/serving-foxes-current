import { z } from 'zod';

export const SUPPORT_RATE_LIMIT = 30;
export const SUPPORT_RATE_WINDOW_MS = 60_000;
export const SUPPORT_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, apikey, X-Client-Info, Accept',
  'Access-Control-Max-Age': '86400',
} as const;

export const supportRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('templates'), contact_id: z.string().uuid() }),
  z.object({
    action: z.literal('send'), contact_id: z.string().uuid(),
    channel: z.enum(['whatsapp', 'email']), body: z.string().trim().min(1).max(50_000),
    subject: z.string().trim().min(1).max(998).optional(),
    template_id: z.string().trim().min(1).max(250).optional(),
    template_vars: z.array(z.string().trim().min(1).max(1000)).max(100).optional(),
  }),
]);
export type SupportRequest = z.infer<typeof supportRequestSchema>;
export function parseSupportRequest(input: unknown): SupportRequest {
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    return supportRequestSchema.parse({ action: 'send', ...input });
  }
  return supportRequestSchema.parse(input);
}
export function supportRoleAllowed(roles: readonly string[]) {
  return roles.includes('admin') || roles.includes('super_admin');
}
export function assertSupportContactOpen(open: boolean) {
  if (!open) throw new Error('This contact opted out or is marked do-not-contact. Nothing sent.');
}
export function supportRateAvailable(times: readonly number[], now: number) {
  return times.filter(t => t > now - SUPPORT_RATE_WINDOW_MS).length < SUPPORT_RATE_LIMIT;
}
export class SupportHttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function supportResponse(data: unknown, status = 200) {
  return Response.json(data, { status, headers: SUPPORT_CORS });
}