import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { supportActionSchema } from './support-actions';

export const runSupportAction = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => supportActionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { performSupportAction } = await import('./support-actions.server');
    return performSupportAction(context.supabase, context.userId, data);
  });

export const getSupportActionHistory = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contactId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { readSupportActionHistory } = await import('./support-actions.server');
    return readSupportActionHistory(context.supabase, data.contactId);
  });