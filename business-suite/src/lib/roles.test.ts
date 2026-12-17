import { describe, expect, it } from "vitest";

import {
  canAccess,
  canAddLeads,
  canChangeRole,
  canEditAttendance,
  canManageHiring,
  canManagePerformance,
  canEditMemberAttendance,
  usesOwnAttendance,
  canViewTeam,
  canViewZextProgress,
  canViewWarmFlowTotals,
  homePath,
  roleFromRows,
} from "./roles";

describe("roles", () => {
  it('Learning is available to every signed-in role', () => {
    expect(canAccess('admin', 'lms')).toBe(true);
    expect(canAccess('senior_consultant', 'lms')).toBe(true);
    expect(canAccess('hr_consultant', 'lms')).toBe(true);
    expect(canAccess('member', 'lms')).toBe(true);
  });
  it('email approvals are visible only to Admin and Team Leader', () => {
    expect(canAccess('admin', 'email-approvals')).toBe(true);
    expect(canAccess('senior_consultant', 'email-approvals')).toBe(true);
    expect(canAccess('hr_consultant', 'email-approvals')).toBe(false);
    expect(canAccess('member', 'email-approvals')).toBe(false);
  });
  it("HR / Quality consultant opens Hiring, Marketing, My Performance and team Attendance", () => {
    expect(canAccess("hr_consultant", "hiring")).toBe(true);
    expect(canAccess("hr_consultant", "marketing")).toBe(true);
    expect(canAccess("hr_consultant", "performance")).toBe(true);
    expect(canAccess("hr_consultant", "attendance")).toBe(true);
    expect(canAccess("hr_consultant", "my-attendance")).toBe(true);
    expect(canAccess("hr_consultant", "analytics")).toBe(true);
    expect(canAccess("hr_consultant", "email-finder")).toBe(false);
    expect(canAccess("hr_consultant", "dashboard")).toBe(true);
    expect(canAccess("hr_consultant", "admin")).toBe(false);
    expect(canManageHiring("hr_consultant")).toBe(true);
  });

  it("HR / Quality sees everyone's attendance and performance and can correct shifts", () => {
    expect(canViewTeam("hr_consultant")).toBe(true);
    expect(canEditAttendance("hr_consultant")).toBe(true);
    expect(canEditAttendance("admin")).toBe(true);
    expect(canViewTeam("member")).toBe(false);
  });

  it("Team Leader opens everything except Hiring and Admin", () => {
    expect(canAccess("senior_consultant", "hiring")).toBe(false);
    expect(canAccess("senior_consultant", "admin")).toBe(false);
    expect(canAccess("senior_consultant", "email-finder")).toBe(false);
    for (const m of ["dashboard", "marketing", "performance", "attendance"] as const) {
      expect(canAccess("senior_consultant", m)).toBe(true);
    }
    expect(canManageHiring("senior_consultant")).toBe(false);
  });

  it("Team Leader cannot add leads; admin can", () => {
    expect(canAddLeads("senior_consultant")).toBe(false);
    expect(canAddLeads("admin")).toBe(true);
  });

  it("team member sees their Dashboard, Marketing and My Performance without hiring access", () => {
    expect(canAccess("member", "dashboard")).toBe(true);
    expect(canAccess("member", "marketing")).toBe(true);
    expect(canAccess("member", "performance")).toBe(true);
    expect(canAccess("member", "analytics")).toBe(false);
    expect(canAccess("senior_consultant", "analytics")).toBe(true);
    expect(canAccess("member", "hiring")).toBe(false);
  });

  it("admin opens every team module", () => {
    for (const m of ["dashboard", "marketing", "performance", "hiring", "email-finder", "analytics", "attendance", "admin"] as const) {
      expect(canAccess("admin", m)).toBe(true);
    }
  });

  it("everyone who clocks in has My Attendance; admin does not clock in", () => {
    for (const r of ["member", "senior_consultant"] as const) {
      expect(canAccess(r, "my-attendance")).toBe(true);
    }
    expect(canAccess("admin", "my-attendance")).toBe(false);
    expect(canAccess("hr_consultant", "my-attendance")).toBe(true);
    expect(canAccess("member", "attendance")).toBe(false);
  });

  it("each role lands on its own start page", () => {
    expect(homePath("hr_consultant")).toBe("/hiring");
    expect(homePath("senior_consultant")).toBe("/dashboard");
    expect(homePath("member")).toBe("/reminders");
  });

  it("only an admin assigns roles, never to another admin or themselves", () => {
    expect(canChangeRole("senior_consultant", "member", false)).toBe(false);
    expect(canChangeRole("admin", "member", false)).toBe(true);
    expect(canChangeRole("admin", "admin", false)).toBe(false);
    expect(canChangeRole("admin", "member", true)).toBe(false);
  });

  it("highest role wins", () => {
    expect(roleFromRows([{ role: "member" }, { role: "hr_consultant" }])).toBe("hr_consultant");
    expect(roleFromRows([])).toBe("member");
  });
});

