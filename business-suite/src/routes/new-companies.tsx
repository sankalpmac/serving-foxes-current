import { createFileRoute, Link } from '@tanstack/react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useEffect, useState } from 'react';
import { Building2, ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Settings2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { useWarmFlowAccess } from '@/hooks/useWarmFlowAccess';
import { canViewWarmFlowTotals } from '@/lib/roles';
import { CH_LIST, CH_PAGE_SIZE, directorContact } from '@/lib/companies-house';
import { saveCompaniesHouseSettings } from '@/lib/companies-house.functions';
import { CompanyContactActions } from '@/components/CompanyContactActions';
import { CompanyTemplates } from '@/components/CompanyTemplates';
import { AddWarmFlowLead } from '@/components/AddWarmFlowLead';
type FeedSettings=Database['public']['Tables']['ch_feed_settings']['Row'];
const defaultSettings:FeedSettings={id:1,enabled:true,daily_enrichment_cap:200,sic_code_prefixes:[],postcode_prefixes:[],recheck_after_days:30};
type Summary={total:number;qualified:number;added_today:number;usage_today:number;last_stream_update:string|null};
function displayPhone(phone: string | null) {
  const raw = phone?.trim() ?? '';
  const digits = raw.replace(/\D/g, '');
  const national = digits.startsWith('0044') ? digits.slice(4) : digits.startsWith('44') ? digits.slice(2) : digits.startsWith('0') ? digits.slice(1) : digits;
  if (national.length !== 10) return raw || '—';
  return national.startsWith('7') ? `+44 ${national.slice(0,4)} ${national.slice(4)}` : national.startsWith('20') ? `+44 ${national.slice(0,2)} ${national.slice(2,6)} ${national.slice(6)}` : `+44 ${national.slice(0,4)} ${national.slice(4)}`;
}
export const Route=createFileRoute('/new-companies')({
  head:()=>({meta:[{title:'Warm Flow — Serving Foxes Ops'},{name:'description',content:'Companies House incorporations, directors, verified websites and new prospects.'},{property:'og:title',content:'Warm Flow — Serving Foxes Ops'},{property:'og:description',content:'Review newly incorporated companies and their prospect enrichment.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
  component:NewCompaniesPage,
});
function NewCompaniesPage(){
  const {user,role,isAdmin,isManager,isApproved}=useAuth();
  const access=useWarmFlowAccess();
  const showTotals=canViewWarmFlowTotals(role);
  const [search,setSearch]=useState('');const [debounced,setDebounced]=useState('');
  const [page,setPage]=useState(0);const [settingsOpen,setSettingsOpen]=useState(false);
  const [selected,setSelected]=useState<string[]>([]);
  const [assignee,setAssignee]=useState('');
  const cache=useQueryClient();
  useEffect(()=>{const t=setTimeout(()=>{setDebounced(search);setPage(0);setSelected([]);},250);return()=>clearTimeout(t);},[search]);
  const permitted=isApproved&&access.data===true;
  const settings=useQuery({queryKey:['ch-settings',user?.id],enabled:permitted&&showTotals,queryFn:async()=>{const r=await supabase.from('ch_feed_settings').select('*').eq('id',1).maybeSingle();if(r.error)throw r.error;return r.data??defaultSettings;},refetchInterval:30000});
  const summary=useQuery({queryKey:['ch-summary',user?.id],enabled:permitted&&showTotals,queryFn:async()=>{const r=await supabase.rpc('ch_feed_summary');if(r.error)throw r.error;return r.data as unknown as Summary;},refetchInterval:30000});
  const contacts=useQuery({queryKey:['ch-contact-count',user?.id],enabled:permitted&&showTotals,queryFn:async()=>{const r=await supabase.from('new_companies').select('company_number',{count:'exact',head:true}).is('converted_inbound_at',null) /* visibleInOutboundWarmFlow */.not('phone','is',null).neq('phone','');if(r.error)throw r.error;return r.count??0;},refetchInterval:30000});
  const rows=useQuery({queryKey:['ch-companies',user?.id,debounced,page],enabled:permitted,placeholderData:keepPreviousData,refetchInterval:30000,queryFn:async()=>{
    let q=supabase.from('new_companies').select('company_number,company_name,director_names,contact_director_name,phone,email,lead_id',{count:'exact'}).is('converted_inbound_at',null) /* visibleInOutboundWarmFlow */.not('phone','is',null).neq('phone','');
    if(debounced.trim())q=q.ilike('company_name','%'+debounced.replace(/[%_]/g,'')+'%');
    const r=await q.order('pushed_to_leads_at',{ascending:false,nullsFirst:false}).order('first_seen_at',{ascending:false}).order('company_number').range(page*CH_PAGE_SIZE,(page+1)*CH_PAGE_SIZE-1);if(r.error)throw r.error;return {rows:r.data,total:r.count??0};
  }});
  const members=useQuery({queryKey:['approved-members'],enabled:permitted,queryFn:async()=>{const r=await supabase.from('profiles').select('id,full_name,email').eq('status','approved').order('full_name');if(r.error)throw r.error;return r.data;}});
  const pageLeadIds=[...new Set((rows.data?.rows??[]).flatMap(r=>r.lead_id?[r.lead_id]:[]))];
  const assignments=useQuery({queryKey:['ch-assignments',user?.id,pageLeadIds],enabled:permitted&&pageLeadIds.length>0,queryFn:async()=>{const r=await supabase.from('leads').select('id,assigned_to').in('id',pageLeadIds);if(r.error)throw r.error;return r.data;},refetchInterval:30000});
  const availableIds=pageLeadIds.filter(id=>assignments.data?.some(l=>l.id===id));
  const assign=useMutation({mutationFn:async({ids,member}:{ids:string[];member:string})=>{
    if(!isManager||!permitted)throw new Error('Assignment is unavailable.');
    const uniqueIds=[...new Set(ids)];
    if(!uniqueIds.length)throw new Error('Select at least one contact added to leads.');
    const r=await supabase.rpc('assign_leads',{p_ids:uniqueIds,p_member:member,p_override:false});if(r.error)throw r.error;
    const result=r.data as {moved?:number;locked?:string[]}|null;
    let moved=result?.moved??0;let locked=result?.locked??[];
    if(locked.length&&isAdmin&&window.confirm(`${locked.length} lead(s) have a follow-up waiting and stayed with their member.\n\nMove them anyway?`)){
      const override=await supabase.rpc('assign_leads',{p_ids:locked,p_member:member,p_override:true});if(override.error)throw override.error;
      const extra=override.data as {moved?:number;locked?:string[]}|null;moved+=extra?.moved??0;locked=extra?.locked??[];
    }
    return {moved,kept:locked.length};
  },onSuccess:({moved,kept})=>{if(kept)toast.warning(`${moved} leads assigned · ${kept} kept with their member (follow-up waiting)`);else toast.success(moved?`${moved} leads assigned`:'Already assigned to this person');setSelected([]);setAssignee('');},onError:e=>toast.error(e.message),onSettled:()=>{for(const key of ['ch-assignments','leads','lead-timeline','member-performance'])void cache.invalidateQueries({queryKey:[key]});}});
  const source=useQuery({queryKey:['ch-list'],enabled:permitted,queryFn:async()=>{const r=await supabase.from('csv_sources').select('id').eq('label',CH_LIST).is('deleting_at',null).limit(1);if(r.error)throw r.error;return r.data[0]?.id??null;},refetchInterval:30000});
  const refresh=()=>{void cache.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith('ch-')});};
  const total=rows.data?.total??0;const stats=summary.data;const error=rows.error??contacts.error??summary.error??settings.error??members.error??assignments.error;
  if(!permitted)return <AppShell title="Warm Flow"><div role="status">{access.error?"Warm Flow access could not be checked.":"Checking access…"}</div></AppShell>;
  return <AppShell title="Warm Flow" actions={<div className="flex flex-wrap items-center gap-2">{isAdmin&&permitted?<AddWarmFlowLead/>:null}{source.data?<Button asChild variant="outline" size="sm"><Link to="/marketing" search={{csv:source.data}}>Prospects<ExternalLink/></Link></Button>:null}<Button variant="outline" size="icon" title="Refresh feed" aria-label="Refresh feed" onClick={refresh}><RefreshCw className={rows.isFetching?'animate-spin':''}/></Button>{isAdmin?<Button variant="outline" size="icon" title="Feed settings" aria-label="Feed settings" onClick={()=>setSettingsOpen(true)}><Settings2/></Button>:null}</div>}>
    <div className="space-y-5">
      {isAdmin?<CompanyTemplates/>:null}
      {showTotals?<div className="grid grid-cols-2 gap-x-6 gap-y-3 border-b border-border pb-5">
        {[['Contacts found',contacts.data],['Companies checked',stats?.total]].map(([label,value])=><div key={String(label)}><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{typeof value==='number'?value.toLocaleString():'—'}</div></div>)}
      </div>:null}
      {showTotals?<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span className="flex items-center gap-2"><span className={`size-2 rounded-full ${settings.data?.enabled?'bg-primary':'bg-muted-foreground'}`}/>{settings.data?.enabled?'Feed enabled':'Feed paused'}</span><span>Last stream update: {stats?.last_stream_update?new Date(stats.last_stream_update).toLocaleString():'Not received yet'}</span></div>:null}
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search company name" placeholder="Search company name…" value={search} onChange={e=>setSearch(e.target.value)} className="min-w-44 flex-1"/>
      </div>
      {selected.length?<div className="flex flex-wrap items-center gap-2"><span className="text-sm tabular-nums">{selected.length} selected</span><Select value={assignee} onValueChange={setAssignee}><SelectTrigger className="w-60" aria-label="Assign selected contacts to"><SelectValue placeholder="Choose team member"/></SelectTrigger><SelectContent>{members.data?.map(m=><SelectItem key={m.id} value={m.id}>{m.full_name||m.email}</SelectItem>)}</SelectContent></Select><Button size="sm" disabled={!assignee||assign.isPending} onClick={()=>assign.mutate({ids:selected,member:assignee})}><UserPlus/>{assign.isPending?'Assigning…':'Assign selected'}</Button><Button variant="ghost" size="icon" aria-label="Clear selection" disabled={assign.isPending} onClick={()=>setSelected([])}><X/></Button></div>:null}
      {error?<div role="alert" className="border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error.message}</div>:null}
      <div className="overflow-x-auto border-y border-border"><Table><TableHeader><TableRow><TableHead className="w-10"><Checkbox aria-label="Select this page" disabled={!isManager||!availableIds.length||assign.isPending||rows.isPlaceholderData} checked={availableIds.length>0&&availableIds.every(id=>selected.includes(id))?true:availableIds.some(id=>selected.includes(id))?'indeterminate':false} onCheckedChange={checked=>setSelected(checked?availableIds:[])}/></TableHead>{['Director','New company','Phone','Email','Assigned to'].map(h=><TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader><TableBody>
        {rows.data?.rows.map(r=><TableRow key={r.company_number}>
          <TableCell><Checkbox aria-label={`Select ${r.company_name??r.company_number}`} disabled={!isManager||!r.lead_id||!availableIds.includes(r.lead_id)||assign.isPending||rows.isPlaceholderData} checked={!!r.lead_id&&selected.includes(r.lead_id)} onCheckedChange={checked=>{const id=r.lead_id;if(!id)return;setSelected(prev=>checked?[...new Set([...prev,id])]:prev.filter(v=>v!==id));}}/></TableCell>
          <TableCell className="min-w-40 max-w-64 whitespace-normal">{directorContact(r.contact_director_name?.trim()||r.director_names?.[0]||'')||'—'}</TableCell>
          <TableCell className="min-w-48 max-w-64 whitespace-normal font-medium">{r.company_name??'—'}{r.lead_id?<div className="mt-2"><CompanyContactActions leadId={r.lead_id}/></div>:null}</TableCell>
          <TableCell className="whitespace-nowrap">{displayPhone(r.phone)}</TableCell><TableCell className="break-all">{r.email?.trim()||'—'}</TableCell>
          <TableCell>{r.lead_id&&availableIds.includes(r.lead_id)?<Select value={assignments.data?.find(l=>l.id===r.lead_id)?.assigned_to??''} onValueChange={member=>{if(r.lead_id)assign.mutate({ids:[r.lead_id],member});}} disabled={!isManager||assign.isPending||rows.isPlaceholderData}><SelectTrigger className="w-48" aria-label={`Assign ${r.company_name??r.company_number}`}><SelectValue placeholder="Unassigned"/></SelectTrigger><SelectContent>{members.data?.map(m=><SelectItem key={m.id} value={m.id}>{m.full_name||m.email}</SelectItem>)}</SelectContent></Select>:<span className="text-xs text-muted-foreground">{r.lead_id&&assignments.isPending?'Loading…':'Not added to leads'}</span>}</TableCell>
        </TableRow>)}
      </TableBody></Table></div>
      {!rows.data?.rows.length?<div className="flex min-h-40 flex-col items-center justify-center border-b border-border text-sm text-muted-foreground"><Building2 className="mb-3 size-7"/>{rows.isPending?'Loading companies…':'No contacts found yet'}</div>:null}
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground"><span>{total?`${page*CH_PAGE_SIZE+1}–${Math.min((page+1)*CH_PAGE_SIZE,total)} of ${total.toLocaleString()}`:'0 companies'}</span><div className="flex items-center gap-2"><Button variant="outline" size="icon" aria-label="Previous page" disabled={page===0||rows.isFetching||assign.isPending} onClick={()=>{setPage(p=>p-1);setSelected([]);}}><ChevronLeft/></Button><span>Page {page+1}</span><Button variant="outline" size="icon" aria-label="Next page" disabled={(page+1)*CH_PAGE_SIZE>=total||rows.isFetching||assign.isPending} onClick={()=>{setPage(p=>p+1);setSelected([]);}}><ChevronRight/></Button></div></div>
    </div>
    {isAdmin&&settings.data?<FeedSettingsPanel open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings.data}/>:null}
  </AppShell>;
}
function FeedSettingsPanel({open,onOpenChange,settings}:{open:boolean;onOpenChange:(v:boolean)=>void;settings:FeedSettings}){
  const [draft,setDraft]=useState(settings);const [sic,setSic]=useState(settings.sic_code_prefixes.join(', '));const [post,setPost]=useState(settings.postcode_prefixes.join(', '));
  useEffect(()=>{if(open){setDraft(settings);setSic(settings.sic_code_prefixes.join(', '));setPost(settings.postcode_prefixes.join(', '));}},[open,settings]);
  const save=useServerFn(saveCompaniesHouseSettings);const cache=useQueryClient();
  const mutation=useMutation({mutationFn:()=>save({data:{...draft,sic_code_prefixes:sic.split(',').map(s=>s.trim()).filter(Boolean),postcode_prefixes:post.split(',').map(s=>s.trim().toUpperCase()).filter(Boolean)}}),onSuccess:()=>{void cache.invalidateQueries({queryKey:['ch-settings']});toast.success('Feed settings saved');onOpenChange(false);},onError:e=>toast.error(e.message)});
  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto"><SheetHeader><SheetTitle>Companies House settings</SheetTitle></SheetHeader><form className="mt-6 space-y-5" onSubmit={e=>{e.preventDefault();mutation.mutate();}}>
    <div className="flex items-center justify-between"><Label htmlFor="ch-enabled">Feed enabled</Label><Switch id="ch-enabled" checked={draft.enabled} onCheckedChange={enabled=>setDraft({...draft,enabled})}/></div>
    <div className="space-y-2"><Label htmlFor="ch-cap">Daily enrichment cap</Label><Input id="ch-cap" type="number" required min={0} max={100000} value={draft.daily_enrichment_cap} onChange={e=>setDraft({...draft,daily_enrichment_cap:Number(e.target.value)})}/></div>
    <div className="space-y-2"><Label htmlFor="ch-sic">SIC prefixes</Label><Input id="ch-sic" placeholder="All industries" value={sic} onChange={e=>setSic(e.target.value)}/></div>
    <div className="space-y-2"><Label htmlFor="ch-post">Postcode prefixes</Label><Input id="ch-post" placeholder="All areas" value={post} onChange={e=>setPost(e.target.value)}/></div>
    <div className="space-y-2"><Label htmlFor="ch-recheck">Recheck after days</Label><Input id="ch-recheck" type="number" required min={1} max={3650} value={draft.recheck_after_days} onChange={e=>setDraft({...draft,recheck_after_days:Number(e.target.value)})}/></div>
    <Button type="submit" disabled={mutation.isPending}>{mutation.isPending?'Saving…':'Save settings'}</Button>
  </form></SheetContent></Sheet>;
}