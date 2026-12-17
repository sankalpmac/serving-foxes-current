import { beforeEach, describe, expect, it, vi } from 'vitest';
import { processFollowUpEngine } from './follow-up-engine.server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
vi.mock('./gmail.server',()=>({buildRawEmail:vi.fn(),resolveSenderMailbox:vi.fn(),sendRawEmail:vi.fn()}));
vi.mock('./sms-followups.server',()=>({syncSmsInbox:vi.fn(),twilioRequest:vi.fn()}));
vi.mock('./whatsapp.server',()=>({whatsappRequest:vi.fn(),whatsappTemplates:vi.fn()}));
import { sendRawEmail } from './gmail.server';
import { twilioRequest } from './sms-followups.server';
import { whatsappRequest } from './whatsapp.server';
describe('Dispatcher defaults and working hours',()=>{
 beforeEach(()=>vi.clearAllMocks());
 it('invokes task creation but never loads or sends tasks when automatic sending is OFF',async()=>{
  const rpc=vi.fn().mockResolvedValue({data:4,error:null});
  const from=vi.fn().mockReturnValue({select:()=>({eq:()=>({single:async()=>({data:{auto_send_enabled:false},error:null})})})});
  const db={rpc,from} as unknown as SupabaseClient<Database>;
  expect(await processFollowUpEngine(db)).toEqual({created:4,sent:0});
  expect(rpc).toHaveBeenCalledWith('advance_follow_ups');expect(from).toHaveBeenCalledTimes(1);expect(from).toHaveBeenCalledWith('follow_up_settings');
  expect(sendRawEmail).not.toHaveBeenCalled();expect(twilioRequest).not.toHaveBeenCalled();expect(whatsappRequest).not.toHaveBeenCalled();
 });
 it('does not reserve or send any task outside UK working hours',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-19T20:00:00Z'));
  const rpc=vi.fn().mockResolvedValue({data:0,error:null});const from=vi.fn().mockReturnValue({select:()=>({eq:()=>({single:async()=>({data:{auto_send_enabled:true,bank_holidays:[],send_window_start:'09:00:00',send_window_end:'18:00:00'},error:null})})})});
  expect(await processFollowUpEngine({rpc,from} as unknown as SupabaseClient<Database>)).toEqual({created:0,sent:0});expect(from).toHaveBeenCalledTimes(1);expect(sendRawEmail).not.toHaveBeenCalled();vi.useRealTimers();
 });
});