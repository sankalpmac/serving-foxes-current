import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pickBestEmail } from "@/lib/email-pick";

const PAGE_KEYWORDS = /contact|kontakt|about|team|people|staff|impressum|imprint|legal|privacy|support|company|reach|get-in-touch/i;
const MAX_PAGES = 6;
const BATCH = 3;
const JUNK_DOMAINS = /(example\.(com|org)|sentry|wixpress|domain\.com|email\.com|yourdomain|yoursite|godaddy|squarespace|cloudflare|schema\.org|w3\.org)/i;
const JUNK_EXT = /\.(png|jpe?g|gif|svg|webp|avif|css|js|ico|woff2?)$/i;

// Mirrors the database is_real_email() rule.
function isRealEmail(e: string | null | undefined): boolean {
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test((e ?? "").trim());
}

function normalizeUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    return new URL(s).toString();
  } catch {
    return null;
  }
}

async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ServingFoxesEmailFinder/1.0)", Accept: "text/html" },
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("html")) return null;
    const text = await res.text();
    return text.slice(0, 1_500_000);
  } catch {
    return null;
  }
}

const PLACEHOLDER_LOCAL = /^(you|your|yourname|name|firstname|first\.last|john|jane|john\.doe|jane\.doe|user|username|email|test|someone|me)$/i;
const PLACEHOLDER_DOMAIN = /^(company|example|domain|yourcompany|mysite|website|test)\.[a-z.]+$/i;
const FILE_TLD = /\.(mp4?|webm|mov|m4v|pdf|zip|json|xml|txt|html?|php)$/i;

function extractEmails(html: string): string[] {
  const decoded = html
    // Unescape JS/JSON escapes like \u003e and \u0040 so they don't glue onto emails.
    .replace(/\\u0040/gi, "@")
    .replace(/\\u00[0-9a-f]{2}/gi, " ")
    .replace(/\\[nrt/]/g, " ")
    .replace(/&#64;|&commat;|%40/gi, "@")
    .replace(/&#46;|&period;/gi, ".")
    .replace(/\s*[[(]\s*at\s*[\])]\s*/gi, "@")
    .replace(/\s*[[(]\s*dot\s*[\])]\s*/gi, ".");
  const found = decoded.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,24}\b/gi) ?? [];
  return found
    .map((e) => e.toLowerCase().replace(/^u00[0-9a-f]{2}/, "").replace(/^[._-]+|[._-]+$/g, ""))
    .filter((e) => {
      const [local = "", domain = ""] = e.split("@");
      if (JUNK_EXT.test(e) || FILE_TLD.test(e)) return false;
      if (JUNK_DOMAINS.test(domain) || PLACEHOLDER_DOMAIN.test(domain)) return false;
      if (/^\d+x\./.test(domain)) return false; // image@2x.png style asset names
      if (PLACEHOLDER_LOCAL.test(local) && /^(company|example)\./.test(domain)) return false;
      if (/^[0-9a-f]{16,}$/.test(local)) return false;
      return true;
    });
}

// Cheap AI pass: keeps real contact emails, drops placeholders, file names and unrelated addresses.
const AI_MODEL = "google/gemini-3.1-flash-lite";
const PRICE_IN = 0.00000025; // USD per input token (list price)
const PRICE_OUT = 0.0000015; // USD per output token

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function aiCleanup(host: string, emails: string[], sb?: any): Promise<string[]> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key || emails.length === 0) return emails;
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: AI_MODEL,
        messages: [
          {
            role: "system",
            content:
              "You clean email lists scraped from a company website. Keep only real, deliverable contact emails that belong to this company (its own domain or clearly its regional/sister domains). Remove placeholders (you@company.com, name@example), file/asset names, tracking IDs, and emails of unrelated third parties or example people. Reply with JSON only: {\"keep\":[...]}",
          },
          { role: "user", content: `Website: ${host}\nEmails:\n${emails.join("\n")}` },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) return emails;
    const j = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const inT = j.usage?.prompt_tokens ?? 0;
    const outT = j.usage?.completion_tokens ?? 0;
    if (sb) {
      await sb.from("ai_usage_logs").insert({
        feature: "email_finder_cleanup",
        model: AI_MODEL,
        input_tokens: inT,
        output_tokens: outT,
        cost_usd: inT * PRICE_IN + outT * PRICE_OUT,
        website: host,
      });
    }
    const parsed = JSON.parse(j.choices?.[0]?.message?.content ?? "{}") as { keep?: unknown };
    if (!Array.isArray(parsed.keep)) return emails;
    const allowed = new Set(emails);
    return parsed.keep.map((x) => String(x).toLowerCase()).filter((x) => allowed.has(x));
  } catch {
    return emails;
  }
}

