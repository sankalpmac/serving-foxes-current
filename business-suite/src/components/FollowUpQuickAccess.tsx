import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CalendarClock, ExternalLink } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { MemberReminders } from './MemberReminders';

export function FollowUpQuickAccess() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return <>
    <Button size="sm" variant="outline" title="Open follow-ups" aria-label="Open follow-ups" onClick={() => setOpen(true)}>
      <CalendarClock className="size-4" /><span className="hidden sm:inline">Follow-ups</span>
    </Button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Follow-ups</SheetTitle>
          <SheetDescription>Your prospects and next conversations</SheetDescription>
          <Button asChild size="sm" variant="outline" className="w-fit"><Link to="/reminders" onClick={() => setOpen(false)}><ExternalLink className="size-4" />Open full page</Link></Button>
        </SheetHeader>
        {open ? <div className="py-4"><MemberReminders member={user.id} allowEscalation /></div> : null}
      </SheetContent>
    </Sheet>
  </>;
}