import { Check, Minus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { canAccess, ROLE_LABEL, type AppRole, type ModuleKey } from "@/lib/roles";

const ROLES: AppRole[] = ["admin", "senior_consultant", "hr_consultant", "member"];

const BADGE: Record<AppRole, string> = {
  admin: "Full access",
  senior_consultant: "No Hiring · No Admin",
  hr_consultant: "Hiring + own calls + team view",
  member: "Own leads",
};

const MODULES: { key: ModuleKey; label: string; note: Partial<Record<AppRole, string>> }[] = [
  { key: "dashboard", label: "Dashboard", note: { admin: "Workspace overview + own follow-ups", senior_consultant: "Own assigned leads and follow-ups", hr_consultant: "Own assigned leads and follow-ups", member: "Own assigned leads and follow-ups" } },
  { key: "marketing", label: "Prospects", note: { admin: "All leads, can add", senior_consultant: "All leads, cannot add", member: "Only their assigned leads", hr_consultant: "Only their assigned leads" } },
  { key: "performance", label: "My Performance", note: { admin: "Any member", senior_consultant: "Any member", member: "Their own numbers", hr_consultant: "Own numbers + view any member" } },
  { key: "hiring", label: "Hiring", note: { hr_consultant: "Full Hiring, incl. settings" } },
  { key: "email-finder", label: "Email Finder", note: {} },
  { key: "analytics", label: "Data Analytics", note: {} },
  { key: "new-companies", label: "Warm Flow", note: {} },
  { key: "attendance", label: "Attendance", note: { admin: "Shifts, statuses, violations", senior_consultant: "Shifts, statuses, violations", hr_consultant: "Correct others, never own shifts" } },
  { key: "my-attendance", label: "My Attendance", note: { senior_consultant: "Their own shifts only", hr_consultant: "Own shifts and live status controls", member: "Their own shifts only" } },
  { key: "admin", label: "Admin panel", note: {} },
];

const DETAILS: Record<AppRole, { summary: string; can: string[]; cannot: string[] }> = {
  admin: {
    summary: "Full control of the whole platform.",
    can: [
      "Open every module, including Hiring and the Admin panel",
      "Add leads by hand, by CSV import or by CSV re-upload",
      "Everything else in Prospects: assign / move / unassign callers, delete leads, CSV files, duplicates, email lists",
      "Data Analytics, Email Finder, Attendance and every member's performance",
      "Attendance warnings: bell alerts and an email for every 1st and 2nd strike in a month",
      "Use the CMS without logging in to Attendance (Admin has no attendance rules)",
      "Full backups of Prospects, Hiring and Data Analytics",
      "Approve, decline or revoke anyone's access",
      "Give people the Team Leader, HR / Quality consultant or Team member role",
      "Set phone agent IDs and daily targets",
    ],
    cannot: ["Change their own role (so the platform is never left without an admin)"],
  },
  senior_consultant: {
    summary: "Runs Prospects day-to-day, without Hiring, the Admin panel or adding leads.",
    can: [
      "Dashboard, Prospects, My Performance and Attendance",
      "See and work all leads: assign / move / unassign callers, edit, delete, follow-ups",
      "CSV files: work, re-upload to match and tag existing leads, delete; Duplicates; email lists",
      "Prospects full backup",
      "Data Analytics; Warm Flow when granted by Admin",
      "Attendance: see everyone's hours, statuses and violations, and correct shifts",
      "See and export any member's performance",
      "Must log in to Attendance before using the CMS, with the same rules as the team",
      "My Attendance: their own shifts, statuses and violations by month and by shift — opens even when not logged in to a shift",
    ],
    cannot: [
      "Add leads — no Add lead, no CSV import, and re-uploads only tag leads that already exist",
      "Open Email Finder or Hiring, or see any candidate, CV or hiring email",
      "Open the Admin panel: approvals, roles, agent IDs and targets",
    ],
  },
  hr_consultant: {
    summary: "Handles hiring, calls their own assigned leads and checks the team's attendance and performance.",
    can: [
      "Hiring: upload and re-read CVs, AI scores, candidate statuses, interview emails, hiring settings and Hiring backup",
      "Dashboard: own assigned leads, Follow-ups and Prospect follow-up schedule",
      "Data Analytics; Warm Flow when granted by Admin",
      "Prospects \"My calls\": call the leads the admin assigns to them, log outcomes, notes and follow-ups, and send them Funding / Energy emails",
      "My Performance: their own numbers, daily target and history, plus view any member's performance and follow-up lists (read-only)",
      "Attendance: see everyone's live status, hours, shifts and violations, export them and correct other members' shifts",
      "Attendance warnings: bell alerts and an email for every 1st and 2nd strike in a month",
      "Must log in to Attendance before using the CMS; set Available, Break, Unavailable or Log out like any team member",
      "My Attendance: own shifts, statuses and history — opens even when not logged in to a shift",
    ],
    cannot: [
      "Correct, edit, add or delete their own shift times",
      "Open another member's lead timelines from their Performance page",
      "Manage other people's leads in Prospects, or open Email Finder or the Admin panel",
      "Add, edit, assign or delete leads, or re-upload / delete CSV files",
    ],
  },
  member: {
    summary: "Works the leads assigned to them.",
    can: [
      "Prospects \"My calls\": only the leads assigned to them",
      "Dashboard: own assigned leads, Follow-ups and Prospect follow-up schedule",
      "Warm Flow when granted by Admin: select an available prospect and call or message it",
      "Call leads, log outcomes and notes, set follow-ups and work their Callbacks",
      "See their own lead timelines",
      "My Performance: their own numbers, daily target and history",
      "Must log in to Attendance before using the CMS; set Available, Break, Unavailable or Log out",
      "My Attendance: their own shifts, statuses and violations by month and by shift — opens even when not logged in to a shift",
    ],
    cannot: [
      "See another person's attendance",
      "See other people's leads, add, import or delete leads",
      "Open Hiring, Data Analytics, Email Finder, the team Attendance page or the Admin panel",
      "Approve anyone or change any setting",
    ],
  },
};

export function RolesGuide() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {ROLES.map((role) => (
          <div key={role} className="surface-panel space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{ROLE_LABEL[role]}</h2>
              <Badge variant={role === "member" ? "secondary" : "default"}>{BADGE[role]}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{DETAILS[role].summary}</p>
            <div>
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Can</p>
              <ul className="mt-1.5 space-y-1.5 text-sm">
                {DETAILS[role].can.map((line) => (
                  <li key={line} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Cannot</p>
              <ul className="mt-1.5 space-y-1.5 text-sm">
                {DETAILS[role].cannot.map((line) => (
                  <li key={line} className="flex gap-2">
                    <Minus className="mt-0.5 size-4 shrink-0 text-destructive" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>

      <div className="surface-panel overflow-hidden">
        <div className="border-b border-border px-5 py-3">
          <h2 className="text-base font-semibold">Module access</h2>
          <p className="text-sm text-muted-foreground">Which side-menu pages each role can open.</p>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Module</TableHead>
              {ROLES.map((role) => (
                <TableHead key={role}>{ROLE_LABEL[role]}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {MODULES.map((m) => (
              <TableRow key={m.key}>
                <TableCell className="font-medium">{m.label}</TableCell>
                {ROLES.map((role) => {
                  const ok = canAccess(role, m.key);
                  return (
                    <TableCell key={role}>
                      <div className="flex items-center gap-2">
                        {m.key === 'new-companies' && role !== 'admin' ? <span className="text-xs text-muted-foreground">Admin-selected access</span> : null}
                        {ok ? (
                          <Check className="size-4 text-success" aria-label="Yes" />
                        ) : (
                          <Minus className="size-4 text-muted-foreground" aria-label="No" />
                        )}
                        {ok && m.note[role] ? (
                          <span className="text-xs text-muted-foreground">{m.note[role]}</span>
                        ) : null}
                      </div>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          Everyone except Admin must log in to Attendance before using the CMS (My Attendance always opens). Shifts are 9 hours and log out automatically. Rules per shift: Unavailable no more than 5 minutes in one go and 20 minutes in total; Break no more than 60 minutes; Available at least 7.5 hours. Unavailable and Break violations count as strikes, reset every month: strikes 1 and 2 warn HR / Quality and Admin, from strike 3 the person is emailed. Under 7.5 hours Available emails the person straight away. Emails come from hr@theservingfoxes.co.uk.
        </p>
      </div>
    </div>
  );
}
