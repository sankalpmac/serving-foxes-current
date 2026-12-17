import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { growthReportSchema } from '@/lib/growth-scheme';

function formatTime(time: string | null) {
  return time ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' }).format(new Date(time)) : '—';
}
export function GrowthSchemeAcknowledgements() {
  const { isAdmin } = useAuth();
  const [page, setPage] = useState(0);
  const report = useQuery({
    queryKey: ['growth-scheme-report', page], enabled: isAdmin, refetchInterval: 30000,
    queryFn: async () => {
      const result = await supabase.rpc('growth_scheme_report', { p_page: page });
      if (result.error) throw new Error('Could not load acknowledgements.');
      return growthReportSchema.parse(result.data);
    },
  });
  if (!isAdmin) return null;
  return <section>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Growth Guarantee Scheme acknowledgements</h2><p className="mt-1 text-sm text-muted-foreground">Latest shift status · times shown in London time</p></div>
      <Button variant="outline" size="icon" aria-label="Refresh acknowledgements" onClick={() => void report.refetch()}><RefreshCw className="size-4" /></Button>
    </div>
    {report.isError ? <p role="alert" className="text-sm text-destructive">{report.error.message}</p> : report.isPending ? <p className="text-sm text-muted-foreground">Loading acknowledgements…</p> : <>
      <div className="overflow-x-auto border border-border">
        <Table><TableHeader><TableRow><TableHead>Team member</TableHead><TableHead>Status</TableHead><TableHead>Notice opened</TableHead><TableHead>Acknowledged</TableHead><TableHead>Total acknowledgements</TableHead></TableRow></TableHeader>
          <TableBody>{report.data.rows.map(row => <TableRow key={row.id}>
            <TableCell><p className="font-medium">{row.full_name || row.email}</p><p className="text-xs text-muted-foreground">{row.email}</p></TableCell>
            <TableCell className={row.acknowledged_at ? 'font-medium text-success' : 'text-muted-foreground'}>{row.acknowledged_at ? 'Acknowledged' : row.started_at ? 'Awaiting acknowledgement' : 'Not yet seen'}</TableCell>
            <TableCell className="whitespace-nowrap">{formatTime(row.started_at)}</TableCell><TableCell className="whitespace-nowrap">{formatTime(row.acknowledged_at)}</TableCell><TableCell>{row.acknowledgement_count}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground"><span>{report.data.total} people · Page {page + 1}</span><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Previous acknowledgement page" disabled={page === 0} onClick={() => setPage(p => p - 1)}><ChevronLeft className="size-4" /></Button><Button variant="outline" size="icon" aria-label="Next acknowledgement page" disabled={(page + 1) * 50 >= report.data.total} onClick={() => setPage(p => p + 1)}><ChevronRight className="size-4" /></Button></div></div>
    </>}
  </section>;
}