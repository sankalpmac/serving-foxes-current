import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Megaphone, PhoneCall, Users, Bell } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import markAsset from "@/assets/serving-foxes-mark.png";
import { useAuth } from "@/hooks/useAuth";
import { homePath } from "@/lib/roles";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Serving Foxes — Lead Marketing, Calling & Follow-ups" },
      {
        name: "description",
        content:
          "Stay connected with your leads, team conversations and follow-ups in Serving Foxes CRM.",
      },
      { property: "og:title", content: "Serving Foxes — Lead Marketing, Calling & Follow-ups" },
      {
        property: "og:description",
        content:
          "Keep your leads, conversations and follow-ups together in Serving Foxes CRM.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: Megaphone,
    title: "Lead marketing",
    body: "Import or add leads, group them into email lists and export any segment as CSV.",
  },
  {
    icon: PhoneCall,
    title: "Call floor",
    body: "Keep conversations moving with your leads, call notes and next steps.",
  },
  {
    icon: Bell,
    title: "Follow-ups",
    body: "See who to follow up, when, and who is overdue, live from your leads.",
  },
  {
    icon: Users,
    title: "Your team workspace",
    body: "A shared place to stay connected and keep your work moving.",
  },
];

function Landing() {
  const { user, loading, profile, role } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading || !user || !profile) return;
    if (profile?.status !== "approved") {
      void navigate({ to: "/pending" });
      return;
    }
    void navigate({ to: homePath(role) });
  }, [loading, user, profile, role, navigate]);


  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <span className="flex items-center gap-2.5 font-display text-lg font-semibold">
          <img src={markAsset} alt="" className="size-8" />
          Serving Foxes
        </span>
        <Button asChild size="sm">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>

      <section className="mx-auto max-w-6xl px-6 pb-16 pt-10">
        <p className="text-sm font-medium tracking-wide text-primary uppercase">
          Internal operations platform
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl leading-tight font-semibold sm:text-5xl">
          Serving Foxes CRM suite
        </h1>
        <p className="mt-4 max-w-2xl text-base text-muted-foreground">
          Your leads, emails, calls and follow-ups — together with your team.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to="/auth">Create an account</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/auth">I already have access</Link>
          </Button>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <div key={feature.title} className="surface-panel p-5">
            <feature.icon className="size-5 text-primary" />
            <h2 className="mt-3 text-base font-semibold">{feature.title}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{feature.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
