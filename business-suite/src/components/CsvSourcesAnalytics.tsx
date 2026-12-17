import { useQuery, useQueryClient } from "@tanstack/react-query";
import { chunks, runPool } from "@/lib/pool";
import { ArrowLeft, FileSpreadsheet, Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { LeadTimelineSheet, type TimelineLead } from "@/components/LeadTimelineSheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/useAuth";
import { canAddLeads, isManagerRole } from "@/lib/roles";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { BULK_DELETE_CONFIRM_WORD, bulkDeleteStepLabel, isBulkDeleteConfirmed } from "@/lib/bulk-delete";
import { csvDeleteCount, pendingCsvDeletes, previewCsvDelete, resumeCsvDeletes, runCsvDelete, type CsvDeletePreview } from "@/lib/csv-delete";

type Source = {
  id: string; label: string; file_name: string | null; created_at: string;
  total_rows: number; matched_rows: number; created_rows: number; unmatched_rows: number; duplicate_rows: number;
  leads: number; assigned: number; called: number; connected: number; interested: number; wrong_number: number;
  has_phone: number; has_email: number; overlap: number; outcomes: Record<string, number>;
};

const OUTCOMES = ["interested", "not interested", "callback", "voicemail", "no answer", "busy", "wrong number", "not called yet"];
const TONE: Record<string, string> = {
  interested: "bg-emerald-500", "not interested": "bg-rose-500", callback: "bg-amber-500", voicemail: "bg-orange-400",
  "no answer": "bg-muted-foreground/40", busy: "bg-violet-400", "wrong number": "bg-stone-500", "not called yet": "bg-muted-foreground/25",
};
const cap = (s: string) => (s === "no answer" ? "No answer, no voicemail" : s.charAt(0).toUpperCase() + s.slice(1));
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const rpc = supabase.rpc.bind(supabase) as unknown as (n: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>;
const normPhone = (p: string | null | undefined) => {
  const d = (p ?? "").replace(/\D/g, "");
  return d.length >= 7 ? d.slice(-10) : null;
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur.trim()); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur.trim()); cur = "";
      if (row.some((v) => v)) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur.trim());
  if (row.some((v) => v)) rows.push(row);
  return rows;
}

const guess = (header: string[], names: string[]) => {
  const l = header.map((h) => h.toLowerCase().trim());
  for (const n of names) { const i = l.indexOf(n); if (i >= 0) return i; }
  for (const n of names) { const i = l.findIndex((h) => h.includes(n)); if (i >= 0) return i; }
  return -1;
};

