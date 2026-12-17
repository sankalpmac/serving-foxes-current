import { useEffect } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { FollowUpAssistant } from '@/components/FollowUpAssistant';
import { useAuth } from '@/hooks/useAuth';
import { canAccess, homePath } from '@/lib/roles';
import logoAsset from '@/assets/serving-foxes-logo.png';

export const Route = createFileRoute('/_authenticated/assistant')({
  head: () => ({ meta: [
    { title: 'Assistant — Serving Foxes' },
    { name: 'description', content: 'Ask Serving Foxes Assistant about your live prospects, Performance and Learning, and open follow-up contact actions.' },
    { property: 'og:title', content: 'Assistant — Serving Foxes' },
    { property: 'og:description', content: 'Find your prospects and upcoming follow-ups, with calling and shared contact actions in Assistant.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: AssistantPage,
});

function AssistantPage() {
  const { user, profile, role, loading, memberError } = useAuth();
  const navigate = useNavigate();
  const allowed = canAccess(role, 'performance');

  useEffect(() => {
    if (loading) return undefined;
    if (!user) { void navigate({ to: '/auth' }); return undefined; }
    if (profile && profile.status !== 'approved') { void navigate({ to: '/pending' }); return undefined; }
    if (!profile) {
      if (memberError) return undefined;
      const timer = setTimeout(() => void navigate({ to: '/pending' }), 35000);
      return () => clearTimeout(timer);
    }
    if (!allowed) void navigate({ to: homePath(role) });
    return undefined;
  }, [loading, user, profile, role, allowed, navigate, memberError]);

  if (loading || !user || !profile || profile.status !== 'approved' || !allowed) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 bg-sidebar text-sidebar-foreground px-4 py-2.5 sm:flex sm:justify-between sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <img src={logoAsset} alt="Serving Foxes" className="h-8 w-auto shrink-0" />
          <span className="truncate text-sm font-semibold">Assistant</span>
        </div>
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <span className="hidden truncate text-sm text-sidebar-foreground/80 sm:inline">{profile.full_name ?? user.email}</span>
          <Link to={homePath(role)} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-sidebar-foreground/30 px-3 py-1.5 text-sm font-medium hover:bg-sidebar-foreground/10">
            <ArrowLeft className="size-4" aria-hidden /> Back to Suite
          </Link>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[960px] px-4 py-4 sm:px-6 sm:py-6">
          <FollowUpAssistant />
        </div>
      </main>
    </div>
  );
}
