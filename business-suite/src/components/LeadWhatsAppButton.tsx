import { selectedWhatsAppConfig, requiresFundingAmount } from '@/lib/whatsapp-service-templates';
import { approvalWhatsAppMessage } from '@/lib/prospect-channel-results';
import { useWhatsAppConfig } from '@/hooks/useWhatsAppConfig';
import { useLeadContactDetails } from '@/hooks/useLeadContactDetails';
import { useWorkbookSequence, validBankCompanyNumber } from '@/lib/whatsapp-outreach';
import { useState } from 'react';
import { CompanyBrochureAttachment } from '@/components/CompanyBrochureAttachment';
import { Checkbox } from '@/components/ui/checkbox';
import { startWhatsAppSequence } from '@/lib/whatsapp-sequence.functions';
import { useInfiniteQuery,useQuery,useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { MessageCircle,Loader2,Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { savedWhatsAppPhones } from '@/lib/lead-contacts';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { canSendLeadEmail } from '@/lib/lead-email';
import { withinWhatsAppWindow, canReplyToWhatsApp, type WhatsAppSendFields } from '@/lib/whatsapp';
import { WhatsAppTemplateFields } from '@/components/WhatsAppTemplateFields';
import { sendLeadWhatsApp } from '@/lib/whatsapp.functions';
import { WhatsAppDeliveryError } from '@/components/WhatsAppDeliveryError';
import type { Database } from '@/integrations/supabase/types';
type ThreadRow=Pick<Database['public']['Tables']['whatsapp_messages']['Row'],'id'|'direction'|'body'|'state'|'error'|'occurred_at'>;
const stateLabel=(s:string)=>s==='accepted'?'Sent':s.charAt(0).toUpperCase()+s.slice(1);
export function LeadWhatsAppButton({lead:originalLead,approvalFollowUp=false,buttonLabel}:{lead:{id:string;full_name:string;phone:string|null;assigned_to:string|null;additional_contacts?:unknown};approvalFollowUp?:boolean;buttonLabel?:string}){
  const lead=useLeadContactDetails(originalLead);
  const {user,role,isApproved,isAdmin,profile}=useAuth();const send=useServerFn(sendLeadWhatsApp);const cache=useQueryClient();const [busy,setBusy]=useState(false);const [open,setOpen]=useState(false);const [fields,setFields]=useState<WhatsAppSendFields>({});const [reply,setReply]=useState('');const [sequence,setSequence]=useState(false);const [attachBrochure,setAttachBrochure]=useState(false);const startSequence=useServerFn(startWhatsAppSequence);
  const approvalReply=()=>approvalWhatsAppMessage(lead.full_name,profile?.full_name??'');
  const allowed=isApproved&&canSendLeadEmail(role,lead.assigned_to===user?.id);
  const [selectedNumber,setSelectedNumber]=useState<string|null>(null);
  const contacts=useQuery({queryKey:['lead-contacts',lead.id],enabled:allowed&&open,queryFn:async()=>{const result=await supabase.from('leads').select('full_name,phone,email,extra_emails,additional_contacts').eq('id',lead.id).single();if(result.error)throw result.error;return result.data;}});
  const numbers=savedWhatsAppPhones(contacts.data?.phone??lead.phone,contacts.data?.additional_contacts??lead.additional_contacts);
  const recipientPhone=numbers.find(number=>number===selectedNumber)??numbers[0]??'';
  const primaryNumber=savedWhatsAppPhones(contacts.data?.phone??lead.phone,[])[0]??'';
  const primaryRecipient=recipientPhone===primaryNumber;
  const settings=useWhatsAppConfig(lead.id,allowed&&open&&!approvalFollowUp);const config=selectedWhatsAppConfig(settings.data,fields);const companyLead=config?.companyLead===true;
  const thread=useInfiniteQuery<ThreadRow[],Error,InfiniteData<ThreadRow[]>,readonly unknown[],number>({queryKey:['whatsapp-lead-thread',lead.id,'history',recipientPhone],enabled:allowed&&open&&Boolean(recipientPhone),refetchInterval:open?5000:false,initialPageParam:0,getNextPageParam:(last,pages)=>last.length===100?pages.length:undefined,queryFn:async({pageParam})=>{const r=await supabase.from('whatsapp_messages').select('id,direction,body,state,error,occurred_at').eq('lead_id',lead.id).eq('phone',recipientPhone).order('occurred_at',{ascending:false}).order('id',{ascending:false}).range(pageParam*100,pageParam*100+99);if(r.error)throw r.error;return r.data;}});
  if(!allowed)return null;
  const history=[...new Map((thread.data?.pages.flat()??[]).map(m=>[m.id,m])).values()];const msgs=[...history].reverse();const lastInbound=history.find(m=>m.direction==='inbound');const windowOpen=withinWhatsAppWindow(lastInbound?.occurred_at??null);const canReply=canReplyToWhatsApp(isApproved,isAdmin,lead.assigned_to===user?.id,lastInbound?.occurred_at??null);const sendingReply=canReply&&!!reply.trim();
  const doSend=async(data:{reply?:string}&WhatsAppSendFields)=>{setBusy(true);try{if(primaryRecipient&&useWorkbookSequence(companyLead,sequence)&&!data.reply&&!data.templateName){await startSequence({data:{leadId:lead.id,clientName:fields.clientName??lead.full_name,amount:fields.amount??'',consent:true,attachBrochure:attachBrochure&&windowOpen}});}else{await send({data:{leadId:lead.id,...data,recipientPhone,attachBrochure:attachBrochure&&windowOpen}});}setReply('');setFields({});setAttachBrochure(false);toast.success('WhatsApp sent');void cache.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith('whatsapp-')});}catch(e){toast.error(e instanceof Error?e.message:'Could not send WhatsApp');}finally{setBusy(false);}};
  return <><Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={!numbers.length} title={`WhatsApp ${lead.full_name}`} aria-label={`Open WhatsApp for ${lead.full_name}`} onClick={e=>{e.stopPropagation();setAttachBrochure(false);setSelectedNumber(null);setSequence(false);setReply(approvalFollowUp?approvalReply():'');setOpen(true);}}><MessageCircle className="size-3.5"/>{buttonLabel??'WhatsApp'}</Button>
  <Dialog open={open} onOpenChange={v=>!busy&&setOpen(v)}><DialogContent className="flex max-h-[90vh] flex-col overflow-y-auto sm:max-w-lg" onClick={e=>e.stopPropagation()}><DialogHeader><DialogTitle>WhatsApp · {lead.full_name}</DialogTitle></DialogHeader><div className="space-y-1.5"><Label htmlFor={`wa-number-${lead.id}`}>WhatsApp number</Label><Select value={recipientPhone} disabled={busy||contacts.isPending} onValueChange={number=>{setSelectedNumber(number);setReply(approvalFollowUp?approvalReply():'');setAttachBrochure(false);setSequence(false);}}><SelectTrigger id={`wa-number-${lead.id}`} aria-label="WhatsApp number"><SelectValue/></SelectTrigger><SelectContent>{numbers.map(number=><SelectItem key={number} value={number}>+{number}{number===primaryNumber?' · Main number':' · Additional number'}</SelectItem>)}</SelectContent></Select>{contacts.error?<p role="alert" className="text-sm text-destructive">{contacts.error.message}</p>:null}</div>
  <div className="min-h-24 flex-1 space-y-2 overflow-y-auto border-y border-border py-3">{thread.error?<p role="alert" className="text-sm text-destructive">{thread.error.message}</p>:null}{thread.hasNextPage?<Button size="sm" variant="outline" className="w-full" disabled={thread.isFetchingNextPage} onClick={()=>void thread.fetchNextPage()}>{thread.isFetchingNextPage?'Loading…':'Earlier messages'}</Button>:null}{!thread.isLoading&&!msgs.length?<p className="text-sm text-muted-foreground">No messages yet.</p>:null}{msgs.map(m=><div key={m.id} className={`border-l-2 px-3 py-2 ${m.direction==='inbound'?'border-success bg-success/5':'ml-6 border-primary bg-primary/5'}`}><p className="whitespace-pre-wrap break-words text-sm">{m.body}</p><p className="mt-1 text-xs text-muted-foreground">{m.direction==='inbound'?'Customer':stateLabel(m.state)} · {new Date(m.occurred_at).toLocaleString()}</p><WhatsAppDeliveryError error={m.error}/></div>)}</div>
  {settings.error?<p role="alert" className="text-sm text-destructive">{settings.error.message}</p>:null}<div className="space-y-3 border-t border-border pt-3">{approvalFollowUp&&!canReply?<p className="text-sm text-muted-foreground">An approval update can be sent by WhatsApp only within 24 hours of the customer's last message. Use the approval email or call instead.</p>:!canReply?<WhatsAppTemplateFields enabled={open} leadId={lead.id} id={`wa-${lead.id}`} value={fields} onChange={setFields} disabled={busy} client={lead.full_name} agent={profile?.full_name??''}/>:null}
  {canReply?<div className="space-y-2"><Label htmlFor={`wa-reply-${lead.id}`}>Reply</Label><Textarea id={`wa-reply-${lead.id}`} value={reply} maxLength={4096} disabled={busy} placeholder="Type your next message…" onChange={e=>setReply(e.target.value)}/></div>:null}
  {isAdmin&&!approvalFollowUp&&primaryRecipient&&!companyLead&&!fields.templateName?<div className="flex items-start gap-2"><Checkbox id={`wa-sequence-${lead.id}`} checked={sequence} disabled={busy||canReply} onCheckedChange={v=>setSequence(v===true)}/><Label htmlFor={`wa-sequence-${lead.id}`}>Workbook follow-ups · customer has opted in to WhatsApp updates</Label></div>:null}
  <CompanyBrochureAttachment id={`wa-brochure-${lead.id}`} checked={attachBrochure} onChange={setAttachBrochure} disabled={busy||thread.isLoading} unavailable={!windowOpen}/><Button className="w-full" disabled={busy||contacts.isPending||Boolean(contacts.error)||!recipientPhone||thread.isLoading||(approvalFollowUp&&!canReply)||(canReply?!sendingReply:(!isAdmin&&!fields.templateName||settings.isLoading||!config?.template||config.template.status!=='APPROVED'||(companyLead&&!fields.templateName&&!validBankCompanyNumber(config.companyNumber))||(requiresFundingAmount(config.parameters)&&!fields.amount?.trim())))} onClick={()=>void doSend(canReply&&reply.trim()?{reply:reply.trim()}:{...fields,agentName:profile?.full_name??''})}>{busy?<Loader2 className="size-4 animate-spin"/>:<Send/>}{busy?'Sending…':approvalFollowUp?'Send approval update':'Send message'}</Button></div>
  </DialogContent></Dialog></>;
}