export function CsvSourcesAnalytics({ onOpenLeads }: { onOpenLeads?: (id: string) => void } = {}) {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["csv-source-analytics"],
    queryFn: async () => {
      const [{ data, error }, deleting] = await Promise.all([rpc("csv_source_analytics"), pendingCsvDeletes()]);
      if (error) throw error;
      return (data as Source[]).filter((s) => !deleting.includes(s.id));
    },
    staleTime: 60_000,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const qcRoot = useQueryClient();
  const { role } = useAuth();
  const canManage = isManagerRole(role);
  useEffect(() => {
    // Only people who can delete CSVs resume an interrupted delete.
    if (!canManage) return;
    void resumeCsvDeletes(() => {
      void qcRoot.invalidateQueries({ queryKey: ["csv-source-analytics"] });
      void qcRoot.invalidateQueries({ queryKey: ["csv-sources-list"] });
      void qcRoot.invalidateQueries({ queryKey: ["leads"] });
    });
  }, [qcRoot, canManage]);
  const open = data?.find((s) => s.id === openId) ?? null;

  if (open) return <SourceDetail source={open} onBack={() => setOpenId(null)} onOpenLeads={onOpenLeads} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        CSVs are added when you import a file in the Leads tab. Click a CSV to work its leads or see its analytics; open one to re-upload that same file.
      </p>
      {isLoading ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : error ? (
        <div className="flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-destructive">CSV files couldn’t load just now. Your files haven’t been removed.</p>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw className={cn("size-4", isFetching && "animate-spin")} /> Try again
          </Button>
        </div>
      ) : !data?.length ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          <FileSpreadsheet className="mx-auto mb-2 size-6" /> No CSV files yet. Import a CSV from the Leads tab and it will appear here.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {["CSV", "Leads", "Assigned", "Called leads", "Connect rate", "Interested rate", "Interested", "Wrong no.", "Valid phone", "Valid email", "Overlap"].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((s) => (
                <tr key={s.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setOpenId(s.id)}>
                  <td className="px-3 py-2">
                    <p className="font-medium">{s.label}</p>
                    <p className="text-xs text-muted-foreground">{s.file_name} · {new Date(s.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}</p>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{s.leads.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums">{s.assigned.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums">{s.called.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums">{pct(s.connected, s.called)}</td>
                  <td className="px-3 py-2 tabular-nums font-semibold text-primary">{pct(s.interested, s.called)}</td>
                  <td className="px-3 py-2 tabular-nums">{s.interested.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums">{pct(s.wrong_number, s.called)}</td>
                  <td className="px-3 py-2 tabular-nums">{pct(s.has_phone, s.leads)}</td>
                  <td className="px-3 py-2 tabular-nums">{pct(s.has_email, s.leads)}</td>
                  <td className="px-3 py-2 tabular-nums">{s.overlap.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Rates are out of leads called, so files that haven't been worked much can still be compared fairly.</p>
    </div>
  );
}

type Draft = { fileName: string; header: string[]; rows: string[][]; phone: number; email: number; name: number; company: number; website: number };

function UploadDialog({ open, onOpenChange, target }: { open: boolean; onOpenChange: (o: boolean) => void; target: Source }) {
  const { user, role } = useAuth();
  const mayAdd = canAddLeads(role);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [label, setLabel] = useState("");
  const [addNewChoice, setAddNew] = useState(true);
  // Only an admin may add new leads; everyone else only matches and tags.
  const addNew = mayAdd && addNewChoice;
  const [busy, setBusy] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // The "add new leads" box is always ticked when the dialog opens.
  useEffect(() => { if (open) setAddNew(true); }, [open]);

  const reset = () => { setDraft(null); setLabel(""); setAddNew(true); setBusy(null); };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const all = parseCsv(await f.text());
    if (all.length < 2) { toast.error("That CSV has no rows."); return; }
    const header = all[0]!;
    setDraft({
      fileName: f.name, header, rows: all.slice(1),
      phone: guess(header, ["phone", "phone number", "mobile", "telephone", "tel"]),
      email: guess(header, ["email", "e-mail", "mail"]),
      name: guess(header, ["full name", "name", "contact"]),
      company: guess(header, ["company", "business", "organisation", "organization"]),
      website: guess(header, ["website", "web", "url", "website url", "site", "domain"]),
    });
    setLabel(target.label);
  };

  const run = async () => {
    if (!draft) return;
    if (draft.phone < 0 && draft.email < 0) { toast.error("Pick a phone or email column to match on."); return; }
    const col = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() || null : null);
    // Duplicates are kept: every row with a phone or email is processed, even if
    // the same phone/email appears more than once in the file.
    const rows: { i: number; p: string | null; e: string | null; w: string | null }[] = [];
    const dups = 0;
    draft.rows.forEach((r, i) => {
      const p = col(r, draft.phone), e = col(r, draft.email)?.toLowerCase() ?? null;
      const key = normPhone(p) ?? e;
      if (!key) return;
      rows.push({ i, p, e, w: col(r, draft.website) });
    });
    try {
      const sourceId = target.id;
      setBusy("Updating source…");
      const { error } = await supabase.from("csv_sources" as never).update({ label: label.trim() || target.label, file_name: draft.fileName, total_rows: draft.rows.length, duplicate_rows: dups } as never).eq("id", sourceId);
      if (error) throw error;
      let matched = 0, filled = 0;
      const unmatched: number[] = [];
      let checked = 0;
      const parts = await runPool(chunks(rows, 500), 3, async (part) => {
        const { data, error } = await rpc("link_csv_rows", { p_source: sourceId, p_rows: part });
        if (error) throw error;
        checked += part.length;
        setBusy(`Matching ${checked.toLocaleString()} of ${rows.length.toLocaleString()}…`);
        return data as { matched: number; unmatched: number[]; websites_filled?: number };
      });
      for (const d of parts) {
        matched += d.matched; filled += d.websites_filled ?? 0;
        unmatched.push(...d.unmatched);
      }
      let created = 0;
      if (addNew && unmatched.length) {
        await runPool(chunks(unmatched, 500), 3, async (part) => {
          const payload = part.map((i) => {
            const r = draft.rows[i]!;
            return {
              full_name: col(r, draft.name) ?? col(r, draft.company) ?? col(r, draft.email) ?? "Unknown",
              email: col(r, draft.email), phone: col(r, draft.phone), company: col(r, draft.company),
              website: col(r, draft.website),
              source: `csv:${draft.fileName}`, created_by: user?.id ?? null,
            };
          });
          const { data: ins, error } = await supabase.from("leads").insert(payload).select("id");
          if (error) throw error;
          const links = (ins ?? []).map((l) => ({ source_id: sourceId, lead_id: l.id }));
          const { error: le } = await supabase.from("csv_source_leads" as never).insert(links as never);
          if (le) throw le;
          created += links.length;
          setBusy(`Adding new leads ${created.toLocaleString()} of ${unmatched.length.toLocaleString()}…`);
        });
      }
      const skipped = draft.rows.length - rows.length;
      await supabase.from("csv_sources" as never).update({ matched_rows: matched, created_rows: created, unmatched_rows: unmatched.length - created } as never).eq("id", sourceId);
      toast.success(`${draft.rows.length.toLocaleString()} rows → ${matched.toLocaleString()} already existed (tagged, ${filled.toLocaleString()} websites filled in) · ${created.toLocaleString()} added as new · ${(unmatched.length - created).toLocaleString()} not added · ${skipped.toLocaleString()} skipped (no phone/email)`, { duration: 12000 });
      void qc.invalidateQueries({ queryKey: ["csv-source-analytics"] });
      void qc.invalidateQueries({ queryKey: ["csv-sources-list"] });
      if (created || filled) void qc.invalidateQueries({ queryKey: ["leads"] });
      reset();
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(null);
    }
  };

  const ColSelect = ({ label: l, k }: { label: string; k: "phone" | "email" | "name" | "company" | "website" }) => (
    <div className="space-y-1">
      <Label className="text-xs">{l}</Label>
      <Select value={String(draft![k])} onValueChange={(v) => setDraft({ ...draft!, [k]: Number(v) })}>
        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="-1">None</SelectItem>
          {draft!.header.map((h, i) => <SelectItem key={i} value={String(i)}>{h || `Column ${i + 1}`}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (busy) return; if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{`Re-upload "${target.label}"`}</DialogTitle>
          <DialogDescription>
            Updates this same entry — no second copy is created. Rows are matched to existing leads by phone number first, then email. Matched leads with no website get the website from this file; nothing else on them changes.
          </DialogDescription>
        </DialogHeader>
        {!draft ? (
          <label
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-sm hover:bg-muted/40 ${dragging ? "border-primary bg-primary/5" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void onFile(e.dataTransfer.files?.[0]); }}
          >
            <Upload className="size-5 text-muted-foreground" /> Drop a .csv file here or click to browse
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{draft.fileName} · {draft.rows.length.toLocaleString()} rows</p>
            <div className="space-y-1">
              <Label className="text-xs">Source label (e.g. where you got this file)</Label>
              <Input value={label} onChange={(e) => setLabel(e.target.value)} className="h-8" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ColSelect label="Phone column (match)" k="phone" />
              <ColSelect label="Email column (match)" k="email" />
              <ColSelect label="Name column" k="name" />
              <ColSelect label="Company column" k="company" />
              <ColSelect label="Website column" k="website" />
            </div>
            {mayAdd ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={addNew} onCheckedChange={(v) => setAddNew(v === true)} />
                Also add rows that aren't in Leads yet as new leads (recommended)
              </label>
            ) : (
              <p className="text-xs text-muted-foreground">
                Rows that aren't in Leads yet are skipped — only an admin can add new leads.
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          {busy ? <span className="mr-auto flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />{busy}</span> : null}
          <Button disabled={!draft || Boolean(busy)} onClick={() => void run()}>Match & tag leads</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SourceDetail({ source: s, onBack, onOpenLeads }: { source: Source; onBack: () => void; onOpenLeads?: ((id: string) => void) | undefined }) {
  const qc = useQueryClient();
  const { role } = useAuth();
  const canManage = isManagerRole(role);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [reupload, setReupload] = useState(false);
  const max = Math.max(1, ...OUTCOMES.map((o) => s.outcomes[o] ?? 0));
  const funnel = [
    { k: "leads", label: "Leads", v: s.leads },
    { k: "assigned", label: "Assigned", v: s.assigned },
    { k: "called", label: "Called leads", v: s.called },
    { k: "connected", label: "Connected", v: s.connected },
    { k: "interested", label: "Interested", v: s.interested },
  ];
  const [delStep, setDelStep] = useState<0 | 1 | 2 | 3>(0);
  const [preview, setPreview] = useState<CsvDeletePreview | null>(null);
  const [typed, setTyped] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const startDelete = async () => {
    setTyped(""); setPreview(null); setDelStep(1);
    try { setPreview(await previewCsvDelete(s.id)); } catch (e) { toast.error((e as Error).message); setDelStep(0); }
  };
  const refresh = () => {
    for (const k of ["csv-source-analytics", "csv-sources-list", "leads"]) void qc.invalidateQueries({ queryKey: [k] });
  };
  const doDelete = async () => {
    setProgress("Starting…");
    try {
      const r = await runCsvDelete(s.id, (d, rem) => setProgress(`${d.toLocaleString()} deleted · ${rem.toLocaleString()} left`));
      setDelStep(0);
      toast.success(r?.kept ? `Deleted ${r.deleted.toLocaleString()} leads. ${r.kept.toLocaleString()} protected leads kept this CSV.` : `CSV and ${(r?.deleted ?? 0).toLocaleString()} leads deleted`);
      if (!r?.kept) onBack();
    } catch (e) {
      toast.error(`${(e as Error).message} — deletion will resume automatically.`);
    } finally { setProgress(null); refresh(); }
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="size-4" /> All CSVs</Button>
        {canManage ? (
        <div className="flex items-center gap-2">
          {onOpenLeads ? (
            <Button size="sm" onClick={() => onOpenLeads(s.id)}>Work these leads</Button>
          ) : (
            <Button size="sm" asChild><Link to="/marketing" search={{ csv: s.id }}>Work these leads in Marketing</Link></Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setReupload(true)}><RefreshCw className="size-4" /> Re-upload this file</Button>
          <Button variant="ghost" size="icon" aria-label="Delete CSV and its leads" onClick={() => void startDelete()}><Trash2 className="size-4" /></Button>
        </div>
        ) : null}
      </div>
      <UploadDialog open={reupload} onOpenChange={setReupload} target={s} />
      <Dialog open={delStep > 0} onOpenChange={(o) => { if (!o && !progress) setDelStep(0); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{delStep === 1 ? `Delete "${s.label}" and its leads?` : delStep === 2 ? "This can't be undone" : `Type ${BULK_DELETE_CONFIRM_WORD} to confirm`}</DialogTitle>
            <DialogDescription>{bulkDeleteStepLabel(delStep || 1)}</DialogDescription>
          </DialogHeader>
          {!preview ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : delStep === 1 ? (
            <ul className="space-y-1 text-sm">
              <li><b>{csvDeleteCount(preview).toLocaleString()}</b> leads will be permanently deleted{preview.assigned ? ` (${preview.assigned.toLocaleString()} assigned to callers)` : ""}.</li>
              <li><b>{preview.shared.toLocaleString()}</b> leads also belong to another CSV — they stay and only lose this tag.</li>
              <li><b>{preview.protected.toLocaleString()}</b> protected leads (future follow-up, Interested or Callback) stay{preview.protected ? " and keep this CSV visible" : ""}.</li>
            </ul>
          ) : delStep === 2 ? (
            <p className="text-sm">The deleted leads' calls, notes, timelines, follow-ups and found emails will be gone for good.</p>
          ) : (
            <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={BULK_DELETE_CONFIRM_WORD} disabled={Boolean(progress)} />
          )}
          <DialogFooter>
            {progress ? <span className="mr-auto flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />{progress}</span> : null}
            <Button variant="outline" disabled={Boolean(progress)} onClick={() => setDelStep(0)}>Cancel</Button>
            {delStep < 3 ? (
              <Button variant="destructive" disabled={!preview} onClick={() => setDelStep((delStep + 1) as 2 | 3)}>Continue</Button>
            ) : (
              <Button variant="destructive" disabled={!isBulkDeleteConfirmed(typed) || Boolean(progress)} onClick={() => void doDelete()}>Delete CSV and leads</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {s.unmatched_rows > 0 && canAddLeads(role) ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm">
          {s.unmatched_rows.toLocaleString()} rows from this file aren't in Leads yet. To add them, press "Re-upload this file" with "Also add rows that aren't in Leads yet" ticked — already-tagged leads won't be duplicated.
        </div>
      ) : null}
      <div>
        <h2 className="font-display text-lg font-semibold">{s.label}</h2>
        <p className="text-xs text-muted-foreground">
          {s.file_name} · {s.total_rows.toLocaleString()} rows · {s.matched_rows.toLocaleString()} matched · {s.created_rows.toLocaleString()} added new · {s.unmatched_rows.toLocaleString()} unmatched
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        {[
          ["Connect rate", pct(s.connected, s.called)],
          ["Interested rate", pct(s.interested, s.called)],
          ["Valid phone", pct(s.has_phone, s.leads)],
          ["In other CSVs too", s.overlap.toLocaleString()],
        ].map(([l, v]) => (
          <div key={l} className="rounded-lg border bg-card px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{l}</p>
            <p className="font-display text-lg font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-4">
          <p className="mb-3 text-sm font-medium">Funnel</p>
          <div className="space-y-2">
            {funnel.map((f, i) => (
              <div key={f.k} className="flex items-center gap-2 text-xs">
                <span className="w-20 text-muted-foreground">{f.label}</span>
                <div className="h-5 flex-1 rounded bg-muted">
                  <div className="h-5 rounded bg-primary/80" style={{ width: `${s.leads ? (f.v / s.leads) * 100 : 0}%` }} />
                </div>
                <span className="w-24 text-right tabular-nums">{f.v.toLocaleString()} {i > 0 ? <span className="text-muted-foreground">({pct(f.v, funnel[i - 1]!.v)})</span> : null}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="mb-3 text-sm font-medium">Leads by latest outcome</p>
          <div className="space-y-1.5">
            {OUTCOMES.map((o) => {
              const v = s.outcomes[o] ?? 0;
              return (
                <button key={o} type="button" disabled={!v} onClick={() => setOutcome(o)} className="flex w-full items-center gap-2 rounded text-left text-xs enabled:hover:bg-muted/50 disabled:opacity-60">
                  <span className="w-40 truncate text-muted-foreground">{cap(o)}</span>
                  <div className="h-3 flex-1 rounded bg-muted"><div className={cn("h-3 rounded", TONE[o])} style={{ width: `${(v / max) * 100}%` }} /></div>
                  <span className="w-16 text-right tabular-nums">{v.toLocaleString()}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <SourceLeadsSheet sourceId={s.id} outcome={outcome} onClose={() => setOutcome(null)} />
    </div>
  );
}

const PAGE = 50;
function SourceLeadsSheet({ sourceId, outcome, onClose }: { sourceId: string; outcome: string | null; onClose: () => void }) {
  const [limit, setLimit] = useState(PAGE);
  const [lead, setLead] = useState<TimelineLead | null>(null);
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["csv-source-leads", sourceId, outcome, limit],
    enabled: Boolean(outcome),
    placeholderData: (p) => p,
    queryFn: async () => {
      let q = supabase
        .from("csv_source_leads" as never)
        .select("lead:leads!inner(id, full_name, email, phone, company, job_title, website, source, status, notes, call_status, last_call_outcome, last_called_at, created_at, assigned_to)", { count: "exact" })
        .eq("source_id", sourceId);
      q = outcome === "not called yet" ? q.is("lead.last_call_outcome" as never, null) : q.eq("lead.last_call_outcome" as never, outcome as never);
      const { data, error, count } = await q.range(0, limit - 1);
      if (error) throw error;
      return { rows: ((data ?? []) as unknown as { lead: TimelineLead & { company: string | null; phone: string | null; email: string | null; last_called_at: string | null } }[]).map((r) => r.lead), count: count ?? 0 };
    },
  });
  const rows = data?.rows ?? [];
  return (
    <>
      <Sheet open={Boolean(outcome)} onOpenChange={(o) => { if (!o) { onClose(); setLimit(PAGE); } }}>
        <SheetContent className="flex flex-col gap-0 overflow-y-auto sm:max-w-lg">
          <SheetHeader className="text-left">
            <SheetTitle>{outcome ? cap(outcome) : ""} leads</SheetTitle>
            <SheetDescription>{data ? `${data.count.toLocaleString()} leads · click a lead to see its timeline` : "Loading…"}</SheetDescription>
          </SheetHeader>
          {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : error ? (
            <div className="space-y-2" role="alert">
              <p className="text-sm text-destructive">These prospects couldn’t load just now.</p>
              <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
                <RefreshCw className={cn("size-4", isFetching && "animate-spin")} /> Try again
              </Button>
            </div>
          ) : rows.length === 0 ? <p className="text-sm text-muted-foreground">No leads.</p> : (
            <ul className="divide-y divide-border rounded-lg border">
              {rows.map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setLead(l)} className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-muted/60">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.full_name}</p>
                      <p className="truncate text-xs text-muted-foreground">{[l.company, l.phone ?? l.email].filter(Boolean).join(" · ") || "—"}</p>
                    </div>
                    {l.last_called_at ? <span className="shrink-0 text-xs text-muted-foreground">{new Date(l.last_called_at).toLocaleDateString(undefined, { dateStyle: "medium" })}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data && rows.length < data.count ? (
            <Button variant="outline" size="sm" className="mt-3" disabled={isFetching} onClick={() => setLimit((n) => n + PAGE)}>
              {isFetching ? "Loading…" : `Load more (${(data.count - rows.length).toLocaleString()} left)`}
            </Button>
          ) : null}
        </SheetContent>
      </Sheet>
      <LeadTimelineSheet lead={lead} onClose={() => setLead(null)} />
    </>
  );
}
