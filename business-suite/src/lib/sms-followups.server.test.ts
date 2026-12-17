import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from '@/integrations/supabase/types';
import {processSmsFollowups,twilioRequest,syncSmsInbox} from './sms-followups.server';

describe('SMS provider safety',()=>{
 it('skips non-phone verification senders while persisting real customer STOP replies',async()=>{
  vi.stubEnv('LOVABLE_API_KEY','test-gateway');vi.stubEnv('TWILIO_API_KEY','test-connection');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({messages:[
   {direction:'inbound',to:'+447700148597',from:'VerifyService',body:'verification',sid:'verify'},
   {direction:'inbound',to:'+447700148597',from:'+447700900123',body:'STOP',sid:'customer-stop',date_sent:'2026-12-07T00:00:00Z'},
  ]}))));
  const save=vi.fn().mockResolvedValue({error:null});
  const lookup={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:null,error:null})};
  const pending={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[],error:null})};
  const from=vi.fn().mockReturnValueOnce(lookup).mockReturnValueOnce({upsert:save}).mockReturnValueOnce(pending);
  await syncSmsInbox({from} as unknown as SupabaseClient<Database>);
  expect(save).toHaveBeenCalledOnce();expect(save).toHaveBeenCalledWith(expect.objectContaining({provider_id:'customer-stop',phone:'+447700900123',body:'STOP'}),expect.anything());
 });
 beforeEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.stubEnv('LOVABLE_API_KEY','test-gateway');vi.stubEnv('TWILIO_API_KEY','test-connection');});
 it('sends form-encoded SMS through Twilio with the configured sender',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({sid:'test-message',status:'queued'})));
  vi.stubGlobal('fetch',fetcher);
  await twilioRequest('/Messages.json',{From:'+447700148597',To:'+447700900123',Body:'Test SMS'});
  const [url,options]=fetcher.mock.calls[0] ?? [];
  expect(url).toBe('https://connector-gateway.lovable.dev/twilio/Messages.json');
  expect(options.body.get('From')).toBe('+447700148597');
  expect(options.body.get('Body')).toBe('Test SMS');
  expect(options.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
 });
 it('never retries a provider refusal',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response('Payment required',{status:402}));vi.stubGlobal('fetch',fetcher);
  const log=vi.spyOn(console,'error').mockImplementation(()=>{});
  await expect(twilioRequest('/Messages.json',{Body:'test'})).rejects.toThrow('Twilio [402]');
  expect(fetcher).toHaveBeenCalledTimes(1);log.mockRestore();
 });
 it('does not contact Twilio when no schedules are pending',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const query={select:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[],error:null})};
  const db={from:vi.fn().mockReturnValue(query)} as unknown as SupabaseClient<Database>;
  expect(await processSmsFollowups(db)).toEqual({sent:0});expect(fetcher).not.toHaveBeenCalled();
 });
 it('fails closed before claiming sends if incoming messages cannot be read',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('Denied',{status:403})));
  const query={select:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[{id:'run'}],error:null})};
  const rpc=vi.fn();const db={from:vi.fn().mockReturnValue(query),rpc} as unknown as SupabaseClient<Database>;
  const log=vi.spyOn(console,'error').mockImplementation(()=>{});
  await expect(processSmsFollowups(db)).rejects.toThrow('Twilio [403]');expect(rpc).not.toHaveBeenCalled();log.mockRestore();
 });
 it('a manual reminder claims only the selected run and never calls the bulk claim',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({messages:[]}))));
  const work={select:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[{id:'selected-run'}],error:null})};
  const inbox={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[],error:null})};
  const claim={update:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),lte:vi.fn().mockReturnThis(),select:vi.fn().mockResolvedValue({data:[],error:null})};
  const from=vi.fn().mockReturnValueOnce(work).mockReturnValueOnce(inbox).mockReturnValueOnce(claim);
  const rpc=vi.fn();const db={from,rpc} as unknown as SupabaseClient<Database>;
  expect(await processSmsFollowups(db,'selected-run','Edited SMS. Reply STOP to opt out.')).toEqual({sent:0});
  expect(claim.eq).toHaveBeenCalledWith('id','selected-run');expect(claim.eq).toHaveBeenCalledWith('state','pending');expect(claim.lte).toHaveBeenCalledWith('due_at',expect.any(String));expect(rpc).not.toHaveBeenCalled();
 });
});