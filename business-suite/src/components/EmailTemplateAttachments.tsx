import { useState } from 'react';
import { Paperclip, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { savedEmailAttachments } from '@/lib/lead-email-attachments';

export function EmailTemplateAttachments({ templateId, attachments, readOnly = false }: { templateId: string; attachments: unknown; readOnly?: boolean }) {
  const files = savedEmailAttachments(attachments ?? []);
  const { user } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['email-templates'] });
  return <div className="space-y-2">
    {files.map(file => <div key={file.path} className="flex items-center gap-2 text-sm">
      <Button variant="link" className="h-auto min-w-0 whitespace-normal break-all p-0" onClick={async () => {
        const { data, error } = await supabase.storage.from('email-template-files').createSignedUrl(file.path, 60);
        if (error) return void toast.error(error.message);
        window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      }}><Paperclip className="size-4 shrink-0" />{file.filename}</Button>
      {!readOnly ? <Button variant="ghost" size="icon" aria-label={`Remove ${file.filename}`} disabled={busy} onClick={async () => {
        setBusy(true);
        const { error } = await supabase.from('email_templates').update({ attachments: files.filter(f => f.path !== file.path) }).eq('id', templateId);
        if (error) toast.error(error.message);
        else { await refresh(); const removed = await supabase.storage.from('email-template-files').remove([file.path]); if (removed.error) toast.error(removed.error.message); }
        setBusy(false);
      }}><Trash2 className="size-4" /></Button> : null}
    </div>)}
    {!readOnly ? <div>
      <Button variant="outline" size="sm" disabled={busy || files.length >= 10} onClick={() => document.getElementById(`files-${templateId}`)?.click()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}Add files or pictures</Button>
      <input id={`files-${templateId}`} aria-label="Add files or pictures" type="file" multiple className="hidden" onChange={async e => {
        const selected = Array.from(e.target.files ?? []); e.target.value = '';
        if (!user || !selected.length) return;
        setBusy(true);
        const uploaded: string[] = [];
        try {
          if (files.length + selected.length > 10) throw new Error('Maximum 10 attachments per template.');
          const next = [...files];
          for (const f of selected) {
            if (!f.size || f.size > 10 * 1024 * 1024) throw new Error('Each attachment must be between 1 byte and 10 MB.');
            const filename = f.name.replace(/[\r\n"\\]/g, '_');
            const path = `${user.id}/${templateId}/${crypto.randomUUID()}/${filename}`;
            const contentType = f.type || 'application/octet-stream';
            const { error } = await supabase.storage.from('email-template-files').upload(path, f, { contentType });
            if (error) throw error;
            uploaded.push(path); next.push({ filename, path, contentType, size: f.size });
          }
          const { error } = await supabase.from('email_templates').update({ attachments: next }).eq('id', templateId).select('id').single();
          if (error) throw error;
          await refresh(); toast.success('Attachments saved');
        } catch (err) {
          if (uploaded.length) await supabase.storage.from('email-template-files').remove(uploaded);
          toast.error(err instanceof Error ? err.message : 'Could not add attachments');
        } finally { setBusy(false); }
      }} />
    </div> : null}
  </div>;
}