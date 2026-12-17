import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { canDeployWarmFlow, warmFlowSelection } from '@/lib/warm-flow';

const PAGE_SIZE = 50;

export function WarmFlowDeploy() {
  const { role, user } = useAuth();
  const allowed = canDeployWarmFlow(role);
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [member, setMember] = useState('');
  const contacts = useQuery({
    queryKey: ['warm-flow-deploy', user?.id, search, page], enabled: allowed,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase.from('new_companies').select('company_number,company_name,phone,email,lead_id', { count: 'exact' })
        .is('converted_inbound_at', null).not('lead_id', 'is', null);
      if (search.trim()) query = query.ilike('company_name', `%${search.trim().replace(/[%_]/g, '')}%`);
      const response = await query.order('company_name').order('company_number').range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (response.error) throw response.error;
      const ids = [...new Set(response.data.flatMap(row => row.lead_id ? [row.lead_id] : []))];
      const leads = ids.length ? await supabase.from('leads').select('id,full_name,assigned_to,follow_up_at').in('id', ids) : { data: [], error: null };
      if (leads.error) throw leads.error;
      return { rows: response.data, leads: leads.data ?? [], total: response.count ?? 0 };
    },
  });
  const members = useQuery({ queryKey: ['approved-members'], enabled: allowed, queryFn: async () => {
    const result = await supabase.from('profiles').select('id,full_name,email').eq('status', 'approved').order('full_name');
    if (result.error) throw result.error;
    return result.data;
  } });
  const deploy = useMutation({ mutationFn: async () => {
    const ids = warmFlowSelection(role, selected);
    if (!member || !ids.length) throw new Error('Select contacts and choose a caller.');
    const response = await supabase.rpc('assign_leads', { p_ids: ids, p_member: member, p_override: false });
    if (response.error) throw response.error;
    const result = response.data as { moved: number; locked: string[] };
    if (result.locked.length && window.confirm(`${result.locked.length} prospects have booked follow-ups. Move them to the selected caller while keeping their dates and history?`)) {
      const override = await supabase.rpc('assign_leads', { p_ids: result.locked, p_member: member, p_override: true });
      if (override.error) throw override.error;
      const extra = override.data as { moved: number; locked: string[] };
      return { moved: result.moved + extra.moved, locked: extra.locked };
    }
    return result;
  }, onSuccess: result => {
    if (result.locked.length) toast.warning(`${result.moved} deployed · ${result.locked.length} kept with their caller`);
    else toast.success(`${result.moved} prospects deployed`);
    setSelected([]);
  }, onError: error => toast.error(error.message), onSettled: () => {
    for (const key of ['warm-flow-deploy', 'leads', 'ch-assignments', 'member-performance', 'member-reminders', 'lead-timeline']) void cache.invalidateQueries({ queryKey: [key] });
  } });
  if (!allowed) return null;
  const rows = contacts.data?.rows ?? [];
  const visibleIds = [...new Set(rows.flatMap(row => row.lead_id && contacts.data?.leads.some(lead => lead.id === row.lead_id) ? [row.lead_id] : []))];
  const busy = deploy.isPending || contacts.isFetching;
  return <section aria-label="Warm Flow deployment" className="space-y-4">
    <p className="text-sm text-muted-foreground">Select Warm Flow prospects and deploy them to a caller. Existing history and follow-up dates stay with each prospect. No messages are sent.</p>
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label="Search Warm Flow companies" placeholder="Search companies…" className="min-w-44 flex-1" value={search} onChange={event => { setSearch(event.target.value); setPage(0); setSelected([]); }} />
      <span className="text-sm">{selected.length} selected</span>
      <Select value={member} onValueChange={setMember}><SelectTrigger aria-label="Deploy to caller" className="w-56"><SelectValue placeholder="Choose caller…" /></SelectTrigger><SelectContent>{members.data?.map(person => <SelectItem key={person.id} value={person.id}>{person.full_name || person.email}</SelectItem>)}</SelectContent></Select>
      <Button disabled={busy || !member || !selected.length} onClick={() => deploy.mutate()}>{deploy.isPending ? 'Deploying…' : 'Deploy selected'}</Button>
      <Button variant="outline" disabled={busy || !selected.length} onClick={() => setSelected([])}>Clear selection</Button>
    </div>
    {contacts.error || members.error ? <div role="alert">{(contacts.error ?? members.error)?.message}</div> : null}
    <div className="overflow-x-auto border-y border-border"><Table><TableHeader><TableRow>
      <TableHead><Checkbox aria-label="Select Warm Flow page" disabled={busy || !visibleIds.length} checked={visibleIds.length > 0 && visibleIds.every(id => selected.includes(id)) ? true : visibleIds.some(id => selected.includes(id)) ? 'indeterminate' : false} onCheckedChange={checked => setSelected(previous => checked ? [...new Set([...previous, ...visibleIds])] : previous.filter(id => !visibleIds.includes(id)))} /></TableHead>
      {['Company', 'Contact', 'Phone', 'Email', 'Assigned caller', 'Follow-up'].map(label => <TableHead key={label}>{label}</TableHead>)}
    </TableRow></TableHeader><TableBody>{rows.map(row => {
      const lead = contacts.data?.leads.find(item => item.id === row.lead_id);
      return <TableRow key={row.company_number}><TableCell><Checkbox aria-label={`Select ${row.company_name ?? row.company_number}`} disabled={busy || !lead} checked={!!lead && selected.includes(lead.id)} onCheckedChange={checked => { if (lead) setSelected(previous => checked ? [...new Set([...previous, lead.id])] : previous.filter(id => id !== lead.id)); }} /></TableCell>
        <TableCell>{row.company_name}</TableCell><TableCell>{lead?.full_name ?? '—'}</TableCell><TableCell className="whitespace-nowrap">{row.phone ?? '—'}</TableCell><TableCell>{row.email ?? '—'}</TableCell>
        <TableCell>{lead ? lead.assigned_to ? members.data?.find(person => person.id === lead.assigned_to)?.full_name || 'Assigned' : 'Unassigned' : 'Unavailable'}</TableCell><TableCell>{lead?.follow_up_at ? new Date(lead.follow_up_at).toLocaleString('en-GB', { timeZone: 'Europe/London' }) : '—'}</TableCell>
      </TableRow>;
    })}{!rows.length ? <TableRow><TableCell colSpan={7}>{contacts.isPending ? 'Loading Warm Flow…' : 'No Warm Flow prospects match.'}</TableCell></TableRow> : null}</TableBody></Table></div>
    <div className="flex items-center justify-between gap-2 text-sm"><span>{contacts.data?.total ?? 0} Warm Flow company records · Page {page + 1}</span><div className="flex gap-2"><Button variant="outline" disabled={busy || page === 0} onClick={() => { setPage(value => value - 1); setSelected([]); }}>Previous page</Button><Button variant="outline" disabled={busy || (page + 1) * PAGE_SIZE >= (contacts.data?.total ?? 0)} onClick={() => { setPage(value => value + 1); setSelected([]); }}>Next page</Button></div></div>
  </section>;
}