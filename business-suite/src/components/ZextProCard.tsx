import { BookOpen, ExternalLink, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ZEXT_PRO_LEARNING_URL, ZEXT_PRO_PROGRESS_URL } from "@/lib/links";
import { canViewZextProgress, type AppRole } from "@/lib/roles";

export function ZextProCard({ role }: { role: AppRole }) {
  return (
    <section aria-label="ZEXT PRO" className="mb-6 flex flex-wrap items-center justify-between gap-5 rounded-lg border border-primary/25 bg-primary/5 p-5">
      <div className="flex min-w-0 items-start gap-3">
        <BookOpen className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-primary">ZEXT PRO</p>
          <h2 className="mt-1 text-lg font-semibold">Learning process</h2>
          <p className="mt-1 text-sm text-muted-foreground">See where you are in your learning journey</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={ZEXT_PRO_LEARNING_URL} target="_blank" rel="noopener noreferrer">
            Open ZEXT PRO <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        </Button>
        {canViewZextProgress(role) ? (
          <Button asChild variant="outline">
            <a href={ZEXT_PRO_PROGRESS_URL} target="_blank" rel="noopener noreferrer">
              <Users className="size-4" aria-hidden="true" /> View everyone's progress
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </Button>
        ) : null}
      </div>
    </section>
  );
}