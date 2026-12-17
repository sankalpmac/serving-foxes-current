import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Archive, ChevronLeft, ChevronRight, Eye, Loader2, RefreshCw, Search } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const rowSchema = z.object({
  id: z.string(), full_name: z.string(), company: z.string().nullable(), email: z.string().nullable(),
  phone: z.string().nullable(), parser_archived_at: z.string(), phone_e164: z.string().nullable(),
  phone_type: z.string().nullable(), ch_status: z.string().nullable(), reason: z.string().nullable(), previous_member: z.string().nullable(),
});
const pageSchema = z.object({ rows: z.array(rowSchema), total: z.number() });
const summarySchema = z.object({ checked: z.number(), passed: z.number(), failed: z.number(), archived: z.number(), remaining: z.number(), status: z.string(), pause_reason: z.string().nullable() });
type FailedLead = z.infer<typeof rowSchema>;

export function ParserFailedLeads() {
  const { isAdmin } = useAuth();
  return isAdmin ? <FailedLeadsTable /> : null;
}

function FailedLeadsTable() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<FailedLead | null>(null);
  useEffect(() => { const timer = setTimeout(() => { setQuery(search.trim()); setPage(0); }, 300); return () => clearTimeout(timer); }, [search]);
  const summary = useQuery({ queryKey: ["parser-check-summary"], refetchInterval: 30_000, queryFn: async () => {
    const response = await supabase.rpc("parser_check_summary");
    if (response.error) throw response.error;
    return summarySchema.parse(response.data);
  } });
  const leads = useQuery({ queryKey: ["parser-failed-leads", query, page], placeholderData: keepPreviousData, refetchInterval: 30_000, queryFn: async () => {
    const response = await supabase.rpc("parser_failed_leads", { p_search: query, p_page: page });
    if (response.error) throw response.error;
    return pageSchema.parse(response.data);
  } });
  const total = leads.data?.total ?? 0;
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Archive className="size-5 text-primary" />Failed leads <Badge variant="secondary">Admin only</Badge></h2>
      <Button variant="outline" size="sm" disabled={leads.isFetching} onClick={() => { void leads.refetch(); void summary.refetch(); }}><RefreshCw className="size-4" />Refresh</Button>
    </div>
    {summary.data ? <div className="grid grid-cols-2 gap-4 border-y border-border py-4 sm:grid-cols-4">
      {[['Checked',summary.data.checked],['Passed',summary.data.passed],['Failed leads',summary.data.archived],['Remaining',summary.data.remaining]].map(([label,value]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString() : value}</p></div>)}
    </div> : null}
    {summary.data ? <p className="text-sm text-muted-foreground">{summary.data.status === "running" ? "Checking leads" : summary.data.status === "completed" ? "Checks complete" : "Checks paused"}{summary.data.pause_reason ? ` — ${summary.data.pause_reason}` : ""}</p> : null}
    <div className="relative max-w-md"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={event => setSearch(event.target.value)} maxLength={200} placeholder="Search failed leads" aria-label="Search failed leads" /></div>
    {leads.error || summary.error ? <div className="border border-destructive/40 p-4 text-sm text-destructive">Failed leads could not be loaded. <Button variant="outline" size="sm" onClick={() => { void leads.refetch(); void summary.refetch(); }}>Retry</Button></div> : null}
    <div className="overflow-x-auto border border-border">
      <Table><TableHeader><TableRow><TableHead>Name / company</TableHead><TableHead>Phone</TableHead><TableHead>Reason</TableHead><TableHead>Previous member</TableHead><TableHead className="w-12"><span className="sr-only">View record</span></TableHead></TableRow></TableHeader>
        <TableBody>{leads.isLoading ? <TableRow><TableCell colSpan={5}><Loader2 className="mx-auto size-5 animate-spin" /></TableCell></TableRow> : leads.data?.rows.length ? leads.data.rows.map(lead => <TableRow key={lead.id}>
          <TableCell className="min-w-44 max-w-72 whitespace-normal"><p className="font-medium">{lead.full_name}</p><p className="text-xs text-muted-foreground">{lead.company ?? "—"}</p></TableCell>
          <TableCell className="whitespace-nowrap">{lead.phone ?? "—"}</TableCell>
          <TableCell className="min-w-48 max-w-80 whitespace-normal text-sm">{lead.reason || (!lead.phone_e164 ? "No usable phone number" : `Company status: ${lead.ch_status ?? "Not verified"}`)}</TableCell>
          <TableCell className="min-w-36 whitespace-normal">{lead.previous_member ?? "Unassigned"}</TableCell>
          <TableCell><Button size="icon" variant="ghost" aria-label={`View failed lead ${lead.full_name}`} onClick={() => setSelected(lead)}><Eye className="size-4" /></Button></TableCell>
        </TableRow>) : <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No failed leads{query ? " match this search" : " yet"}.</TableCell></TableRow>}</TableBody>
      </Table>
    </div>
    <div className="flex items-center justify-between gap-3 text-sm"><span>{total.toLocaleString()} failed leads</span><div className="flex items-center gap-2"><Button size="icon" variant="outline" aria-label="Previous failed leads page" disabled={page === 0 || leads.isFetching} onClick={() => setPage(value => value - 1)}><ChevronLeft className="size-4" /></Button><span className="tabular-nums">{page + 1} / {Math.max(1,Math.ceil(total / 50))}</span><Button size="icon" variant="outline" aria-label="Next failed leads page" disabled={(page + 1) * 50 >= total || leads.isFetching} onClick={() => setPage(value => value + 1)}><ChevronRight className="size-4" /></Button></div></div>
    <Sheet open={Boolean(selected)} onOpenChange={open => { if (!open) setSelected(null); }}><SheetContent className="overflow-y-auto"><SheetHeader><SheetTitle>{selected?.full_name}</SheetTitle><SheetDescription>{selected?.company ?? "Failed lead"}</SheetDescription></SheetHeader>{selected ? <dl className="mt-6 space-y-5 text-sm">{[['Email',selected.email],['Phone',selected.phone],['Checked phone',selected.phone_e164],['Phone type',selected.phone_type],['Companies House status',selected.ch_status],['Reason',selected.reason],['Previous member',selected.previous_member],['Checked',new Date(selected.parser_archived_at).toLocaleString('en-GB')]].map(([label,value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value || "—"}</dd></div>)}</dl> : null}</SheetContent></Sheet>
  </section>;
}