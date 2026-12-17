export type WorkSession = {
  id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null;
  note: string | null;
  edited_by_admin: boolean;
  current_status?: "available" | "break" | "unavailable" | null;
  status_since?: string | null;
  auto_ended?: boolean;
};

/** Sessions count toward the local day they started on. */
export function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function sessionMs(s: Pick<WorkSession, "started_at" | "ended_at">, now = Date.now()) {
  const end = s.ended_at ? new Date(s.ended_at).getTime() : now;
  return Math.max(0, end - new Date(s.started_at).getTime());
}

export function formatDuration(ms: number) {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function formatClock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDay(key: string) {
  const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

/** Shifts left running this long are flagged as likely forgotten. */
export const LONG_SESSION_MS = 12 * 3600 * 1000;

/** Local calendar month as "YYYY-MM". */
export function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Start (inclusive) and end (exclusive) of a local calendar month, as ISO strings. */
export function monthRange(key: string) {
  const [y = 1970, m = 1] = key.split("-").map(Number);
  return { start: new Date(y, m - 1, 1).toISOString(), end: new Date(y, m, 1).toISOString() };
}
