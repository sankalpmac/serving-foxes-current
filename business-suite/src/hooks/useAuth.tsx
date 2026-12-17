import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import { roleFromRows, type AppRole } from "@/lib/roles";

export type MemberProfile = {
  id: string;
  email: string;
  full_name: string | null;
  status: string;
  voiso_user_id: string | null;
};

type AuthContextValue = {
  user: User | null;
  session: Session | null;
  profile: MemberProfile | null;
  memberError: boolean;
  role: AppRole;
  /** True admin only: Hiring and role changes. */
  isAdmin: boolean;
  /** Admin or Team Leader (senior_consultant): Marketing management, Analytics, Attendance, Admin panel. */
  isManager: boolean;
  isApproved: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

// Keep one context instance across hot reloads so providers and consumers never disconnect.
const globalKey = "__sf_auth_context__" as const;
const g = globalThis as unknown as Record<string, React.Context<AuthContextValue | undefined> | undefined>;
const AuthContext = g[globalKey] ?? (g[globalKey] = createContext<AuthContextValue | undefined>(undefined));

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [role, setRole] = useState<AppRole>("member");
  const [loading, setLoading] = useState(true);
  const [memberError, setMemberError] = useState(false);

  const loadMember = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      setRole("member");
      return;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const [p, r] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, email, full_name, status, voiso_user_id")
          .eq("id", userId)
          .maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);
      if (!p.error && !r.error) {
        setMemberError(false);
        setProfile((p.data as MemberProfile | null) ?? null);
        setRole(roleFromRows(r.data ?? []));
        return;
      }
      await new Promise((res) => setTimeout(res, 1000 * 2 ** attempt));
    }
    // Keep whatever we already had: a slow database must never look like "not approved".
    setMemberError(true);
  }, []);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
      void loadMember(nextSession?.user?.id);
    });

    void supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadMember(data.session?.user?.id);
      setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, [loadMember]);

  const refresh = useCallback(async () => {
    await loadMember(session?.user?.id);
  }, [loadMember, session?.user?.id]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setRole("member");
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        profile,
        memberError,
        role,
        isAdmin: role === "admin",
        isManager: role === "admin" || role === "senior_consultant",
        isApproved: profile?.status === "approved",
        loading,
        refresh,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
