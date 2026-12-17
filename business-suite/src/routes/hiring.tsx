import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Mail,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
  RotateCw,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { runPool } from "@/lib/pool";

import { AppShell } from "@/components/AppShell";
import { HiringFullBackupButton } from "@/components/HiringFullBackupButton";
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
import {
  Select,
  SelectContent,
  SelectItem,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { canManageHiring } from "@/lib/roles";
import { supabase } from "@/integrations/supabase/client";
import {
  bandFor,
  EXPERIENCE_BANDS,
  DEFAULT_HIRING_FILTERS,
  matchesHiringFilters,
  positionKey,
  formatPosition,
  type HiringFilters,
} from "@/lib/hiring-filters";
import {
  analyzeCandidateCv,
  deleteCandidate,
  getSendingMailbox,
  sendMeetingInvite,
} from "@/lib/hiring.functions";

export const Route = createFileRoute("/hiring")({
  head: () => ({
    meta: [
      { title: "Hiring — Serving Foxes Ops" },
      {
        name: "description",
        content: "Upload CVs, review AI relevance scores and send meeting invites to candidates.",
      },
      { property: "og:title", content: "Hiring — Serving Foxes Ops" },
      {
        property: "og:description",
        content: "Upload CVs, review AI relevance scores and send meeting invites.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HiringPage,
});

type Candidate = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  current_title: string | null;
  years_experience: number | null;
  skills: string[] | null;
  education: string | null;
  summary: string | null;
  position_applied: string | null;
  cv_path: string | null;
  cv_file_name: string | null;
  ai_score: number | null;
  ai_reasoning: string | null;
  parse_status: string;
  parse_error: string | null;
  status: string;
  invite_sent_at: string | null;
  invite_count: number;
};

type QueueItem = {
  id: string;
  file: File;
  position: string;
};

type HiringConfig = {
  id: string;
  sender_name: string | null;
  sender_email: string | null;
  subject: string;
  body: string;
  meeting_link: string | null;
  status_options: string[];
};

const DEFAULT_STATUS_OPTIONS = ["new", "invited", "interviewed", "offer", "hired", "rejected"];

function HiringPage() {
  const { role } = useAuth();
  const isAdmin = canManageHiring(role);
  return (
    <AppShell title="Hiring" subtitle="CV screening and interview invites">
      <Tabs defaultValue="candidates">
        <TabsList>
          <TabsTrigger value="candidates">Candidates</TabsTrigger>
          {isAdmin ? <TabsTrigger value="configure">Configure</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="candidates" className="mt-4">
          <Candidates />
        </TabsContent>
        {isAdmin ? (
          <TabsContent value="configure" className="mt-4">
            <Configure />
          </TabsContent>
        ) : null}
      </Tabs>
    </AppShell>
  );
}

function scoreBadge(score: number | null) {
  if (score === null) return <span className="text-muted-foreground">—</span>;
  const tone =
    score >= 7.5
      ? "bg-success text-success-foreground"
      : score >= 5
        ? "bg-warning text-warning-foreground"
        : "bg-muted text-muted-foreground transition-colors hover:bg-background hover:text-foreground";
  return <Badge className={tone}>{score.toFixed(1)} / 10</Badge>;
}

function Candidates() {
  const { user, role } = useAuth();
  const isAdmin = canManageHiring(role);
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [position, setPosition] = useState("");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState("");
  const [detail, setDetail] = useState<Candidate | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedPosition, setSelectedPosition] = useState<string>("all");
  const [experience, setExperience] = useState("all");
  const [filters, setFilters] = useState({ ...DEFAULT_HIRING_FILTERS });
  const [advanced, setAdvanced] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState("score-desc");
  function updateFilter(key: keyof HiringFilters, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  }
  const activeFilters = Object.entries(filters).filter(
    ([key, value]) => value !== DEFAULT_HIRING_FILTERS[key as keyof HiringFilters],
  ).length;

  const { data: candidates = [], isLoading } = useQuery({
    queryKey: ["candidates"],
    queryFn: async () => {
      const rows: Candidate[] = [];
      // Read bounded batches so the API row limit never silently hides candidates.
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from("candidates")
          .select(
            "id, full_name, email, phone, location, current_title, years_experience, skills, education, summary, position_applied, cv_path, cv_file_name, ai_score, ai_reasoning, parse_status, parse_error, status, invite_sent_at, invite_count",
          )
          .order("id")
          .range(offset, offset + 499);
        if (error) throw error;
        rows.push(...(data as Candidate[]));
        if (data.length < 500) break;
      }
      return rows;
    },
  });

  const { data: mailbox } = useQuery({
    queryKey: ["sending-mailbox"],
    queryFn: () => getSendingMailbox(),
    staleTime: 10 * 60_000,
    retry: false,
  });

  const positions = useMemo(() => {
    const groups = new Map<string, { count: number; spellings: Map<string, number> }>();
    for (const candidate of candidates) {
      const raw = candidate.position_applied?.trim().replace(/\s+/g, " ") || "No position set";
      const key = positionKey(raw);
      const group = groups.get(key) ?? { count: 0, spellings: new Map<string, number>() };
      group.count += 1;
      group.spellings.set(raw, (group.spellings.get(raw) ?? 0) + 1);
      groups.set(key, group);
    }
    return [...groups.entries()]
      .map(([key, group]) => ({
        key,
        count: group.count,
        label: formatPosition(key),
      }))
      .sort((a, b) => b.count - a.count);
  }, [candidates]);

  const filteredCandidates = useMemo(
    () =>
      candidates.filter(
        (candidate) =>
          (selectedPosition === "all" ||
            positionKey(candidate.position_applied) === selectedPosition) &&
          matchesHiringFilters(candidate, filters),
      ),
    [candidates, selectedPosition, filters],
  );
  const visibleCandidates = useMemo(() => {
    const rows = filteredCandidates.filter(
      (candidate) => experience === "all" || bandFor(candidate.years_experience) === experience,
    );
    return rows.sort((a, b) => {
      if (sort === "name") return (a.full_name ?? "").localeCompare(b.full_name ?? "");
      const field = sort.startsWith("experience") ? "years_experience" : "ai_score";
      const av = a[field],
        bv = b[field];
      if (av === null) return bv === null ? 0 : 1;
      if (bv === null) return -1;
      return sort.endsWith("asc") ? av - bv : bv - av;
    });
  }, [filteredCandidates, experience, sort]);
  const totalPages = Math.max(1, Math.ceil(visibleCandidates.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = visibleCandidates.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const { data: statusOptions = DEFAULT_STATUS_OPTIONS } = useQuery({
    queryKey: ["hiring-status-options"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hiring_config")
        .select("status_options")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      const options = (data?.status_options ?? []).filter(
        (option): option is string => typeof option === "string" && option.trim().length > 0,
      );
      return options.length > 0 ? options : DEFAULT_STATUS_OPTIONS;
    },
    staleTime: 5 * 60_000,
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("candidates").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["candidates"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const invite = useMutation({
    mutationFn: (candidateId: string) => sendMeetingInvite({ data: { candidateId } }),
    onSuccess: (result) => {
      toast.success(`Invite sent to ${result.sentTo} from ${result.sentFrom}`);
      void queryClient.invalidateQueries({ queryKey: ["candidates"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: (candidateId: string) => deleteCandidate({ data: { candidateId } }),
    onSuccess: () => {
      toast.success("Candidate deleted.");
      void queryClient.invalidateQueries({ queryKey: ["candidates"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function addFiles(files: FileList | File[]) {
    const pdfs = Array.from(files).filter(
      (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name),
    );
    const skipped = Array.from(files).length - pdfs.length;
    if (skipped > 0) toast.error(`${skipped} file${skipped === 1 ? "" : "s"} skipped — PDFs only.`);
    if (pdfs.length === 0) return;
    setQueue((prev) => [
      ...prev,
      ...pdfs.map((file) => ({ id: crypto.randomUUID(), file, position: position.trim() })),
    ]);
  }

  function applyPositionToAll() {
    setQueue((prev) => prev.map((item) => ({ ...item, position: position.trim() })));
  }

  async function processQueue() {
    const items = queue;
    if (items.length === 0 || !user) return;
    const missing = items.filter((item) => !item.position.trim());
    if (missing.length > 0) {
      toast.error("Add a position for every CV before screening.");
      return;
    }
    setUploading(true);
    let done = 0;
    // Several CVs at once: each one spends most of its time waiting on the AI.
    await runPool(items, 4, async (item) => {
      const { file } = item;
      const role = formatPosition(
        item.position.trim().toLowerCase() === "pc" ? "Sales Phone Caller" : item.position,
      );
      setProgress(`Processing ${items.length} CVs, 4 at a time (${done}/${items.length} done)`);
      try {
        const path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const upload = await supabase.storage.from("cvs").upload(path, file, {
          contentType: "application/pdf",
        });
        if (upload.error) throw upload.error;

        const { data: inserted, error: insertError } = await supabase
          .from("candidates")
          .insert({
            full_name: file.name.replace(/\.pdf$/i, ""),
            position_applied: role,
            cv_path: path,
            cv_file_name: file.name,
            parse_status: "pending",
            created_by: user?.id ?? null,
          })
          .select("id")
          .single();
        if (insertError) throw insertError;

        const result = await analyzeCandidateCv({
          data: { candidateId: inserted.id, position: role },
        });
        if (!result.ok) toast.error(`${file.name}: ${result.error}`);
      } catch (error) {
        console.error(error);
        toast.error(`${file.name} could not be processed.`);
      }
      done += 1;
      setProgress(`Processing ${items.length} CVs, 4 at a time (${done}/${items.length} done)`);
      setQueue((prev) => prev.filter((q) => q.id !== item.id));
      void queryClient.invalidateQueries({ queryKey: ["candidates"] });
    });
    setUploading(false);
    setProgress("");
    toast.success(`Processed ${done} CV${done === 1 ? "" : "s"}`);
  }

  async function openPreview(candidate: Candidate) {
    setDetail(candidate);
    setPreviewUrl((old) => {
      if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
      return null;
    });
    if (!candidate.cv_path) return;
    // Storage blocks being shown inside a frame on another site, so download the
    // file and show it from a local blob link instead.
    const { data, error } = await supabase.storage.from("cvs").download(candidate.cv_path);
    if (error || !data) {
      toast.error("Could not open the PDF.");
      return;
    }
    const pdf = new Blob([data], { type: "application/pdf" });
    setPreviewUrl(URL.createObjectURL(pdf));
  }

  const unrated = candidates.filter((c) => c.parse_status !== "done");

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Candidate directory</h2>
          <p className="text-xs text-muted-foreground">
            {candidates.length.toLocaleString()} candidates · {positions.length} positions
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          {unrated.length > 0 ? (
            <Button
              size="sm"
              variant="outline"
              disabled={uploading}
              onClick={async () => {
                setUploading(true);
                let ok = 0;
                for (const [i, c] of unrated.entries()) {
                  setProgress(`Screening ${c.cv_file_name ?? "CV"} (${i + 1}/${unrated.length})`);
                  try {
                    const r = await analyzeCandidateCv({ data: { candidateId: c.id } });
                    if (r.ok) ok += 1;
                    else toast.error(`${c.cv_file_name ?? "CV"}: ${r.error}`);
                  } catch (error) {
                    console.error(error);
                    toast.error(`${c.cv_file_name ?? "CV"} could not be screened.`);
                  }
                  void queryClient.invalidateQueries({ queryKey: ["candidates"] });
                }
                setUploading(false);
                setProgress("");
                toast.success(`Rated ${ok} of ${unrated.length} CVs`);
              }}
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : null}
              {uploading ? "Rating…" : `Rate CVs (${unrated.length})`}
            </Button>
          ) : null}
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="size-4" />
            Upload CVs{queue.length > 0 ? ` (${queue.length})` : ""}
          </Button>
          {role === "admin" ? <HiringFullBackupButton /> : null}
        </div>
      </div>
      {uploading && progress ? (
        <p className="truncate text-xs text-muted-foreground">{progress}</p>
      ) : null}

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Upload & screen CVs</DialogTitle>
            <DialogDescription>Candidate PDFs</DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="position">Default position for new CVs</Label>
                <Input
                  id="position"
                  className="w-full sm:w-72"
                  placeholder="e.g. Senior Sales Representative"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                />
              </div>
              {queue.length > 0 ? (
                <Button variant="outline" disabled={uploading} onClick={applyPositionToAll}>
                  Apply to all below
                </Button>
              ) : null}
              <p className="ml-auto text-xs text-muted-foreground">
                {mailbox?.connected
                  ? `Invites send from ${mailbox.email}`
                  : "No sending mailbox connected yet"}
              </p>
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => fileRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") fileRef.current?.click();
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                if (event.dataTransfer.files?.length) addFiles(event.dataTransfer.files);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-6 py-8 text-center transition-colors ${
                dragging ? "border-primary bg-primary/5" : "border-border bg-muted/30"
              }`}
            >
              <Upload className="size-5 text-muted-foreground" />
              <p className="text-sm font-medium">Drag and drop CVs here</p>
              <p className="text-xs text-muted-foreground">
                PDF only — drop as many as you like, or click to browse
              </p>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              multiple
              className="hidden"
              onChange={(event) => {
                if (event.target.files?.length) addFiles(event.target.files);
                event.target.value = "";
              }}
            />

            {queue.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {queue.length} CV{queue.length === 1 ? "" : "s"} ready — set the position for each
                </p>
                <div className="space-y-2">
                  {queue.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm">{item.file.name}</span>
                      <Input
                        className="w-64"
                        placeholder="Position for this CV"
                        value={item.position}
                        disabled={uploading}
                        onChange={(event) =>
                          setQueue((prev) =>
                            prev.map((q) =>
                              q.id === item.id ? { ...q, position: event.target.value } : q,
                            ),
                          )
                        }
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={uploading}
                        onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                      >
                        <X className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={uploading} onClick={() => void processQueue()}>
                    {uploading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Upload className="size-4" />
                    )}
                    Upload & screen {queue.length} CV{queue.length === 1 ? "" : "s"}
                  </Button>
                  <Button variant="ghost" disabled={uploading} onClick={() => setQueue([])}>
                    Clear
                  </Button>
                  {progress ? <p className="text-sm text-muted-foreground">{progress}</p> : null}
                </div>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {isLoading ? (
        <div className="surface-panel p-6 text-sm text-muted-foreground">Loading…</div>
      ) : candidates.length === 0 ? (
        <div className="surface-panel p-6 text-sm text-muted-foreground">No CVs uploaded yet.</div>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
            <Select
              value={selectedPosition}
              onValueChange={(value) => {
                setSelectedPosition(value);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Position" className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All positions · {candidates.length}</SelectItem>
                {positions.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.label} · {p.count}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              aria-label="Search candidates"
              placeholder="Search candidates, email, phone, CV…"
              value={filters.search}
              onChange={(event) => updateFilter("search", event.target.value)}
            />
            <Button
              variant={advanced ? "secondary" : "outline"}
              onClick={() => setAdvanced(!advanced)}
              aria-expanded={advanced}
            >
              <SlidersHorizontal className="size-4" />
              Filters{activeFilters > 0 ? ` (${activeFilters})` : ""}
            </Button>
          </div>
          <div
            className="flex flex-wrap items-center gap-2 border-b border-border pb-3"
            role="tablist"
            aria-label="Experience"
          >
            {[{ key: "all", label: "All experience" }, ...EXPERIENCE_BANDS].map((band) => (
              <Button
                key={band.key}
                role="tab"
                aria-selected={experience === band.key}
                variant={experience === band.key ? "secondary" : "ghost"}
                size="sm"
                onClick={() => {
                  setExperience(band.key);
                  setPage(1);
                }}
              >
                {band.label}
                <span className="text-xs text-muted-foreground">
                  {band.key === "all"
                    ? filteredCandidates.length
                    : filteredCandidates.filter((c) => bandFor(c.years_experience) === band.key)
                        .length}
                </span>
              </Button>
            ))}
          </div>
          {advanced ? (
            <div className="grid gap-3 border-b border-border pb-4 sm:grid-cols-2 xl:grid-cols-4">
              {(
                [
                  [
                    "status",
                    "Status",
                    [
                      { value: "all", label: "All statuses" },
                      ...Array.from(
                        new Set([...statusOptions, ...candidates.map((c) => c.status)]),
                      ).map((value) => ({ value, label: value })),
                    ],
                  ],
                  [
                    "parse",
                    "CV screening",
                    [
                      { value: "all", label: "All screening states" },
                      { value: "done", label: "Screened" },
                      { value: "unrated", label: "Unrated" },
                      { value: "failed", label: "Unreadable" },
                      { value: "pending", label: "Pending" },
                    ],
                  ],
                  [
                    "email",
                    "Email",
                    [
                      { value: "all", label: "Any email availability" },
                      { value: "present", label: "Has email" },
                      { value: "missing", label: "Missing email" },
                    ],
                  ],
                  [
                    "invites",
                    "Invites",
                    [
                      { value: "all", label: "All invite states" },
                      { value: "sent", label: "Invite sent" },
                      { value: "unsent", label: "Not invited" },
                    ],
                  ],
                ] as [keyof HiringFilters, string, { value: string; label: string }[]][]
              ).map(([key, label, options]) => (
                <div key={key} className="min-w-0 space-y-1.5">
                  <Label>{label}</Label>
                  <Select value={filters[key]} onValueChange={(value) => updateFilter(key, value)}>
                    <SelectTrigger aria-label={label} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
              {(
                [
                  ["location", "Location"],
                  ["title", "Current job title"],
                  ["skills", "Skills (comma-separated)"],
                  ["education", "Education"],
                ] as [keyof HiringFilters, string][]
              ).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`filter-${key}`}>{label}</Label>
                  <Input
                    id={`filter-${key}`}
                    value={filters[key]}
                    onChange={(event) => updateFilter(key, event.target.value)}
                  />
                </div>
              ))}
              {(
                [
                  ["minYears", "maxYears", "Experience (years)", undefined],
                  ["minScore", "maxScore", "AI score", 10],
                ] as const
              ).map(([min, max, label, cap]) => (
                <div key={min} className="space-y-1.5">
                  <Label>{label}</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      aria-label={`Minimum ${label}`}
                      type="number"
                      min={0}
                      max={cap}
                      step="0.1"
                      placeholder="Min"
                      value={filters[min]}
                      onChange={(event) => updateFilter(min, event.target.value)}
                    />
                    <Input
                      aria-label={`Maximum ${label}`}
                      type="number"
                      min={0}
                      max={cap}
                      step="0.1"
                      placeholder="Max"
                      value={filters[max]}
                      onChange={(event) => updateFilter(max, event.target.value)}
                    />
                  </div>
                </div>
              ))}
              <div className="flex items-end">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setFilters({ ...DEFAULT_HIRING_FILTERS });
                    setExperience("all");
                    setSelectedPosition("all");
                    setPage(1);
                  }}
                >
                  <X className="size-4" />
                  Reset all filters
                </Button>
              </div>
            </div>
          ) : null}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <p className="min-w-0 text-sm text-muted-foreground">
              {visibleCandidates.length.toLocaleString()} matching candidates
            </p>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger aria-label="Sort candidates" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="score-desc">Score: highest first</SelectItem>
                <SelectItem value="score-asc">Score: lowest first</SelectItem>
                <SelectItem value="experience-desc">Experience: most first</SelectItem>
                <SelectItem value="experience-asc">Experience: least first</SelectItem>
                <SelectItem value="name">Name: A–Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <CandidateTable
            candidates={pageRows}
            showPosition={selectedPosition === "all"}
            isAdmin={isAdmin}
            statusOptions={statusOptions}
            statusPending={setStatus.isPending}
            onSetStatus={(id, status) => setStatus.mutate({ id, status })}
            onPreview={(candidate) => void openPreview(candidate)}
            deletePending={remove.isPending}
            retryingId={retryingId}
            onRetry={async (candidate) => {
              setRetryingId(candidate.id);
              try {
                const r = await analyzeCandidateCv({ data: { candidateId: candidate.id } });
                if (r.ok) toast.success("CV read and rated.");
                else toast.error(r.error);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Retry failed.");
              } finally {
                setRetryingId(null);
                void queryClient.invalidateQueries({ queryKey: ["candidates"] });
              }
            }}
            onDelete={(candidate) => {
              const name = candidate.full_name ?? candidate.cv_file_name ?? "this candidate";
              if (!confirm(`Delete "${name}" and their CV? This cannot be undone.`)) return;
              if (!confirm("Are you sure? This permanently removes the candidate and their CV."))
                return;
              remove.mutate(candidate.id);
            }}
            invitePending={invite.isPending}
            onInvite={(candidate) => {
              if (
                candidate.invite_count > 0 &&
                !confirm(`Resend the invite to ${candidate.email}?`)
              )
                return;
              invite.mutate(candidate.id);
            }}
          />
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <p className="text-xs text-muted-foreground">
              {visibleCandidates.length ? (currentPage - 1) * pageSize + 1 : 0}–
              {Math.min(currentPage * pageSize, visibleCandidates.length)} of{" "}
              {visibleCandidates.length.toLocaleString()}
            </p>
            <div className="flex items-center gap-2">
              <Select
                value={String(pageSize)}
                onValueChange={(value) => {
                  setPageSize(Number(value));
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Candidates per page" className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[25, 50, 100].map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size} / page
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="icon"
                variant="outline"
                aria-label="Previous page"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="text-xs">
                {currentPage} / {totalPages}
              </span>
              <Button
                size="icon"
                variant="outline"
                aria-label="Next page"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{detail?.full_name ?? "Candidate"}</DialogTitle>
            <DialogDescription>
              {detail?.current_title ?? "—"} · {detail?.location ?? "location unknown"}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Email: </span>
                {detail?.email ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Phone: </span>
                {detail?.phone ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Education: </span>
                {detail?.education ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Skills: </span>
                {detail?.skills?.length ? detail.skills.join(", ") : "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Summary: </span>
                {detail?.summary ?? "—"}
              </p>
              <div>
                <span className="text-muted-foreground">Score: </span>
                {scoreBadge(detail?.ai_score ?? null)}
                <p className="mt-1 text-muted-foreground">{detail?.ai_reasoning ?? ""}</p>
              </div>
              {detail?.parse_error ? (
                <p className="text-destructive">{detail.parse_error}</p>
              ) : null}
              {previewUrl ? (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-sm font-medium text-primary underline"
                >
                  Open the PDF in a new tab
                </a>
              ) : null}
            </div>
            <div className="h-[28rem] overflow-hidden rounded-lg border border-border">
              {previewUrl ? (
                <iframe src={previewUrl} title="CV preview" className="size-full" />
              ) : (
                <div className="flex size-full items-center justify-center text-sm text-muted-foreground">
                  Loading PDF…
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type CandidateTableProps = {
  candidates: Candidate[];
  showPosition: boolean;
  isAdmin: boolean;
  statusOptions: string[];
  statusPending: boolean;
  onSetStatus: (id: string, status: string) => void;
  onPreview: (candidate: Candidate) => void;
  deletePending: boolean;
  onDelete: (candidate: Candidate) => void;
  retryingId: string | null;
  onRetry: (candidate: Candidate) => void;
  invitePending: boolean;
  onInvite: (candidate: Candidate) => void;
};

function CandidateTable({
  candidates,
  showPosition,
  isAdmin,
  statusOptions,
  statusPending,
  onSetStatus,
  onPreview,
  deletePending,
  onDelete,
  retryingId,
  onRetry,
  invitePending,
  onInvite,
}: CandidateTableProps) {
  const colSpan = showPosition ? 7 : 6;
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Candidate</TableHead>
            {showPosition ? <TableHead>Position</TableHead> : null}
            <TableHead>Current title</TableHead>
            <TableHead>Experience</TableHead>
            <TableHead>Score</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {candidates.length === 0 ? (
            <TableRow>
              <TableCell colSpan={colSpan} className="text-muted-foreground">
                No candidates match these filters.
              </TableCell>
            </TableRow>
          ) : (
            candidates.map((candidate) => (
              <TableRow key={candidate.id}>
                <TableCell>
                  <p
                    className="max-w-52 truncate font-medium"
                    title={candidate.full_name ?? "Unnamed"}
                  >
                    {candidate.full_name ?? "Unnamed"}
                  </p>
                  <p
                    className="max-w-52 truncate text-xs text-muted-foreground"
                    title={candidate.email ?? ""}
                  >
                    {candidate.email ?? "no email"}
                  </p>
                </TableCell>
                {showPosition ? <TableCell><p className="max-w-32 truncate" title={formatPosition(candidate.position_applied)}>{formatPosition(candidate.position_applied) || "—"}</p></TableCell> : null}
                <TableCell><p className="max-w-40 truncate" title={candidate.current_title ?? ""}>{candidate.current_title ?? "—"}</p></TableCell>
                <TableCell>
                  {candidate.years_experience !== null ? (
                    `${candidate.years_experience} yrs`
                  ) : isAdmin && candidate.parse_status === "done" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                      title="Re-read this CV with AI to work out experience"
                      disabled={retryingId === candidate.id}
                      onClick={() => onRetry(candidate)}
                    >
                      <RotateCw className={retryingId === candidate.id ? "size-3 animate-spin" : "size-3"} />
                      Re-read
                    </Button>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>{scoreBadge(candidate.ai_score)}</TableCell>
                <TableCell>
                  {candidate.parse_status === "failed" ? (
                    <div className="flex max-w-56 items-start gap-1.5">
                      <div className="min-w-0">
                        <Badge variant="destructive">Unreadable</Badge>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground" title={candidate.parse_error ?? ""}>
                          {candidate.parse_error ?? "Unknown reason"}
                        </p>
                      </div>
                      {isAdmin && (
                        <Button
                          size="icon"
                          variant="outline"
                          className="size-7 shrink-0"
                          aria-label="Retry reading this CV"
                          title="Retry reading this CV"
                          disabled={retryingId === candidate.id}
                          onClick={() => onRetry(candidate)}
                        >
                          <RotateCw className={retryingId === candidate.id ? "size-3.5 animate-spin" : "size-3.5"} />
                        </Button>
                      )}
                    </div>
                  ) : isAdmin ? (
                    <Select
                      value={candidate.status}
                      disabled={statusPending}
                      onValueChange={(status) => onSetStatus(candidate.id, status)}
                    >
                      <SelectTrigger className="h-8 w-28 capitalize">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(statusOptions.includes(candidate.status)
                          ? statusOptions
                          : [candidate.status, ...statusOptions]
                        ).map((option) => (
                          <SelectItem key={option} value={option} className="capitalize">
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : candidate.invite_sent_at ? (
                    <Badge className="bg-success text-success-foreground">Invited</Badge>
                  ) : (
                    <Badge variant="secondary" className="capitalize">
                      {candidate.status}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label="Preview CV"
                      title="Preview CV"
                      onClick={() => onPreview(candidate)}
                    >
                      <Eye className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      aria-label="Delete candidate"
                      title="Delete candidate"
                      disabled={deletePending}
                      onClick={() => onDelete(candidate)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                    {candidate.invite_count > 0 && (
                      <Badge variant="outline" title="Invite emails sent">
                        Sent {candidate.invite_count}×
                      </Badge>
                    )}
                    <Button
                      size="icon"
                      variant={candidate.invite_count > 0 ? "outline" : "default"}
                      aria-label={candidate.invite_count > 0 ? "Resend invite" : "Send meeting invite"}
                      title={candidate.invite_count > 0 ? "Resend invite" : "Send meeting invite"}
                      disabled={!candidate.email || invitePending}
                      onClick={() => onInvite(candidate)}
                    >
                      <Mail className="size-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function Configure() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<HiringConfig | null>(null);

  const { data: config } = useQuery({
    queryKey: ["hiring-config"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hiring_config")
        .select("id, sender_name, sender_email, subject, body, meeting_link, status_options")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as HiringConfig | null;
    },
  });

  const { data: mailbox } = useQuery({
    queryKey: ["sending-mailbox"],
    queryFn: () => getSendingMailbox(),
    staleTime: 10 * 60_000,
    retry: false,
  });

  const current = draft ?? config;

  const save = useMutation({
    mutationFn: async () => {
      if (!current) throw new Error("Nothing to save yet.");
      const { error } = await supabase
        .from("hiring_config")
        .update({
          sender_name: current.sender_name ?? "",
          sender_email: current.sender_email ?? "",

          subject: current.subject,
          body: current.body,
          meeting_link: current.meeting_link,
          status_options: current.status_options
            .map((option) => option.trim())
            .filter((option) => option.length > 0),
        })
        .eq("id", current.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Settings saved");
      void queryClient.invalidateQueries({ queryKey: ["hiring-config"] });
      void queryClient.invalidateQueries({ queryKey: ["hiring-status-options"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function update(patch: Partial<HiringConfig>) {
    if (!current) return;
    setDraft({ ...current, ...patch });
  }

  return (
    <div className="space-y-4">
      <div className="surface-panel p-5">
        <h2 className="text-base font-semibold">Sending mailbox</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {mailbox?.connected
            ? `Candidate emails are sent from ${mailbox.email}.`
            : "No mailbox is connected, so invites cannot be sent yet."}
        </p>
      </div>

      <div className="surface-panel space-y-4 p-5">
        <div>
          <h2 className="text-base font-semibold">Candidate statuses</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            One status per line — these are the options in the status dropdown on the Candidates
            tab.
          </p>
        </div>
        <Textarea
          rows={6}
          value={(current?.status_options ?? DEFAULT_STATUS_OPTIONS).join("\n")}
          onChange={(e) => update({ status_options: e.target.value.split("\n") })}
        />
        <Button onClick={() => save.mutate()} disabled={save.isPending || !current}>
          Save statuses
        </Button>
      </div>

      <div className="surface-panel space-y-4 p-5">
        <h2 className="text-base font-semibold">Meeting invite email</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sender-name">Sender name</Label>
            <Input
              id="sender-name"
              value={current?.sender_name ?? ""}
              onChange={(e) => update({ sender_name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sender-email">Sender email</Label>
            <Input
              id="sender-email"
              value={current?.sender_email ?? ""}
              onChange={(e) => update({ sender_email: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="meeting-link">Meeting link</Label>
            <Input
              id="meeting-link"
              value={current?.meeting_link ?? ""}
              onChange={(e) => update({ meeting_link: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="subject">Subject</Label>
            <Input
              id="subject"
              value={current?.subject ?? ""}
              onChange={(e) => update({ subject: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="body">Message</Label>
            <Textarea
              id="body"
              rows={12}
              value={current?.body ?? ""}
              onChange={(e) => update({ body: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              Available placeholders: {"{{candidate_name}}"}, {"{{position}}"}, {"{{meeting_link}}"}
              , {"{{sender_name}}"}
            </p>
          </div>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending || !current}>
          Save template
        </Button>
      </div>
    </div>
  );
}
