import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/AppShell";
import { MemberAttendance } from "@/components/MemberAttendance";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/my-attendance")({
  head: () => ({
    meta: [
      { title: "My Attendance — Serving Foxes Ops" },
      { name: "description", content: "Your own shifts, statuses and attendance violations by month and by shift." },
      { property: "og:title", content: "My Attendance — Serving Foxes Ops" },
      { property: "og:description", content: "Your shifts, statuses and violations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MyAttendancePage,
});

function MyAttendancePage() {
  const { user } = useAuth();
  return (
    <AppShell title="My Attendance" subtitle="Your shifts, statuses and violations — only you and management can see these">
      {user ? <MemberAttendance userId={user.id} /> : null}
    </AppShell>
  );
}
