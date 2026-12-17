export type AppRole = "admin" | "senior_consultant" | "hr_consultant" | "member";

export const ROLE_LABEL: Record<AppRole, string> = {
  admin: "Admin",
  senior_consultant: "Team Leader",
  hr_consultant: "HR / Quality consultant",
  member: "Team member",
};

/** Roles an admin can hand out from the Members list (never Admin). */
export const ASSIGNABLE_ROLES: AppRole[] = ["member", "senior_consultant", "hr_consultant"];

/** Highest role wins when an account somehow holds more than one. */
export function roleFromRows(rows: { role: string }[]): AppRole {
  const roles = new Set(rows.map((r) => r.role));
  if (roles.has("admin")) return "admin";
  if (roles.has("senior_consultant")) return "senior_consultant";
  if (roles.has("hr_consultant")) return "hr_consultant";
  return "member";
}

export type ModuleKey =
  | "dashboard"
  | "marketing"
  | "new-companies"
  | "performance"
  | "hiring"
  | "email-finder"
  | "analytics"
  | "attendance"
  | "my-attendance"
  | "admin"
  | "email-approvals"
  | "lms"
  | "support"
  | "interested-leads";

export const MODULE_ACCESS: Record<AppRole, ModuleKey[]> = {
  admin: ["lms", "support", "email-approvals", "dashboard", "marketing", "new-companies", "performance", "hiring", "email-finder", "analytics", "attendance", "admin"],
  senior_consultant: ["lms", "support", "email-approvals", "dashboard", "marketing", "new-companies", "performance", "attendance", "my-attendance", "analytics"],
  hr_consultant: ["lms", "dashboard", "marketing", "new-companies", "performance", "hiring", "attendance", "my-attendance", "analytics"],
  member: ["lms", "dashboard", "marketing", "new-companies", "performance", "my-attendance"],
};

export function canAccess(role: AppRole, module: ModuleKey, warmFlowGranted = false, interestedGranted = false): boolean {
  if (module === 'interested-leads') return role === 'admin' || role === 'senior_consultant' || interestedGranted;
  if (module === 'new-companies') return role === 'admin' || warmFlowGranted;
  return MODULE_ACCESS[role].includes(module);
}

export function canViewWarmFlowTotals(role: AppRole): boolean {
  return role === 'admin';
}

/** Page each role lands on after signing in. */
export function homePath(role: AppRole): "/dashboard" | "/hiring" | "/reminders" {
  if (role === "admin" || role === "senior_consultant") return "/dashboard";
  if (role === "hr_consultant") return "/hiring";
  return "/reminders";
}

/** Admin or Team Leader (senior_consultant): manages all Marketing leads. */
export function isManagerRole(role: AppRole): boolean {
  return role === "admin" || role === "senior_consultant";
}

/** Only an admin adds leads (manually, by CSV import or by re-upload). */
export function canAddLeads(role: AppRole): boolean {
  return role === "admin";
}

/** Sees team attendance/performance; HR has admin-equivalent controls in those areas. */
export function canViewTeam(role: AppRole): boolean {
  return role === "admin" || role === "senior_consultant" || role === "hr_consultant";
}

/** Team shift corrections; HR must additionally pass the per-member self-exclusion. */
export function canEditAttendance(role: AppRole): boolean {
  return role === "admin" || role === "hr_consultant";
}

/** Admin and HR manage Performance results and targets, without broader admin access. */
export function canManagePerformance(role: AppRole): boolean {
  return role === "admin" || role === "hr_consultant";
}

/** Only Admin is exempt from clock-in, status controls and the shift gate. */
export function usesOwnAttendance(role: AppRole): boolean {
  return role !== "admin";
}

/** UI convenience only: ZEXT PRO independently enforces its own access. */
export function canViewZextProgress(role: AppRole): boolean {
  return role === "admin" || role === "hr_consultant" || role === "senior_consultant";
}

/** HR may correct other members' shifts, never her own; fail closed without identities. */
export function canEditMemberAttendance(role: AppRole, actorId: string | undefined, memberId: string | undefined): boolean {
  return Boolean(actorId && memberId && canEditAttendance(role) && (role !== "hr_consultant" || actorId !== memberId));
}

export function canManageHiring(role: AppRole): boolean {
  return role === "admin" || role === "hr_consultant";
}

/** Only an admin changes roles, never their own or another admin's. */
export function canChangeRole(actor: AppRole, target: AppRole, isSelf: boolean): boolean {
  return actor === "admin" && !isSelf && target !== "admin";
}
