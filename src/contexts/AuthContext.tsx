import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { Membership, Organization, Profile, Role } from "@/lib/types";

interface AuthState {
  loading: boolean;
  userReady: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  memberships: Membership[];
  org: Organization | null;
  role: Role | null;
  recovery: boolean;
  refresh: () => Promise<void>;
  switchOrg: (orgId: string) => Promise<void>;
  signOut: () => Promise<void>;
  can: (roles: Role[]) => boolean;
  clearRecovery: () => void;
}

const Ctx = React.createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [memberships, setMemberships] = React.useState<Membership[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [userReady, setUserReady] = React.useState(false);
  const loadedFor = React.useRef<string | null>(null);
  const [recovery, setRecovery] = React.useState(() => sessionStorage.getItem("gestia.recovery") === "1");

  const loadUserData = React.useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setMemberships([]);
      loadedFor.current = null;
      setUserReady(true);
      return;
    }
    if (loadedFor.current !== s.user.id) setUserReady(false);
    const [p, m] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", s.user.id).maybeSingle(),
      supabase.from("organization_members").select("id, organization_id, user_id, role, organizations(*)").eq("user_id", s.user.id).eq("is_active", true),
    ]);
    setProfile((p.data as Profile) ?? null);
    setMemberships(((m.data ?? []) as unknown as Membership[]).filter((x) => x.organizations));
    loadedFor.current = s.user.id;
    setUserReady(true);
  }, []);

  React.useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadUserData(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") {
        sessionStorage.setItem("gestia.recovery", "1");
        setRecovery(true);
      }
      if ((s?.user.id ?? null) !== loadedFor.current) setUserReady(false);
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        // différer pour éviter un deadlock dans le callback Supabase
        setTimeout(() => loadUserData(s), 0);
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadUserData]);

  const current = React.useMemo(() => {
    if (!memberships.length) return null;
    return memberships.find((m) => m.organization_id === profile?.current_organization_id) ?? memberships[0];
  }, [memberships, profile]);

  const value: AuthState = {
    loading,
    userReady,
    session,
    user: session?.user ?? null,
    profile,
    memberships,
    org: current?.organizations ?? null,
    role: current?.role ?? null,
    recovery,
    clearRecovery: () => {
      sessionStorage.removeItem("gestia.recovery");
      setRecovery(false);
    },
    refresh: async () => {
      const { data } = await supabase.auth.getSession();
      await loadUserData(data.session);
    },
    switchOrg: async (orgId) => {
      const { error } = await supabase.rpc("set_current_organization", { p_org: orgId });
      if (error) throw error;
      setProfile((p) => (p ? { ...p, current_organization_id: orgId } : p));
    },
    signOut: async () => {
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      setMemberships([]);
    },
    can: (roles) => (current ? roles.includes(current.role) : false),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

/** Retourne l'organisation courante (garantie non nulle dans l'app protégée). */
export function useOrg() {
  const { org, role, can, user } = useAuth();
  if (!org) throw new Error("Aucune organisation active");
  return { org, orgId: org.id, role: role!, can, user: user! };
}
