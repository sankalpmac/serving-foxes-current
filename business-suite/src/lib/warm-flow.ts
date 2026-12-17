import { z } from 'zod';
import type { AppRole } from '@/lib/roles';

export function canDeployWarmFlow(role: AppRole): boolean {
  return role === 'admin';
}

export function warmFlowSelection(role: AppRole, ids: string[]): string[] {
  if (!canDeployWarmFlow(role)) throw new Error('Only Admin can deploy Warm Flow prospects.');
  return [...new Set(ids)];
}

export const warmFlowLeadSchema = z.object({
  company_name: z.string().trim().min(1, 'Enter a company name').max(300),
  full_name: z.string().trim().min(1, 'Enter a contact name').max(200),
  phone: z.string().trim().min(1, 'Enter a phone number').max(40).regex(/^\+?[\d\s().-]{7,40}$/, 'Enter a valid phone number'),
  email: z.union([z.string().trim().email().max(320), z.literal('')]),
  website: z.union([z.string().trim().url().max(2000).refine(v => /^https?:\/\//i.test(v), 'Use an http or https website'), z.literal('')]),
  company_number: z.string().trim().max(8).regex(/^$|^[A-Za-z0-9]{8}$/, 'Enter an 8-character company number').transform(v => v.toUpperCase()),
  notes: z.string().trim().max(10000),
});

export type WarmFlowLeadInput = z.input<typeof warmFlowLeadSchema>;
export const emptyWarmFlowLead: WarmFlowLeadInput = { company_name: '', full_name: '', phone: '', email: '', website: '', company_number: '', notes: '' };