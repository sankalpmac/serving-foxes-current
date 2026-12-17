import { z } from 'zod';

export const supportActionSchema = z.discriminatedUnion('channel', [
  z.object({ contactId: z.string().uuid(), channel: z.literal('call') }),
  z.object({ contactId: z.string().uuid(), channel: z.literal('sms'), body: z.string().trim().min(1).max(1573), consent: z.literal(true), consentNote: z.string().trim().min(1).max(1000) }),
]);
export type SupportAction = z.infer<typeof supportActionSchema>;
export function supportSmsBody(body: string) {
  const text = body.trim();
  const result = /Reply STOP to opt out\./i.test(text) ? text : `${text} Reply STOP to opt out.`;
  if (!text || result.length > 1600) throw new Error('Keep SMS within 1,600 characters including the opt-out line.');
  return result;
}