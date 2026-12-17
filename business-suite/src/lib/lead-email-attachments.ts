import proposal from "@/assets/funding-options-proposal.pdf.asset.json";

export type SavedEmailAttachment = { filename: string; path: string; contentType: string; size: number };
export function savedEmailAttachments(value: unknown): SavedEmailAttachment[] {
  if (!Array.isArray(value) || value.length > 10) throw new Error("Invalid email attachments.");
  return value.map((file: unknown) => {
    if (!file || typeof file !== 'object') throw new Error('Invalid attachment.');
    const f = file as Record<string, unknown>;
    if (typeof f['filename'] !== 'string' || /[\r\n"\\]/.test(f['filename']) || typeof f['path'] !== 'string' || typeof f['contentType'] !== 'string' || !/^[\w.+-]+\/[\w.+-]+$/.test(f['contentType']) || typeof f['size'] !== 'number' || f['size'] <= 0 || f['size'] > 10 * 1024 * 1024) throw new Error('Invalid attachment metadata.');
    return { filename: f['filename'], path: f['path'], contentType: f['contentType'], size: f['size'] };
  });
}

/** Attachments belong to a saved template, not its name or the lead's send count. */
export function leadEmailAttachments(templateId: string | null | undefined) {
  return templateId === "1ca8686e-462f-405e-a464-3115470db6fa"
    ? [{ filename: proposal.original_filename, url: proposal.url, contentType: proposal.content_type, size: proposal.size }]
    : [];
}