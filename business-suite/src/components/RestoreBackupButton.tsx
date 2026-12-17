import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import JSZip from "jszip";
import { ArchiveRestore, Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { BACKUP_TABLES, digest, referencedMembers, validateBackup, type BackupModule, type BackupPayload } from "@/lib/backup-format";
import { checkBackupMembers, restoreBackupBatch } from "@/lib/backup.functions";

export function RestoreBackupButton({ module }: { module: BackupModule }) {
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [word, setWord] = useState("");
  const [backup, setBackup] = useState<{ payload: BackupPayload; zip: JSZip } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const check = useServerFn(checkBackupMembers);
  const restore = useServerFn(restoreBackupBatch);
  const queryClient = useQueryClient();
  if (!isAdmin) return null;

  async function read(file?: File) {
    if (!file) return;
    setBackup(null); setWord(""); setBusy(true); setProgress("Checking backup…");
    try {
      const zip = await JSZip.loadAsync(file, { checkCRC32: true });
      const raw = await zip.file("backup.json")?.async("string");
      const sums = await zip.file("checksums.json")?.async("string");
      if (!raw || !sums) throw new Error("This ZIP is not a restorable backup. Take a new Full backup first.");
      const checksums = JSON.parse(sums) as Record<string, string>;
      if (await digest(raw) !== checksums["backup.json"]) throw new Error("Backup data failed its integrity check.");
      const payload = validateBackup(JSON.parse(raw), module);
      for (const path of Object.values(payload.files)) {
        const entry = zip.file(path);
        if (!entry || await digest(await entry.async("arraybuffer")) !== checksums[path]) throw new Error(`Missing or damaged CV: ${path}`);
      }
      const ids = referencedMembers(payload);
      const missing: string[] = [];
      for (let i = 0; i < ids.length; i += 250) missing.push(...(await check({ data: { ids: ids.slice(i, i + 250) } })).missing);
      if (missing.length) throw new Error(`${missing.length} referenced team accounts are missing. Restore or migrate those accounts first so assignments and history remain linked correctly.`);
      setBackup({ payload, zip }); setProgress("");
    } catch (error) { setProgress((error as Error).message); } finally { setBusy(false); }
  }

  async function run() {
    if (!backup || word !== "RESTORE") return;
    setBusy(true);
    let inserted = 0; let skipped = 0;
    try {
      for (const table of BACKUP_TABLES[module]) {
        const rows = backup.payload.tables[table] ?? [];
        for (let i = 0; i < rows.length; i += 250) {
          setProgress(`Restoring ${table.replaceAll("_", " ")}… ${Math.min(i + 250, rows.length)} / ${rows.length}`);
          const batch = rows.slice(i, i + 250).map(r => ({ ...r }));
          if (table === "candidates") {
            const current = await supabase.from("candidates").select("id").in("id", batch.map(row => String(row["id"])));
            if (current.error) throw new Error(current.error.message);
            const existingIds = new Set(current.data.map(row => row.id));
            for (const row of batch) {
              if (existingIds.has(String(row["id"]))) continue;
              const archivePath = backup.payload.files[String(row["id"])];
              if (!archivePath) throw new Error("Missing candidate PDF path.");
              const file = backup.zip.file(archivePath);
              if (!file) throw new Error("Missing candidate PDF.");
              const path = `backup-restores/${row["id"]}.pdf`;
              const upload = await supabase.storage.from("cvs").upload(path, await file.async("blob"), { contentType: "application/pdf", upsert: false });
              if (upload.error) {
                const existing = await supabase.storage.from("cvs").download(path);
                if (existing.error || !existing.data || await digest(await existing.data.arrayBuffer()) !== await digest(await file.async("arraybuffer"))) throw new Error("A different CV already exists at the restore destination. Nothing was overwritten.");
              }
              row["cv_path"] = path;
            }
          }
          const result = await restore({ data: { module, table, rows: batch } });
          inserted += result.inserted; skipped += result.skipped;
        }
      }
      await queryClient.invalidateQueries();
      setBackup(null); setWord("");
      setProgress(`Restore complete: ${inserted.toLocaleString()} records restored; ${skipped.toLocaleString()} existing records kept unchanged.`);
      toast.success("Backup restored.");
    } catch (error) { setProgress(`Restore stopped: ${(error as Error).message} Completed batches are saved. Retry this same backup to continue without duplicates.`); await queryClient.invalidateQueries(); }
    finally { setBusy(false); }
  }

  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}><ArchiveRestore className="size-4" />Restore backup</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto" onEscapeKeyDown={e => { if (busy) e.preventDefault(); }} onPointerDownOutside={e => { if (busy) e.preventDefault(); }}>
        <DialogHeader><DialogTitle>Restore {module === "hiring" ? "Hiring" : "Marketing"} backup</DialogTitle><DialogDescription>Existing records stay unchanged. Only missing records are restored. No accounts, passwords or permissions are imported.</DialogDescription></DialogHeader>
        <input ref={input} type="file" accept=".zip" className="hidden" aria-label="Backup ZIP file" onChange={e => { void read(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="rounded-md border border-dashed p-6 text-center" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) void read(e.dataTransfer.files[0]); }}>
          <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}><Upload className="size-4" />Choose backup ZIP</Button>
          <p className="mt-2 text-xs text-muted-foreground">or drop a backup here</p>
        </div>
        {backup ? <div className="space-y-3">
          <p className="text-sm">Exported {new Date(backup.payload.exportedAt).toLocaleString()}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">{BACKUP_TABLES[module].map(table => <div key={table} className="flex justify-between gap-2 border-b py-1"><dt className="truncate">{table.replaceAll("_", " ")}</dt><dd>{(backup.payload.tables[table] ?? []).length.toLocaleString()}</dd></div>)}</dl>
          <p className="text-sm text-muted-foreground">Keep this page open. Interrupted restores can be continued by selecting the same backup again. Newer changes will not be replaced.</p>
          <label className="block text-sm" htmlFor={`restore-${module}`}>Type RESTORE to confirm</label>
          <Input id={`restore-${module}`} value={word} disabled={busy} onChange={e => setWord(e.target.value)} autoComplete="off" />
        </div> : null}
        {progress ? <p role="status" className="break-words text-sm">{progress}</p> : null}
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Close</Button><Button disabled={busy || !backup || word !== "RESTORE"} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <ArchiveRestore className="size-4" />}Restore missing records</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}