function candidateLinks(html: string, base: URL): string[] {
  const out = new Set<string>();
  const re = /href\s*=\s*["']([^"'#]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const href = m[1] ?? "";
    if (/^(mailto|tel|javascript):/i.test(href)) continue;
    try {
      const u = new URL(href, base);
      if (u.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
      if (JUNK_EXT.test(u.pathname)) continue;
      if (PAGE_KEYWORDS.test(u.pathname)) out.add(u.origin + u.pathname);
    } catch {
      /* skip */
    }
  }
  return [...out];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function crawlSite(raw: string, sb?: any) {
  const start = normalizeUrl(raw);
  if (!start) return { emails: [] as string[], pages: 0, error: "Invalid website" };
  const home = await fetchPage(start);
  if (home == null) return { emails: [], pages: 0, error: "Website could not be opened" };
  const base = new URL(start);
  const emails = new Set(extractEmails(home));
  const links = candidateLinks(home, base).slice(0, MAX_PAGES - 1);
  const pages = await Promise.all(links.map((l) => fetchPage(l)));
  let count = 1;
  for (const p of pages) {
    if (p == null) continue;
    count++;
    extractEmails(p).forEach((e) => emails.add(e));
  }
  // Put emails on the site's own domain first.
  const host = base.hostname.replace(/^www\./, "");
  const sorted = [...emails].sort((a, b) => Number(b.endsWith(host)) - Number(a.endsWith(host)));
  const cleaned = await aiCleanup(host, sorted.slice(0, 40), sb);
  return { emails: cleaned.slice(0, 25), pages: count, error: null as string | null };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function requireAdmin(sb: any, userId: string) {
  const { data, error } = await sb.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || !data) throw new Error("This workspace tool is unavailable for your account.");
}

export const processEmailFinderBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    await requireAdmin(sb, context.userId);
    const { data: job } = await sb
      .from("email_finder_jobs")
      .select("source, auto_apply")
      .eq("id", data.jobId)
      .maybeSingle();
    // Release rows stuck in "processing" (e.g. a closed tab) after 2 minutes.
    await sb
      .from("email_finder_rows")
      .update({ status: "pending", claimed_at: null })
      .eq("job_id", data.jobId)
      .eq("status", "processing")
      .lt("claimed_at", new Date(Date.now() - 120_000).toISOString());

    const { data: pending, error } = await sb
      .from("email_finder_rows")
      .select("id")
      .eq("job_id", data.jobId)
      .eq("status", "pending")
      .order("created_at")
      .limit(BATCH);
    if (error) throw new Error(error.message);
    if (!pending?.length) return { processed: 0, remaining: false };

    const { data: claimed } = await sb
      .from("email_finder_rows")
      .update({ status: "processing", claimed_at: new Date().toISOString() })
      .in("id", pending.map((p) => p.id))
      .eq("status", "pending")
      .select("id, website, lead_id");

    await Promise.all(
      (claimed ?? []).map(async (row) => {
        const r = row.website ? await crawlSite(row.website, sb) : { emails: [], pages: 0, error: "No website" };
        await sb
          .from("email_finder_rows")
          .update({
            status: r.error ? "failed" : "done",
            emails: r.emails,
            pages_checked: r.pages,
            error: r.error,
            processed_at: new Date().toISOString(),
          })
          .eq("id", row.id);
        if (row.lead_id) {
          const best = job?.auto_apply ? pickBestEmail(r.emails, row.website) : null;
          await sb.rpc("finder_write_back", {
            p_row: row.id,
            p_email: best as string,
          });
        }
      }),
    );
    return { processed: claimed?.length ?? 0, remaining: true };
  });

