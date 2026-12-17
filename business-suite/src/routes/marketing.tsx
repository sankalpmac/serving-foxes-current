import { safeCell } from "@/lib/csv-export";
import { FollowUpProcessSelect } from '@/components/FollowUpProcessSelect';
import { FollowUpStepBadge, useFollowUpStepLabels } from '@/components/FollowUpStepBadge';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EnrolFollowUps, FollowUpHub, OverdueFollowUpBanner } from "@/components/FollowUpHub";
import { FullBackupButton } from "@/components/FullBackupButton";
import { ParserFailedLeads } from "@/components/ParserFailedLeads";
import { WarmFlowDeploy } from "@/components/WarmFlowDeploy";
import { LemlistReviewControl } from "@/components/LemlistReviewControl";
import { canReviewLemlist, type LemlistReview } from "@/lib/lemlist-review";
import { chunks, runPool } from "@/lib/pool";
import { phoneKey } from "@/lib/duplicates";
import { useServerFn } from "@tanstack/react-start";
import { Progress } from "@/components/ui/progress";
import { parseLeadsChunk } from "@/lib/lead-parser.functions";
import { EXCLUSION_LABEL, PARSER_CHUNK, parserDecision, parserScore, type ParserExclusion, type ParserResult } from "@/lib/lead-parser";
import { countImportDuplicates, type ImportDupeStats } from "@/lib/import-dedupe";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { createFileRoute } from "@tanstack/react-router";
import {
  Check,
  Download,
  ThumbsUp,
  ThumbsDown,
  ExternalLink,
  MailSearch,
  Eye,
  History,
  Info,
  ListPlus,
  Loader2,
  Lock,
  Mail,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
  RefreshCw,
  UserMinus,
  UserPlus,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { FollowUpPicker } from "@/components/FollowUpPicker";
import {
  BULK_DELETE_CONFIRM_WORD,
  bulkDeleteStepLabel,
  isBulkDeleteConfirmed,
} from "@/lib/bulk-delete";
import { leadDeleteBlockReason, splitByDeleteGuard } from "@/lib/lead-delete-guard";
import { BUCKET_CLASS, BUCKET_LABEL, followUpBucket, followUpRemainsActive, formatFollowUp, isAssignmentLocked, needsCallbackDate, sortFollowUps } from "@/lib/followups";
import { cn } from "@/lib/utils";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { LeadTimelineSheet } from "@/components/LeadTimelineSheet";
import { LeadEmailButtons } from "@/components/LeadEmailButtons";
import { LeadWhatsAppButton } from "@/components/LeadWhatsAppButton";
import { LeadContactsButton } from "@/components/LeadContactsButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DuplicateLeads } from "@/components/DuplicateLeads";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { canAccess, canAddLeads } from "@/lib/roles";
import { supabase } from "@/integrations/supabase/client";
import { CsvSourcesAnalytics } from "@/components/CsvSourcesAnalytics";
import { InboundCallNow } from "@/components/InboundInbox";
import { FindEmailsDialog, type FindEmailsTarget } from "@/components/FindEmailsDialog";
import { getAgentStatus, getCallingStatus, startCall } from "@/lib/voiso.functions";

export const Route = createFileRoute("/marketing")({
  validateSearch: (s: Record<string, unknown>): { csv?: string; logCall?: string; prospect?: string } => ({
    ...(typeof s['csv']==='string'&&s['csv']?{csv:s['csv']}:{}),
    ...(typeof s['logCall']==='string'&&/^[0-9a-f-]{36}$/i.test(s['logCall'])?{logCall:s['logCall']}:{}),
    ...(typeof s['prospect']==='string'&&/^[0-9a-f-]{36}$/i.test(s['prospect'])?{prospect:s['prospect']}:{}),
  }),
  head: () => ({
    meta: [
      { title: "Prospects — Serving Foxes Ops" },
      {
        name: "description",
        content: "Manage leads, build email lists, export segments and run the call floor.",
      },
      { property: "og:title", content: "Prospects — Serving Foxes Ops" },
      {
        property: "og:description",
        content: "Manage leads, build email lists, export segments and run the call floor.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MarketingPage,
});

type Lead = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  website: string | null;
  source: string | null;
  status: string;
  notes: string | null;
  assigned_to: string | null;
  call_status: string | null;
  last_call_outcome: string | null;
  last_called_at: string | null;
  created_at: string;
  follow_up_at?: string | null;
  follow_up_note?: string | null;
  extra_emails?: string[] | null;
  funding_email_sent_at?: string | null;
  funding_email_sent_by?: string | null;
  energy_email_sent_at?: string | null;
  energy_email_sent_by?: string | null;
  funding_email_count?: number | null;
  energy_email_count?: number | null;
  unread_reply_at?: string | null;
};

type EmailList = { id: string; name: string; description: string | null };
type Member = { id: string; full_name: string | null; email: string };

const UNASSIGNED = "__unassigned__";
const ASSIGNEE_PAGE_SIZES = [100, 250, 500];

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((row) =>
      row.map((cell) => `"${safeCell(cell).replace(/"/g, '""')}"`).join(","),
    )
    .join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadSampleLeadsCsv() {
  downloadCsv("sample-leads.csv", [
    ["full_name", "email", "phone", "company", "job_title", "website"],
    [
      "Amelia Hart",
      "amelia.hart@example.com",
      "+441234567890",
      "Northwind Traders",
      "Marketing Manager",
      "https://northwind.example.com",
    ],
    [
      "Rajesh Kumar",
      "rajesh@example.com",
      "+919876543210",
      "Orbit Systems",
      "Operations Lead",
      "",
    ],
  ]);
}

function humanize(value: string) {
  return value
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// Voiso agent statuses: available/dialer/inbound/outbound/postcall = working, offline/unavailable = not.
const ONLINE_AGENT_STATUSES = new Set(["available", "dialer", "inbound", "outbound", "postcall"]);

async function requestMicPermission() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return true;
  } catch {
    return false;
  }
}


// Returns a browsable URL when a cell value looks like a link, else null.
function asUrl(value: string | null): string | null {
  if (!value) return null;
  const v = value.trim();
  if (/^https?:\/\/\S+$/i.test(v)) return v;
  if (!v.includes("@") && !/\s/.test(v) && /^(www\.|[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,})([/:?#]\S*)?$/i.test(v))
    return `https://${v}`;
  return null;
}

function LinkableCell({ value }: { value: string | null }) {
  if (!value) return <TableCell>—</TableCell>;
  const url = asUrl(value);
  if (!url) return <TableCell>{value}</TableCell>;
  return (
    <TableCell className="max-w-48 truncate">
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-primary hover:underline"
        onClick={(e) => e.stopPropagation()}
      >
        {value}
      </a>
    </TableCell>
  );
}

// Email cell: the best email, plus a badge listing the other emails the finder found.
function EmailCell({ lead }: { lead: Lead }) {
  const extras = (lead.extra_emails ?? []).filter((e) => e && e !== lead.email);
  return (
    <TableCell className="max-w-48">
      <span className="inline-flex max-w-full items-center gap-1.5">
        {lead.email ? (
          <span className="truncate">{lead.email}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
        {extras.length > 0 ? (
          <span
            className="shrink-0 cursor-help rounded-full border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
            title={`Other emails found:\n${extras.join("\n")}`}
          >
            +{extras.length} more
          </span>
        ) : null}
      </span>
    </TableCell>
  );
}

function CallStatusBadge({ status }: { status: string }) {
  const cls =
    status === "called"
      ? "bg-success text-success-foreground"
      : status === "assigned"
        ? "bg-warning text-warning-foreground"
        : undefined; // "new" and "not_called" keep the neutral grey
  return <Badge variant="secondary" className={cls}>{humanize(status)}</Badge>;
}

async function recordLeadEvent(
  leadId: string,
  actorId: string,
  actorName: string | null,
  type: string,
  detail: string | null = null,
) {
  const { error } = await supabase.from("lead_events").insert({
    lead_id: leadId,
    actor_id: actorId,
    actor_name: actorName,
    type,
    detail,
  });
  if (error) console.warn("Could not record lead event:", error.message);
}


type CsvField = "full_name" | "email" | "phone" | "company" | "job_title" | "website";

/** null = not decided yet, -1 = "Don't match this field", otherwise a CSV column index. */
type CsvMapping = Record<CsvField, number | null>;

type CsvDraft = {
  fileName: string;
  header: string[];
  rows: string[][];
  mapping: CsvMapping;
};

const CSV_FIELDS: { key: CsvField; label: string; required?: boolean }[] = [
  { key: "full_name", label: "Full name", required: true },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone", required: true },
  { key: "company", label: "Company" },
  { key: "job_title", label: "Job title" },
  { key: "website", label: "Website" },
];

function emptyCsvMapping(): CsvMapping {
  return { full_name: null, email: null, phone: null, company: null, job_title: null, website: null };
}

function mappingDecidedCount(mapping: CsvMapping): number {
  return CSV_FIELDS.filter((f) => mapping[f.key] !== null).length;
}

function mappingComplete(mapping: CsvMapping): boolean {
  return (
    mappingDecidedCount(mapping) === CSV_FIELDS.length &&
    mapping.full_name !== null &&
    mapping.full_name !== -1 &&
    mapping.phone !== null &&
    mapping.phone !== -1
  );
}

function splitCsvLine(line: string) {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      out.push(current);
      current = "";
    } else current += char;
  }
  out.push(current);
  return out.map((value) => value.trim());
}

function MarketingPage() {
  const { isManager } = useAuth();
  const callSearch=Route.useSearch();
  const [memberView, setMemberView] = useState(Boolean(callSearch.logCall));
  const [hubView,setHubView]=useState(false);
  const asMember = !isManager || memberView;
  return (
    <AppShell
      title={asMember ? "My prospects" : "Prospects"}
      subtitle={
        asMember
          ? "Leads assigned to you"
          : "Leads, email lists and call assignments"
      }
      actions={
        isManager ? (
          <Button
            variant={memberView ? "default" : "outline"}
            onClick={() => setMemberView((value) => !value)}
          >
            {memberView ? "Back to admin view" : "View as team member"}
          </Button>
        ) : undefined
      }
    >
      <div className="mb-4 flex gap-2"><Button size="sm" variant={hubView?"outline":"default"} onClick={()=>setHubView(false)}>Prospects</Button><Button size="sm" variant={hubView?"default":"outline"} onClick={()=>setHubView(true)}>Follow-Up Hub</Button></div>
      {hubView ? <FollowUpHub onLogCall={(id)=>{setHubView(false);setMemberView(true);setTimeout(()=>window.dispatchEvent(new CustomEvent("follow-up-log-call",{detail:id})),100);}}/> : asMember ? <CallerQueue adminPreview={isManager && memberView} /> : <AdminMarketing />}
    </AppShell>
  );
}


type LeadFilters = {
  search: string;
  assignee: string;
  call_status: string;
  lead_status: string;
  source: string;
  outcome: string;
  list: string;
  csv_source?: string;
  lemlist_review?: string;
  contact: string;
  called: string;
  added: string;
  follow_up?: string;
  tz?: string;
  sort?: string;
};

const LEAD_COLUMNS =
  "id, full_name, email, phone, company, job_title, website, source, status, notes, assigned_to, call_status, last_call_outcome, last_called_at, created_at, follow_up_at, follow_up_note, funding_email_sent_at, funding_email_sent_by, energy_email_sent_at, energy_email_sent_by, unread_reply_at, funding_email_count, energy_email_count";

async function fetchLeadsPage(filters: Partial<LeadFilters>, limit: number, offset: number) {
  const { data, error } = await supabase.rpc("search_leads", {
    p_filters: filters,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  const rows = (data ?? []) as unknown as (Lead & { total_count: number })[];
  return { rows: rows as Lead[], total: rows.length ? Number(rows[0]!.total_count) : 0 };
}

async function fetchLeadsByIds(ids: string[]) {
  const out: Lead[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("leads")
      .select(LEAD_COLUMNS)
      .in("id", ids.slice(i, i + 200));
    if (error) throw error;
    out.push(...((data ?? []) as Lead[]));
  }
  return out;
}

async function fetchListLeads(listId: string, max = Number.POSITIVE_INFINITY) {
  const out: Lead[] = [];
  const size = 1000;
  for (let page = 0; out.length < max; page++) {
    const { data, error } = await supabase
      .from("email_list_members")
      .select(`lead:leads(${LEAD_COLUMNS})`)
      .eq("list_id", listId)
      .order("created_at", { ascending: false })
      .range(page * size, page * size + size - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as { lead: Lead | null }[];
    rows.forEach((row) => row.lead && out.push(row.lead));
    if (rows.length < size) break;
  }
  return out.slice(0, max);
}

function ReplyBadge({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title="This lead replied to an email. Open the timeline to read it, then click Mark reply as read."
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground"
    >
      <Mail className="size-3" /> Reply
    </button>
  );
}

const LOCKED_MESSAGE = "This lead has a follow-up waiting, so it stays with its member until the follow-up is done.";

async function callAssignLeads(ids: string[], memberId: string | null, override: boolean) {
  const { data, error } = await supabase.rpc("assign_leads", {
    p_ids: ids,
    p_member: memberId as string,
    p_override: override,
  });
  if (error) throw error;
  const r = (data ?? {}) as { moved?: number; locked?: string[] };
  return { moved: r.moved ?? 0, locked: r.locked ?? [] };
}

const LeadRow = memo(function LeadRow({
  lead,
  checked,
  members,
  onToggle,
  onDetail,
  onEdit,
  onDelete,
  onAssign,
  review,
}: {
  lead: Lead;
  checked: boolean;
  members: Member[];
  onToggle: (leadId: string, checked: boolean) => void;
  onDetail: (lead: Lead) => void;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
  onAssign: (leadId: string, memberId: string | null) => void;
  review?: { value: LemlistReview; disabled: boolean; onChange: (value: LemlistReview) => void } | undefined;
}) {
  return (
    <TableRow className={lead.unread_reply_at ? "bg-primary/10 hover:bg-primary/15" : undefined}>
      <TableCell>
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onToggle(lead.id, value === true)}
        />
      </TableCell>
      <TableCell className="font-medium">
        <span className="inline-flex items-center gap-1.5">
          <button type="button" className="text-left hover:underline" onClick={() => onDetail(lead)}>
            {lead.full_name}
          </button>
          {lead.unread_reply_at ? <ReplyBadge onClick={() => onDetail(lead)} /> : null}
          {asUrl(lead.full_name) ? (
            <a
              href={asUrl(lead.full_name)!}
              target="_blank"
              rel="noreferrer"
              title="Open link in new tab"
              aria-label={`Open ${lead.full_name} in new tab`}
              className="shrink-0 text-muted-foreground transition-colors hover:text-primary"
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink className="size-3.5" />
            </a>
          ) : null}
        </span>
      </TableCell>
      <EmailCell lead={lead} />
      <LinkableCell value={lead.phone} />
      <LinkableCell value={lead.company} />
      <TableCell className="max-w-40 truncate">
        {lead.website ? (
          <a
            href={/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`}
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {lead.website.replace(/^https?:\/\//i, "")}
          </a>
        ) : (
          "—"
        )}
      </TableCell>
      {review ? <TableCell><LemlistReviewControl name={lead.full_name} {...review} /></TableCell> : null}
      <TableCell>
        <div className="flex items-center gap-1">
        <Select
          value={lead.assigned_to ?? UNASSIGNED}
          onValueChange={(value) => onAssign(lead.id, value === UNASSIGNED ? null : value)}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Unassigned" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
            {members.map((member) => (
              <SelectItem key={member.id} value={member.id}>
                {member.full_name ?? member.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {isAssignmentLocked(lead) ? (
          <span
            title={`Follow-up waiting (${formatFollowUp(lead.follow_up_at!)}) — stays with this member until it's done`}
            aria-label="Assignment locked: follow-up waiting"
            className="text-warning"
          >
            <Lock className="size-3.5" />
          </span>
        ) : null}
        </div>
      </TableCell>
      <TableCell>
        <CallStatusBadge status={lead.call_status ?? "new"} />
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-1">
          <LeadEmailButtons lead={lead} />
          <LeadWhatsAppButton lead={lead} />
          <LeadContactsButton lead={lead} />
          <button
            type="button"
            title="Lead details & timeline"
            aria-label={`Timeline for ${lead.full_name}`}
            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={() => onDetail(lead)}
          >
            <History className="size-4" />
          </button>
          <button
            type="button"
            title="Edit lead"
            aria-label={`Edit ${lead.full_name}`}
            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={() => onEdit(lead)}
          >
            <Pencil className="size-4" />
          </button>
          {(() => {
            const blockReason = leadDeleteBlockReason(lead);
            return (
              <button
                type="button"
                title={blockReason ?? "Delete lead"}
                aria-label={`Delete ${lead.full_name}`}
                disabled={Boolean(blockReason)}
                className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                onClick={() => onDelete(lead)}
              >
                <Trash2 className="size-4" />
              </button>
            );
          })()}
        </div>
      </TableCell>
    </TableRow>
  );
});



function AdminMarketing() {
  const queryClient = useQueryClient();
  const { user, profile, role, isAdmin } = useAuth();
  const mayAddLeads = canAddLeads(role);
  const canFind = canAccess(role, "email-finder");
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);

  const [addOpen, setAddOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [targetList, setTargetList] = useState("");
  const [bulkAssignee, setBulkAssignee] = useState("");
  const [deleteTargets, setDeleteTargets] = useState<Lead[] | null>(null);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deleteAllStep, setDeleteAllStep] = useState<0 | 1 | 2 | 3>(0);
  const [deleteAllConfirm, setDeleteAllConfirm] = useState("");
  const [assigneeView, setAssigneeView] = useState<Member | null>(null);
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [assigneePage, setAssigneePage] = useState(0);
  const [assigneePageSize, setAssigneePageSize] = useState(100);
  const [assigneeShowFilters, setAssigneeShowFilters] = useState(false);
  const [assigneeFilters, setAssigneeFilters] = useState({
    call_status: "all",
    outcome: "all",
    called: "all",
    lead_status: "all",
    source: "all",
    list: "all",
    contact: "all",
    added: "all",
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [csvDraft, setCsvDraft] = useState<CsvDraft | null>(null);
  const [csvStep, setCsvStep] = useState<2 | 3>(2);
  const [dupStats, setDupStats] = useState<ImportDupeStats | null>(null);
  const [existingKeys, setExistingKeys] = useState<Set<string>>(new Set());
  const [existingChoice, setExistingChoice] = useState<"skip" | "import" | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [csvPickOpen, setCsvPickOpen] = useState(false);
  const [csvDragOver, setCsvDragOver] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    company: "",
    job_title: "",
    website: "",
    source: "manual",
    notes: "",
  });
  const [editLead, setEditLead] = useState<Lead | null>(null);
  const [detailLead, setDetailLead] = useState<Lead | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    company: "",
    job_title: "",
    website: "",
    source: "",
    notes: "",
  });
  const [newList, setNewList] = useState({ name: "", description: "" });
  const [previewList, setPreviewList] = useState<EmailList | null>(null);
  const [filterAssignee, setFilterAssignee] = useState("all");
  const [filterCallStatus, setFilterCallStatus] = useState("all");
  const [filterLeadStatus, setFilterLeadStatus] = useState("all");
  const [filterSource, setFilterSource] = useState("all");
  const [filterOutcome, setFilterOutcome] = useState("all");
  const [filterList, setFilterList] = useState("all");
  const routeSearch = Route.useSearch();
  useEffect(() => {
    if (!routeSearch.prospect) return;
    let active = true;
    void supabase.from('leads').select('*').eq('id', routeSearch.prospect).maybeSingle().then(result => {
      if (active && result.data) setDetailLead(result.data);
    });
    return () => { active = false; };
  }, [routeSearch.prospect]);
  const [filterCsv, setFilterCsv] = useState(routeSearch.csv ?? "all");
  const [filterLemlistReview, setFilterLemlistReview] = useState("all");
  const [tab, setTab] = useState("leads");
  const [csvView, setCsvView] = useState<"leads" | "duplicates">("leads");
  const [filterContact, setFilterContact] = useState("all");
  const [filterCalled, setFilterCalled] = useState("all");
  const [filterAdded, setFilterAdded] = useState("all");
  const [filterFollowUp, setFilterFollowUp] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [pageSize, setPageSize] = useState(100);
  const [quickCount, setQuickCount] = useState("10");
  const [pickFrom, setPickFrom] = useState("");
  const [findTarget, setFindTarget] = useState<FindEmailsTarget | null>(null);
  const [knownOwners, setKnownOwners] = useState<Record<string, string | null>>({});

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: csvSources = [], isFetching: csvSourcesFetching, refetch: refetchCsvSources } = useQuery({
    queryKey: ["csv-sources-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("csv_sources" as never)
        .select("id, label, csv_source_leads(count)")
        .is("deleting_at" as never, null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data ?? []) as unknown as { id: string; label: string; csv_source_leads?: { count: number }[] }[];
      // A CSV group with zero leads is removed from the list; a group stays as
      // long as at least one lead is tagged to it.
      return rows.filter((s) => (s.csv_source_leads?.[0]?.count ?? 0) > 0);
    },
  });

  // If the selected CSV isn't in the cached list, refetch once before deciding
  // it was removed — a just-imported CSV may simply be missing from a stale list.
  const csvRecheckedFor = useRef<string | null>(null);
  const reviewEnabled = canReviewLemlist(role, csvSources.find((s) => s.id === filterCsv)?.label);
  useEffect(() => {
    setSelected([]);
    setFilterLemlistReview("all");
  }, [filterCsv]);
  useEffect(() => {
    if (filterCsv === "all" || filterCsv === "__in_none__") return;
    if (csvSources.some((s) => s.id === filterCsv)) return;
    if (csvSourcesFetching) return;
    if (csvRecheckedFor.current !== filterCsv) {
      csvRecheckedFor.current = filterCsv;
      void refetchCsvSources();
      return;
    }
    setFilterCsv("all");
  }, [csvSources, filterCsv, csvSourcesFetching, refetchCsvSources]);

  const pickLeads = async (owner: string) => {
    const count = Math.min(5000, Math.max(1, Number.parseInt(quickCount, 10) || 0));
    // Respect the filters on screen, but only pick leads with the requested owner.
    const { data, error } = await supabase.rpc("search_leads", {
      p_filters: { ...leadFilters, assignee: owner },
      p_limit: count,
      p_offset: 0,
    } as never);
    if (error) {
      toast.error(error.message);
      return;
    }
    const rows = (data ?? []) as unknown as { id: string; assigned_to: string | null }[];
    const want = owner === UNASSIGNED ? null : owner;
    const picked = rows.filter((r) => (r.assigned_to ?? null) === want);
    if (picked.length === 0) {
      toast.info(want ? "That caller has no leads matching these filters" : "No unassigned leads match these filters");
      return;
    }
    setKnownOwners((prev) => {
      const next = { ...prev };
      for (const r of picked) next[r.id] = r.assigned_to ?? null;
      return next;
    });
    // Show the matching view so the ticked leads are the ones on screen.
    setFilterAssignee(owner);
    setSelected(picked.map((r) => r.id));
    setBulkAssignee("");
    toast.success(`Selected ${picked.length} ${want ? "of that caller's" : "unassigned"} leads`);
  };


  const { data: lists = [] } = useQuery({
    queryKey: ["email-lists"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("email_lists")
        .select("id, name, description")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as EmailList[];
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["approved-members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .eq("status", "approved");
      if (error) throw error;
      return data as Member[];
    },
  });

  const { data: listCounts = new Map<string, number>() } = useQuery({
    queryKey: ["email-list-members", "counts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("email_list_counts");
      if (error) throw error;
      return new Map(
        ((data ?? []) as unknown as { list_id: string; total: number }[]).map((row) => [
          row.list_id,
          Number(row.total),
        ]),
      );
    },
  });

  const createLead = useMutation({
    mutationFn: async (values: typeof form) => {
      if (!values.full_name.trim()) throw new Error("A name is required.");
      if (!user?.id) throw new Error("You must be signed in.");
      const { data, error } = await supabase
        .from("leads")
        .insert({
          full_name: values.full_name.trim(),
          email: values.email.trim() || null,
          phone: values.phone.trim() || null,
          company: values.company.trim() || null,
          job_title: values.job_title.trim() || null,
          website: values.website.trim() || null,
          source: values.source.trim() || "manual",
          notes: values.notes.trim() || null,
          created_by: user.id,
        })
        .select("id")
        .single();
      if (error) throw error;
      await recordLeadEvent(
        data.id,
        user.id,
        profile?.full_name ?? profile?.email ?? null,
        "created",
      );
    },
    onSuccess: () => {
      toast.success("Lead added");
      setAddOpen(false);
      setForm({
        full_name: "",
        email: "",
        phone: "",
        company: "",
        job_title: "",
        website: "",
        source: "manual",
        notes: "",
      });
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateLead = useMutation({
    mutationFn: async () => {
      if (!editLead) throw new Error("No lead selected.");
      if (!editForm.full_name.trim()) throw new Error("A name is required.");
      const { error } = await supabase
        .from("leads")
        .update({
          full_name: editForm.full_name.trim(),
          email: editForm.email.trim() || null,
          phone: editForm.phone.trim() || null,
          company: editForm.company.trim() || null,
          job_title: editForm.job_title.trim() || null,
          website: editForm.website.trim() || null,
          source: editForm.source.trim() || null,
          notes: editForm.notes.trim() || null,
        })
        .eq("id", editLead.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Lead updated");
      setEditLead(null);
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const parseChunk = useServerFn(parseLeadsChunk);
  const [parseProgress, setParseProgress] = useState<{ done: number; total: number } | null>(null);
  const [importSummary, setImportSummary] = useState<{
    fileName: string; total: number; saved: number; followUps: number; skipped: number;
    excluded: { row: Record<string, string | null>; reason: ParserExclusion }[];
  } | null>(null);
  const importCsv = useMutation({
    mutationFn: async ({ draft, skipExisting }: { draft: CsvDraft; skipExisting: boolean }) => {
      const col = (row: string[], index: number | null) =>
        index !== null && index >= 0 && row[index] ? row[index]!.trim() : null;
      const m = draft.mapping;
      const hIdx = (re: RegExp) => draft.header.findIndex((h) => re.test(h.trim()));
      const nIdx = hIdx(/company.?(no|number|reg)|^crn$|registration.?number/i);
      const cIdx = hIdx(/^country$/i);
      const numberCol = (row: string[]) => col(row, nIdx);
      const countryCol = (row: string[]) => col(row, cIdx);
      const rawPayload = draft.rows
        .map((row) => ({
          full_name:
            col(row, m.full_name) ?? col(row, m.email) ?? "Unknown",
          email: col(row, m.email),
          phone: col(row, m.phone),
          company: col(row, m.company),
          job_title: col(row, m.job_title),
          website: col(row, m.website),
          number: numberCol(row),
          country: countryCol(row),
          phone_type: null as string | null, ch_status: null as string | null, ch_number: null as string | null,
          parser_score: null as number | null, parser_route: null as string | null,
          source: `csv:${draft.fileName}`,
          created_by: user?.id ?? null,
        }))
        .filter((row) => row.full_name || row.email);
      // When the admin chose "Don't import" for rows already in Leads, drop them here.
      const payload = skipExisting
        ? rawPayload.filter((row) => {
            const key = phoneKey(row.phone);
            return !key || !existingKeys.has(key);
          })
        : rawPayload;
      const skipped = rawPayload.length - payload.length;
      if (payload.length === 0) throw new Error("No usable rows found.");
      // Follow-ups and call-backs keep their current behaviour and skip the parser.
      const followUpKeys = new Set<string>();
      const phones = payload.map((r) => r.phone).filter((v): v is string => !!v);
      for (const batch of chunks(phones, 1000)) {
        const { data, error } = await supabase.rpc("follow_up_import_phones" as never, { p_phones: batch } as never);
        if (error) throw new Error(`Import stopped: ${error.message}`);
        for (const k of (data ?? []) as string[]) { const key = phoneKey(k); if (key) followUpKeys.add(key); }
      }
      const isFollowUp = (r: (typeof payload)[number]) => { const k = phoneKey(r.phone); return !!k && followUpKeys.has(k); };
      const followUpRows = payload.filter(isFollowUp);
      const toParse = payload.filter((r) => !isFollowUp(r));
      // Every other row goes through the Lead Parser before anything is saved.
      const results: ParserResult[] = [];
      setParseProgress({ done: 0, total: toParse.length });
      try {
        for (const part of chunks(toParse, PARSER_CHUNK)) {
          const res = await parseChunk({ data: { leads: part.map((r) => ({
            name: (r.company ?? r.full_name ?? "").slice(0, 500),
            ...(r.number ? { number: r.number } : {}),
            ...(r.email ? { email: r.email } : {}),
            ...(r.phone ? { phone: r.phone } : {}),
            ...(r.website ? { website: r.website } : {}),
            ...(r.country ? { country: r.country } : {}),
          })) } });
          if ("error" in res) throw new Error(`Import stopped — nothing was saved. ${res.error} Please try again later.`);
          results.push(...res.results);
          setParseProgress({ done: results.length, total: toParse.length });
        }
      } finally {
        setParseProgress(null);
      }
      const excluded: { row: Record<string, string | null>; reason: ParserExclusion }[] = [];
      const verified: typeof payload = [];
      toParse.forEach((r, i) => {
        const res = results[i];
        const d = parserDecision(res);
        if (!d.keep) { excluded.push({ row: { full_name: r.full_name, company: r.company, email: r.email, phone: r.phone, website: r.website, ch_status: res?.ch_status ?? null, parser_reason: res?.reason ?? null, how_to_fix: res?.how_to_fix ?? null }, reason: d.reason }); return; }
        verified.push({ ...r, phone: res!.phone_e164!, phone_type: res!.phone_type ?? null, ch_status: res!.ch_status ?? null, ch_number: res!.ch_number ?? null, parser_score: parserScore(res!.score), parser_route: res!.route ?? null });
      });
      const strip = ({ number: _n, country: _c, ...rest }: (typeof payload)[number]) => rest;
      const saveRows = [...followUpRows, ...verified].map(strip);
      const summaryBase = { fileName: draft.fileName, total: draft.rows.length, followUps: followUpRows.length, skipped, excluded };
      if (saveRows.length === 0) return { done: 0, skipped, summary: { ...summaryBase, saved: 0 } };
      const payloadToSave = saveRows;
      const actorName = profile?.full_name ?? profile?.email ?? null;
      const CHUNK = 500;
      const toastId = toast.loading(`Saving 0 of ${payloadToSave.length}…`);
      let done = 0;
      // Tag every imported lead with a CSV source so it appears in Data Analytics → By CSV.
      const { data: src } = await supabase
        .from("csv_sources" as never)
        .insert({ label: draft.fileName.replace(/\.csv$/i, ""), file_name: draft.fileName, total_rows: draft.rows.length } as never)
        .select("id")
        .single();
      const sourceId = (src as { id: string } | null)?.id ?? null;
      try {
        await runPool(chunks(payloadToSave, CHUNK), 3, async (chunk) => {
          const { data, error } = await supabase.from("leads").insert(chunk).select("id");
          if (error) throw new Error(`Stopped after ${done} leads: ${error.message}`);
          if (sourceId) {
            const links = (data as { id: string }[]).map((row) => ({ source_id: sourceId, lead_id: row.id }));
            const { error: linkError } = await supabase.from("csv_source_leads" as never).insert(links as never);
            if (linkError) console.warn("Could not tag CSV source:", linkError.message);
          }
          if (user?.id) {
            const events = (data as { id: string }[]).map((row) => ({
              lead_id: row.id,
              actor_id: user.id,
              actor_name: actorName,
              type: "created",
              detail: null,
            }));
            const { error: eventsError } = await supabase.from("lead_events").insert(events);
            if (eventsError) console.warn("Could not record lead events:", eventsError.message);
          }
          done += chunk.length;
          toast.loading(`Saving ${done} of ${payloadToSave.length}…`, { id: toastId });
        });
      } finally {
        toast.dismiss(toastId);
        if (sourceId) {
          if (done === 0) {
            // Nothing was imported, so the CSV group would sit at zero leads —
            // remove it instead of leaving an empty entry.
            await supabase.from("csv_sources" as never).delete().eq("id", sourceId);
          } else {
            await supabase.from("csv_sources" as never).update({ created_rows: done } as never).eq("id", sourceId);
          }
        }
      }
      return { done, skipped, summary: { ...summaryBase, saved: done } };
    },
    onSuccess: ({ summary }) => {
      setImportSummary(summary);
      setCsvDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["csv-sources-list"] });
      void queryClient.invalidateQueries({ queryKey: ["csv-source-analytics"] });
    },
    onError: (error: Error) => {
      toast.error(error.message);
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["csv-sources-list"] });
    },
  });

  const openCsvFile = async (file: File): Promise<boolean> => {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) {
      toast.error("That file has no rows.");
      return false;
    }
    const header = splitCsvLine(lines[0]!);
    const rows = lines.slice(1).map((line) => splitCsvLine(line));
    setCsvDraft({
      fileName: file.name,
      header,
      rows,
      mapping: emptyCsvMapping(),
    });
    setCsvStep(2);
    setDupStats(null);
    setExistingChoice(null);
    return true;
  };

  const checkCsvDuplicates = async (draft: CsvDraft) => {
    setStatsLoading(true);
    try {
      const phones = draft.rows.map((row) => {
        const idx = draft.mapping.phone;
        return idx !== null && idx >= 0 && row[idx] ? row[idx]!.trim() : null;
      });
      const existing = new Set<string>();
      for (const batch of chunks(phones.filter((p): p is string => p !== null), 1000)) {
        const { data, error } = await supabase.rpc("existing_phones" as never, { p_phones: batch } as never);
        if (error) throw error;
        for (const key of (data ?? []) as string[]) existing.add(key);
      }
      setDupStats(countImportDuplicates(phones, existing));
      setExistingKeys(existing);
      setCsvStep(3);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setStatsLoading(false);
    }
  };

  const assignLead = useMutation({
    mutationFn: async ({ leadId, memberId }: { leadId: string; memberId: string | null }) => {
      const first = await callAssignLeads([leadId], memberId, false);
      if (first.locked.length === 0) return;
      if (role !== "admin") throw new Error(LOCKED_MESSAGE);
      if (!window.confirm("This lead has a follow-up waiting, so it normally stays with its member until the follow-up is done.\n\nMove it anyway?")) {
        throw new Error("Kept with its member — follow-up waiting.");
      }
      await callAssignLeads([leadId], memberId, true);
    },
    onSuccess: () => {
      toast.success("Assignment updated");
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reviewLeads = useMutation({
    mutationFn: async ({ ids, value }: { ids: string[]; value: LemlistReview }) => {
      let changed = 0;
      for (const batch of chunks(ids, 1000)) {
        const { data, error } = await supabase.rpc("review_lemlist_leads", { p_ids: batch, p_review: value as string });
        if (error) throw error;
        changed += data ?? 0;
      }
      return changed;
    },
    onSuccess: (changed) => {
      toast.success(`${changed} lemlist review${changed === 1 ? "" : "s"} updated`);
      setSelected([]);
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["lemlist-review"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
    },
  });

  const bulkAssign = useMutation({
    mutationFn: async ({ leadIds, memberId }: { leadIds: string[]; memberId: string | null }) => {
      if (leadIds.length === 0) throw new Error("Select at least one lead.");
      let moved = 0;
      let locked: string[] = [];
      for (const batch of chunks(leadIds, 1000)) {
        const r = await callAssignLeads(batch, memberId, false);
        moved += r.moved;
        locked = locked.concat(r.locked);
      }
      if (
        locked.length > 0 &&
        role === "admin" &&
        window.confirm(
          `${locked.length} of these lead(s) have a follow-up waiting, so they stayed with their member.\n\nMove them too?`,
        )
      ) {
        for (const batch of chunks(locked, 1000)) moved += (await callAssignLeads(batch, memberId, true)).moved;
        locked = [];
      }
      return { moved, kept: locked.length };
    },
    onSuccess: ({ moved, kept }, vars) => {
      const done = vars.memberId ? `${moved} leads assigned` : `${moved} leads unassigned`;
      if (kept > 0) toast.warning(`${done} · ${kept} kept with their member (follow-up waiting)`);
      else toast.success(done);
      setSelected([]);
      setBulkAssignee("");
      setPickFrom("");
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteLeads = useMutation({
    mutationFn: async (leadIds: string[]) => {
      if (leadIds.length === 0) throw new Error("Select at least one lead.");
      for (let i = 0; i < leadIds.length; i += 1000) {
        const { error } = await supabase.from("leads").delete().in("id", leadIds.slice(i, i + 1000));
        if (error) throw error;
      }
      return leadIds.length;
    },
    onSuccess: (count) => {
      toast.success(`${count} lead${count === 1 ? "" : "s"} deleted`);
      setSelected((prev) => prev.filter((id) => !deleteTargets?.some((l) => l.id === id)));
      setDeleteTargets(null);
      setDeleteStep(1);
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
      void queryClient.invalidateQueries({ queryKey: ["email-list-members"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteAllFiltered = useMutation({
    mutationFn: async (typed: string) => {
      // Only reachable from the third confirmation screen, where the admin has
      // typed the confirmation word. Refuse if that didn't happen.
      if (!isBulkDeleteConfirmed(typed)) {
        throw new Error(`Type ${BULK_DELETE_CONFIRM_WORD} to confirm.`);
      }
      // Collect every id matching the on-screen filters, skipping leads the
      // delete guard protects (future follow-up or Interested/Callback outcome),
      // then delete in chunks.
      const ids: string[] = [];
      let skipped = 0;
      const pageSize = 5000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.rpc("search_leads", {
          p_filters: leadFilters,
          p_limit: pageSize,
          p_offset: offset,
        } as never);
        if (error) throw error;
        const rows = (data ?? []) as unknown as {
          id: string;
          follow_up_at: string | null;
          last_call_outcome: string | null;
        }[];
        for (const r of rows) {
          if (leadDeleteBlockReason(r)) skipped += 1;
          else ids.push(r.id);
        }
        if (rows.length < pageSize) break;
      }
      if (ids.length === 0) {
        throw new Error(
          skipped > 0
            ? `All ${skipped.toLocaleString()} matching leads are protected (future follow-up or Interested/Callback outcome).`
            : "No leads match these filters.",
        );
      }
      if (skipped > 0) {
        toast.info(`${skipped.toLocaleString()} protected leads will be kept.`);
      }
      let done = 0;
      for (let i = 0; i < ids.length; i += 1000) {
        const { error } = await supabase.from("leads").delete().in("id", ids.slice(i, i + 1000));
        if (error) throw error;
        done += Math.min(1000, ids.length - i);
        if (ids.length > 1000) toast.info(`Deleting… ${done.toLocaleString()} of ${ids.length.toLocaleString()}`);
      }
      return ids.length;
    },
    onSuccess: (count) => {
      toast.success(`${count.toLocaleString()} leads deleted`);
      setDeleteAllStep(0);
      setDeleteAllConfirm("");
      setSelected([]);
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
      void queryClient.invalidateQueries({ queryKey: ["email-list-members"] });
    },
    onError: (error: Error) => {
      setDeleteAllStep(0);
      setDeleteAllConfirm("");
      toast.error(error.message);
    },
  });

  const createList = useMutation({
    mutationFn: async () => {
      if (!newList.name.trim()) throw new Error("Name the list first.");
      const { error } = await supabase.from("email_lists").insert({
        name: newList.name.trim(),
        description: newList.description.trim() || null,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("List created");
      setNewList({ name: "", description: "" });
      void queryClient.invalidateQueries({ queryKey: ["email-lists"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const addToList = useMutation({
    mutationFn: async () => {
      if (!targetList) throw new Error("Pick a list.");
      const { error } = await supabase.from("email_list_members").upsert(
        selected.map((leadId) => ({ list_id: targetList, lead_id: leadId })),
        { onConflict: "list_id,lead_id", ignoreDuplicates: true },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${selected.length} leads added to the list`);
      setListOpen(false);
      setSelected([]);
      void queryClient.invalidateQueries({ queryKey: ["email-list-members"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const leadFilters = useMemo<LeadFilters>(
    () => ({
      search: debouncedSearch,
      assignee: filterAssignee,
      call_status: filterCallStatus,
      lead_status: filterLeadStatus,
      source: filterSource,
      outcome: filterOutcome,
      list: filterList,
      csv_source: filterCsv,
      lemlist_review: reviewEnabled ? filterLemlistReview : "all",
      contact: filterContact,
      called: filterCalled,
      added: filterAdded,
      follow_up: filterFollowUp,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    }),
    [
      debouncedSearch,
      filterAssignee,
      filterCallStatus,
      filterLeadStatus,
      filterSource,
      filterOutcome,
      filterList,
      filterCsv,
      filterLemlistReview,
      reviewEnabled,
      filterContact,
      filterCalled,
      filterAdded,
      filterFollowUp,
    ],
  );

  useEffect(() => {
    setPage(1);
  }, [leadFilters, pageSize]);

  const { data: pageData, isLoading, isFetching: pageFetching } = useQuery({
    queryKey: ["leads", "page", leadFilters, page, pageSize],
    refetchInterval: 30_000,
    queryFn: () => fetchLeadsPage(leadFilters, pageSize, (page - 1) * pageSize),
    placeholderData: keepPreviousData,
  });
  const pagedLeads = pageData?.rows ?? [];
  const { data: reviews = {}, isFetching: reviewsFetching } = useQuery({
    queryKey: ["lemlist-review", pagedLeads.map((lead) => lead.id)],
    enabled: reviewEnabled && pagedLeads.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("id, lemlist_review").in("id", pagedLeads.map((lead) => lead.id));
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((lead) => [lead.id, lead.lemlist_review as LemlistReview]));
    },
  });
  useEffect(() => {
    if (pagedLeads.length === 0) return;
    setKnownOwners((prev) => {
      const next = { ...prev };
      for (const l of pagedLeads) next[l.id] = l.assigned_to ?? null;
      return next;
    });
  }, [pagedLeads]);
  const filteredTotal = pageData?.total ?? 0;
  const {data:sharedSteps={}}=useFollowUpStepLabels(pagedLeads.map(l=>l.id));

  const { data: unreadReplies = 0 } = useQuery({
    queryKey: ["leads", "unread-replies"],
    refetchInterval: 60_000,
    queryFn: async () => (await fetchLeadsPage({ contact: "unread_reply" }, 1, 0)).total,
  });

  const { data: leadOptions } = useQuery({
    queryKey: ["leads", "options"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("lead_filter_options");
      if (error) throw error;
      return data as unknown as {
        statuses: string[];
        sources: string[];
        outcomes: string[];
        total: number;
        unassigned: number;
      };
    },
  });
  const totalLeads = leadOptions?.total ?? 0;
  const leadStatusOptions = leadOptions?.statuses ?? [];
  const sourceOptions = leadOptions?.sources ?? [];
  const outcomeOptions = leadOptions?.outcomes ?? [];

  const { data: callerStats = new Map<string, { total: number; to_call: number; called: number }>() } =
    useQuery({
      queryKey: ["leads", "caller-stats"],
      queryFn: async () => {
        const { data, error } = await supabase.rpc("lead_caller_stats");
        if (error) throw error;
        return new Map(
          (
            (data ?? []) as unknown as {
              assigned_to: string;
              total: number;
              to_call: number;
              called: number;
            }[]
          ).map((row) => [
            row.assigned_to,
            { total: Number(row.total), to_call: Number(row.to_call), called: Number(row.called) },
          ]),
        );
      },
    });

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedWithCaller = useMemo(
    () => selected.filter((id) => knownOwners[id]),
    [selected, knownOwners],
  );
  const pageCount = Math.max(1, Math.ceil(filteredTotal / pageSize));
  const safePage = Math.min(page, pageCount);

  const toggleLead = useCallback((leadId: string, isChecked: boolean) => {
    setSelected((prev) => (isChecked ? [...prev, leadId] : prev.filter((id) => id !== leadId)));
  }, []);

  const openEditLead = useCallback((lead: Lead) => {
    setEditLead(lead);
    setEditForm({
      full_name: lead.full_name ?? "",
      email: lead.email ?? "",
      phone: lead.phone ?? "",
      company: lead.company ?? "",
      job_title: lead.job_title ?? "",
      website: lead.website ?? "",
      source: lead.source ?? "",
      notes: lead.notes ?? "",
    });
  }, []);

  const openDeleteLead = useCallback((lead: Lead) => {
    setDeleteTargets([lead]);
    setDeleteStep(1);
  }, []);

  const assignLeadTo = useCallback(
    (leadId: string, memberId: string | null) => {
      assignLead.mutate({ leadId, memberId });
    },
    [assignLead],
  );




  const activeFilterCount = [
    filterAssignee,
    filterCallStatus,
    filterLeadStatus,
    filterSource,
    filterOutcome,
    filterList,
    filterContact,
    filterCalled,
    filterAdded,
    filterFollowUp,
    filterLemlistReview,
  ].filter((value) => value !== "all").length;

  const filtersActive = activeFilterCount > 0 || search.trim() !== "";

  const { data: assigneeData } = useQuery({
    queryKey: [
      "leads",
      "assignee",
      assigneeView?.id,
      assigneeSearch.trim(),
      assigneePage,
      assigneePageSize,
      assigneeFilters,
    ],
    enabled: assigneeView !== null,
    placeholderData: keepPreviousData,
    queryFn: () =>
      fetchLeadsPage(
        {
          ...assigneeFilters,
          assignee: assigneeView!.id,
          search: assigneeSearch.trim(),
        } as LeadFilters,
        assigneePageSize,
        assigneePage * assigneePageSize,
      ),
  });
  const assigneePageRows = assigneeData?.rows ?? [];
  const assigneeFilteredCount = assigneeData?.total ?? 0;
  const assigneeTotal = assigneeView ? (callerStats.get(assigneeView.id)?.total ?? 0) : 0;
  const assigneeActiveFilters = Object.values(assigneeFilters).filter((v) => v !== "all").length;
  const setAssigneeFilter = (key: keyof typeof assigneeFilters, value: string) => {
    setAssigneeFilters((prev) => ({ ...prev, [key]: value }));
    setAssigneePage(0);
  };
  const clearAssigneeFilters = () => {
    setAssigneeFilters({
      call_status: "all",
      outcome: "all",
      called: "all",
      lead_status: "all",
      source: "all",
      list: "all",
      contact: "all",
      added: "all",
    });
    setAssigneePage(0);
  };

  const { data: previewLeads = [], isLoading: previewLoading } = useQuery({
    queryKey: ["email-list-members", "preview", previewList?.id],
    enabled: previewList !== null,
    queryFn: () => fetchListLeads(previewList!.id, 200),
  });

  function clearFilters() {
    setFilterAssignee("all");
    setFilterCallStatus("all");
    setFilterLeadStatus("all");
    setFilterSource("all");
    setFilterOutcome("all");
    setFilterList("all");
    setFilterContact("all");
    setFilterCalled("all");
    setFilterAdded("all");
    setFilterFollowUp("all");
    setFilterLemlistReview("all");
    setSearch("");
    setPickFrom("");
  }

  const presets: { label: string; apply: () => void; active: boolean }[] = [
    {
      label: "Unassigned",
      active: filterAssignee === UNASSIGNED && activeFilterCount === 1,
      apply: () => {
        clearFilters();
        setFilterAssignee(UNASSIGNED);
      },
    },
    {
      label: "To call",
      active: filterCallStatus === "assigned" && activeFilterCount === 1,
      apply: () => {
        clearFilters();
        setFilterCallStatus("assigned");
      },
    },
    {
      label: "Never called",
      active: filterCalled === "never" && activeFilterCount === 1,
      apply: () => {
        clearFilters();
        setFilterCalled("never");
      },
    },
    {
      label: "Needs follow-up",
      active: filterCalled === "stale" && activeFilterCount === 1,
      apply: () => {
        clearFilters();
        setFilterCalled("stale");
      },
    },
    {
      label: "Not in any list",
      active: filterList === "__in_none__" && activeFilterCount === 1,
      apply: () => {
        clearFilters();
        setFilterList("__in_none__");
      },
    },
    {
      label: "Added this week",
      active: filterAdded === "7" && activeFilterCount === 1,
      apply: () => {
        clearFilters();
        setFilterAdded("7");
      },
    },
  ];

  const toCsvRows = (items: Lead[]) => [
    ["Name", "Email", "Phone", "Company", "Job title", "Website", "Source"],
    ...items.map((lead) => [
      lead.full_name,
      lead.email ?? "",
      lead.phone ?? "",
      lead.company ?? "",
      lead.job_title ?? "",
      lead.website ?? "",
      lead.source ?? "",
    ]),
  ];

  async function exportList(list: EmailList) {
    try {
      const items = await fetchListLeads(list.id);
      if (items.length === 0) {
        toast.error("That list has no leads yet.");
        return;
      }
      downloadCsv(`${list.name.replace(/\W+/g, "-").toLowerCase()}.csv`, toCsvRows(items));
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function exportSelected() {
    if (selected.length === 0) {
      toast.error("Select some leads first.");
      return;
    }
    try {
      downloadCsv("selected-leads.csv", toCsvRows(await fetchLeadsByIds(selected)));
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  const activeCsv = csvSources.find((s) => s.id === filterCsv) ?? null;

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="max-w-full flex-wrap h-auto">
        <TabsTrigger value="leads">Leads ({totalLeads.toLocaleString()})</TabsTrigger>
        <TabsTrigger value="csv">CSV files ({csvSources.length})</TabsTrigger>
        <TabsTrigger value="lists">Email lists ({lists.length})</TabsTrigger>
        <TabsTrigger value="calls">Call assignments</TabsTrigger>
        <TabsTrigger value="duplicates">Duplicates</TabsTrigger>
        {isAdmin ? <TabsTrigger value="failed">Failed leads</TabsTrigger> : null}
        {isAdmin ? <TabsTrigger value="warm-flow">Warm Flow</TabsTrigger> : null}
      </TabsList>
      {isAdmin ? <TabsContent value="warm-flow" className="mt-4">{tab === "warm-flow" ? <WarmFlowDeploy /> : null}</TabsContent> : null}
      {isAdmin ? <TabsContent value="failed" className="mt-4">{tab === "failed" ? <ParserFailedLeads /> : null}</TabsContent> : null}
      {unreadReplies > 0 ? (
        <button
          type="button"
          onClick={() => {
            setTab("leads");
            setFilterContact("unread_reply");
          }}
          className="ml-2 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
          title="Show leads with replies nobody has opened yet"
        >
          <Mail className="size-3.5" /> {unreadReplies.toLocaleString()} unread repl{unreadReplies === 1 ? "y" : "ies"}
        </button>
      ) : null}

      <TabsContent value="duplicates" className="mt-4">
        {tab === "duplicates" && (
          <DuplicateLeads
            callerName={(id) => {
              const m = members.find((x) => x.id === id);
              return m ? (m.full_name ?? m.email) : "Unknown";
            }}
          />
        )}
      </TabsContent>

      <TabsContent value="csv" className="mt-4">
        <CsvSourcesAnalytics
          onOpenLeads={(id) => {
            setFilterCsv(id);
            setSelected([]);
            setCsvView("leads");
            setTab("leads");
          }}
        />
      </TabsContent>

      <TabsContent value="leads" className="mt-4 space-y-3">
        {activeCsv ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
              <span>
                Working inside CSV <strong>{activeCsv.label}</strong> — {filteredTotal.toLocaleString()} leads. Filters, picking and assigning only apply to this file.
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setTab("csv")}>
                  CSV analytics
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFilterCsv("all");
                    setSelected([]);
                    setCsvView("leads");
                  }}
                >
                  Back to all leads
                </Button>
              </div>
            </div>
            <div className="flex gap-1 border-b">
              {(["leads", "duplicates"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setCsvView(v)}
                  className={cn(
                    "border-b-2 px-3 py-1.5 text-sm capitalize",
                    csvView === v
                      ? "border-primary font-medium"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {v === "leads" ? "Leads" : "Duplicates"}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {activeCsv && csvView === "duplicates" ? (
          <DuplicateLeads
            csvSourceId={activeCsv.id}
            callerName={(id) => {
              const m = members.find((x) => x.id === id);
              return m ? (m.full_name ?? m.email) : "Unknown";
            }}
          />
        ) : (
        <>
        <div>
          {reviewEnabled ? (
            <div className="mb-3 flex flex-wrap items-center gap-2 border-b pb-3">
              <Label htmlFor="lemlist-review-filter">lemlist review</Label>
              <Select value={filterLemlistReview} onValueChange={(value) => { setFilterLemlistReview(value); setSelected([]); }}>
                <SelectTrigger id="lemlist-review-filter" className="w-44" aria-label="lemlist review filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All reviews</SelectItem>
                  <SelectItem value="unreviewed">Unreviewed</SelectItem>
                  <SelectItem value="positive">Positive</SelectItem>
                  <SelectItem value="negative">Negative</SelectItem>
                </SelectContent>
              </Select>
              <Button size="sm" variant="outline" onClick={() => { clearFilters(); setFilterLemlistReview("positive"); setFilterAssignee(UNASSIGNED); setSelected([]); }}>
                <ThumbsUp className="size-4" /> Positive · unassigned
              </Button>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {mayAddLeads ? (
              <>
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="size-4" /> Add lead
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-8"
                  title="Import CSV"
                  aria-label="Import CSV"
                  onClick={() => setCsvPickOpen(true)}
                >
                  <Upload className="size-4" />
                </Button>
              </>
            ) : null}
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (file && (await openCsvFile(file))) setCsvPickOpen(false);
                event.target.value = "";
              }}
            />
            <Dialog open={csvPickOpen} onOpenChange={setCsvPickOpen}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Import leads from CSV</DialogTitle>
                  <DialogDescription>
                    Drag and drop a .csv file below, or browse for it. Not sure of the format? Use the “i” button to download a sample.
                  </DialogDescription>
                </DialogHeader>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      fileRef.current?.click();
                    }
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setCsvDragOver(true);
                  }}
                  onDragLeave={() => setCsvDragOver(false)}
                  onDrop={async (event) => {
                    event.preventDefault();
                    setCsvDragOver(false);
                    const file = Array.from(event.dataTransfer.files).find(
                      (f) => f.name.toLowerCase().endsWith(".csv") || f.type === "text/csv",
                    );
                    if (!file) {
                      toast.error("Please drop a .csv file.");
                      return;
                    }
                    if (await openCsvFile(file)) setCsvPickOpen(false);
                  }}
                  className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
                    csvDragOver ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
                  }`}
                >
                  <Upload className="size-8 text-muted-foreground" />
                  <p className="text-sm font-medium">Drag and drop your CSV here</p>
                  <p className="text-xs text-muted-foreground">or click to browse your files</p>
                </div>
              </DialogContent>
            </Dialog>
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              title="CSV format — download a sample file"
              aria-label="Download sample CSV"
              onClick={() => {
                downloadSampleLeadsCsv();
                toast.success("Sample CSV downloaded");
              }}
            >
              <Info className="size-4" />
            </Button>

            <Dialog open={csvDraft !== null} onOpenChange={(open) => !open && setCsvDraft(null)}>
              <DialogContent className="flex max-h-[85vh] w-[calc(100vw-2rem)] max-w-2xl flex-col overflow-hidden">
                <DialogHeader>
                  <DialogTitle>{csvStep === 2 ? "Match CSV columns" : "Duplicate check"}</DialogTitle>
                  <DialogDescription>
                    {csvStep === 2
                      ? `Choose which column from ${csvDraft?.fileName} goes into each lead field — every field needs a decision.`
                      : `Here's how ${csvDraft?.fileName} compares to the leads you already have.`}
                  </DialogDescription>
                </DialogHeader>
                {csvDraft && csvStep === 2 ? (
                  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {CSV_FIELDS.map((field) => {
                        const usedBy = new Set(
                          CSV_FIELDS.filter((f) => f.key !== field.key).map((f) => csvDraft.mapping[f.key]),
                        );
                        return (
                          <div key={field.key} className="min-w-0 space-y-1">
                            <Label>
                              {field.label}
                              {field.required ? <span className="text-destructive"> *</span> : null}
                            </Label>
                            <Select
                              value={
                                csvDraft.mapping[field.key] === null
                                  ? ""
                                  : csvDraft.mapping[field.key] === -1
                                    ? "none"
                                    : String(csvDraft.mapping[field.key])
                              }
                              onValueChange={(value) =>
                                setCsvDraft({
                                  ...csvDraft,
                                  mapping: {
                                    ...csvDraft.mapping,
                                    [field.key]: value === "none" ? -1 : Number(value),
                                  },
                                })
                              }
                            >
                              <SelectTrigger className="w-full min-w-0">
                                <SelectValue placeholder="Not selected" />
                              </SelectTrigger>
                              <SelectContent>
                                {!field.required ? (
                                  <SelectItem value="none">Don't match this field</SelectItem>
                                ) : null}
                                {csvDraft.header.map((column, index) => (
                                  <SelectItem key={index} value={String(index)} disabled={usedBy.has(index)}>
                                    {column || `Column ${index + 1}`}
                                    {usedBy.has(index) ? " (in use)" : ""}
                                    {csvDraft.rows[0]?.[index] ? ` — e.g. ${csvDraft.rows[0][index]}` : ""}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        );
                      })}
                    </div>
                    <div className="rounded-md border">
                      <div className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                        Preview — first {Math.min(3, csvDraft.rows.length)} of {csvDraft.rows.length} rows
                      </div>
                      <div className="max-h-48 max-w-full overflow-auto">
                        <table className="min-w-max text-xs">
                          <thead>
                            <tr className="border-b">
                              {csvDraft.header.map((column, index) => (
                                <th
                                  key={index}
                                  className="whitespace-nowrap px-3 py-1.5 text-left font-medium"
                                  title={column || `Column ${index + 1}`}
                                >
                                  {column || `Column ${index + 1}`}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {csvDraft.rows.slice(0, 3).map((row, rowIndex) => (
                              <tr key={rowIndex} className="border-b last:border-0">
                                {csvDraft.header.map((_, colIndex) => (
                                  <td
                                    key={colIndex}
                                    className="max-w-56 truncate whitespace-nowrap px-3 py-1.5 text-muted-foreground"
                                    title={row[colIndex] ?? ""}
                                  >
                                    {row[colIndex] ?? ""}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                   </div>
                 ) : null}
                 {csvDraft && csvStep === 3 ? (
                   <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                     {dupStats ? (
                       <>
                         <div className="grid gap-2 sm:grid-cols-2">
                           <div className="rounded-md border p-3">
                             <div className="text-2xl font-semibold">{dupStats.total.toLocaleString()}</div>
                             <div className="text-xs text-muted-foreground">Rows in your CSV</div>
                           </div>
                           <div className="rounded-md border p-3">
                             <div className="text-2xl font-semibold text-emerald-600">{dupStats.newCount.toLocaleString()}</div>
                             <div className="text-xs text-muted-foreground">New — not in Leads, not repeated</div>
                           </div>
                           <div className="rounded-md border p-3">
                             <div className="text-2xl font-semibold text-amber-600">{dupStats.existing.toLocaleString()}</div>
                             <div className="text-xs text-muted-foreground">Already in Leads — same phone as an existing lead</div>
                           </div>
                           <div className="rounded-md border p-3">
                             <div className="text-2xl font-semibold text-amber-600">{dupStats.repeated.toLocaleString()}</div>
                             <div className="text-xs text-muted-foreground">Repeated inside this CSV — same phone on more than one row</div>
                           </div>
                         </div>
                         {dupStats.noPhone > 0 ? (
                           <p className="text-xs text-muted-foreground">
                             {dupStats.noPhone.toLocaleString()} row{dupStats.noPhone === 1 ? "" : "s"} ha{dupStats.noPhone === 1 ? "s" : "ve"} no phone number and will be imported as new.
                           </p>
                         ) : null}
                         {dupStats.existing > 0 ? (
                           <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
                             <p className="text-sm font-medium">
                               What should happen to the {dupStats.existing.toLocaleString()} row{dupStats.existing === 1 ? "" : "s"} already in Leads?
                             </p>
                             <RadioGroup
                               value={existingChoice ?? ""}
                               onValueChange={(v) => setExistingChoice(v as "skip" | "import")}
                             >
                               <label className="flex items-start gap-2 text-sm">
                                 <RadioGroupItem value="skip" className="mt-0.5" />
                                 <span>
                                   <span className="font-medium">Don't import them</span>
                                   <span className="block text-xs text-muted-foreground">
                                     These rows are skipped; the existing leads stay untouched. Re-importing the same file adds nothing again.
                                   </span>
                                 </span>
                               </label>
                               <label className="flex items-start gap-2 text-sm">
                                 <RadioGroupItem value="import" className="mt-0.5" />
                                 <span>
                                   <span className="font-medium">Import them anyway</span>
                                   <span className="block text-xs text-muted-foreground">
                                     They are added as new leads tagged to this CSV — clean them up later in this CSV's Duplicates tab.
                                   </span>
                                 </span>
                               </label>
                             </RadioGroup>
                           </div>
                         ) : null}
                         {dupStats.repeated > 0 ? (
                           <p className="text-xs text-muted-foreground">
                             The {dupStats.repeated.toLocaleString()} repeated row{dupStats.repeated === 1 ? "" : "s"} will be imported — decide which copies to keep afterwards in this CSV's Duplicates tab.
                           </p>
                         ) : null}
                       </>
                     ) : (
                       <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                         <Loader2 className="h-4 w-4 animate-spin" /> Checking phone numbers against Leads…
                       </div>
                     )}
                   </div>
                 ) : null}
                 {csvDraft ? (
                   <div className="flex shrink-0 items-center justify-between gap-2 border-t pt-4">
                     <span className="text-xs text-muted-foreground">
                       {csvStep === 2
                         ? `${mappingDecidedCount(csvDraft.mapping)} of ${CSV_FIELDS.length} fields decided`
                         : null}
                     </span>
                    {parseProgress ? (
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">
                          Verifying with the Lead Parser… {parseProgress.done.toLocaleString()} of {parseProgress.total.toLocaleString()}
                          {parseProgress.done === 0 ? " (the first batch can take up to a minute)" : ""}
                        </p>
                        <Progress value={parseProgress.total ? (parseProgress.done / parseProgress.total) * 100 : 0} />
                      </div>
                    ) : null}
                     <div className="flex gap-2">
                       <Button variant="ghost" onClick={() => setCsvDraft(null)}>
                         Cancel
                       </Button>
                       {csvStep === 2 ? (
                         <Button
                           disabled={!mappingComplete(csvDraft.mapping) || statsLoading}
                           onClick={() => void checkCsvDuplicates(csvDraft)}
                         >
                           {statsLoading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                           Next
                         </Button>
                       ) : (
                         <>
                           <Button variant="outline" onClick={() => setCsvStep(2)} disabled={importCsv.isPending}>
                             Back
                           </Button>
                           <Button
                             disabled={
                               !dupStats ||
                               importCsv.isPending ||
                               (dupStats.existing > 0 && existingChoice === null)
                             }
                             onClick={() =>
                               importCsv.mutate({ draft: csvDraft, skipExisting: existingChoice === "skip" })
                             }
                           >
                             {importCsv.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                             Import leads
                           </Button>
                         </>
                       )}
                     </div>
                   </div>
                 ) : null}
              </DialogContent>
            </Dialog>

            <Dialog open={!!importSummary} onOpenChange={(o) => { if (!o) setImportSummary(null); }}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Import summary</DialogTitle>
                  <DialogDescription>{importSummary?.fileName}</DialogDescription>
                </DialogHeader>
                {importSummary ? (() => {
                  const by = (r: ParserExclusion) => importSummary.excluded.filter((e) => e.reason === r).length;
                  return (
                    <div className="space-y-3 text-sm">
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-md border p-3"><div className="text-2xl font-semibold">{importSummary.total.toLocaleString()}</div><div className="text-xs text-muted-foreground">Total rows</div></div>
                        <div className="rounded-md border p-3"><div className="text-2xl font-semibold text-emerald-600">{importSummary.saved.toLocaleString()}</div><div className="text-xs text-muted-foreground">Saved</div></div>
                        <div className="rounded-md border p-3"><div className="text-2xl font-semibold text-amber-600">{importSummary.excluded.length.toLocaleString()}</div><div className="text-xs text-muted-foreground">Excluded</div></div>
                      </div>
                      <ul className="space-y-1 text-muted-foreground">
                        <li>{EXCLUSION_LABEL.no_number}: <b className="text-foreground">{by("no_number").toLocaleString()}</b></li>
                        <li>{EXCLUSION_LABEL.not_active}: <b className="text-foreground">{by("not_active").toLocaleString()}</b></li>
                        {importSummary.followUps > 0 ? <li>Follow-ups / call-backs kept without checking: <b className="text-foreground">{importSummary.followUps.toLocaleString()}</b></li> : null}
                        {importSummary.skipped > 0 ? <li>Skipped, already in Leads: <b className="text-foreground">{importSummary.skipped.toLocaleString()}</b></li> : null}
                      </ul>
                      <div className="flex justify-end gap-2">
                        {importSummary.excluded.length > 0 ? (
                          <Button variant="outline" onClick={() => {
                            const cols = ["full_name", "company", "email", "phone", "website", "ch_status", "parser_reason", "how_to_fix"];
                            downloadCsv(`excluded-${importSummary.fileName.replace(/\.csv$/i, "")}.csv`, [
                              [...cols, "excluded_reason"],
                              ...importSummary.excluded.map((e) => [...cols.map((c) => e.row[c] ?? ""), EXCLUSION_LABEL[e.reason]]),
                            ]);
                          }}>
                            <Download className="mr-1 h-4 w-4" /> Download excluded rows
                          </Button>
                        ) : null}
                        <Button onClick={() => setImportSummary(null)}>Done</Button>
                      </div>
                    </div>
                  );
                })() : null}
              </DialogContent>
            </Dialog>

            <Button
              size="icon"
              variant="outline"
              className="size-8"
              disabled={selected.length === 0}
              title={`Add to list${selected.length > 0 ? ` (${selected.length} selected)` : ""}`}
              aria-label="Add to list"
              onClick={() => setListOpen(true)}
            >
              <ListPlus className="size-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              className="size-8"
              disabled={selected.length === 0}
              title={`Export selection${selected.length > 0 ? ` (${selected.length})` : ""}`}
              aria-label="Export selection"
              onClick={exportSelected}
            >
              <Download className="size-4" />
            </Button>


            <Input
              placeholder="Search name, email, phone, company, notes…"
              className="w-64"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Button
              size="sm"
              variant={showFilters || activeFilterCount > 0 ? "secondary" : "outline"}
              onClick={() => setShowFilters((prev) => !prev)}
            >
              <SlidersHorizontal className="size-4" /> Filters
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </Button>


            <div className="flex items-center gap-1.5 rounded-md border border-border p-1">
              <span className="pl-1 text-xs text-muted-foreground">Pick</span>
              <Input
                type="number"
                min={1}
                value={quickCount}
                onChange={(event) => setQuickCount(event.target.value)}
                className="h-8 w-16"
                aria-label="How many leads to pick"
              />
              <Button
                size="sm"
                variant="outline"
                title="Tick that many leads that have no caller yet"
                onClick={() => void pickLeads(UNASSIGNED)}
              >
                Unassigned
              </Button>
              <span className="text-xs text-muted-foreground">or from</span>
              <Select
                value={pickFrom}
                onValueChange={(v) => {
                  setPickFrom(v);
                  void pickLeads(v);
                }}
              >
                <SelectTrigger className="h-8 w-40" aria-label="Pick leads from a caller">
                  <SelectValue placeholder="A caller…" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                      {member.full_name ?? member.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {canFind ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              title="Search lead websites in this view for emails and fill the Email column"
              onClick={() =>
                setFindTarget({
                  kind: "filters",
                  filters: leadFilters as unknown as Record<string, unknown>,
                  label: filtersActive ? "Filtered leads" : "All leads",
                })
              }
            >
              <MailSearch className="size-4" /> Find emails for this view
            </Button>
            ) : null}
            <FindEmailsDialog target={findTarget} onClose={() => setFindTarget(null)} />
            {selected.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/5 p-1">
                <span className="px-1 text-xs">
                  {(filterCallStatus==="called"||filterFollowUp!=="all")&&<EnrolFollowUps ids={selected} onEnrolled={()=>setSelected([])}/>}
                  <strong>{selected.length}</strong> selected
                  {selectedWithCaller.length > 0 && selectedWithCaller.length < selected.length
                    ? ` · ${selectedWithCaller.length} have a caller`
                    : selectedWithCaller.length === selected.length
                      ? " · all have a caller"
                      : " · none have a caller"}
                </span>
                <Select value={bulkAssignee} onValueChange={setBulkAssignee}>
                  <SelectTrigger className="h-8 w-40">
                    <SelectValue placeholder="Choose caller…" />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.full_name ?? member.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {reviewEnabled ? <>
                  <Button size="sm" variant="outline" disabled={reviewLeads.isPending || pageFetching} onClick={() => reviewLeads.mutate({ ids: selected, value: "positive" })}>
                    <ThumbsUp className="size-4" /> Mark positive
                  </Button>
                  <Button size="sm" variant="outline" disabled={reviewLeads.isPending || pageFetching} onClick={() => reviewLeads.mutate({ ids: selected, value: "negative" })}>
                    <ThumbsDown className="size-4" /> Mark negative
                  </Button>
                </> : null}
                <Button
                  size="sm"
                  disabled={!bulkAssignee || bulkAssign.isPending}
                  onClick={() =>
                    bulkAssign.mutate({ leadIds: selected, memberId: bulkAssignee })
                  }
                >
                  <UserPlus className="size-4" />
                  {selectedWithCaller.length > 0 ? "Assign / move" : "Assign"} ({selected.length})
                </Button>
                {selectedWithCaller.length > 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    title="Remove the caller from the ticked leads that have one"
                    disabled={bulkAssign.isPending}
                    onClick={() => {
                      if (!window.confirm(`Remove the caller from ${selectedWithCaller.length} lead(s)?`)) return;
                      bulkAssign.mutate({ leadIds: selectedWithCaller, memberId: null });
                    }}
                  >
                    <UserMinus className="size-4" /> Unassign ({selectedWithCaller.length})
                  </Button>
                ) : null}
                {canFind ? (
                <Button
                  size="sm"
                  variant="outline"
                  title="Search the websites of the ticked leads for emails"
                  onClick={() => setFindTarget({ kind: "ids", leadIds: selected })}
                >
                  <MailSearch className="size-4" /> Find emails ({selected.length})
                </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  title="Deselect all ticked leads"
                  onClick={() => setSelected([])}
                >
                  Clear
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  disabled={deleteLeads.isPending}
                  title="Delete selected leads"
                  onClick={() => {
                    const onPage = new Map(pagedLeads.map((lead) => [lead.id, lead]));
                    const targets = selected.map(
                      (id) => onPage.get(id) ?? ({ id, full_name: "a lead" } as Lead),
                    );
                    const { deletable, protectedLeads } = splitByDeleteGuard(targets);
                    if (protectedLeads.length > 0) {
                      toast.info(
                        `${protectedLeads.length} lead${protectedLeads.length === 1 ? "" : "s"} skipped — future follow-up or Interested/Callback outcome.`,
                      );
                    }
                    if (deletable.length === 0) return;
                    setDeleteTargets(deletable);
                    setDeleteStep(1);
                  }}
                >
                  <Trash2 className="size-4" /> Delete ({selected.length})
                </Button>
              </div>
            ) : null}

            <span className="ml-auto flex items-center gap-2">
              <FullBackupButton />
              {filtersActive ? (
                <Button size="sm" variant="ghost" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={deleteAllFiltered.isPending || filteredTotal === 0}
                title="Delete every lead matching the current filters, across all pages"
                onClick={() => {
                  setDeleteAllConfirm("");
                  setDeleteAllStep(1);
                }}
              >
                <Trash2 className="size-4" />
                {deleteAllFiltered.isPending ? "Deleting…" : `Delete all filtered (${filteredTotal.toLocaleString()})`}
              </Button>
              <span className="text-sm text-muted-foreground whitespace-nowrap">
                {pageFetching ? "Loading… " : ""}Showing {filteredTotal.toLocaleString()} of{" "}
                {totalLeads.toLocaleString()}
              </span>
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Quick views:</span>
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={preset.apply}
                className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                  preset.active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {showFilters ? (
            <div className="surface-panel mt-2 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Assigned caller</Label>
                <Select value={filterAssignee} onValueChange={setFilterAssignee}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All callers</SelectItem>
                    <SelectItem value={UNASSIGNED}>Unassigned only</SelectItem>
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.full_name ?? member.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Call status</Label>
                <Select value={filterCallStatus} onValueChange={setFilterCallStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any call status</SelectItem>
                    <SelectItem value="not_called">Not called</SelectItem>
                    <SelectItem value="assigned">Assigned, not called</SelectItem>
                    <SelectItem value="called">Called</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Last call outcome</Label>
                <Select value={filterOutcome} onValueChange={setFilterOutcome}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any outcome</SelectItem>
                    {outcomeOptions.map((outcome) => (
                      <SelectItem key={outcome} value={outcome}>
                        {humanize(outcome)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Last called</Label>
                <Select value={filterCalled} onValueChange={setFilterCalled}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any time</SelectItem>
                    <SelectItem value="never">Never called</SelectItem>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                    <SelectItem value="stale">Over 30 days ago</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Lead status</Label>
                <Select value={filterLeadStatus} onValueChange={setFilterLeadStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any lead status</SelectItem>
                    {leadStatusOptions.map((status) => (
                      <SelectItem key={status} value={status}>
                        {humanize(status)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Source</Label>
                <Select value={filterSource} onValueChange={setFilterSource}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any source</SelectItem>
                    {sourceOptions.map((source) => (
                      <SelectItem key={source} value={source}>
                        {humanize(source)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">CSV file</Label>
                <Select value={filterCsv} onValueChange={setFilterCsv}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any CSV</SelectItem>
                    <SelectItem value="__in_none__">Not in any CSV</SelectItem>
                    {csvSources.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Email list</Label>
                <Select value={filterList} onValueChange={setFilterList}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any list</SelectItem>
                    <SelectItem value="__in_any__">In at least one list</SelectItem>
                    <SelectItem value="__in_none__">Not in any list</SelectItem>
                    {lists.map((list) => (
                      <SelectItem key={list.id} value={list.id}>
                        In “{list.name}”
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Contact details</Label>
                <Select value={filterContact} onValueChange={setFilterContact}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any details</SelectItem>
                    <SelectItem value="has_email">Has email</SelectItem>
                    <SelectItem value="no_email">Missing email</SelectItem>
                    <SelectItem value="has_phone">Has phone</SelectItem>
                    <SelectItem value="no_phone">Missing phone</SelectItem>
                    <SelectItem value="has_website">Has website</SelectItem>
                    <SelectItem value="no_website">Missing website</SelectItem>
                    <SelectItem value="needs_email">Website, needs email</SelectItem>
                    <SelectItem value="finder_email">Email found by finder</SelectItem>
                    <SelectItem value="unread_reply">Has unread reply</SelectItem>
                    <SelectItem value="funding_sent">Funding email sent</SelectItem>
                    <SelectItem value="energy_sent">Energy email sent</SelectItem>
                    <SelectItem value="finder_not_found">Finder found no email</SelectItem>
                    <SelectItem value="callable">Callable (phone present)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Added</Label>
                <Select value={filterAdded} onValueChange={setFilterAdded}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any time</SelectItem>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                    <SelectItem value="older">Older than 30 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Follow-up</Label>
                <Select value={filterFollowUp} onValueChange={setFilterFollowUp}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any</SelectItem>
                    <SelectItem value="any">Has follow-up</SelectItem>
                    <SelectItem value="overdue">Overdue</SelectItem>
                    <SelectItem value="today">Due today</SelectItem>
                    <SelectItem value="upcoming">Upcoming</SelectItem>
                    <SelectItem value="none">No follow-up</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : null}
        </div>


        <div className="surface-panel overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={
                      pagedLeads.length > 0 &&
                      pagedLeads.every((lead) => selectedSet.has(lead.id))
                    }
                    onCheckedChange={(checked) =>
                      setSelected((prev) => {
                        const pageIds = pagedLeads.map((lead) => lead.id);
                        if (checked) return Array.from(new Set([...prev, ...pageIds]));
                        const drop = new Set(pageIds);
                        return prev.filter((id) => !drop.has(id));
                      })
                    }
                  />

                </TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Website</TableHead>
                {reviewEnabled ? <TableHead>lemlist review</TableHead> : null}
                <TableHead>Assigned caller</TableHead>
                <TableHead>Call status</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Edit</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={reviewEnabled ? 10 : 9}>Loading…</TableCell>
                </TableRow>
              ) : pagedLeads.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={reviewEnabled ? 10 : 9} className="text-muted-foreground">
                    {totalLeads === 0
                      ? "No leads yet — add one or import a CSV."
                      : "No leads match these filters."}
                  </TableCell>
                </TableRow>
              ) : (
                pagedLeads.map((lead) => (
                  <LeadRow
                    key={lead.id}
                    lead={lead}
                    checked={selectedSet.has(lead.id)}
                    members={members}
                    onToggle={toggleLead}
                    onDetail={setDetailLead}
                    onEdit={openEditLead}
                    onDelete={openDeleteLead}
                    onAssign={assignLeadTo}
                    review={reviewEnabled ? {
                      value: reviews[lead.id] ?? null,
                      disabled: reviewLeads.isPending || reviewsFetching || pageFetching,
                      onChange: (value) => reviewLeads.mutate({ ids: [lead.id], value }),
                    } : undefined}
                  />
                ))

              )}
            </TableBody>
          </Table>
        </div>

        {filteredTotal > 0 ? (
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              Leads {((safePage - 1) * pageSize + 1).toLocaleString()}–
              {Math.min(safePage * pageSize, filteredTotal).toLocaleString()} of{" "}
              {filteredTotal.toLocaleString()}
              <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                <SelectTrigger className="h-8 w-28" aria-label="Rows per page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[100, 250, 500].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} / page
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {safePage} of {pageCount}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={safePage >= pageCount}
                onClick={() => setPage(safePage + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
        </>
        )}
      </TabsContent>

      <TabsContent value="lists" className="mt-4 space-y-4">
        <div className="surface-panel p-5">
          <h2 className="text-base font-semibold">New email list</h2>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="list-name">Name</Label>
              <Input
                id="list-name"
                className="w-56"
                value={newList.name}
                onChange={(e) => setNewList((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="list-desc">Description</Label>
              <Input
                id="list-desc"
                className="w-72"
                value={newList.description}
                onChange={(e) => setNewList((prev) => ({ ...prev, description: e.target.value }))}
              />
            </div>
            <Button size="sm" onClick={() => createList.mutate()}>
              Create list
            </Button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {lists.map((list) => {
            const count = listCounts.get(list.id) ?? 0;
            return (
              <div key={list.id} className="surface-panel flex items-center justify-between p-5">
                <div>
                  <p className="font-medium">{list.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {count} lead{count === 1 ? "" : "s"}
                    {list.description ? ` · ${list.description}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => setPreviewList(list)}>
                    <Eye className="size-4" /> View
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => exportList(list)}>
                    <Download className="size-4" /> Export
                  </Button>
                </div>
              </div>
            );
          })}
          {lists.length === 0 ? (
            <p className="text-sm text-muted-foreground">No lists yet.</p>
          ) : null}
        </div>
      </TabsContent>

      <TabsContent value="calls" className="mt-4">
        {assigneeView ? (
          <div className="surface-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">
                  {assigneeView.full_name ?? assigneeView.email}
                </p>
                <p className="text-sm text-muted-foreground">
                  {assigneeTotal.toLocaleString()} assigned lead{assigneeTotal === 1 ? "" : "s"}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setAssigneeView(null);
                  setAssigneeSearch("");
                  setAssigneePage(0);
                  clearAssigneeFilters();
                }}
              >
                Back to callers
              </Button>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Input
                className="min-w-[16rem] flex-1"
                placeholder="Search name, email, phone or company…"
                value={assigneeSearch}
                onChange={(e) => {
                  setAssigneeSearch(e.target.value);
                  setAssigneePage(0);
                }}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAssigneeShowFilters((v) => !v)}
              >
                Filters{assigneeActiveFilters > 0 ? ` (${assigneeActiveFilters})` : ""}
              </Button>
              {assigneeActiveFilters > 0 || assigneeSearch.trim() !== "" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    clearAssigneeFilters();
                    setAssigneeSearch("");
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
            {assigneeShowFilters ? (
              <div className="surface-panel mt-2 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs">Call status</Label>
                  <Select
                    value={assigneeFilters.call_status}
                    onValueChange={(v) => setAssigneeFilter("call_status", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any call status</SelectItem>
                      <SelectItem value="not_called">Not called</SelectItem>
                      <SelectItem value="assigned">Assigned, not called</SelectItem>
                      <SelectItem value="called">Called</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Last call outcome</Label>
                  <Select
                    value={assigneeFilters.outcome}
                    onValueChange={(v) => setAssigneeFilter("outcome", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any outcome</SelectItem>
                      {outcomeOptions.map((outcome) => (
                        <SelectItem key={outcome} value={outcome}>
                          {humanize(outcome)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Last called</Label>
                  <Select
                    value={assigneeFilters.called}
                    onValueChange={(v) => setAssigneeFilter("called", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any time</SelectItem>
                      <SelectItem value="never">Never called</SelectItem>
                      <SelectItem value="7">Last 7 days</SelectItem>
                      <SelectItem value="30">Last 30 days</SelectItem>
                      <SelectItem value="stale">Over 30 days ago</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Lead status</Label>
                  <Select
                    value={assigneeFilters.lead_status}
                    onValueChange={(v) => setAssigneeFilter("lead_status", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any lead status</SelectItem>
                      {leadStatusOptions.map((status) => (
                        <SelectItem key={status} value={status}>
                          {humanize(status)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Source</Label>
                  <Select
                    value={assigneeFilters.source}
                    onValueChange={(v) => setAssigneeFilter("source", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any source</SelectItem>
                      {sourceOptions.map((source) => (
                        <SelectItem key={source} value={source}>
                          {humanize(source)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Email list</Label>
                  <Select
                    value={assigneeFilters.list}
                    onValueChange={(v) => setAssigneeFilter("list", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any list</SelectItem>
                      <SelectItem value="__in_any__">In at least one list</SelectItem>
                      <SelectItem value="__in_none__">Not in any list</SelectItem>
                      {lists.map((list) => (
                        <SelectItem key={list.id} value={list.id}>
                          In “{list.name}”
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Contact details</Label>
                  <Select
                    value={assigneeFilters.contact}
                    onValueChange={(v) => setAssigneeFilter("contact", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any details</SelectItem>
                      <SelectItem value="has_email">Has email</SelectItem>
                      <SelectItem value="no_email">Missing email</SelectItem>
                      <SelectItem value="has_phone">Has phone</SelectItem>
                      <SelectItem value="no_phone">Missing phone</SelectItem>
                      <SelectItem value="has_website">Has website</SelectItem>
                      <SelectItem value="no_website">Missing website</SelectItem>
                    <SelectItem value="needs_email">Website, needs email</SelectItem>
                    <SelectItem value="finder_email">Email found by finder</SelectItem>
                    <SelectItem value="unread_reply">Has unread reply</SelectItem>
                    <SelectItem value="funding_sent">Funding email sent</SelectItem>
                    <SelectItem value="energy_sent">Energy email sent</SelectItem>
                    <SelectItem value="finder_not_found">Finder found no email</SelectItem>
                      <SelectItem value="callable">Callable (phone present)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Added</Label>
                  <Select
                    value={assigneeFilters.added}
                    onValueChange={(v) => setAssigneeFilter("added", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any time</SelectItem>
                      <SelectItem value="7">Last 7 days</SelectItem>
                      <SelectItem value="30">Last 30 days</SelectItem>
                      <SelectItem value="older">Older than 30 days</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : null}
            <div className="mt-3 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Website</TableHead>
                    <TableHead>Call status</TableHead>
                    <TableHead>Last outcome</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assigneePageRows.map((lead) => (
                    <TableRow key={lead.id}>
                      <TableCell className="font-medium">{lead.full_name}</TableCell>
                      <TableCell>{lead.email ?? "—"}</TableCell>
                      <TableCell>{lead.phone ?? "—"}</TableCell>
                      <TableCell>{lead.company ?? "—"}</TableCell>
                      <TableCell className="max-w-40 truncate">{lead.website ? <a href={/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer" className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{lead.website.replace(/^https?:\/\//i, "")}</a> : "—"}</TableCell>
                      <TableCell>
                        <CallStatusBadge status={lead.call_status ?? "assigned"} />
                      </TableCell>
                      <TableCell>
                        {lead.last_call_outcome ? humanize(lead.last_call_outcome) : "—"}<FollowUpStepBadge step={sharedSteps[lead.id]}/><FollowUpProcessSelect leadId={lead.id}/>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {assigneeFilteredCount === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No leads match this search.
                </p>
              ) : null}
            </div>
            {assigneeFilteredCount > 0 ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  {(assigneePage * assigneePageSize + 1).toLocaleString()}–
                  {Math.min(
                    (assigneePage + 1) * assigneePageSize,
                    assigneeFilteredCount,
                  ).toLocaleString()}{" "}
                  of {assigneeFilteredCount.toLocaleString()}
                  <Select
                    value={String(assigneePageSize)}
                    onValueChange={(v) => {
                      setAssigneePageSize(Number(v));
                      setAssigneePage(0);
                    }}
                  >
                    <SelectTrigger className="h-8 w-28" aria-label="Rows per page">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ASSIGNEE_PAGE_SIZES.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n} / page
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={assigneePage === 0}
                    onClick={() => setAssigneePage((p) => p - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={(assigneePage + 1) * assigneePageSize >= assigneeFilteredCount}
                    onClick={() => setAssigneePage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {members.map((member) => {
              const stat = callerStats.get(member.id) ?? { total: 0, to_call: 0, called: 0 };
              const toCall = stat.total - stat.called;
              return (
                <div key={member.id} className="surface-panel p-5">
                  <p className="font-medium">{member.full_name ?? member.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {stat.total.toLocaleString()} assigned · {toCall.toLocaleString()} to call ·{" "}
                    {stat.called.toLocaleString()} previously called leads
                  </p>
                  <div className="mt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={stat.total === 0}
                      onClick={() => {
                        setAssigneeView(member);
                        setAssigneeSearch("");
                        setAssigneePage(0);
                      }}
                    >
                      <Eye className="size-4" /> View leads
                    </Button>
                    {stat.total === 0 ? (
                      <span className="ml-2 text-sm text-muted-foreground">
                        Nothing assigned yet.
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </TabsContent>


      <Dialog open={previewList !== null} onOpenChange={(open) => !open && setPreviewList(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{previewList?.name}</DialogTitle>
            <DialogDescription>
              {previewList
                ? (() => {
                    const n = listCounts.get(previewList.id) ?? 0;
                    return `${n.toLocaleString()} lead${n === 1 ? "" : "s"} in this list${
                      n > 200 ? " — showing the latest 200, use Export for all" : ""
                    }`;
                  })()
                : ""}
            </DialogDescription>
          </DialogHeader>
          {previewList ? (
            <div className="max-h-96 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Website</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewLeads.map((lead) => (
                    <TableRow key={lead.id}>
                      <TableCell className="font-medium">{lead.full_name}</TableCell>
                      <TableCell>{lead.email ?? "—"}</TableCell>
                      <TableCell>{lead.phone ?? "—"}</TableCell>
                      <TableCell>{lead.company ?? "—"}</TableCell>
                      <TableCell className="max-w-40 truncate">{lead.website ? <a href={/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer" className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{lead.website.replace(/^https?:\/\//i, "")}</a> : "—"}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{humanize(lead.status)}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {previewLoading ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
              ) : previewLeads.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No leads in this list yet — select leads in the Leads tab and use "Add to list".
                </p>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add lead</DialogTitle>
            <DialogDescription>Enter what you know — only the name is required.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["full_name", "Full name"],
                ["email", "Email"],
                ["phone", "Phone"],
                ["company", "Company"],
                ["job_title", "Job title"],
                ["website", "Website"],
                ["source", "Source"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`lead-${key}`}>{label}</Label>
                <Input
                  id={`lead-${key}`}
                  value={form[key]}
                  onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                />
              </div>
            ))}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="lead-notes">Notes</Label>
              <Textarea
                id="lead-notes"
                value={form.notes}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => createLead.mutate(form)} disabled={createLead.isPending}>
              Save lead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editLead !== null} onOpenChange={(open) => !open && setEditLead(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit lead</DialogTitle>
            <DialogDescription>Update the details — only the name is required.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["full_name", "Full name"],
                ["email", "Email"],
                ["phone", "Phone"],
                ["company", "Company"],
                ["job_title", "Job title"],
                ["website", "Website"],
                ["source", "Source"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`edit-lead-${key}`}>{label}</Label>
                <Input
                  id={`edit-lead-${key}`}
                  value={editForm[key]}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, [key]: e.target.value }))}
                />
              </div>
            ))}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="edit-lead-notes">Notes</Label>
              <Textarea
                id="edit-lead-notes"
                value={editForm.notes}
                onChange={(e) => setEditForm((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => updateLead.mutate()} disabled={updateLead.isPending}>
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={listOpen} onOpenChange={setListOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add to email list</DialogTitle>
            <DialogDescription>
              {selected.length} lead{selected.length === 1 ? "" : "s"} selected.
            </DialogDescription>
          </DialogHeader>
          <Select value={targetList} onValueChange={setTargetList}>
            <SelectTrigger>
              <SelectValue placeholder="Choose a list" />
            </SelectTrigger>
            <SelectContent>
              {lists.map((list) => (
                <SelectItem key={list.id} value={list.id}>
                  {list.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button onClick={() => addToList.mutate()} disabled={addToList.isPending}>
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTargets !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTargets(null);
            setDeleteStep(1);
          }
        }}
      >
        <DialogContent className="max-w-md">
          {deleteStep === 1 ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  Delete {deleteTargets?.length ?? 0} lead{(deleteTargets?.length ?? 0) === 1 ? "" : "s"}?
                </DialogTitle>
                <DialogDescription>
                  This permanently removes the lead{(deleteTargets?.length ?? 0) === 1 ? "" : "s"}
                  {deleteTargets && deleteTargets.length > 1
                    ? `, including ${deleteTargets
                        .slice(0, 3)
                        .map((l) => l.full_name)
                        .join(", ")}${deleteTargets.length > 3 ? " and others" : ""}`
                    : deleteTargets?.[0]
                      ? ` (${deleteTargets[0].full_name})`
                      : ""}{" "}
                  along with their call history and timeline. This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDeleteTargets(null);
                    setDeleteStep(1);
                  }}
                >
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => setDeleteStep(2)}>
                  Yes, continue
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Final confirmation</DialogTitle>
                <DialogDescription>
                  Last chance — {deleteTargets?.length ?? 0} lead
                  {(deleteTargets?.length ?? 0) === 1 ? "" : "s"} will be deleted forever. There is
                  no way to recover them.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDeleteTargets(null);
                    setDeleteStep(1);
                  }}
                >
                  No, keep them
                </Button>
                <Button
                  variant="destructive"
                  disabled={deleteLeads.isPending}
                  onClick={() => deleteLeads.mutate(deleteTargets?.map((l) => l.id) ?? [])}
                >
                  {deleteLeads.isPending ? "Deleting…" : "Delete permanently"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteAllStep > 0}
        onOpenChange={(open) => {
          if (!open && !deleteAllFiltered.isPending) {
            setDeleteAllStep(0);
            setDeleteAllConfirm("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          {deleteAllStep === 1 ? (
            <>
              <DialogHeader>
                <DialogTitle>Delete {filteredTotal.toLocaleString()} filtered leads?</DialogTitle>
                <DialogDescription>
                  This permanently removes every lead matching the current filters — across all
                  pages, not just the ones on screen.
                </DialogDescription>
              </DialogHeader>
              <p className="text-xs font-medium text-muted-foreground">
                {bulkDeleteStepLabel(1)} · there are 3 confirmations in total
              </p>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setDeleteAllStep(0)}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => setDeleteAllStep(2)}>
                  Yes, continue
                </Button>
              </DialogFooter>
            </>
          ) : deleteAllStep === 2 ? (
            <>
              <DialogHeader>
                <DialogTitle>Are you absolutely sure?</DialogTitle>
                <DialogDescription>
                  {filteredTotal.toLocaleString()} leads will lose their call history, notes,
                  timeline and list memberships. Nothing can bring them back.
                </DialogDescription>
              </DialogHeader>
              <p className="text-xs font-medium text-muted-foreground">
                {bulkDeleteStepLabel(2)} · there are 3 confirmations in total
              </p>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setDeleteAllStep(0)}>
                  No, keep them
                </Button>
                <Button variant="destructive" onClick={() => setDeleteAllStep(3)}>
                  I understand, continue
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Type {BULK_DELETE_CONFIRM_WORD} to confirm</DialogTitle>
                <DialogDescription>
                  Final check: {filteredTotal.toLocaleString()} leads will be deleted permanently
                  and cannot be recovered.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="delete-all-confirm">
                  {bulkDeleteStepLabel(3)} — type {BULK_DELETE_CONFIRM_WORD} below
                </Label>
                <Input
                  id="delete-all-confirm"
                  value={deleteAllConfirm}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={BULK_DELETE_CONFIRM_WORD}
                  onChange={(event) => setDeleteAllConfirm(event.target.value)}
                />
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setDeleteAllStep(0)}>
                  No, keep them
                </Button>
                <Button
                  variant="destructive"
                  disabled={!isBulkDeleteConfirmed(deleteAllConfirm) || deleteAllFiltered.isPending}
                  onClick={() => deleteAllFiltered.mutate(deleteAllConfirm)}
                >
                  {deleteAllFiltered.isPending
                    ? "Deleting…"
                    : `Delete ${filteredTotal.toLocaleString()} leads`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <LeadTimelineSheet lead={detailLead} onClose={() => setDetailLead(null)} />
    </Tabs>
  );
}

const OUTCOME_GROUPS = [
  { label: "Connected", items: ["interested", "not interested", "callback"] },
  { label: "Not connected", items: ["voicemail", "no answer", "busy", "wrong number"] },
];
const OUTCOMES = OUTCOME_GROUPS.flatMap((g) => g.items);
const OUTCOME_LABELS: Record<string, string> = { "no answer": "No answer, no voicemail" };
const CALLER_PAGE_SIZE = 100;

function CallerQueue({ adminPreview = false }: { adminPreview?: boolean }) {
  const { user, profile } = useAuth();
  const previewing = adminPreview;
  const queryClient = useQueryClient();
  const [logLead, setLogLead] = useState<Lead | null>(null);
  const [detailLead, setDetailLead] = useState<Lead | null>(null);
  const callSearch=Route.useSearch();
  useEffect(()=>{if(!callSearch.logCall)return;let alive=true;void supabase.from('leads').select('*').eq('id',callSearch.logCall).single().then(r=>{if(alive&&r.data)setLogLead(r.data);});return()=>{alive=false;};},[callSearch.logCall]);
  useEffect(() => {
    if (!callSearch.prospect) return;
    let active = true;
    void supabase.from('leads').select('*').eq('id', callSearch.prospect).maybeSingle().then(result => {
      if (active && result.data) setDetailLead(result.data);
    });
    return () => { active = false; };
  }, [callSearch.prospect]);
  useEffect(()=>{const open=async(event:Event)=>{const id=(event as CustomEvent<string>).detail;const r=await supabase.from("leads").select("*").eq("id",id).single();if(r.data)setLogLead(r.data);};window.addEventListener("follow-up-log-call",open);return()=>window.removeEventListener("follow-up-log-call",open);},[]);
  const [outcome, setOutcome] = useState(OUTCOMES[0]!);
  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [followUpNote, setFollowUpNote] = useState("");
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneMounted, setPhoneMounted] = useState(false);

  const [mySearch, setMySearch] = useState("");
  const [myDebounced, setMyDebounced] = useState("");
  const [myView, setMyView] = useState<"assigned" | "called" | "all" | "followups" | "replies">("assigned");
  const [myPage, setMyPage] = useState(1);
  const [followUpSelection,setFollowUpSelection]=useState<string[]>([]);
  useEffect(()=>setFollowUpSelection([]),[myView,myPage,myDebounced]);
  const tz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", []);

  useEffect(() => {
    const timer = setTimeout(() => setMyDebounced(mySearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [mySearch]);

  useEffect(() => {
    setMyPage(1);
  }, [myDebounced, myView]);

  const { data: myData, isLoading, isFetching: myFetching, isError: myError, refetch: myRefetch } = useQuery({
    queryKey: ["my-leads", user?.id, myDebounced, myView, myPage],
    enabled: Boolean(user?.id),
    retry: 3,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 8000),
    placeholderData: keepPreviousData,
    queryFn: () =>
      fetchLeadsPage(
        {
          assignee: user!.id,
          search: myDebounced,
          call_status: myView === "followups" || myView === "replies" ? "all" : myView,
          follow_up: myView === "followups" ? "queue" : "all",
          contact: myView === "replies" ? "unread_reply" : "all",
          sort: myView === "replies" ? "reply" : "newest",
          tz,
        },
        CALLER_PAGE_SIZE,
        (myPage - 1) * CALLER_PAGE_SIZE,
      ),
  });
  const leads = myView === "followups" ? sortFollowUps(myData?.rows ?? []) : myData?.rows ?? [];
  const myTotal = myData?.total ?? 0;
  const {data:sharedSteps={}}=useFollowUpStepLabels(leads.map(l=>l.id));

  const { data: dueCount = 0 } = useQuery({
    queryKey: ["my-followups-due", user?.id],
    enabled: Boolean(user?.id),
    refetchInterval: 60_000,
    queryFn: async () =>
      (await fetchLeadsPage({ assignee: user!.id, follow_up: "due", tz }, 1, 0)).total,
  });

  const { data: replyCount = 0 } = useQuery({
    queryKey: ["my-leads", "reply-count", user?.id],
    enabled: Boolean(user?.id),
    refetchInterval: 60_000,
    queryFn: async () =>
      (await fetchLeadsPage({ assignee: user!.id, contact: "unread_reply" }, 1, 0)).total,
  });

  const { data: calling } = useQuery({
    queryKey: ["calling-status"],
    queryFn: () => getCallingStatus(),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const { data: agentStatus, refetch: refetchAgentStatus, isFetching: agentStatusRefreshing } = useQuery({
    queryKey: ["agent-status"],
    queryFn: () => getAgentStatus(),
    enabled: Boolean(calling?.configured && calling.agentLinked),
    refetchInterval: 30_000,
    retry: false,
  });

  const agentOnline = agentStatus?.status
    ? ONLINE_AGENT_STATUSES.has(agentStatus.status.toLowerCase())
    : null;

  const [micReady, setMicReady] = useState<boolean | null>(null);

  async function ensureMic() {
    const ok = await requestMicPermission();
    setMicReady(ok);
    return ok;
  }

  const dial = useMutation({
    mutationFn: async (leadId: string) => {
      const fresh = await getAgentStatus();
      const status = fresh?.status?.toLowerCase() ?? null;
      if (!status || !ONLINE_AGENT_STATUSES.has(status)) {
        throw new Error(
          "Your phone is not set to Available, so Voiso declines the call. In the Voiso tab that just opened, sign in and switch yourself to Available, then dial again.",
        );
      }
      const ok = await ensureMic();
      if (!ok) {
        throw new Error(
          "Your browser blocked microphone access, so the call gets declined. Allow the microphone for this site (open it in its own browser tab if needed) and try again.",
        );
      }
      return startCall({ data: { leadId } });
    },
    onSuccess: (_data, leadId: string) => {
      toast.success("Calling — answer in the Voiso tab that just opened");
      const lead = leads.find((l) => l.id === leadId);
      if (lead && user?.id) {
        void recordLeadEvent(
          lead.id,
          user.id,
          profile?.full_name ?? profile?.email ?? null,
          "call_started",
          lead.phone,
        );
      }
      void queryClient.invalidateQueries({ queryKey: ["my-leads"] });
      void queryClient.invalidateQueries({ queryKey: ["agent-status"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const actorName = profile?.full_name ?? profile?.email ?? null;

  const logCall = useMutation({
    mutationFn: async () => {
      if (!logLead || !user) return;
      if (needsCallbackDate(outcome) && !followUp) throw new Error("Pick a call-back date first.");
      const { error } = await supabase.from("call_logs").insert({
        lead_id: logLead.id,
        caller_id: user.id,
        outcome,
        notes: notes.trim() || null,
      });
      if (error) throw error;
      const contact = await supabase.rpc('lead_contact_open', { p_lead: logLead.id });
      if (contact.error) throw contact.error;
      if (!contact.data) return;
      const sameOutcome = followUpRemainsActive(0, logLead.last_call_outcome ?? null, outcome);
      const followAt = followUp ? new Date(followUp).toISOString() : sameOutcome ? logLead.follow_up_at ?? null : null;
      const { error: leadError } = await supabase
        .from("leads")
        .update({
          call_status: "called",
          last_call_outcome: outcome,
          last_called_at: new Date().toISOString(),
          follow_up_at: followAt,
          follow_up_note: followAt ? followUpNote.trim() || null : null,
        } as never)
        .eq("id", logLead.id);
      if (leadError) throw leadError;
      if (followAt) {
        void recordLeadEvent(logLead.id, user!.id, actorName, "follow_up_set", followAt);
      } else if (logLead.follow_up_at && !sameOutcome) {
        void recordLeadEvent(logLead.id, user!.id, actorName, "follow_up_done", null);
      }
    },
    onSuccess: () => {
      toast.success(followUp ? "Call logged — follow-up scheduled" : "Call logged");
      setLogLead(null);
      setNotes("");
      setFollowUp("");
      setFollowUpNote("");
      void queryClient.invalidateQueries({ queryKey: ["my-leads"] });
      void queryClient.invalidateQueries({ queryKey: ["my-followups-due"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
      void queryClient.invalidateQueries({ queryKey: ["member-performance"] });
      void queryClient.invalidateQueries({ queryKey: ["marketing-analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["csv-source-analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["member-followup-leads"] });
      for (const key of ["member-reminders", "reminder-lead", "lead-follow-up", "performance-schedule-prospects", "performance-records"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (error: Error) => toast.error(error.message),
  });


  return (
    <div className="space-y-3">
      <InboundCallNow onLogCall={(id)=>{void supabase.from("leads").select("*").eq("id",id).single().then(r=>{if(r.data)setLogLead(r.data);});}} />
      {calling && (!calling.configured || !calling.agentLinked) ? (
        <div className="surface-panel border-warning/40 bg-warning/10 p-4 text-sm">
          {!calling.configured
            ? "The phone system isn't set up yet, so dialling is unavailable. You can still log calls."
            : "Your phone connection is not ready yet. You can still record your call notes."}
        </div>
      ) : null}

      {agentStatus?.agentLinked && agentStatus.status ? (
        <div className="surface-panel flex flex-wrap items-center gap-3 p-3 text-sm">
          <span
            className={`inline-block size-2.5 rounded-full ${agentOnline ? "bg-success" : "bg-warning"}`}
            aria-hidden
          />
          <span className="font-medium">
            Your phone agent is{" "}
            {agentOnline
              ? "online"
              : agentStatus.status === "offline"
                ? "offline"
                : `away (${humanize(agentStatus.status)})`}
          </span>
          <button
            type="button"
            onClick={() => void refetchAgentStatus()}
            aria-label="Refresh agent status"
            title="Check now"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <RefreshCw className={cn("size-3.5", agentStatusRefreshing && "animate-spin")} />
          </button>
          {!agentOnline ? (
            <span className="text-muted-foreground">
              Set yourself available in Voiso to take calls.
            </span>
          ) : null}
          {agentStatus.panelUrl ? (
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setPhoneMounted(true);
                  setPhoneOpen((open) => !open);
                  void ensureMic();
                }}
              >
                {phoneOpen ? "Hide phone" : "Open phone"}
              </Button>
              {!previewing ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      window.open(
                        `${agentStatus.panelUrl}/omnichannel/embedded`,
                        "voiso-phone",
                        "width=1320,height=840",
                      )
                    }
                    title="Opens the phone in its own window, where the browser always allows the microphone"
                  >
                    Phone in new window
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => window.open(agentStatus.panelUrl, "_blank")}
                    title="Opens the full Voiso agent panel in a new tab"
                  >
                    Voiso panel
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {phoneMounted && agentStatus?.panelUrl ? (
        <div className={`surface-panel overflow-hidden ${phoneOpen ? "" : "hidden"}`}>
          <div className="flex items-center justify-between border-b border-border px-3 py-2 text-sm">
            <span className="font-medium">Phone</span>
            <span className="text-xs text-muted-foreground">
              Sign in, then set yourself Available — otherwise calls are declined.
            </span>
          </div>
          {micReady === false ? (
            <div className="border-b border-border bg-warning/10 px-3 py-2 text-xs">
              Your browser is blocking the microphone, so calls will be declined. Allow microphone
              access for this site, or open the platform in its own browser tab.
            </div>
          ) : null}
          <iframe
            src={`${agentStatus.panelUrl}/omnichannel/embedded`}
            title="Voiso phone"
            className="h-[720px] w-full border-0 bg-background"
            allow="microphone; autoplay; clipboard-write"
          />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Search name, phone, email or company…"
          value={mySearch}
          onChange={(e) => setMySearch(e.target.value)}
          className="w-72"
        />
        {(
          [
            ["assigned", "To call"],
            ["followups", "Follow-ups"],
            ["called", "Called"],
            ["replies", "Replies"],
            ["all", "All"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setMyView(value)}
            className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
              myView === value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            {label}
            {value === "followups" && dueCount > 0 ? (
              <span className="ml-1 rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-destructive-foreground">
                {dueCount} due
              </span>
            ) : null}
            {value === "replies" && replyCount > 0 ? (
              <span className="ml-1 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                {replyCount} new
              </span>
            ) : null}
          </button>
        ))}
        <span className="ml-auto text-sm text-muted-foreground">
          {myFetching ? "Loading… " : ""}
          {myTotal.toLocaleString()} lead{myTotal === 1 ? "" : "s"}
        </span>
      </div>

      {myView === "followups" && <OverdueFollowUpBanner/>}
      {(myView==="called"||myView==="followups")&&<EnrolFollowUps ids={followUpSelection} onEnrolled={()=>setFollowUpSelection([])}/>}
      <div className="surface-panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Company</TableHead>
              <TableHead>Website</TableHead>
              <TableHead>Last outcome</TableHead>
              <TableHead>Follow-up</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7}>Loading…</TableCell>
              </TableRow>
            ) : myError && leads.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-destructive">
                  Your prospects couldn't load just now.{" "}
                  <Button variant="outline" size="sm" onClick={() => void myRefetch()}>Try again</Button>
                </TableCell>
              </TableRow>
            ) : leads.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground">
                  {myView === "followups" ? "No follow-ups waiting." : myView === "replies" ? "No unread replies." : "Nothing assigned to you yet."}
                </TableCell>
              </TableRow>
            ) : (
              leads.map((lead, i) => {
                const bucket = followUpBucket(lead.follow_up_at);
                const prevBucket = i > 0 ? followUpBucket(leads[i - 1]?.follow_up_at) : null;
                return (
                <Fragment key={lead.id}>
                {myView === "followups" && bucket !== prevBucket ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={7} className="bg-muted/40 py-1.5 text-xs font-semibold text-muted-foreground">
                      {BUCKET_LABEL[bucket]}
                    </TableCell>
                  </TableRow>
                ) : null}
                <TableRow className={lead.unread_reply_at ? "bg-primary/10 hover:bg-primary/15" : undefined}>
                  <TableCell className="font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      {(myView==="called"||myView==="followups")&&<Checkbox aria-label={`Select ${lead.full_name} for follow-up`} checked={followUpSelection.includes(lead.id)} onCheckedChange={checked=>setFollowUpSelection(checked?[...followUpSelection,lead.id]:followUpSelection.filter(id=>id!==lead.id))}/>}
                      <button
                        type="button"
                        className="text-left hover:underline"
                        onClick={() => setDetailLead(lead)}
                      >
                        {lead.full_name}
                      </button>
                      {lead.unread_reply_at ? <ReplyBadge onClick={() => setDetailLead(lead)} /> : null}
                    </span>
                  </TableCell>
                  <TableCell>{lead.phone ?? "—"}</TableCell>
                  <TableCell>{lead.company ?? "—"}</TableCell>
                  <TableCell className="max-w-40 truncate">{lead.website ? <a href={/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer" className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{lead.website.replace(/^https?:\/\//i, "")}</a> : "—"}</TableCell>
                  <TableCell>
                    {lead.last_call_outcome ? (
                      <><Badge variant="secondary">{humanize(lead.last_call_outcome)}</Badge><FollowUpStepBadge step={sharedSteps[lead.id]}/><FollowUpProcessSelect leadId={lead.id}/></>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    {lead.follow_up_at ? (
                      <div className="space-y-0.5">
                        <Badge className={BUCKET_CLASS[bucket]}>{formatFollowUp(lead.follow_up_at)}</Badge>
                        {lead.follow_up_note ? (
                          <p className="max-w-56 truncate text-xs text-muted-foreground" title={lead.follow_up_note}>
                            {lead.follow_up_note}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <LeadEmailButtons lead={lead} />
                      <LeadWhatsAppButton lead={lead} />
                      <LeadContactsButton lead={lead} />
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Lead details & timeline"
                        aria-label={`Timeline for ${lead.full_name}`}
                        onClick={() => setDetailLead(lead)}
                      >
                        <History className="size-4" />
                      </Button>
                      <Button
                        size="sm"
                        disabled={!lead.phone || dial.isPending}
                        onClick={() => {
                          if (previewing) {
                            // Admin previewing the member view: ring the call in
                            // the embedded phone panel instead of a new tab.
                            setPhoneMounted(true);
                            setPhoneOpen(true);
                            void ensureMic();
                          } else if (agentStatus?.panelUrl) {
                            // Open Voiso in a new browser tab synchronously (popup
                            // blockers allow it only inside the click), then dial so
                            // the call rings there — sign in with the normal Voiso
                            // website credentials, no embedded login.
                            openVoisoTab(agentStatus.panelUrl);
                          }
                          dial.mutate(lead.id);
                        }}
                      >
                        <Phone className="size-4" /> Call
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setLogLead(lead);
                          setOutcome(OUTCOMES[0]!);
                          setNotes("");
                          setFollowUp("");
                          setFollowUpNote("");
                        }}
                      >
                        Log outcome
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                </Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {myTotal > CALLER_PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">
            {((myPage - 1) * CALLER_PAGE_SIZE + 1).toLocaleString()}–
            {Math.min(myPage * CALLER_PAGE_SIZE, myTotal).toLocaleString()} of{" "}
            {myTotal.toLocaleString()}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={myPage <= 1}
              onClick={() => setMyPage((p) => p - 1)}
            >
              Previous
            </Button>
            <span className="text-sm text-muted-foreground">
              Page {myPage} of {Math.ceil(myTotal / CALLER_PAGE_SIZE)}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={myPage * CALLER_PAGE_SIZE >= myTotal}
              onClick={() => setMyPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={Boolean(logLead)} onOpenChange={(open) => !open && setLogLead(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log call</DialogTitle>
            <DialogDescription>{logLead?.full_name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Outcome</Label>
              <Select value={outcome} onValueChange={setOutcome}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OUTCOME_GROUPS.map((g) => (
                    <SelectGroup key={g.label}>
                      <SelectLabel>{g.label}</SelectLabel>
                      {g.items.map((value) => (
                        <SelectItem key={value} value={value}>
                          {OUTCOME_LABELS[value] ?? humanize(value)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="call-notes">Notes</Label>
              <Textarea
                id="call-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <FollowUpPicker
              value={followUp}
              onChange={setFollowUp}
              note={followUpNote}
              onNoteChange={setFollowUpNote}
            />
            {needsCallbackDate(outcome) && !followUp ? (
              <p className="text-xs text-destructive">
                A call-back date is required for {OUTCOME_LABELS[outcome] ?? humanize(outcome)}. The lead shows up in
                Follow-ups on that day.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              onClick={() => logCall.mutate()}
              disabled={logCall.isPending || (needsCallbackDate(outcome) && !followUp)}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LeadTimelineSheet lead={detailLead} onClose={() => setDetailLead(null)} />
    </div>
  );
}

// Reuse a single Voiso tab: open it once, then just focus it for later calls.
let voisoTabRef: Window | null = null;
function openVoisoTab(url: string) {
  if (voisoTabRef && !voisoTabRef.closed) {
    voisoTabRef.focus();
    return;
  }
  // Named target returns the existing tab (e.g. after a page reload) without reloading it.
  const w = window.open("", "voiso-tab");
  if (!w) return;
  let isBlank = false;
  try {
    isBlank = w.location.href === "about:blank";
  } catch {
    isBlank = false; // cross-origin => already on Voiso
  }
  if (isBlank) w.location.href = url;
  w.focus();
  voisoTabRef = w;
}
