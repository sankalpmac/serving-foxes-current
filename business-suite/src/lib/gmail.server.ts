// Server-only Gmail helpers shared by Hiring invites and Marketing lead emails.
// Every send picks its Gmail connection by the mailbox's real address, never by
// env var suffix, and never falls back to a different inbox.

export const GMAIL_GATEWAY = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";
export const GMAIL_BATCH_GATEWAY = "https://connector-gateway.lovable.dev/google_mail/batch/gmail/v1";

/** Every linked Gmail connection key, whatever number suffix it was given. */
export function gmailConnectionKeys(): string[] {
  return Object.entries(process.env)
    .filter(([name, value]) => /^GOOGLE_MAIL_API_KEY(_\d+)?$/.test(name) && Boolean(value))
    .map(([, value]) => value as string);
}

export function gatewayHeaders(apiKey: string, connectionKey: string, extra: Record<string, string> = {}) {
  return { Authorization: `Bearer ${apiKey}`, "X-Connection-Api-Key": connectionKey, ...extra };
}

export async function mailboxProfile(apiKey: string, connectionKey: string) {
  const res = await fetch(`${GMAIL_GATEWAY}/users/me/profile`, { headers: gatewayHeaders(apiKey, connectionKey) });
  if (!res.ok) {
    console.error(`Gmail profile lookup failed [${res.status}]: ${await res.text()}`);
    return null;
  }
  const profile = (await res.json()) as { emailAddress?: string; historyId?: string };
  return profile.emailAddress
    ? { email: profile.emailAddress.toLowerCase(), historyId: profile.historyId ?? null }
    : null;
}

/** All linked mailboxes with their real addresses. */
export async function listMailboxes(apiKey: string) {
  const out: { connectionKey: string; email: string; historyId: string | null }[] = [];
  for (const key of gmailConnectionKeys()) {
    const p = await mailboxProfile(apiKey, key);
    if (p) out.push({ connectionKey: key, email: p.email, historyId: p.historyId });
  }
  return out;
}

/** Finds the linked Gmail connection whose real address matches the wanted sender. */
export async function resolveSenderMailbox(apiKey: string, wanted: string) {
  const target = wanted.trim().toLowerCase();
  const found: string[] = [];
  for (const key of gmailConnectionKeys()) {
    const p = await mailboxProfile(apiKey, key);
    if (p) found.push(p.email);
    if (p && p.email === target) return { connectionKey: key, email: p.email, found };
  }
  return { connectionKey: null, email: null, found };
}

