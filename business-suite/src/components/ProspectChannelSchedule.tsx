import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { FollowUpProcessSelect } from './FollowUpProcessSelect';
import { ReminderLeadPanel } from './MemberReminders';
export function ProspectChannelSchedule({leadId,showProcess=true}:{leadId:string;showProcess?:boolean}){
 return <section className="space-y-4">{showProcess&&<FollowUpProcessSelect leadId={leadId}/>}<DirectorConfirmStrip leadId={leadId}/><ReminderLeadPanel key={leadId} leadId={leadId}/></section>;
}
function DirectorConfirmStrip({leadId}:{leadId:string}){
 const {data}=useQuery({queryKey:['director','lead',leadId],queryFn:async()=>{const r=await supabase.from('director_confirmations').select('state,note,reply_text,queued_at,sent_at,delivered_at,read_at,replied_at,converted_at').eq('lead_id',leadId).order('queued_at',{ascending:false}).limit(1);if(r.error)throw r.error;return r.data[0]??null;}});
 if(!data)return null;
 const steps:[string,string|null][]=[['Queued',data.queued_at],['Sent',data.sent_at],['Delivered',data.delivered_at],['Read',data.read_at],['Replied',data.replied_at],['Converted to inbound',data.converted_at]];
 return <div className="space-y-1 border-l-2 border-primary pl-3 text-sm"><h3 className="font-semibold">Director confirmation WhatsApp · {data.state.replaceAll('_',' ')}{data.note?` · ${data.note}`:''}</h3><p className="text-muted-foreground">{steps.flatMap(([l,t])=>t?[`${l} ${new Date(t).toLocaleString('en-GB')}`]:[]).join(' → ')}</p>{data.reply_text&&<p>“{data.reply_text}”</p>}</div>;
}
