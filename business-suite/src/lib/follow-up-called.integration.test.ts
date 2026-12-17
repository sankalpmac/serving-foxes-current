import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

const sessionJSON=process.env['LOVABLE_BROWSER_SUPABASE_SESSION_JSON'];
describe.skipIf(!sessionJSON)('Called-only database enrolment',()=>{
  it('requires process assignment before enrolment in the database',async()=>{
    if(!sessionJSON)throw new Error('Authenticated test session required');
    const session=JSON.parse(sessionJSON);
    const db=createClient<Database>(import.meta.env['VITE_SUPABASE_URL'],import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'],{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${session.access_token}`}}});
    const lead=await db.from('leads').insert({full_name:'PROCESS REQUIRED TEST — DO NOT CONTACT',email:'process-required@example.invalid',assigned_to:session.user.id,last_called_at:new Date().toISOString()}).select('id').single();if(lead.error)throw lead.error;
    const r=await db.rpc('enroll_leads',{lead_ids:[lead.data.id],product:'funding'});expect(r.error).toBeNull();expect(r.data).toMatchObject({enrolled:0,skipped:[{reason:'Choose a process before enrolment'}]});
  },30000);
  it('records SMS consent before enrolment without starting an automatic run',async()=>{
    if(!sessionJSON)throw new Error('Authenticated test session required');
    const session=JSON.parse(sessionJSON);
    const db=createClient<Database>(import.meta.env['VITE_SUPABASE_URL'],import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'],{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${session.access_token}`}}});
    const lead=await db.from('leads').insert({full_name:'CONSENT CHECK — DO NOT CONTACT',phone:`+441632${Date.now().toString().slice(-6)}`,email:'consent@example.invalid',assigned_to:session.user.id,created_by:session.user.id,last_called_at:new Date().toISOString(),last_call_outcome:'interested'}).select('id,phone').single();if(lead.error)throw lead.error;
    const result=await db.rpc('follow_up_lead_sms_consent',{p_lead:lead.data.id,p_note:'Customer explicitly agreed during the test call; no send authorised.'});expect(result.error).toBeNull();
    const runs=await db.from('sms_sequence_runs').select('state,consent_at,consent_note,phone').eq('lead_id',lead.data.id);if(runs.error)throw runs.error;
    expect(runs.data).toHaveLength(1);expect(runs.data[0]?.state).toBe('blocked');expect(runs.data[0]?.phone).toBe(lead.data.phone);expect(runs.data[0]?.consent_at).toBeTruthy();
  },30000);
  it('enroll_leads refuses an uncalled lead with Not called yet and creates no tasks',async()=>{
    if(!sessionJSON)throw new Error('Authenticated test session required');
    const session=JSON.parse(sessionJSON);
    const db=createClient<Database>(import.meta.env['VITE_SUPABASE_URL'],import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'],{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${session.access_token}`}}});
    const lead=await db.from('leads').insert({full_name:'UNCALLED ENGINE TEST — DO NOT CONTACT',process:'funding',email:'uncalled-engine@example.invalid',phone:'+441632960997',assigned_to:session.user.id,created_by:session.user.id}).select('id').single();
    if(lead.error)throw lead.error;
    const id=lead.data.id;
    const result=await db.rpc('enroll_leads',{lead_ids:[id],product:'funding'});
    if(result.error)throw result.error;
    expect(result.data).toMatchObject({enrolled:0,skipped:[{lead_id:id,reason:'Not called yet'}]});
    const tasks=await db.from('follow_up_tasks').select('id').eq('lead_id',id);
    expect(tasks.error).toBeNull();expect(tasks.data).toEqual([]);
  },30000);
  it.each([
    ['2026-11-20T12:00:00Z',null,'2026-11-20T15:00:00Z','2026-11-23T09:00:00+00:00'],
    ['2026-11-16T12:00:00Z',null,'2026-11-19T11:00:00Z','2026-11-19T11:00:00+00:00'],
    ['2026-11-16T12:00:00Z',null,'2026-11-19T20:00:00Z','2026-11-20T09:00:00+00:00'],
    ['2026-11-16T12:00:00Z','2026-11-24T14:00:00Z','2026-11-19T11:00:00Z','2026-11-24T14:00:00+00:00'],
    ['2026-12-24T12:00:00Z',null,'2026-12-24T15:00:00Z','2026-12-29T09:00:00+00:00'],
  ])('respects latest call and working window: %s',async(call,follow,now,expected)=>{
    if(!sessionJSON)throw new Error('Authenticated test session required');
    const session=JSON.parse(sessionJSON);
    const db=createClient<Database>(import.meta.env['VITE_SUPABASE_URL'],import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'],{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${session.access_token}`}}});
    const result=await db.rpc('follow_up_first_due',{p_call:call,p_follow:follow as unknown as string,p_now:now});
    if(result.error)throw result.error;
    expect(new Date(result.data).toISOString()).toBe(new Date(expected).toISOString());
  });
});