function base64(input: string) {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

export function mimeHeader(value: string) {
  return /^[\x20-\x7E]*$/.test(value) ? value : `=?UTF-8?B?${base64(value)}?=`;
}

export type EmailAttachment = { filename: string; contentType: string; bytes: Uint8Array };

export async function loadEmailAttachments(files: { filename: string; url: string; contentType: string; size: number }[]): Promise<EmailAttachment[]> {
  return Promise.all(files.map(async (file) => {
    const response = await fetch(new URL(file.url, "https://servingfoxes.blankedge.co"), { signal: AbortSignal.timeout(15_000) });
    if (!response.ok || !response.headers.get("content-type")?.includes(file.contentType)) {
      throw new Error("The proposal attachment could not be loaded. Email not sent.");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("The proposal attachment is empty. Email not sent.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > file.size) {
        await reader.cancel();
        throw new Error("The proposal attachment is larger than expected. Email not sent.");
      }
      chunks.push(value);
    }
    if (size !== file.size) throw new Error("The proposal attachment is incomplete. Email not sent.");
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { filename: file.filename, contentType: file.contentType, bytes };
  }));
}

export function buildRawEmail(opts: { to: string; fromName: string; fromEmail: string; subject: string; body: string; htmlBody?: string | undefined; attachments?: EmailAttachment[] }) {
  const headers =
    `To: ${opts.to}\r\n` +
    `From: ${mimeHeader(opts.fromName || opts.fromEmail)} <${opts.fromEmail}>\r\n` +
    `Subject: ${mimeHeader(opts.subject)}\r\n` +
    "MIME-Version: 1.0\r\n";
  const textPart =
    'Content-Type: text/plain; charset="UTF-8"\r\n' +
    "Content-Transfer-Encoding: base64\r\n\r\n" +
    base64(opts.body).replace(/(.{76})/g, "$1\r\n");
  const attachments = opts.attachments ?? [];
  const alternative = `sf_alt_${crypto.randomUUID()}`;
  const messagePart = opts.htmlBody ? `Content-Type: multipart/alternative; boundary="${alternative}"\r\n\r\n--${alternative}\r\n${textPart}\r\n--${alternative}\r\nContent-Type: text/html; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64(opts.htmlBody).replace(/(.{76})/g, "$1\r\n")}\r\n--${alternative}--\r\n` : textPart;
  const boundary = `sf_${crypto.randomUUID()}`;
  const raw = attachments.length ? headers + `Content-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n` +
    `--${boundary}\r\n${messagePart}\r\n` + attachments.map((file) => {
      if (/[\r\n"\\]/.test(file.filename) || !/^[\w.+-]+\/[\w.+-]+$/.test(file.contentType)) throw new Error("Invalid attachment metadata.");
      let binary = "";
      file.bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
      return `--${boundary}\r\nContent-Type: ${file.contentType}; name="${file.filename}"\r\nContent-Disposition: attachment; filename="${file.filename}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${btoa(binary).replace(/(.{76})/g, "$1\r\n")}\r\n`;
    }).join("") + `--${boundary}--\r\n` : headers + messagePart;
  return base64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sendRawEmail(apiKey: string, connectionKey: string, raw: string) {
  const res = await fetch(`${GMAIL_GATEWAY}/users/me/messages/send`, {
    method: "POST",
    headers: gatewayHeaders(apiKey, connectionKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({ raw }),
  });
  if (!res.ok) {
    const errorBody = await res.text();
    console.error(`Gmail send failed [${res.status}]: ${errorBody}`);
    throw new Error(`The email could not be sent (${res.status}).`);
  }
  return (await res.json()) as { id: string; threadId: string };
}

type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[] };
export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart & { headers?: { name: string; value: string }[] };
};

function decodeB64Url(data: string) {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Plain-text body of a Gmail message (falls back to stripped HTML). */
export function messageText(msg: GmailMessage): string {
  const find = (part: GmailPart | undefined, type: string): string | null => {
    if (!part) return null;
    if (part.mimeType === type && part.body?.data) return decodeB64Url(part.body.data);
    for (const p of part.parts ?? []) {
      const r = find(p, type);
      if (r) return r;
    }
    return null;
  };
  const text = find(msg.payload, "text/plain");
  if (text) return text;
  const html = find(msg.payload, "text/html");
  if (html) return html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  return msg.snippet ?? "";
}

export function messageHeader(msg: GmailMessage, name: string) {
  return msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;
}

/** Fetches full messages through Gmail's multipart batch endpoint, 50 per request. */
export async function batchGetMessages(apiKey: string, connectionKey: string, ids: string[]) {
  const out: GmailMessage[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const boundary = `batch_${crypto.randomUUID()}`;
    const body =
      chunk
        .map(
          (id, n) =>
            `--${boundary}\r\nContent-Type: application/http\r\nContent-ID: <item${n}>\r\n\r\nGET /gmail/v1/users/me/messages/${id}?format=full\r\n\r\n`,
        )
        .join("") + `--${boundary}--`;
    const res = await fetch(GMAIL_BATCH_GATEWAY, {
      method: "POST",
      headers: gatewayHeaders(apiKey, connectionKey, { "Content-Type": `multipart/mixed; boundary=${boundary}` }),
      body,
    });
    if (!res.ok) throw new Error(`Gmail batch failed [${res.status}]: ${await res.text()}`);
    const type = res.headers.get("content-type") ?? "";
    const m = /boundary=("?)([^";]+)\1/i.exec(type);
    if (!type.includes("multipart/mixed") || !m) throw new Error(`Unexpected Gmail batch response: ${type}`);
    const text = await res.text();
    for (const part of text.split(`--${m[2]}`)) {
      const status = /HTTP\/1\.1 (\d{3})/.exec(part);
      if (!status) continue;
      const jsonStart = part.indexOf("{");
      if (status[1] !== "200") {
        console.error(`Gmail batch part failed [${status[1]}]: ${part.slice(jsonStart, jsonStart + 300)}`);
        continue;
      }
      if (jsonStart < 0) continue;
      const jsonText = part.slice(jsonStart, part.lastIndexOf("}") + 1);
      try {
        out.push(JSON.parse(jsonText) as GmailMessage);
      } catch {
        console.error("Could not parse a Gmail batch part");
      }
    }
  }
  return out;
}
