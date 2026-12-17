import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

const schema = z.object({ callerId: z.string().uuid().optional(), messages: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().min(1).max(4000) })).min(1).max(20) });

export const askAssistant = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => schema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assistantScope, assistantOwner } = await import('./assistant-data');
    const scope = await assistantScope(supabase, userId);
    const selected = assistantOwner(scope, data.callerId);
    const member = data.callerId && selected ? await supabase.from('profiles').select('full_name').eq('id', selected).maybeSingle() : null;
    const messages = member?.data?.full_name ? [{ role: 'user' as const, text: `Selected member: ${member.data.full_name}. Apply this filter unless I explicitly name another member.` }, ...data.messages] : data.messages;
    const { runAssistantChat } = await import('./assistant-chat.server');
    try { return { text: await runAssistantChat(supabase, messages, scope) }; }
    catch (error) { console.error('assistant chat failed', error); return { text: 'Sorry, I couldn’t answer just now. Please try again in a moment.' }; }
  });
