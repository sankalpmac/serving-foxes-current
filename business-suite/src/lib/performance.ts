export function dailyTargetProgress(done: number, target: number) {
  const t = Math.max(1, target);
  return {
    met: done >= t,
    remaining: Math.max(0, t - done),
    percent: Math.min(100, Math.round((done / t) * 100)),
  };
}

const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Consecutive days the target was hit, ending today (or yesterday if today isn't hit yet). */
export function targetStreak(days: Record<string, number>, target: number, now: Date) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if ((days[key(d)] ?? 0) < target) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((days[key(d)] ?? 0) >= target) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
