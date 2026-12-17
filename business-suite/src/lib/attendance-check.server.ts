// Scheduled attendance checker: ends 9-hour shifts, records rule violations and
// sends the warning emails from the HR inbox. Runs from a cron route only.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import {
  findViolations,
  isStrikeRule,
  notifyTargets,
  RULE_LABEL,
  strikeMonth,
  type Period,
  type ViolationRule,
} from "@/lib/attendance-rules";
import { buildRawEmail, resolveSenderMailbox, sendRawEmail } from "@/lib/gmail.server";

type Admin = SupabaseClient<Database>;

/** Attendance emails always go out from this inbox. */
export const ATTENDANCE_SENDER = "hr@theservingfoxes.co.uk";
const SENDER_NAME = "Serving Foxes HR";
const MAX_EMAIL_ATTEMPTS = 5;

function chunk<T>(list: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const ukTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" });
const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};
const hm = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(Math.round(minutes % 60)).padStart(2, "0")}m`;

export async function runAttendanceCheck(db: Admin, apiKey: string | undefined) {
  // Auto log out is off: members end their own shifts.
  const autoEnded = 0;

  const now = Date.now();
  const since = new Date(now - 2 * 86400000).toISOString();
  const { data: sessions, error: sErr } = await db
    .from("work_sessions")
    .select("id, user_id, started_at, ended_at, available_checked")
    .or(`ended_at.is.null,ended_at.gte.${since}`)
    .limit(5000);
  if (sErr) throw sErr;

  const { data: adminRows } = await db.from("user_roles").select("user_id").eq("role", "admin");
  const admins = new Set((adminRows ?? []).map((r) => r.user_id));
  const shifts = (sessions ?? []).filter((s) => !admins.has(s.user_id));
  const ids = shifts.map((s) => s.id);

  const periodsBySession = new Map<string, Period[]>();
  const existing = new Set<string>();
  for (const part of chunk(ids, 200)) {
    const [{ data: periods, error: pErr }, { data: done, error: vErr }] = await Promise.all([
      db.from("work_status_periods").select("id, session_id, status, started_at, ended_at").in("session_id", part),
      db.from("attendance_violations").select("session_id, period_id, rule").in("session_id", part),
    ]);
    if (pErr) throw pErr;
    if (vErr) throw vErr;
    for (const p of periods ?? []) {
      const list = periodsBySession.get(p.session_id) ?? [];
      list.push(p as Period);
      periodsBySession.set(p.session_id, list);
    }
    for (const v of done ?? []) existing.add(v.period_id ?? `${v.session_id}|${v.rule}`);
  }

  const userIds = [...new Set(shifts.map((s) => s.user_id))];
  const { data: profiles } = userIds.length
    ? await db.from("profiles").select("id, email, full_name").in("id", userIds)
    : { data: [] };
  const profileOf = new Map((profiles ?? []).map((p) => [p.id, p]));

  const month = strikeMonth(now);
  const strikeCounts = new Map<string, number>();
  const strikesSoFar = async (userId: string) => {
    if (!strikeCounts.has(userId)) {
      const { count } = await db
        .from("attendance_violations")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("strike_month", month)
        .neq("rule", "available_short");
      strikeCounts.set(userId, count ?? 0);
    }
    return strikeCounts.get(userId) ?? 0;
  };

  let created = 0;
  const checkedIds: string[] = [];
  for (const s of shifts) {
    const periods = (periodsBySession.get(s.id) ?? []).sort((a, b) => a.started_at.localeCompare(b.started_at));
    if (!periods.length) {
      if (s.ended_at && !s.available_checked) checkedIds.push(s.id);
      continue;
    }
    const found = findViolations(s, periods, now).filter((v) => {
      if (v.rule === "available_short" && s.available_checked) return false;
      return !existing.has(v.periodId ?? `${s.id}|${v.rule}`);
    });
    for (const v of found) {
      let strike: number | null = null;
      if (isStrikeRule(v.rule)) strike = (await strikesSoFar(s.user_id)) + 1;
      const targets = notifyTargets(v.rule, strike);
      const prof = profileOf.get(s.user_id);
      const { error } = await db.from("attendance_violations").insert({
        user_id: s.user_id,
        session_id: s.id,
        period_id: v.periodId,
        rule: v.rule,
        minutes: v.minutes,
        strike_number: strike,
        strike_month: strike === null ? null : month,
        notify_member: targets.member,
        notify_staff: targets.staff,
        user_name: prof?.full_name ?? null,
        user_email: prof?.email ?? null,
      });
      if (error) {
        if (error.code !== "23505") console.error("Could not record violation:", error.message);
        continue;
      }
      if (strike !== null) strikeCounts.set(s.user_id, strike);
      created += 1;
    }
    if (s.ended_at && !s.available_checked) checkedIds.push(s.id);
  }
  for (const part of chunk(checkedIds, 200)) {
    await db.from("work_sessions").update({ available_checked: true }).in("id", part);
  }

  const emailed = await sendPendingEmails(db, apiKey);
  return { autoEnded: autoEnded ?? 0, checkedShifts: shifts.length, created, ...emailed };
}

type Violation = Database["public"]["Tables"]["attendance_violations"]["Row"];

function memberEmail(v: Violation, shiftStart: string) {
  const name = v.user_name?.split(" ")[0] || "there";
  if (v.rule === "available_short") {
    return {
      subject: "Your shift: Available time under 7.5 hours",
      body:
        `Hi ${name},\n\n` +
        `Your shift that started on ${ukTime(shiftStart)} ended with only ${hm(Number(v.minutes))} marked as Available.\n` +
        `Every 9-hour shift needs at least 7h 30m of Available time.\n\n` +
        `If something went wrong, please speak to HR.\n\n${SENDER_NAME}`,
    };
  }
  return {
    subject: `Attendance violation: ${ordinal(v.strike_number ?? 3)} this month`,
    body:
      `Hi ${name},\n\n` +
      `During your shift that started on ${ukTime(shiftStart)} you broke an attendance rule:\n` +
      `${RULE_LABEL[v.rule as ViolationRule]} (${v.minutes} minutes).\n\n` +
      `This is your ${ordinal(v.strike_number ?? 3)} attendance violation this month.\n\n` +
      `The rules for every shift:\n` +
      `- Unavailable: no more than 5 minutes in one go and 20 minutes in total\n` +
      `- Break: no more than 60 minutes in total\n` +
      `- Available: at least 7 hours 30 minutes\n\n` +
      `Please speak to HR if you need help.\n\n${SENDER_NAME}`,
  };
}

function staffEmail(v: Violation, shiftStart: string) {
  const who = v.user_name || v.user_email || "A team member";
  const n = v.strike_number ?? 1;
  return {
    subject: `Attendance warning: ${who} (${ordinal(n)} this month)`,
    body:
      `${who}${v.user_email ? ` (${v.user_email})` : ""} broke an attendance rule:\n` +
      `${RULE_LABEL[v.rule as ViolationRule]} — ${v.minutes} minutes.\n\n` +
      `Shift started: ${ukTime(shiftStart)}\n` +
      `Recorded: ${ukTime(v.created_at)}\n` +
      `Strike this month: ${n}\n\n` +
      `They have not been emailed. From their 3rd violation in a month, they are emailed directly.\n\n${SENDER_NAME}`,
  };
}

async function sendPendingEmails(db: Admin, apiKey: string | undefined) {
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const { data: pending, error } = await db
    .from("attendance_violations")
    .select("*")
    .gte("created_at", since)
    .lt("email_attempts", MAX_EMAIL_ATTEMPTS)
    .or("and(notify_member.eq.true,member_emailed_at.is.null),and(notify_staff.eq.true,staff_emailed_at.is.null)")
    .order("created_at")
    .limit(50);
  if (error) throw error;
  if (!pending?.length) return { emailsSent: 0 };

  const fail = async (v: Violation, message: string) => {
    await db
      .from("attendance_violations")
      .update({ email_attempts: v.email_attempts + 1, email_error: message.slice(0, 500) })
      .eq("id", v.id);
  };

  if (!apiKey) {
    for (const v of pending) await fail(v, "Email is not configured");
    return { emailsSent: 0 };
  }
  const mailbox = await resolveSenderMailbox(apiKey, ATTENDANCE_SENDER);
  if (!mailbox.connectionKey) {
    for (const v of pending) await fail(v, `The ${ATTENDANCE_SENDER} inbox is not connected`);
    return { emailsSent: 0 };
  }

  const { data: staffRoles } = await db.from("user_roles").select("user_id").in("role", ["admin", "hr_consultant"]);
  const staffIds = [...new Set((staffRoles ?? []).map((r) => r.user_id))];
  const { data: staffProfiles } = staffIds.length
    ? await db.from("profiles").select("id, email, notification_email").in("id", staffIds).eq("status", "approved")
    : { data: [] };

  // A member's notification email (when set) replaces their login email for these emails.
  const memberIds = [...new Set(pending.map((v) => v.user_id))];
  const { data: memberProfiles } = await db.from("profiles").select("id, notification_email").in("id", memberIds);
  const notifyEmailOf = new Map(
    (memberProfiles ?? []).filter((p) => p.notification_email?.trim()).map((p) => [p.id, p.notification_email!.trim()]),
  );

  const sessionIds = [...new Set(pending.map((v) => v.session_id))];
  const { data: shiftRows } = await db.from("work_sessions").select("id, started_at").in("id", sessionIds);
  const startOf = new Map((shiftRows ?? []).map((s) => [s.id, s.started_at]));

  let sent = 0;
  const send = async (to: string, mail: { subject: string; body: string }) => {
    const raw = buildRawEmail({ to, fromName: SENDER_NAME, fromEmail: mailbox.email!, ...mail });
    await sendRawEmail(apiKey, mailbox.connectionKey!, raw);
    sent += 1;
  };

  for (const v of pending) {
    const shiftStart = startOf.get(v.session_id) ?? v.created_at;
    try {
      const patch: Partial<Violation> = {};
      if (v.notify_staff && !v.staff_emailed_at) {
        const mail = staffEmail(v, shiftStart);
        for (const p of staffProfiles ?? []) {
          if (p.id === v.user_id) continue;
          await send(p.notification_email?.trim() || p.email, mail);
        }
        patch.staff_emailed_at = new Date().toISOString();
      }
      if (v.notify_member && !v.member_emailed_at) {
        const to = notifyEmailOf.get(v.user_id) ?? v.user_email;
        if (!to) throw new Error("The member has no login email");
        await send(to, memberEmail(v, shiftStart));
        patch.member_emailed_at = new Date().toISOString();
      }
      await db.from("attendance_violations").update({ ...patch, email_error: null }).eq("id", v.id);
    } catch (e) {
      console.error("Attendance email failed:", e);
      await fail(v, e instanceof Error ? e.message : "Email failed");
    }
  }
  return { emailsSent: sent };
}