describe("shift corrections", () => {
  it("HR retains My Attendance and uses the same attendance gate as team members", () => {
    expect(canAccess("hr_consultant", "my-attendance")).toBe(true);
    expect(usesOwnAttendance("hr_consultant")).toBe(true);
  });
  it("HR uses live status controls and only Admin is attendance-exempt", () => {
    expect(usesOwnAttendance("hr_consultant")).toBe(true);
    expect(usesOwnAttendance("admin")).toBe(false);
    expect(usesOwnAttendance("member")).toBe(true);
    expect(usesOwnAttendance("senior_consultant")).toBe(true);
  });
  it("HR cannot correct, edit, add or delete her own shift times", () => {
    expect(canEditMemberAttendance("hr_consultant", "hr", "hr")).toBe(false);
  });
  it("HR can correct and delete other members' shifts", () => {
    expect(canEditMemberAttendance("hr_consultant", "hr", "member")).toBe(true);
    expect(canEditMemberAttendance("hr_consultant", undefined, "member")).toBe(false);
    expect(canEditMemberAttendance("admin", "admin", "admin")).toBe(true);
    expect(canEditMemberAttendance("member", "member", "other")).toBe(false);
  });
  it("Team Leaders cannot correct shifts", () => {
    expect(canEditAttendance("senior_consultant")).toBe(false);
  });
});

describe("Performance management", () => {
  it("Team Leaders can select members to view Performance", () => {
    expect(canViewTeam("senior_consultant")).toBe(true);
  });
  it("HR can select members to view Performance", () => {
    expect(canViewTeam("hr_consultant")).toBe(true);
  });
  it("ordinary members retain own-only Performance", () => {
    expect(canViewTeam("member")).toBe(false);
  });
  it("HR and Admin can edit results and targets without granting Team Leader or members access", () => {
    expect(canManagePerformance("hr_consultant")).toBe(true);
    expect(canManagePerformance("admin")).toBe(true);
    expect(canManagePerformance("senior_consultant")).toBe(false);
    expect(canManagePerformance("member")).toBe(false);
  });
});

describe("ZEXT PRO progress link", () => {
  it("shows everyone's progress for Admin, HR and Team Leader but not members", () => {
    expect(canViewZextProgress("admin")).toBe(true);
    expect(canViewZextProgress("hr_consultant")).toBe(true);
    expect(canViewZextProgress("member")).toBe(false);
    expect(canViewZextProgress("senior_consultant")).toBe(true);
  });
});

describe("Email Finder access", () => {
  it("allows only Admin, not Team Leader, HR or team members", () => {
    expect(canAccess("admin", "email-finder")).toBe(true);
    for (const role of ["senior_consultant", "hr_consultant", "member"] as const) {
      expect(canAccess(role, "email-finder")).toBe(false);
    }
  });
});

describe('Warm Flow permissions', () => {
  it('Admin always has Warm Flow access', () => {
    expect(canAccess('admin', 'new-companies', false)).toBe(true);
  });
  it('every non-admin role requires an Admin grant and loses access when revoked', () => {
    for (const role of ['member', 'senior_consultant', 'hr_consultant'] as const) {
      expect(canAccess(role, 'new-companies')).toBe(false);
      expect(canAccess(role, 'new-companies', true)).toBe(true);
      expect(canAccess(role, 'new-companies', false)).toBe(false);
    }
  });
  it('Contacts found and Companies checked remain Admin-only even for granted members', () => {
    expect(canViewWarmFlowTotals('admin')).toBe(true);
    for (const role of ['member', 'senior_consultant', 'hr_consultant'] as const) {
      expect(canAccess(role, 'new-companies', true)).toBe(true);
      expect(canViewWarmFlowTotals(role)).toBe(false);
    }
  });
});
