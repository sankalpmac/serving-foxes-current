import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { AppRole } from './roles';

/** Dashboard scope is narrower than management access: only Admin gets totals. */
export async function dashboardStats(db: SupabaseClient<Database>, member: string, role: AppRole) {
  if (!member) throw new Error('Sign in to see your assigned work.');
  const admin = role === 'admin';
  const [assigned, leads, candidates, pending] = await Promise.all([
    db.from('leads').select('id', { count: 'exact', head: true }).eq('assigned_to', member),
    admin ? db.from('leads').select('id', { count: 'exact', head: true }) : Promise.resolve(null),
    admin ? db.from('candidates').select('id', { count: 'exact', head: true }) : Promise.resolve(null),
    admin ? db.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending') : Promise.resolve(null),
  ]);
  for (const result of [assigned, leads, candidates, pending]) {
    if (result?.error) throw result.error;
  }
  return { assigned: assigned.count ?? 0, leads: leads?.count ?? null, candidates: candidates?.count ?? null, pending: pending?.count ?? null };
}