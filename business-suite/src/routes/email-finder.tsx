import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, Loader2, Pause, Play, RotateCcw, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { applyFoundEmails, processEmailFinderBatch } from "@/lib/email-finder.functions";
import { pickBestEmail } from "@/lib/email-pick";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/email-finder")({
  head: () => ({
    meta: [
      { title: "Email Finder — Serving Foxes Ops" },
      { name: "description", content: "Import websites and automatically find the email addresses published on them." },
      { property: "og:title", content: "Email Finder — Serving Foxes Ops" },
      { property: "og:description", content: "Import websites and find the email addresses published on them." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { job?: string | undefined; autostart?: string | undefined } => ({
    job: typeof s["job"] === "string" ? s["job"] : undefined,
    autostart: typeof s["autostart"] === "string" ? s["autostart"] : undefined,
  }),
  component: EmailFinderPage,
});

const PAGE = 100;

type Draft = { fileName: string; header: string[]; rows: string[][]; websiteCol: number; name: string };
type Stats = { job_id: string; total: number; pending: number; done: number; failed: number; with_emails: number };

function splitCsvLine(line: string) {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else q = !q;
    } else if (c === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function EmailFinderPage() {
  const { isAdmin } = useAuth();
  return isAdmin ? <EmailFinderWorkspace /> : <AppShell title="Email Finder"><p className="text-sm text-muted-foreground">This workspace is unavailable for your account.</p></AppShell>;
}

function EmailFinderWorkspace() {
  const qc = useQueryClient();
  const routeSearch = Route.useSearch();
  const process = useServerFn(processEmailFinderBatch);
  const applyFn = useServerFn(applyFoundEmails);
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dragging, setDragging] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(routeSearch.job ?? null);
  const [running, setRunning] = useState(false);
  const [page, setPage] = useState(0);
  const runningRef = useRef(false);
  const autoStarted = useRef(false);
  const [tab, setTab] = useState<"finder" | "usage" | "health">("finder");
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [applying, setApplying] = useState(false);

  const jobs = useQuery({
    queryKey: ["ef-jobs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("email_finder_jobs")
        .select("id, name, columns, website_column, created_at, source, auto_apply")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const stats = useQuery({
    queryKey: ["ef-stats"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("email_finder_job_stats");
      if (error) throw error;
      return Object.fromEntries((data as Stats[]).map((s) => [s.job_id, s])) as Record<string, Stats>;
    },
    refetchInterval: running ? 3000 : false,
  });
  const job = jobs.data?.find((j) => j.id === activeId) ?? jobs.data?.[0] ?? null;
  const jobStats = job ? stats.data?.[job.id] : undefined;
  const isLeadJob = job?.source === "leads";

  const rows = useQuery({
    queryKey: ["ef-rows", job?.id, page],
    enabled: !!job,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("email_finder_rows")
        .select("id, website, data, status, emails, pages_checked, error, lead_id, applied_email")
        .eq("job_id", job!.id)
        .order("created_at")
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw error;
      return data;
    },
    refetchInterval: running ? 3000 : false,
  });

  useEffect(() => {
    setPage(0);
    setPicks({});
    runningRef.current = false;
    setRunning(false);
  }, [job?.id]);

  const run = async (jobId?: string) => {
    const id = jobId ?? job?.id;
    if (!id) return;
    runningRef.current = true;
    setRunning(true);
    try {
      while (runningRef.current) {
        const r = await process({ data: { jobId: id } });
        if (!r.remaining) break;
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    }
    runningRef.current = false;
    setRunning(false);
    void qc.invalidateQueries({ queryKey: ["ef-stats"] });
    void qc.invalidateQueries({ queryKey: ["ef-rows"] });
  };

  // New job from Prospects: make sure the list includes it, select it, then start once it's the active job
  // (starting earlier gets cancelled by the "job changed" reset above).
  useEffect(() => {
    if (autoStarted.current || routeSearch.autostart !== "1" || !routeSearch.job || !jobs.data) return;
    if (!jobs.data.some((j) => j.id === routeSearch.job)) {
      if (!jobs.isFetching) void jobs.refetch();
      return;
    }
    setActiveId(routeSearch.job);
    if (job?.id !== routeSearch.job) return;
    autoStarted.current = true;
    setTimeout(() => void run(routeSearch.job), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs.data, jobs.isFetching, job?.id, routeSearch.job, routeSearch.autostart]);

  const applyEmails = async (list?: { rowId: string; email: string }[]) => {
    if (!job) return;
    setApplying(true);
    try {
      let applied = 0;
      let kept = 0;
      if (list) {
        const r = await applyFn({ data: { jobId: job.id, picks: list } });
        applied = r.applied;
        kept = r.kept;
      } else {
        for (;;) {
          const r = await applyFn({ data: { jobId: job.id } });
          applied += r.applied;
          kept += r.kept;
          if (r.checked < 500 || r.applied === 0) break;
        }
      }
      toast.success(`${applied} lead(s) updated${kept ? ` · ${kept} kept their existing email` : ""}`);
      void qc.invalidateQueries({ queryKey: ["ef-rows"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update leads");
    } finally {
      setApplying(false);
    }
  };

  const openFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".csv")) { toast.error("Please choose a CSV file."); return; }
    const lines = (await file.text()).split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) { toast.error("That file has no rows."); return; }
    const header = splitCsvLine(lines[0]!);
    const guess = header.findIndex((h) => /web|site|url|domain/i.test(h));
    setDraft({
      fileName: file.name,
      header,
      rows: lines.slice(1).map(splitCsvLine),
      websiteCol: guess,
      name: file.name.replace(/\.csv$/i, ""),
    });
  };

  const importJob = useMutation({
    mutationFn: async (d: Draft) => {
      const { data: j, error } = await supabase
        .from("email_finder_jobs")
        .insert({ name: d.name || d.fileName, columns: d.header, website_column: d.header[d.websiteCol] ?? null })
        .select("id")
        .single();
      if (error) throw error;
      for (let i = 0; i < d.rows.length; i += 500) {
        const chunk = d.rows.slice(i, i + 500).map((r) => ({
          job_id: j.id,
          website: r[d.websiteCol] || null,
          data: Object.fromEntries(d.header.map((h, k) => [h, r[k] ?? ""])),
        }));
        const { error: e } = await supabase.from("email_finder_rows").insert(chunk);
        if (e) throw e;
      }
      return j.id;
    },
    onSuccess: (id) => {
      setDraft(null);
      setActiveId(id);
      toast.success("Imported — press Start to find emails");
      void qc.invalidateQueries({ queryKey: ["ef-jobs"] });
      void qc.invalidateQueries({ queryKey: ["ef-stats"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Import failed"),
  });

  const deleteJob = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("email_finder_jobs").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setActiveId(null);
      void qc.invalidateQueries({ queryKey: ["ef-jobs"] });
      void qc.invalidateQueries({ queryKey: ["ef-stats"] });
    },
  });

  const exportCsv = async () => {
    if (!job) return;
    const all: { data: unknown; emails: string[]; status: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("email_finder_rows")
        .select("data, emails, status")
        .eq("job_id", job.id)
        .order("created_at")
        .range(from, from + 999);
      if (error) { toast.error(error.message); return; }
      all.push(...data);
      if (data.length < 1000) break;
    }
    const cols = job.columns;
    const lines = [
      [...cols, "emails_found", "finder_status"].map(csvCell).join(","),
      ...all.map((r) => {
        const d = (r.data ?? {}) as Record<string, string>;
        return [...cols.map((c) => d[c] ?? ""), r.emails.join("; "), r.status].map(csvCell).join(",");
      }),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${job.name}-emails.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const total = jobStats?.total ?? 0;
  const finished = (jobStats?.done ?? 0) + (jobStats?.failed ?? 0);
  const pct = total ? Math.round((finished / total) * 100) : 0;

  return (
    <AppShell title="Email Finder" subtitle="Find emails on lead websites and write them back to prospects">
      <Tabs value={tab} onValueChange={(v) => setTab(v as "finder" | "usage" | "health")} className="mb-5">
        <TabsList>
          <TabsTrigger value="finder">Finder</TabsTrigger>
          <TabsTrigger value="health">Leads heartbeat</TabsTrigger>
          <TabsTrigger value="usage">AI usage</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "health" ? <LeadHealthPanel /> : tab === "usage" ? <AiUsagePanel /> : (
      <>
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files[0];
              if (f) void openFile(f);
            }}
            onClick={() => fileRef.current?.click()}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground",
              dragging && "border-primary bg-primary/5",
            )}
          >
            <Upload className="size-5" />
            Drop a CSV or click to browse
            <input
              ref={fileRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void openFile(f);
                e.target.value = "";
              }}
            />
          </div>
          <div className="space-y-1">
            {jobs.data?.map((j) => {
              const s = stats.data?.[j.id];
              return (
                <button
                  key={j.id}
                  onClick={() => setActiveId(j.id)}
                  className={cn(
                    "w-full rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-muted",
                    job?.id === j.id && "border-primary bg-muted",
                  )}
                >
                  <div className="truncate font-medium">{j.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {s ? `${s.with_emails} with emails · ${s.done + s.failed}/${s.total} checked` : "—"}
                  </div>
                </button>
              );
            })}
            {jobs.data?.length === 0 && <p className="text-sm text-muted-foreground">No imports yet.</p>}
          </div>
        </div>

        {job ? (
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto min-w-0 basis-full truncate font-display text-lg font-semibold xl:basis-auto" title={job.name}>{job.name}</h2>
              {running ? (
                <Button variant="outline" onClick={() => (runningRef.current = false)}>
                  <Pause className="size-4" /> Pause
                </Button>
              ) : (
                <Button onClick={() => void run()} disabled={!jobStats?.pending}>
                  <Play className="size-4" /> {finished ? "Resume" : "Start"}
                </Button>
              )}
              {!running && finished > 0 && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    if (!confirm("Run this import again? Current results will be replaced.")) return;
                    const { error } = await supabase
                      .from("email_finder_rows")
                      .update({ status: "pending", emails: [], claimed_at: null })
                      .eq("job_id", job.id);
                    if (error) { toast.error(error.message); return; }
                    await qc.invalidateQueries();
                    void run();
                  }}
                >
                  <RotateCcw className="size-4" /> Run again
                </Button>
              )}
              {isLeadJob && !job.auto_apply && (
                <Button variant="outline" disabled={applying || running} onClick={() => void applyEmails()}>
                  {applying ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Apply all best guesses
                </Button>
              )}
              <Button variant="outline" onClick={() => void exportCsv()}>
                <Download className="size-4" /> Export CSV
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Delete import"
                title="Delete import"
                onClick={() => {
                  if (confirm(`Delete "${job.name}" and all its results?`) && confirm("This cannot be recovered. Delete permanently?"))
                    deleteJob.mutate(job.id);
                }}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div className="rounded-lg border border-border p-4">
              <div className="mb-2 flex items-start justify-between gap-3 text-sm">
                <span>
                  {finished} of {total} websites checked · <b>{jobStats?.with_emails ?? 0}</b> with emails ·{" "}
                  {jobStats?.failed ?? 0} unreachable
                  {isLeadJob && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      · prospects · {job.auto_apply ? "updates leads automatically" : "review then apply"}
                    </span>
                  )}
                </span>
                <span>{pct}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
              </div>
              {running && (
                <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" /> Working — keep this page open. You can pause and resume anytime.
                </p>
              )}
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table className="table-fixed min-w-[900px]">
                <TableHeader>
                  <TableRow>
                    {isLeadJob && <TableHead className="w-44">Lead</TableHead>}
                    <TableHead className="w-52">Website</TableHead>
                    <TableHead>Emails found</TableHead>
                    <TableHead className="w-20">Pages</TableHead>
                    <TableHead className="w-28">Status</TableHead>
                    {isLeadJob && <TableHead className="w-80">Lead email</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.data?.map((r) => (
                    <TableRow key={r.id}>
                      {isLeadJob && (
                        <TableCell className="truncate text-sm">
                          {(r.data as Record<string, string>)?.["Name"] || (r.data as Record<string, string>)?.["Company"] || "—"}
                        </TableCell>
                      )}
                      <TableCell className="truncate text-sm" title={r.website ?? ""}>
                        {r.website || "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {r.emails.length ? (
                          <div className="min-w-0" title={r.emails.join("\n")}>
                            {r.emails.slice(0, 3).map((e) => (
                              <div key={e} className="truncate" title={e}>{e}</div>
                            ))}
                            {r.emails.length > 3 && (
                              <div className="text-xs text-muted-foreground">+{r.emails.length - 3} more (hover to see all)</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">{r.error ?? "—"}</span>
                        )}
                      </TableCell>
                      <TableCell>{r.pages_checked || "—"}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            r.status === "done" && r.emails.length && "border-success text-success",
                            r.status === "failed" && "text-muted-foreground",
                            r.status === "processing" && "border-primary text-primary",
                          )}
                        >
                          {r.status === "done" ? (r.emails.length ? "Found" : "None found") : r.status === "failed" ? "Unreachable" : r.status === "processing" ? "Checking" : "Waiting"}
                        </Badge>
                      </TableCell>
                      {isLeadJob && (
                        <TableCell>
                          {r.applied_email ? (
                            <span className="flex min-w-0 items-center gap-1 text-sm text-success">
                              <Check className="size-3.5 shrink-0" /> <span className="truncate">{r.applied_email}</span>
                            </span>
                          ) : r.status === "done" && r.emails.length ? (
                            <div className="flex items-center gap-1">
                              <Select
                                value={picks[r.id] ?? pickBestEmail(r.emails, r.website) ?? r.emails[0] ?? ""}
                                onValueChange={(v) => setPicks((p) => ({ ...p, [r.id]: v }))}
                              >
                                <SelectTrigger className="h-8 min-w-0 flex-1 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {r.emails.map((e) => (
                                    <SelectItem key={e} value={e}>{e}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={applying}
                                onClick={() =>
                                  void applyEmails([
                                    { rowId: r.id, email: picks[r.id] ?? pickBestEmail(r.emails, r.website) ?? r.emails[0]! },
                                  ])
                                }
                              >
                                Apply
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {r.status === "done" || r.status === "failed"
                                ? String((r.data as Record<string, string>)?.["Previous email"] || "No email")
                                : "—"}
                            </span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {total > PAGE && (
              <div className="flex items-center justify-end gap-2 text-sm">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span>
                  Page {page + 1} of {Math.ceil(total / PAGE)}
                </span>
                <Button variant="outline" size="sm" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            Import a CSV with a website column, or go to Prospects → Leads and use "Find emails".
          </div>
        )}
      </div>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Import websites</DialogTitle>
            <DialogDescription>
              {draft?.rows.length} rows from {draft?.fileName}. All your columns are kept and returned in the export.
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Import name</Label>
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Which column has the website?</Label>
                <Select
                  value={draft.websiteCol >= 0 ? String(draft.websiteCol) : ""}
                  onValueChange={(v) => setDraft({ ...draft, websiteCol: Number(v) })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Pick a column" />
                  </SelectTrigger>
                  <SelectContent>
                    {draft.header.map((h, i) => (
                      <SelectItem key={i} value={String(i)}>
                        {h || `Column ${i + 1}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {draft.websiteCol >= 0 && (
                  <p className="truncate text-xs text-muted-foreground">
                    e.g. {draft.rows.slice(0, 3).map((r) => r[draft.websiteCol]).join(", ")}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button disabled={draft.websiteCol < 0 || importJob.isPending} onClick={() => importJob.mutate(draft)}>
                  {importJob.isPending && <Loader2 className="size-4 animate-spin" />} Import {draft.rows.length} rows
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      </>
      )}
    </AppShell>
  );
}

type UsageRow = { input_tokens: number; output_tokens: number; cost_usd: number; created_at: string; website: string | null };

function AiUsagePanel() {
  const usage = useQuery({
    queryKey: ["ai-usage"],
    queryFn: async () => {
      const all: UsageRow[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("ai_usage_logs")
          .select("input_tokens, output_tokens, cost_usd, created_at, website")
          .order("created_at", { ascending: false })
          .range(from, from + 999);
        if (error) throw error;
        all.push(...(data as UsageRow[]));
        if (data.length < 1000) break;
      }
      return all;
    },
  });
  const rows = usage.data ?? [];
  const sum = (f: (r: UsageRow) => number, list = rows) => list.reduce((a, r) => a + f(r), 0);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const month = rows.filter((r) => new Date(r.created_at).getTime() >= monthStart);
  const usd = (n: number) => `$${n < 0.01 ? n.toFixed(5) : n.toFixed(3)}`;
  const stats = [
    { label: "AI checks (all time)", value: rows.length.toLocaleString() },
    { label: "Tokens used", value: sum((r) => r.input_tokens + r.output_tokens).toLocaleString() },
    { label: "Cost (all time)", value: usd(sum((r) => Number(r.cost_usd))) },
    { label: "Cost this month", value: usd(sum((r) => Number(r.cost_usd), month)) },
    { label: "Avg per website", value: usd(rows.length ? sum((r) => Number(r.cost_usd)) / rows.length : 0) },
  ];
  if (usage.isLoading) return <Loader2 className="size-5 animate-spin text-muted-foreground" />;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-border p-4">
            <div className="text-xs text-muted-foreground">{s.label}</div>
            <div className="mt-1 font-display text-xl font-semibold">{s.value}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Worked out from the tokens each AI cleanup used, at the AI model's list price. It's charged to your workspace credits and
        matches your bill on a monthly plan. Tracking started today, so checks from before aren't included.
      </p>
      <div className="rounded-lg border border-border">
        <div className="border-b border-border px-4 py-2 text-sm font-medium">Recent AI checks</div>
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">No AI checks yet. Run an import to see usage here.</p>
        ) : (
          <div className="max-h-96 overflow-auto text-sm">
            {rows.slice(0, 100).map((r, i) => (
              <div key={i} className="flex items-center gap-3 border-b border-border px-4 py-2 last:border-0">
                <span className="flex-1 truncate">{r.website ?? "—"}</span>
                <span className="text-xs text-muted-foreground">{(r.input_tokens + r.output_tokens).toLocaleString()} tokens</span>
                <span className="w-20 text-right tabular-nums">{usd(Number(r.cost_usd))}</span>
                <span className="w-36 text-right text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

type Health = Record<"total"|"real_email"|"junk_email"|"empty_email"|"with_website"|"no_website_no_email"|"finder_ready"|"never_checked"|"found"|"not_found"|"with_extra_emails"|"unreachable"|"awaiting_review"|"in_queue", number>;
function LeadHealthPanel() {
  const q = useQuery({
    queryKey: ["lead-email-health"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("lead_email_health");
      if (error) throw error;
      return data as unknown as Health;
    },
    refetchInterval: 30000,
  });
  if (q.isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Analysing all prospects…</div>;
  if (q.error) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>;
  const h = (q.data ?? {}) as Health;
  const total = h.total || 0;
  const pct = (n: number) => (total ? `${((n / total) * 100).toFixed(1)}%` : "0%");
  const groups: { title: string; items: [string, number, string, string][] }[] = [
    { title: "Email column", items: [
      ["Real email", h.real_email, "bg-primary", "A valid email address"],
      ["Junk value", h.junk_email, "bg-accent-foreground/40", "Something that isn't an email, e.g. a business name"],
      ["Empty", h.empty_email, "bg-muted-foreground/40", "Nothing in the email column"],
    ] },
    { title: "Email Finder results", items: [
      ["Found by finder", h.found, "bg-primary", "Finder found and saved an email"],
      ["None found", h.not_found, "bg-muted-foreground/50", "Website checked, no email on it"],
      ["Unreachable", h.unreachable, "bg-destructive", "Website couldn't be opened"],
      ["Awaiting review", h.awaiting_review, "bg-accent-foreground/40", "Emails found, not applied yet"],
      ["In queue", h.in_queue, "bg-secondary-foreground/40", "Waiting or being checked now"],
      ["Have other emails", h.with_extra_emails, "bg-primary/50", "Extra emails stored besides the main one"],
    ] },
    { title: "Websites & coverage", items: [
      ["Have a website", h.with_website, "bg-primary", "Leads with a website"],
      ["Finder can work on", h.finder_ready, "bg-primary/60", "Website + no real email"],
      ["Never checked yet", h.never_checked, "bg-accent-foreground/40", "Eligible, finder hasn't run on them"],
      ["No website, no email", h.no_website_no_email, "bg-destructive/60", "Can't be reached by email or finder"],
    ] },
  ];
  const bar: [number, string][] = [[h.real_email, "bg-primary"], [h.junk_email, "bg-accent-foreground/40"], [h.empty_email, "bg-muted-foreground/40"]];
  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-baseline justify-between">
          <div><p className="text-xs text-muted-foreground">All prospects</p><p className="text-2xl font-semibold">{total.toLocaleString()}</p></div>
          <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>
            {q.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Refresh
          </Button>
        </div>
        <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-muted">
          {bar.map(([n, c], i) => <div key={i} className={c} style={{ width: total ? `${((n || 0) / total) * 100}%` : 0 }} />)}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{pct(h.real_email || 0)} of leads have a real email address</p>
      </div>
      {groups.map((g) => (
        <div key={g.title}>
          <h3 className="mb-2 text-sm font-medium">{g.title}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {g.items.map(([label, n, color, hint]) => (
              <div key={label} className="rounded-lg border bg-card p-3" title={hint}>
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><span className={cn("h-2 w-2 rounded-full", color)} />{label}</div>
                <p className="mt-1 text-xl font-semibold">{(n || 0).toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">{pct(n || 0)} · {hint}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
