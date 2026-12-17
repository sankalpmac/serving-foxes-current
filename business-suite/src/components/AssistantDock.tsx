import { useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { MessageSquareText, X } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { canAccess } from "@/lib/roles";
import { FollowUpAssistant } from "@/components/FollowUpAssistant";

const HIDDEN_PATHS = new Set(["/", "/auth", "/pending", "/assistant"]);

/**
 * Assistant dock: the chat opens in place on whatever page the member is on.
 * No navigation, no separate screen — the button and the panel live together.
 */
export function AssistantDock() {
  const { user, profile, role } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const visible =
    Boolean(user) &&
    profile?.status === "approved" &&
    !HIDDEN_PATHS.has(pathname) &&
    canAccess(role, "performance");

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const input = panelRef.current?.querySelector<HTMLInputElement>('input[aria-label="Ask Assistant"]');
    input?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!visible) return null;

  return (
    <>
      {open ? (
        <div
          ref={panelRef}
          role="region"
          aria-label="Assistant"
          className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex max-h-[min(720px,calc(100dvh-6rem))] min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-background sm:inset-x-auto sm:right-6 sm:w-[min(720px,calc(100vw-3rem))]"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-sidebar px-4 py-2.5 text-sidebar-foreground">
            <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
              <MessageSquareText className="size-4 shrink-0" aria-hidden />
              Assistant
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Assistant"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-sidebar-foreground/30 px-2.5 py-1 text-xs font-medium hover:bg-sidebar-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X className="size-3.5" aria-hidden />
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4">
            <FollowUpAssistant />
          </div>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? "Close Assistant" : "Chat with Assistant"}
        className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 flex items-center gap-2 rounded-full border border-primary/30 bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:right-6 sm:bottom-6"
      >
        {open ? <X className="size-5 shrink-0" aria-hidden /> : <MessageSquareText className="size-5 shrink-0" aria-hidden />}
        <span className="hidden sm:inline">{open ? "Close" : "Assistant"}</span>
      </button>
    </>
  );
}
