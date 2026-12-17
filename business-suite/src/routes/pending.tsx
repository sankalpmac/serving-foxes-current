import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Clock, XCircle } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { homePath } from "@/lib/roles";

export const Route = createFileRoute("/pending")({
  head: () => ({
    meta: [
      { title: "Awaiting approval — Serving Foxes Ops" },
      {
        name: "description",
        content: "Your workspace access is being reviewed.",
      },
      { property: "og:title", content: "Awaiting approval — Serving Foxes Ops" },
      {
        property: "og:description",
        content: "Your workspace access is being reviewed.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PendingPage,
});

function PendingPage() {
  const { user, profile, role, loading, refresh, signOut, memberError } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      void navigate({ to: "/auth" });
      return;
    }
    if (profile?.status === "approved") void navigate({ to: homePath(role) });
  }, [loading, user, profile, role, navigate]);

  useEffect(() => {
    const interval = setInterval(() => void refresh(), 5000);
    return () => clearInterval(interval);
  }, [refresh]);


  const rejected = profile?.status === "rejected";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="surface-panel max-w-md p-7 text-center">
        {rejected ? (
          <XCircle className="mx-auto size-8 text-destructive" />
        ) : (
          <Clock className="mx-auto size-8 text-primary" />
        )}
        <h1 className="mt-4 text-xl font-semibold">
          {rejected ? "Access was declined" : "Waiting for approval"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {rejected
            ? "This account is not currently available. Contact your team for help."
            : memberError || !profile
              ? "We couldn't reach your account just now. You're still signed in — press Check again in a moment."
              : "Your workspace access is being reviewed. Thanks for your patience."}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          {!rejected ? (
            <Button variant="outline" onClick={() => void refresh()}>
              Check again
            </Button>
          ) : null}
          <Button
            onClick={() => {
              void signOut().then(() => navigate({ to: "/auth" }));
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
