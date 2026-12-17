import { beforeEach, describe, expect, it, vi } from 'vitest';

const state=vi.hoisted(()=>({approver:false,allow:true,edit:true,contact:true,connected:true,pending:false,request:[] as Record<string,unknown>[],dispatch:vi.fn(),notify:vi.fn(),rpc:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({createServerFn:()=>{
  let validate=(data:unknown)=>data;
  const builder={middleware:()=>builder,inputValidator:(fn:typeof validate)=>{validate=fn;return builder;},handler:(handler:(args:unknown)=>unknown)=>async(args:{data:unknown;context:unknown})=>handler({...args,data:validate(args.data)})};
  return builder;
}}));
vi.mock('@/integrations/supabase/auth-middleware',()=>({requireSupabaseAuth:{}}));
vi.mock('@/lib/gmail.server',()=>({buildRawEmail:vi.fn(),gmailConnectionKeys:()=>[],listMailboxes:vi.fn(),resolveSenderMailbox:async()=>({connectionKey:state.connected?'mailbox':null,found:[]}),sendRawEmail:vi.fn(),loadEmailAttachments:vi.fn()}));
vi.mock('@/lib/contact-preferences.server',()=>({assertContactOpen:async()=>{if(!state.contact) throw new Error('Contact stopped');}}));
vi.mock('@/lib/lead-email-replies.server',()=>({syncLeadEmailReplies:vi.fn()}));
vi.mock('./lead-email-dispatch.server',()=>({dispatchLeadEmail:state.dispatch}));
vi.mock('./email-approval-notifications.server',()=>({notifyApprovalRequested:state.notify}));

function query(table:string) {
  let inserted=false;
  let result:unknown=table==='leads'?{id:'11111111-1111-1111-1111-111111111111',full_name:'Jane Smith',email:'jane@example.com',company:'Acme',website:''}:table==='email_templates'?{id:'22222222-2222-2222-2222-222222222222',kind:'funding',name:'Funding proposal',subject:'Hello {first_name}',body:'From {caller_name} to {company}',owner_id:null,attachments:[],outreach_scope:'leads'}:table==='email_inboxes'?{sender_email:'funding@example.com',sender_name:'Funding'}:table==='profiles'?{full_name:'Member',email:'member@example.com'}:table==='email_send_approvals'&&state.pending?[{id:'pending'}]:[];
  const chain={select:()=>chain,eq:()=>chain,order:()=>chain,limit:()=>chain,insert:(value:Record<string,unknown>)=>{state.request.push(value);result={id:'33333333-3333-3333-3333-333333333333',requested_by_name:'Member'};inserted=true;return chain;},single:async()=>({data:result,error:null}),maybeSingle:async()=>({data:result,error:null}),then:(resolve:(data:unknown)=>unknown)=>Promise.resolve({data:result,error:null,inserted}).then(resolve)};
  return chain;
}
const db={from:query,rpc:async(name:string)=>{state.rpc(name);return {data:name==='is_email_approver'?state.approver:name==='can_edit_emails'?state.edit:state.allow,error:null};}};
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{from:(table:string)=>query(table)}}));
import { sendLeadEmail } from './lead-email.functions';
const run=sendLeadEmail as unknown as (args:{data:Record<string,unknown>;context:{supabase:typeof db;userId:string}})=>Promise<Record<string,unknown>>;
const input={leadId:'11111111-1111-1111-1111-111111111111',kind:'funding',templateId:'22222222-2222-2222-2222-222222222222'};
const context={supabase:db,userId:'44444444-4444-4444-4444-444444444444'};
beforeEach(()=>{Object.assign(state,{approver:false,allow:true,edit:true,contact:true,connected:true,pending:false,request:[]});state.dispatch.mockReset().mockResolvedValue({ok:true,pendingApproval:false,sentTo:'jane@example.com'});state.notify.mockReset().mockResolvedValue(undefined);state.rpc.mockClear();vi.stubEnv('LOVABLE_API_KEY','test-key-not-a-secret');});
describe('sendLeadEmail approval branch',()=>{
  it('edited non-approver persists final rendered wording and never dispatches',async()=>{
    const result=await run({data:{...input,draft:{subject:'Edited subject',body:'Edited body'}},context});
    expect(result).toEqual({ok:true,pendingApproval:true});expect(state.dispatch).not.toHaveBeenCalled();
    expect(state.request[0]).toMatchObject({status:'pending',subject:'Edited subject',body:'Edited body',requested_by:context.userId,template_id:input.templateId,mode:'draft'});
    expect(state.notify).toHaveBeenCalledOnce();expect(state.rpc).toHaveBeenCalledWith('can_email_lead');expect(state.rpc).toHaveBeenCalledWith('can_edit_emails');expect(state.rpc).toHaveBeenCalledWith('is_email_approver');
  });
  it('edited approver dispatches without creating a request',async()=>{
    state.approver=true;await run({data:{...input,draft:{subject:'Edited',body:'Message'}},context});
    expect(state.dispatch).toHaveBeenCalledOnce();expect(state.request).toHaveLength(0);
  });
  it('saved template without edits dispatches for a member',async()=>{
    await run({data:input,context});expect(state.dispatch).toHaveBeenCalledOnce();expect(state.request).toHaveLength(0);
    expect(state.dispatch.mock.calls[0]?.[2]).toMatchObject({subject:'Hello Jane',body:'From Member to Acme',requesterId:context.userId});
  });
  it('custom member email awaits approval',async()=>{
    const {templateId:_,...rest}=input;await run({data:{...rest,custom:{subject:'Custom',body:'Literal {company}'}},context});
    expect(state.dispatch).not.toHaveBeenCalled();expect(state.request[0]).toMatchObject({template_id:null,mode:'custom',body:'Literal {company}'});
  });
  it('rejects duplicate pending requests without dispatch',async()=>{
    state.pending=true;await expect(run({data:{...input,draft:{subject:'Edited',body:'Message'}},context})).rejects.toThrow('already awaiting approval');expect(state.request).toHaveLength(0);expect(state.dispatch).not.toHaveBeenCalled();
  });
  it('does not save a request if contact is closed',async()=>{
    state.contact=false;await expect(run({data:{...input,draft:{subject:'Edited',body:'Message'}},context})).rejects.toThrow('Contact stopped');expect(state.request).toHaveLength(0);
  });
  it('checks editing permission before saving',async()=>{
    state.edit=false;await expect(run({data:{...input,draft:{subject:'Edited',body:'Message'}},context})).rejects.toThrow('editing is currently unavailable');expect(state.request).toHaveLength(0);
  });
  it('checks connected inbox before saving',async()=>{
    state.connected=false;await expect(run({data:{...input,draft:{subject:'Edited',body:'Message'}},context})).rejects.toThrow("isn't connected");expect(state.request).toHaveLength(0);
  });
  it('notification failure never rolls back the saved pending request',async()=>{
    state.notify.mockRejectedValue(new Error('Mailbox offline'));const result=await run({data:{...input,draft:{subject:'Edited',body:'Message'}},context});expect(result['pendingApproval']).toBe(true);expect(state.request).toHaveLength(1);expect(state.dispatch).not.toHaveBeenCalled();
  });
});
