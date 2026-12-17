import { useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { Pencil,Plus,Trash2,Mail,MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { canEditLeadContacts,contactRows,primaryMessagingContacts,type AdditionalContact } from '@/lib/lead-contacts';
export function LeadContactsButton({lead}:{lead:{id:string;full_name:string;assigned_to:string|null}}){
 const {isApproved,isManager,user}=useAuth();const cache=useQueryClient();const [open,setOpen]=useState(false);const [busy,setBusy]=useState(false);
 const allowed=canEditLeadContacts(isApproved,isManager,user?.id,lead.assigned_to);
 const saved=useQuery({queryKey:['lead-contacts',lead.id],enabled:open&&allowed,queryFn:async()=>{const r=await supabase.from('leads').select('full_name,phone,email,extra_emails,additional_contacts').eq('id',lead.id).single();if(r.error)throw r.error;return r.data;}});
 const [draft,setDraft]=useState<{name:string;phone:string;email:string;contacts:AdditionalContact[]}|null>(null);
 if(!allowed)return null;
 const data=draft??(saved.data?{name:saved.data.full_name,phone:saved.data.phone??'',email:saved.data.email??'',contacts:contactRows(saved.data.additional_contacts)}:null);
 const edit=(changes:Partial<NonNullable<typeof data>>)=>{if(data)setDraft({...data,...changes});};
 return <><Button variant="ghost" size="icon" className="size-8" title="Edit contact details" aria-label={`Edit contacts for ${lead.full_name}`} onClick={()=>{setDraft(null);setOpen(true);}}><Pencil className="size-4"/></Button>
 <Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v);}}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Edit contact details</DialogTitle></DialogHeader>
 {saved.error?<p role="alert" className="text-destructive">{saved.error.message}</p>:null}
 {data?<><div className="grid gap-3 sm:grid-cols-2">{(['name','phone','email'] as const).map(key=><div key={key} className={key==='name'?'sm:col-span-2':''}><Label htmlFor={`contact-${lead.id}-${key}`}>{key==='name'?'Primary name':key==='phone'?'Primary phone':'Primary email'}</Label><Input id={`contact-${lead.id}-${key}`} value={data[key]} disabled={busy} onChange={e=>edit({[key]:e.target.value})}/></div>)}</div>
 <div className="space-y-3 border-t border-border pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><Label>Additional contacts</Label><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={busy||data.contacts.length>=50} onClick={()=>edit({contacts:[...data.contacts,{name:'',phone:'',email:''}]})}><Plus/>Add contact</Button><Button variant="outline" size="sm" disabled={busy||data.contacts.length>=50} onClick={()=>{const index=data.contacts.length;edit({contacts:[...data.contacts,{name:data.name,phone:'',email:''}]});requestAnimationFrame(()=>document.getElementById(`extra-${lead.id}-${index}-phone`)?.focus());}}><MessageCircle/>Add WhatsApp number</Button><Button variant="outline" size="sm" disabled={busy||data.contacts.length>=50} onClick={()=>{const index=data.contacts.length;edit({contacts:[...data.contacts,{name:data.name,phone:'',email:''}]});requestAnimationFrame(()=>document.getElementById(`extra-${lead.id}-${index}-email`)?.focus());}}><Mail/>Add email</Button></div></div>
 {saved.data?.extra_emails?.length?<p className="text-sm text-muted-foreground">Other saved emails: {saved.data.extra_emails.join(', ')}</p>:null}
 {data.contacts.map((contact,i)=><div key={i} className="grid gap-2 border-b border-border pb-3 sm:grid-cols-[1fr_1fr_auto]">{(['name','phone','email'] as const).map(key=><div key={key} className={key==='email'?'sm:col-span-2':''}><Label htmlFor={`extra-${lead.id}-${i}-${key}`}>{key==='name'?'Name':key==='phone'?'Phone / WhatsApp number':'Email'}</Label><Input id={`extra-${lead.id}-${i}-${key}`} type={key==='email'?'email':key==='phone'?'tel':'text'} value={contact[key]} disabled={busy} onChange={e=>edit({contacts:data.contacts.map((c,n)=>n===i?{...c,[key]:e.target.value}:c)})}/></div>)}<Button variant="ghost" size="icon" aria-label={`Remove contact ${i+1}`} title="Remove contact" disabled={busy} onClick={()=>edit({contacts:data.contacts.filter((_,n)=>n!==i)})}><Trash2/></Button></div>)}</div>
 <Button disabled={busy||!data.name.trim()} onClick={async()=>{setBusy(true);try{const primary=primaryMessagingContacts(data.phone,data.email,data.contacts);const r=await supabase.rpc('save_lead_contacts',{p_lead:lead.id,p_name:data.name,p_phone:primary.phone,p_email:primary.email,p_contacts:data.contacts});if(r.error)throw r.error;cache.setQueryData(['lead-contacts',lead.id],{full_name:data.name.trim(),phone:primary.phone||null,email:primary.email||null,extra_emails:saved.data?.extra_emails??[],additional_contacts:data.contacts});await cache.invalidateQueries();setOpen(false);toast.success('Contact details saved');}catch(e){toast.error(e instanceof Error?e.message:(e as {message?:string})?.message??'Could not save contacts');}finally{setBusy(false);}}}>{busy?'Saving…':'Save changes'}</Button></>:null}
 </DialogContent></Dialog></>;
}