const LEAD_COLUMNS = ["Name", "Company", "Website", "Previous email"];

export const createLeadEmailJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().min(1).max(200),
        leadIds: z.array(z.string().uuid()).max(5000).optional(),
        filters: z.record(z.string(), z.unknown()).optional(),
        limit: z.number().int().min(1).max(20000),
        autoApply: z.boolean(),
        skipNotFound: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    await requireAdmin(sb, context.userId);
    type L = { id: string; full_name: string | null; company: string | null; website: string | null; email: string | null };
    const leads: L[] = [];
    if (data.leadIds?.length) {
      for (let i = 0; i < data.leadIds.length; i += 500) {
        const { data: rows, error } = await sb
          .from("leads")
          .select("id, full_name, company, website, email, email_finder_status")
          .in("id", data.leadIds.slice(i, i + 500));
        if (error) throw new Error(error.message);
        for (const l of rows ?? []) {
          if (!l.website) continue;
          if (isRealEmail(l.email)) continue;
          if (data.skipNotFound && l.email_finder_status === "not_found") continue;
          leads.push(l);
        }
      }
    } else {
      const filters = {
        ...(data.filters ?? {}),
        require_website: "true",
        require_no_email: "true",
        ...(data.skipNotFound ? { skip_not_found: "true" } : {}),
      };
      for (let off = 0; leads.length < data.limit; off += 1000) {
        const { data: rows, error } = await sb.rpc("search_leads", {
          p_filters: filters,
          p_limit: Math.min(1000, data.limit - leads.length),
          p_offset: off,
        } as never);
        if (error) throw new Error(error.message);
        const list = (rows ?? []) as unknown as L[];
        leads.push(...list);
        if (list.length < 1000) break;
      }
    }
    if (!leads.length) return { jobId: null as string | null, count: 0 };

    const { data: job, error } = await sb
      .from("email_finder_jobs")
      .insert({
        name: data.name,
        columns: LEAD_COLUMNS,
        website_column: "Website",
        source: "leads",
        auto_apply: data.autoApply,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    for (let i = 0; i < leads.length; i += 500) {
      const { error: e } = await sb.from("email_finder_rows").insert(
        leads.slice(i, i + 500).map((l) => ({
          job_id: job.id,
          lead_id: l.id,
          website: l.website,
          data: { Name: l.full_name ?? "", Company: l.company ?? "", Website: l.website ?? "", "Previous email": l.email ?? "" },
        })),
      );
      if (e) throw new Error(e.message);
    }
    return { jobId: job.id as string | null, count: leads.length };
  });

export const applyFoundEmails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        jobId: z.string().uuid(),
        picks: z.array(z.object({ rowId: z.string().uuid(), email: z.string().email() })).max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    await requireAdmin(sb, context.userId);
    let picks = data.picks;
    if (!picks) {
      const { data: rows, error } = await sb
        .from("email_finder_rows")
        .select("id, emails, website")
        .eq("job_id", data.jobId)
        .eq("status", "done")
        .is("applied_email", null)
        .not("lead_id", "is", null)
        .limit(500);
      if (error) throw new Error(error.message);
      picks = (rows ?? [])
        .map((r) => ({ rowId: r.id, email: pickBestEmail(r.emails, r.website) ?? "" }))
        .filter((p) => p.email);
    }
    let applied = 0;
    let kept = 0;
    for (const p of picks) {
      const { data: res } = await sb.rpc("finder_write_back", {
        p_row: p.rowId,
        p_email: p.email,
        p_replace: false,
      });
      if (res === "applied") applied++;
      else if (res === "kept_existing") kept++;
    }
    return { applied, kept, checked: picks.length };
  });
