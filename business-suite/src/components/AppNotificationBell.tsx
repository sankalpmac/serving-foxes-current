import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { useAppNotifications } from '@/hooks/useAppNotifications';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

export function AppNotificationBell() {
  const [open,setOpen]=useState(false);
  const {user}=useAuth();
  const client=useQueryClient();
  const notifications=useAppNotifications();
  const unread=notifications.data?.unread ?? 0;
  const show=async()=>{
    setOpen(true);
    if(!user || !unread) return;
    const result=await supabase.from('app_notifications').update({read_at:new Date().toISOString()}).eq('user_id',user.id).is('read_at',null).lte('created_at',new Date().toISOString());
    if(result.error) toast.error('Could not mark notifications as read.');
    else void client.invalidateQueries({queryKey:['app-notifications',user.id]});
  };
  return <>
    <Button variant="ghost" size="icon" className="relative shrink-0" aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`} title="Notifications" onClick={()=>void show()}>
      <Bell className="size-5" />{unread>0?<span className="absolute -right-1 -top-1 rounded bg-destructive px-1 text-xs tabular-nums text-destructive-foreground">{unread>99?'99+':unread}</span>:null}
    </Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[80dvh] overflow-y-auto"><DialogHeader><DialogTitle>Notifications</DialogTitle></DialogHeader>
      {notifications.isPending ? <p className="text-muted-foreground">Loading…</p> : notifications.isError ? <p className="text-destructive">Could not load notifications.</p> : !notifications.data?.rows.length ? <p className="text-muted-foreground">No notifications yet.</p> : notifications.data.rows.map(n=><div key={n.id} className="space-y-1 border-b border-border py-3 last:border-0">
        <p className="font-medium">{n.title}</p><p className="break-words text-sm text-muted-foreground">{n.body}</p><p className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p>
        {n.link?.startsWith('/') && !n.link.startsWith('//') ? <Button asChild variant="link" size="sm"><Link to={n.link} onClick={()=>setOpen(false)}>{n.link==='/approvals'?'Review emails':n.link==='/reminders'?'Open Follow-ups':'Open'}</Link></Button> : null}
      </div>)}
    </DialogContent></Dialog>
  </>;
}
