import { useState } from "react";
import JSZip from "jszip";
import { FileArchive } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/backup-fetch";
import { toCsv, todayStamp } from "@/lib/csv-export";
import { digest, type BackupPayload } from "@/lib/backup-format";
import { hiringReports } from "@/lib/backup-reports";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const fetchAll = (table: string, _order: string, onPage: (n: number) => void): Promise<Row[]> =>
  fetchAllRows(table, ["id"], onPage);

const cell = (v: unknown) =>
  v == null ? "" : Array.isArray(v) ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);

function tableCsv(rows: Row[], cols?: string[]) {
  const keys = cols ?? Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  return "\ufeff" + toCsv([keys, ...rows.map((r) => keys.map((k) => cell(r[k])))]);
}

const safeName = (s: string) => s.replace(/[/\\:*?"<>|]+/g, "_").trim() || "unnamed";

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      const item = items[i] as T;
      out[i] = await fn(item, i);
    }
  });
  await Promise.all(workers);
  return out;
}

export function HiringFullBackupButton() {
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);

  async function run() {
    setBusy(true);
    setCount(0);
    const tick = (n: number) => setCount((c) => c + n);
    try {
      const [candidates, config] = await Promise.all([
        fetchAll("candidates", "id", tick),
        fetchAll("hiring_config", "created_at", tick),
      ]);

      const zip = new JSZip();
      const files: Record<string, string> = {};
      const checksums: Record<string, string> = {};
      zip.file("candidates.csv", tableCsv(candidates));
      zip.file("hiring_config.csv", tableCsv(config));
      for (const [path, csv] of Object.entries(hiringReports(candidates))) zip.file(path, csv);

      // Download every CV PDF into the backup, 5 at a time.
      let cvOk = 0;
      const cvFail: string[] = [];
      await mapLimit(candidates, 5, async (c: Row) => {
        const path = c.cv_path as string | undefined;
        if (!path) return;
        try {
          const { data, error } = await supabase.storage.from("cvs").download(path);
          if (error || !data) throw new Error(error?.message ?? "download failed");
          const pos = safeName((c.position_applied as string) || "no-position");
          const file = safeName((c.cv_file_name as string) || `${c.id}.pdf`);
          const name = file.toLowerCase().endsWith(".pdf") ? file : `${file}.pdf`;
          const archivePath = `cv-files/${c.id}/${pos}/${name}`;
          const bytes = await data.arrayBuffer();
          zip.file(archivePath, bytes);
          files[String(c.id)] = archivePath;
          checksums[archivePath] = await digest(bytes);
          cvOk += 1;
          tick(1);
        } catch {
          cvFail.push((c.cv_file_name as string) || path);
        }
      });

      if (cvFail.length || cvOk !== candidates.length) throw new Error(`A complete restorable backup could not be created: ${candidates.length - cvOk} CV files are missing or unavailable. Retry after restoring those files.`);
      const payload: BackupPayload = { format: "serving-foxes-backup", version: 1, module: "hiring", exportedAt: new Date().toISOString(), tables: { candidates, hiring_config: config }, profiles: [], files };
      const raw = JSON.stringify(payload);
      zip.file("backup.json", raw);
      checksums["backup.json"] = await digest(raw);
      zip.file("checksums.json", JSON.stringify(checksums));

      zip.file(
        "README.txt",
        `Hiring backup exported ${new Date().toISOString()}\n` +
          `Candidates: ${candidates.length}\n` +
          `CV files saved: ${cvOk}${cvFail.length ? `\nCV files failed: ${cvFail.length}\n${cvFail.join("\n")}` : ""}\n` +
          `Open candidates_detailed.csv in Excel or Google Sheets — every candidate field, score, reasoning, skills, status, experience, parsing errors, invitation count, sent/not sent flag, created/updated dates and last invitation timestamp. emailed_candidates.csv and not_emailed_candidates.csv separate the invitation groups. hiring_overview.csv, hiring_by_position.csv and hiring_by_status.csv contain totals.\n` +
          `All candidates are exported regardless of screen filters. Every CV is in a candidate-ID folder; backup.json maps candidates to their exact PDF paths. All timestamps retain their full recorded precision and timezone (UTC).\n` +
          `Email status refers to meeting invitations recorded by this platform, not delivery/open tracking or emails sent outside it. The platform stores invitation count and the latest sent time, not a date for each earlier resend; earlier resend timestamps and unrecorded changes cannot be reconstructed. Hiring email settings are included, but mailbox connections and user accounts are not.\n`
      );

      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hiring-backup-${todayStamp()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success(
        `Backup downloaded: ${candidates.length.toLocaleString()} candidates, ${cvOk.toLocaleString()} CV files` +
          (cvFail.length ? ` (${cvFail.length} CVs failed)` : "")
      );
    } catch (e) {
      toast.error(`Backup failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button size="sm" variant="outline" disabled={busy} onClick={run} title="Download all candidates, details and CV files as a ZIP">
      <FileArchive className="size-4" />
      {busy ? `Exporting… ${count.toLocaleString()} files` : "Full backup"}
    </Button>
  );
}
