import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildRawEmail, resolveSenderMailbox, sendRawEmail } from "@/lib/gmail.server";

const AI_GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const CV_MODEL = "google/gemini-3.1-flash-lite";

type ExtractedCv = {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  current_title: string | null;
  years_experience: number | null;
  skills: string[];
  education: string | null;
  summary: string | null;
  score: number | null;
  reasoning: string | null;
};

function parseJsonLoose(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/**
 * Extracts the key fields from a CV's text and scores it out of 10 against the
 * position it was uploaded for, then stores the result on the candidate row.
 */
export const analyzeCandidateCv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string; cvText?: string; position?: string }) => {
    if (!input.candidateId) throw new Error("candidateId is required");
    return {
      candidateId: input.candidateId,
      cvText: (input.cvText ?? "").slice(0, 24000),
      position: input.position ?? "",
    };
  })
  .handler(async ({ data, context }) => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("AI is not configured for this project.");

    const markFailed = async (message: string) => {
      await context.supabase
        .from("candidates")
        .update({ parse_status: "failed", parse_error: message })
        .eq("id", data.candidateId);
    };

    const { data: row } = await context.supabase
      .from("candidates")
      .select("cv_path, position_applied")
      .eq("id", data.candidateId)
      .maybeSingle();
    if (!row) return { ok: false as const, error: "Candidate not found." };
    if (!data.position) data.position = row.position_applied ?? "";

    // Scanned/image-only PDFs have no text layer; for those we send the PDF itself
    // to the vision model instead of giving up.
    let pdfBase64: string | null = null;
    const textTooShort = () => (data.cvText ?? "").replace(/\s/g, "").length < 80;

    if (textTooShort()) {
      const file = await context.supabase.storage.from("cvs").download(row.cv_path);
      if (file.error || !file.data) {
        const msg = "The CV file is missing from storage (it may have failed to upload). Re-upload it.";
        await markFailed(msg);
        return { ok: false as const, error: msg };
      }
      const bytes = new Uint8Array(await file.data.arrayBuffer());
      if (bytes.length === 0) {
        const msg = "The uploaded file is empty (0 bytes). Re-upload the CV.";
        await markFailed(msg);
        return { ok: false as const, error: msg };
      }
      const header = new TextDecoder().decode(bytes.slice(0, 5));
      if (header !== "%PDF-") {
        const msg = "This file is not a real PDF (it may be a Word file or image renamed to .pdf).";
        await markFailed(msg);
        return { ok: false as const, error: msg };
      }
      if (bytes.length > 15 * 1024 * 1024) {
        const msg = "The PDF is larger than 15 MB, too big to read. Upload a smaller copy.";
        await markFailed(msg);
        return { ok: false as const, error: msg };
      }
      try {
        const { extractText, getDocumentProxy } = await import("unpdf");
        const pdf = await getDocumentProxy(bytes.slice());
        const { text } = await extractText(pdf, { mergePages: true });
        data.cvText = String(text).replace(/\s+/g, " ").slice(0, 24000);
      } catch (error) {
        console.error("PDF text read failed", error);
        const m = error instanceof Error ? error.message : String(error);
        if (/password/i.test(m)) {
          const msg = "The PDF is password-protected. Upload an unlocked copy.";
          await markFailed(msg);
          return { ok: false as const, error: msg };
        }
        data.cvText = "";
      }
      if (textTooShort()) {
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        pdfBase64 = btoa(binary);
      }
    }

    const prompt = [
      "You screen CVs for a recruiter. Read the CV and reply with json only.",
      "Return this exact json shape:",
      '{"full_name":string|null,"email":string|null,"phone":string|null,"location":string|null,',
      '"current_title":string|null,"years_experience":number|null,"skills":string[],',
      '"education":string|null,"summary":string|null,"score":number,"reasoning":string,"readable":boolean}',
      "readable = false only if the document is not a CV or cannot be read at all.",
      `The role being hired for is: "${data.position || "unspecified"}".`,
      "score = relevance of this candidate to that role, 0 to 10, one decimal allowed.",
      "reasoning = at most 2 sentences explaining the score.",
      "summary = at most 2 sentences about the candidate.",
      "skills = at most 12 short skill names.",
      "years_experience = total years of professional work. If not stated, CALCULATE it by adding up the date ranges of every job (treat 'present'/'current' as today, " + new Date().getFullYear() + "; merge overlapping jobs). If only graduation year is known, estimate from it. Use null only if the CV has no jobs or dates at all.",
      "",
      pdfBase64 ? "The CV is the attached PDF (scanned image)." : "CV TEXT:",
      pdfBase64 ? "" : data.cvText,
    ].join("\n");
    const content = pdfBase64
      ? [
          { type: "text", text: prompt },
          { type: "file", file: { filename: "cv.pdf", file_data: `data:application/pdf;base64,${pdfBase64}` } },
        ]
      : prompt;

    let response: Response;
    try {
      response = await fetch(AI_GATEWAY, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Lovable-API-Key": apiKey,
          "X-Lovable-AIG-SDK": "fetch",
        },
        body: JSON.stringify({
          model: CV_MODEL,
          messages: [{ role: "user", content }],
        }),
      });
    } catch (error) {
      console.error("CV analysis request failed", error);
      await markFailed("The screening service could not be reached.");
      return { ok: false as const, error: "The screening service could not be reached." };
    }

    if (!response.ok) {
      const body = await response.text();
      console.error(`CV analysis failed [${response.status}]: ${body}`);
      const message =
        response.status === 429
          ? "Screening is busy right now. Try again in a moment."
          : response.status === 402
            ? "AI credits are exhausted. Top up to keep screening CVs."
            : "The screening service returned an error.";
      await markFailed(message);
      return { ok: false as const, error: message };
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const raw = payload.choices?.[0]?.message?.content ?? "";
    const parsed = parseJsonLoose(raw);
    if (!parsed) {
      await markFailed("Could not read the screening result.");
      return { ok: false as const, error: "Could not read the screening result." };
    }

    if (parsed["readable"] === false) {
      const msg = pdfBase64
        ? "This is a scanned PDF and the AI could not make out a CV in the image (too blurry, blank or not a CV)."
        : "The PDF text does not look like a CV.";
      await markFailed(msg);
      return { ok: false as const, error: msg };
    }

    const skills = Array.isArray(parsed["skills"])
      ? (parsed["skills"] as unknown[])
          .map((s) => asString(s))
          .filter((s): s is string => Boolean(s))
          .slice(0, 12)
      : [];

    const score = asNumber(parsed["score"]);
    const extracted: ExtractedCv = {
      full_name: asString(parsed["full_name"]),
      email: asString(parsed["email"]),
      phone: asString(parsed["phone"]),
      location: asString(parsed["location"]),
      current_title: asString(parsed["current_title"]),
      years_experience: asNumber(parsed["years_experience"]),
      skills,
      education: asString(parsed["education"]),
      summary: asString(parsed["summary"]),
      score: score === null ? null : Math.max(0, Math.min(10, score)),
      reasoning: asString(parsed["reasoning"]),
    };

    const { error } = await context.supabase
      .from("candidates")
      .update({
        full_name: extracted.full_name,
        email: extracted.email,
        phone: extracted.phone,
        location: extracted.location,
        current_title: extracted.current_title,
        years_experience: extracted.years_experience,
        skills: extracted.skills,
        education: extracted.education,
        summary: extracted.summary,
        ai_score: extracted.score,
        ai_reasoning: extracted.reasoning,
        parse_status: "done",
        parse_error: null,
      })
      .eq("id", data.candidateId);

    if (error) {
      console.error("Saving CV analysis failed", error);
      throw new Error("Could not save the screening result.");
    }

    return { ok: true as const, candidate: extracted };
  });

