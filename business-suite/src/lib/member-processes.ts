import type { Database } from '@/integrations/supabase/types';
import type { Process } from './follow-up-engine';
export type MemberProcessRow=Database['public']['Tables']['member_processes']['Row'];
export function selectedMemberProcesses(rows: readonly MemberProcessRow[],member: string,direction:'inbound'|'outbound'):Process[] {
  return rows.filter(r=>r.member_id===member&&(direction==='inbound'?r.active:r.outbound_active)).map(r=>r.process);
}