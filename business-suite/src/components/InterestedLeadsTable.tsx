import { useQuery } from '@tanstack/react-query';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { useInterestedLeadsAccess } from '@/hooks/useInterestedLeadsAccess';

const fmt = (v: string | null) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export function InterestedLeadsTable() {
  const access = useInterestedLeadsAccess();
  const list = useQuery({
    queryKey: ['interested-leads-list'],
    enabled: access.data === true,
    refetchInterval: 60000,
    queryFn: async () => {
      const r = await supabase.rpc('interested_leads_list');
      if (r.error) throw r.error;
      return r.data ?? [];
    },
  });
  const rows = list.data ?? [];
  const now = Date.now();
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">{rows.length} prospects</p>
      {list.error ? <p role="alert" className="mb-3 text-destructive">{list.error.message}</p> : null}
      <div className="overflow-x-auto border-y border-border">
        <Table>
          <TableHeader><TableRow>{['Prospect', 'Company', 'Phone', 'Email', 'Member', 'Last call', 'Follow-up', 'Note'].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {rows.map(r => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.full_name}</TableCell>
                <TableCell>{r.company ?? '—'}</TableCell>
                <TableCell className="whitespace-nowrap">{r.phone ?? '—'}</TableCell>
                <TableCell>{r.email ?? '—'}</TableCell>
                <TableCell>{r.assigned_name ?? 'Unassigned'}</TableCell>
                <TableCell className="whitespace-nowrap">{fmt(r.last_called_at)}</TableCell>
                <TableCell className={`whitespace-nowrap ${r.follow_up_at && new Date(r.follow_up_at).getTime() < now ? 'text-destructive' : ''}`}>{fmt(r.follow_up_at)}</TableCell>
                <TableCell className="max-w-72"><p className="line-clamp-2">{r.follow_up_note ?? ''}</p></TableCell>
              </TableRow>
            ))}
            {!list.isLoading && !rows.length ? <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">No Interested prospects</TableCell></TableRow> : null}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
