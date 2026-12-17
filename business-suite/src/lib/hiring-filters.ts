export type HiringFilterCandidate = {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  current_title: string | null;
  years_experience: number | null;
  skills: string[] | null;
  education: string | null;
  summary: string | null;
  position_applied: string | null;
  ai_score: number | null;
  parse_status: string;
  status: string;
  invite_count: number;
  cv_file_name: string | null;
};

export const EXPERIENCE_BANDS = [
  { key: "0-5", label: "0–5 years" },
  { key: "5-10", label: "5–10 years" },
  { key: "10-15", label: "10–15 years" },
  { key: "15+", label: "15+ years" },
  { key: "unknown", label: "Unknown" },
] as const;

export function positionKey(value: string | null) {
  return (value?.trim() || "No position set").toLowerCase().replace(/\s+/g, " ");
}

export function formatPosition(value: string | null) {
  const normalized = value?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function bandFor(years: number | null): string {
  if (years === null || !Number.isFinite(years) || years < 0) return "unknown";
  if (years < 5) return "0-5";
  if (years < 10) return "5-10";
  if (years < 15) return "10-15";
  return "15+";
}

export const DEFAULT_HIRING_FILTERS = {
  search: "",
  status: "all",
  location: "",
  title: "",
  skills: "",
  education: "",
  minYears: "",
  maxYears: "",
  minScore: "",
  maxScore: "",
  parse: "all",
  email: "all",
  invites: "all",
};
export type HiringFilters = typeof DEFAULT_HIRING_FILTERS;

export function matchesHiringFilters(c: HiringFilterCandidate, f: HiringFilters) {
  const includes = (value: string | null, query: string) =>
    !query.trim() || (value ?? "").toLowerCase().includes(query.trim().toLowerCase());
  const range = (value: number | null, min: string, max: string) =>
    (!min.trim() && !max.trim()) ||
    (value !== null &&
      (!min.trim() || value >= Number(min)) &&
      (!max.trim() || value <= Number(max)));
  const text = [
    c.full_name,
    c.email,
    c.phone,
    c.current_title,
    c.position_applied,
    c.location,
    c.education,
    c.summary,
    c.cv_file_name,
    ...(c.skills ?? []),
  ].join(" ");
  return (
    includes(text, f.search) &&
    (f.status === "all" || c.status === f.status) &&
    includes(c.location, f.location) &&
    includes(c.current_title, f.title) &&
    includes(c.education, f.education) &&
    f.skills.split(",").every((skill) => includes((c.skills ?? []).join(" "), skill)) &&
    range(c.years_experience, f.minYears, f.maxYears) &&
    range(c.ai_score, f.minScore, f.maxScore) &&
    (f.parse === "all" ||
      (f.parse === "unrated" ? c.parse_status !== "done" : c.parse_status === f.parse)) &&
    (f.email === "all" || (f.email === "present" ? Boolean(c.email?.trim()) : !c.email?.trim())) &&
    (f.invites === "all" || (f.invites === "sent" ? c.invite_count > 0 : c.invite_count === 0))
  );
}
