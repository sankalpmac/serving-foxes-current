import {useEffect,useState} from 'react';
import {useServerFn} from '@tanstack/react-start';
import {useMutation,useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {Send} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Checkbox} from '@/components/ui/checkbox';
import {Textarea} from '@/components/ui/textarea';
import {startSmsFollowups} from '@/lib/sms-followups.functions';
import {SMS_DAYS,SMS_LIMIT,smsDueAt,smsMessages} from '@/lib/sms-followups';
import {toLocalInput} from '@/lib/followups';

export function SmsFollowupSetup({leadId,name,company,agent}:{leadId:string;name:string;company:string;agent:string}){
 const [start,setStart]=useState('');const [consent,setConsent]=useState(false);const [note,setNote]=useState('');const [messages,setMessages]=useState<string[]>([]);
 const call=useServerFn(startSmsFollowups);const cache=useQueryClient();
 useEffect(()=>{try{setMessages(smsMessages({name,company,agent}));}catch{setMessages([]);}},[name,company,agent]);
 useEffect(()=>{setStart(toLocalInput(new Date()));setConsent(false);setNote('');},[leadId]);
 const save=useMutation({mutationFn:()=>call({data:{leadId,start:new Date(start).toISOString(),name,company,agent,messages,consent:true,consentNote:note}}),onSuccess:()=>{toast.success('SMS follow-ups scheduled');void cache.invalidateQueries({queryKey:['prospect-contact-progress',leadId]});},onError:(e:Error)=>toast.error(e.message)});
 return <div className="space-y-3 border-t border-border pt-4"><h3 className="text-sm font-semibold">SMS follow-ups</h3>
 <div className="space-y-1"><Label htmlFor="sms-start">Start date and time</Label><Input id="sms-start" type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></div>
 <details><summary className="cursor-pointer text-sm font-medium">5 messages · preview and edit</summary><ol className="mt-3 max-h-96 space-y-4 overflow-y-auto">{messages.map((body,i)=>{let at='Choose a start date';try{if(start)at=new Date(smsDueAt(new Date(start).toISOString(),i)).toLocaleString('en-GB',{timeZone:'Europe/London'});}catch{}return <li key={i} className="space-y-1"><Label htmlFor={`sms-step-${i}`}>SMS {i+1} · Day {SMS_DAYS[i]} · {at} London</Label><Textarea id={`sms-step-${i}`} value={body} maxLength={1600} rows={4} onChange={e=>setMessages(list=>list.map((text,n)=>n===i?e.target.value:text))}/></li>;})}</ol></details>
 <Label className="flex items-start gap-2"><Checkbox checked={consent} onCheckedChange={v=>setConsent(v===true)}/>Customer agreed to receive these SMS follow-ups</Label>
 <Textarea aria-label="SMS consent notes" placeholder="Record when and how the customer agreed" value={note} onChange={e=>setNote(e.target.value)} maxLength={1000} rows={2}/>
 <Button disabled={!consent||note.trim().length<10||!start||messages.length!==SMS_LIMIT||save.isPending||save.isSuccess} onClick={()=>save.mutate()}><Send className="size-4"/>{save.isPending?'Scheduling…':save.isSuccess?'Scheduled':'Schedule SMS'}</Button>
 </div>;
}