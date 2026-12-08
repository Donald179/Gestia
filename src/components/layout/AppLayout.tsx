import * as React from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, Users, Package, Wrench, ShoppingCart, FileText, Wallet, Truck, BarChart3, Settings,
  Bell, LogOut, Menu, X, ChevronDown, Building2, Check, Plus, Sparkles, KeyRound,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { useAuth, useOrg } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { formatDateTime, ROLE_LABELS } from "@/lib/format";
import { isLicenseAdmin } from "@/lib/licenses";
import { useAsync } from "@/hooks/useData";

const NAV = [
  { to: "/", label: "Tableau de bord", icon: LayoutDashboard, end: true },
  { to: "/ventes", label: "Ventes", icon: ShoppingCart },
  { to: "/factures", label: "Devis & factures", icon: FileText },
  { to: "/clients", label: "Clients", icon: Users },
  { to: "/produits", label: "Produits & stock", icon: Package },
  { to: "/services", label: "Services", icon: Wrench },
  { to: "/finances", label: "Finances", icon: Wallet },
  { to: "/fournisseurs", label: "Fournisseurs", icon: Truck },
  { to: "/rapports", label: "Rapports", icon: BarChart3 },
  { to: "/parametres", label: "Paramètres", icon: Settings },
  { to: "/licence", label: "Licence", icon: KeyRound },
];

interface Notif { id: string; title: string; message: string | null; link: string | null; read_at: string | null; created_at: string }

function useClickOutside(ref: React.RefObject<HTMLElement | null>, cb: () => void) {
  React.useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && cb();
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, cb]);
}

