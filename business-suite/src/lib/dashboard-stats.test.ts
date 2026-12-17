import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { dashboardStats } from './dashboard-stats';

function client() {
  const reads: { table: string; filters: Record<string, string> }[] = [];
  const db = { from: (table: string) => ({ select: () => {
    const filters: Record<string, string> = {};
    const query = {
      eq: (key: string, value: string) => { filters[key] = value; return query; },
      then: (resolve: (value: { count: number; error: null }) => unknown) => {
        reads.push({ table, filters });
        return Promise.resolve(resolve({ count: table === 'leads' ? (filters['assigned_to'] === 'own-member' ? 7 : 100) : 3, error: null }));
      },
    };
    return query;
  } }) } as unknown as SupabaseClient<Database>;
  return { db, reads };
}

describe('assigned-work dashboard', () => {
  for (const role of ['member', 'senior_consultant', 'hr_consultant'] as const) {
    it(`${role} counts only their 7 assigned leads, never the workspace's 100`, async () => {
      const { db, reads } = client();
      expect(await dashboardStats(db, 'own-member', role)).toEqual({ assigned: 7, leads: null, candidates: null, pending: null });
      expect(reads).toEqual([{ table: 'leads', filters: { assigned_to: 'own-member' } }]);
    });
  }
  it('Admin retains the workspace and approval overview separately from their assigned work', async () => {
    const { db } = client();
    expect(await dashboardStats(db, 'own-member', 'admin')).toEqual({ assigned: 7, leads: 100, candidates: 3, pending: 3 });
  });
  it('never requests any leads without a signed-in member', async () => {
    const { db, reads } = client();
    await expect(dashboardStats(db, '', 'member')).rejects.toThrow('Sign in');
    expect(reads).toEqual([]);
  });
});