/** Permanently deletes a candidate and their uploaded CV file. */
export const deleteCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string }) => {
    if (!input.candidateId) throw new Error("candidateId is required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: row, error: loadError } = await context.supabase
      .from("candidates")
      .select("cv_path")
      .eq("id", data.candidateId)
      .maybeSingle();
    if (loadError) throw new Error("Could not load the candidate.");
    if (!row) return { ok: true as const };

    if (row.cv_path) {
      // Best effort: the row must go even if the file is already gone.
      const { error: storageError } = await context.supabase.storage
        .from("cvs")
        .remove([row.cv_path]);
      if (storageError) console.error("CV file delete failed", storageError);
    }

    const { error: deleteError } = await context.supabase
      .from("candidates")
      .delete()
      .eq("id", data.candidateId);
    if (deleteError) throw new Error("Could not delete the candidate.");
    return { ok: true as const };
  });

const DEFAULT_HIRING_SENDER = "hr@theservingfoxes.co.uk";

/** Reports which mailbox candidate emails will be sent from. */
export const getSendingMailbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) return { connected: false as const, email: null };
    const { data: config } = await context.supabase
      .from("hiring_config")
      .select("sender_email")
      .limit(1)
      .maybeSingle();
    const mailbox = await resolveSenderMailbox(apiKey, config?.sender_email || DEFAULT_HIRING_SENDER);
    return mailbox.connectionKey
      ? { connected: true as const, email: mailbox.email }
      : { connected: false as const, email: null };
  });

function fillTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => values[key] ?? "");
}

/** Sends the configured meeting-invite email to a candidate. */
export const sendMeetingInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string }) => {
    if (!input.candidateId) throw new Error("candidateId is required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("Email sending is not configured for this project.");

    const { data: candidate, error: candidateError } = await context.supabase
      .from("candidates")
      .select("id, full_name, email, position_applied, invite_count")
      .eq("id", data.candidateId)
      .maybeSingle();
    if (candidateError) throw new Error("Could not load the candidate.");
    if (!candidate) throw new Error("Candidate not found.");
    if (!candidate.email) throw new Error("This candidate has no email address on file.");

    const { data: config } = await context.supabase
      .from("hiring_config")
      .select("sender_name, sender_email, subject, body, meeting_link")
      .limit(1)
      .maybeSingle();

    const values = {
      candidate_name: candidate.full_name ?? "there",
      position: candidate.position_applied ?? "the role",
      meeting_link: config?.meeting_link ?? "",
      sender_name: config?.sender_name ?? "Hiring Team",
    };

    const subject = fillTemplate(config?.subject ?? "Interview invitation", values);
    const body = fillTemplate(config?.body ?? "", values);

    const senderEmail = config?.sender_email || DEFAULT_HIRING_SENDER;
    const mailbox = await resolveSenderMailbox(apiKey, senderEmail);
    if (!mailbox.connectionKey) {
      console.error(`No linked mailbox matches the configured hiring sender (${mailbox.found.length} connected).`);
      throw new Error(
        `Not sent: the ${senderEmail} mailbox isn't connected. Connected: ${mailbox.found.join(", ") || "none"}.`,
      );
    }
    const connectionKey = mailbox.connectionKey;

    const raw = buildRawEmail({
      to: candidate.email,
      fromName: config?.sender_name ?? "Serving Foxes",
      fromEmail: senderEmail,
      subject,
      body,
    });
    await sendRawEmail(apiKey, connectionKey, raw);

    await context.supabase
      .from("candidates")
      .update({
        invite_sent_at: new Date().toISOString(),
        status: "invited",
        invite_count: (candidate.invite_count ?? 0) + 1,
      })
      .eq("id", candidate.id);

    return { ok: true as const, sentTo: candidate.email, sentFrom: mailbox.email };
  });
