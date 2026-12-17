import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';

export function useAppNotifications() {
  const {user,isApproved} = useAuth();
  const client = useQueryClient();
  const userId = user?.id;
  useEffect(()=>{
    if(!userId || !isApproved) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = ()=>{
      if(timer) clearTimeout(timer);
      timer=setTimeout(()=>{
        void client.invalidateQueries({queryKey:['app-notifications',userId]});
        void client.invalidateQueries({queryKey:['email-approval-count']});
        void client.invalidateQueries({queryKey:['email-approvals']});
        void client.invalidateQueries({queryKey:['lead-email-approvals']});
      },250);
    };
    const channel=supabase.channel(`app-notifications-${userId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'app_notifications',filter:`user_id=eq.${userId}`},refresh)
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'app_notifications',filter:`user_id=eq.${userId}`},refresh)
      .subscribe(status=>{if(status==='SUBSCRIBED') refresh();});
    return ()=>{if(timer) clearTimeout(timer);void supabase.removeChannel(channel);};
  },[client,userId,isApproved]);
  return useQuery({queryKey:['app-notifications',userId],enabled:Boolean(userId)&&isApproved,refetchInterval:30000,queryFn:async()=>{
    if(!userId) return {rows:[],unread:0};
    const [rows,count]=await Promise.all([
      supabase.from('app_notifications').select('*').eq('user_id',userId).order('created_at',{ascending:false}).limit(100),
      supabase.from('app_notifications').select('id',{count:'exact',head:true}).eq('user_id',userId).is('read_at',null),
    ]);
    if(rows.error) throw rows.error; if(count.error) throw count.error;
    return {rows:rows.data,unread:count.count ?? 0};
  }});
}