function Notifications() {
  const { orgId } = useOrg();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<Notif[]>([]);
  const ref = React.useRef<HTMLDivElement>(null);
  useClickOutside(ref, React.useCallback(() => setOpen(false), []));

  const load = React.useCallback(async () => {
    const { data } = await supabase.from("notifications").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(20);
    setItems((data as Notif[]) ?? []);
  }, [orgId]);

  React.useEffect(() => {
    load();
    const ch = supabase
      .channel("notif-" + orgId)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `organization_id=eq.${orgId}` }, load)
      .subscribe();
    const t = setInterval(load, 60000);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(t);
    };
  }, [orgId, load]);

  const unread = items.filter((i) => !i.read_at).length;
  const markAll = async () => {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("organization_id", orgId).is("read_at", null);
    load();
  };
  const openItem = async (n: Notif) => {
    if (!n.read_at) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
    setOpen(false);
    load();
    if (n.link) navigate(n.link);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer" aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-red-500 text-[10px] font-bold text-white flex items-center justify-center">{unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl z-40">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="font-semibold text-sm">Notifications</span>
            {unread > 0 && <button onClick={markAll} className="text-xs text-sky-600 hover:underline cursor-pointer">Tout marquer comme lu</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 && <p className="text-sm text-slate-500 text-center py-8">Aucune notification</p>}
            {items.map((n) => (
              <button key={n.id} onClick={() => openItem(n)} className={cn("w-full text-left px-4 py-3 border-b border-slate-50 hover:bg-slate-50 cursor-pointer", !n.read_at && "bg-sky-50/50")}>
                <div className="flex gap-2">
                  {!n.read_at && <span className="mt-1.5 h-2 w-2 rounded-full bg-sky-500 shrink-0" />}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{n.title}</p>
                    {n.message && <p className="text-xs text-slate-500 mt-0.5">{n.message}</p>}
                    <p className="text-[11px] text-slate-400 mt-1">{formatDateTime(n.created_at)}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function OrgSwitcher({ onNavigate }: { onNavigate?: () => void }) {
  const { memberships, org, switchOrg } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useClickOutside(ref, React.useCallback(() => setOpen(false), []));
  return (
    <div className="relative px-3" ref={ref}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 rounded-xl bg-white/5 hover:bg-white/10 px-3 py-2.5 text-left transition cursor-pointer">
        <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center text-white font-bold shrink-0">
          {org?.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white truncate">{org?.name}</p>
          <p className="text-xs text-slate-400">{org?.currency} • {org?.city || "Entreprise"}</p>
        </div>
        <ChevronDown className="h-4 w-4 text-slate-400" />
      </button>
      {open && (
        <div className="absolute left-3 right-3 mt-2 rounded-xl bg-slate-800 border border-white/10 shadow-xl z-50 p-1">
          {memberships.map((m) => (
            <button key={m.id} onClick={async () => { await switchOrg(m.organization_id); setOpen(false); navigate("/"); onNavigate?.(); }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-white/10 cursor-pointer">
              <Building2 className="h-4 w-4 text-slate-400" />
              <span className="flex-1 text-left truncate">{m.organizations.name}</span>
              <span className="text-[10px] text-slate-400">{ROLE_LABELS[m.role]}</span>
              {m.organization_id === org?.id && <Check className="h-4 w-4 text-sky-400" />}
            </button>
          ))}
          <button onClick={() => { setOpen(false); navigate("/onboarding?new=1"); onNavigate?.(); }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-sky-300 hover:bg-white/10 cursor-pointer border-t border-white/5 mt-1">
            <Plus className="h-4 w-4" /> Nouvelle entreprise
          </button>
        </div>
      )}
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-[#0b1530] text-slate-300">
      <div className="flex items-center gap-2.5 px-6 h-16">
        <div className="h-8 w-8 rounded-lg bg-sky-400 flex items-center justify-center">
          <Sparkles className="h-4.5 w-4.5 text-[#0b1530]" />
        </div>
        <span className="text-lg font-bold text-white tracking-tight">Gestia</span>
      </div>
      <OrgSwitcher onNavigate={onNavigate} />
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-0.5">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={onNavigate}
            className={({ isActive }) => cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
              isActive ? "bg-sky-500/15 text-white shadow-[inset_3px_0_0_0_#38bdf8]" : "text-slate-400 hover:bg-white/5 hover:text-white"
            )}>
            {({ isActive }) => (<>
              <n.icon className={cn("h-[18px] w-[18px]", isActive ? "text-sky-400" : "text-slate-500 group-hover:text-slate-300")} />
              {n.label}
            </>)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function LicenseNotice() {
  const { orgId } = useOrg();
  const status = useAsync(async () => {
    const { data, error } = await supabase.from("organization_licenses")
      .select("expires_at, is_active").eq("organization_id", orgId).maybeSingle();
    if (error) throw error;
    return data ?? null;
  }, [orgId]);
  if (status.loading) return null;
  const active = Boolean(status.data?.is_active && status.data.expires_at && new Date(status.data.expires_at).getTime() > Date.now());
  const expired = status.error || !active;
  if (!expired) return null;
  return (
    <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <span>{status.error
        ? `La licence n’a pas pu être vérifiée : ${status.error}`
        : status.data?.is_active === false
          ? "Licence désactivée : l’entreprise est en lecture seule."
          : "Licence absente ou expirée : l’entreprise est en lecture seule."}</span>{" "}
      <NavLink to="/licence" className="font-semibold underline">Activer une licence</NavLink>
    </div>
  );
}

function UserMenu() {
  const { profile, user, role, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useClickOutside(ref, React.useCallback(() => setOpen(false), []));
  const name = profile?.full_name || user?.email || "";
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 rounded-lg p-1.5 pr-2 hover:bg-slate-100 cursor-pointer">
        <div className="h-8 w-8 rounded-full bg-[#0b1530] text-white text-sm font-semibold flex items-center justify-center">{name.charAt(0).toUpperCase()}</div>
        <div className="hidden md:block text-left">
          <p className="text-sm font-medium text-slate-900 leading-tight max-w-36 truncate">{name}</p>
          <p className="text-xs text-slate-500">{role ? ROLE_LABELS[role] : ""}</p>
        </div>
        <ChevronDown className="h-4 w-4 text-slate-400 hidden md:block" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white shadow-xl z-40 p-1">
          <div className="px-3 py-2 border-b border-slate-100 mb-1">
            <p className="text-sm font-medium truncate">{name}</p>
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <button onClick={() => { setOpen(false); navigate("/parametres"); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg hover:bg-slate-50 cursor-pointer"><Settings className="h-4 w-4" /> Paramètres</button>
          {isLicenseAdmin(user?.email) && <button onClick={() => { setOpen(false); navigate("/admin/licences"); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg hover:bg-slate-50 cursor-pointer"><KeyRound className="h-4 w-4" /> Gestion des licences</button>}
          <button onClick={async () => { await signOut(); navigate("/connexion"); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"><LogOut className="h-4 w-4" /> Déconnexion</button>
        </div>
      )}
    </div>
  );
}

export default function AppLayout() {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const location = useLocation();
  const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)));
  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-64 z-30"><Sidebar /></aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-2xl">
            <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-4 z-10 text-slate-400 p-1 cursor-pointer" aria-label="Fermer"><X className="h-5 w-5" /></button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 h-16 bg-white/85 backdrop-blur border-b border-slate-200/80 flex items-center gap-3 px-4 sm:px-6">
          <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer" aria-label="Menu"><Menu className="h-5 w-5" /></button>
          <h2 className="font-semibold text-slate-800 truncate">{current?.label ?? ""}</h2>
          <div className="flex-1" />
          <Notifications />
          <div className="h-6 w-px bg-slate-200" />
          <UserMenu />
        </header>
        <main className="min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
          <LicenseNotice />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
