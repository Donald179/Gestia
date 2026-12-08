import * as React from "react";
import { Link } from "react-router-dom";
import { KeyRound, Users, ShieldCheck, Database, UserPlus, Trash2 } from "lucide-react";
import { supabase, errorMessage, clearSupabaseConfig, isEnvConfigured } from "@/lib/supabase";
import { useAuth, useOrg } from "@/contexts/AuthContext";
import { useAsync, useMembers } from "@/hooks/useData";
import { PERMS, type Role } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Badge, ConfirmDialog, Dialog, EmptyState, PageHeader, Table, TableSkeleton, Tabs, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { formatDateTime, ROLE_LABELS } from "@/lib/format";
import { isLicenseAdmin, licenseDurationLabel, licenseUserLimitLabel } from "@/lib/licenses";

const ROLE_DESC: Record<Role, string> = {
  owner: "Accès total, gestion des propriétaires",
  admin: "Accès total, gestion de l'équipe",
  manager: "Catalogue, stock, achats, annulations",
  cashier: "Ventes, factures, encaissements, clients",
  employee: "Consultation, mise à jour de ses interventions",
};

function OrgTab() {
  const { org, can } = useOrg();
  const { refresh } = useAuth();
  const toast = useToast();
  const [f, setF] = React.useState({ name: org.name, email: org.email ?? "", phone: org.phone ?? "", address: org.address ?? "", city: org.city ?? "", country: org.country ?? "", tax_id: org.tax_id ?? "", default_tax_rate: String(org.default_tax_rate ?? 0) });
  const [saving, setSaving] = React.useState(false);
  const editable = can(PERMS.manageMembers);
  const save = async () => {
    if (f.name.trim().length < 2) return toast.error("Nom invalide");
    const rate = Number(f.default_tax_rate || 0);
    if (rate < 0 || rate > 100) return toast.error("Taux de TVA invalide");
    setSaving(true);
    const { error } = await supabase.from("organizations").update({
      name: f.name.trim(), email: f.email || null, phone: f.phone || null, address: f.address || null, city: f.city || null, country: f.country || null, tax_id: f.tax_id || null, default_tax_rate: rate,
    }).eq("id", org.id);
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    await refresh();
    toast.success("Entreprise mise à jour");
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Card className="max-w-3xl">
      <CardHeader><CardTitle>Informations de l'entreprise</CardTitle><CardDescription>Affichées sur les factures, devis et reçus.</CardDescription></CardHeader>
      <CardContent>
        <fieldset disabled={!editable} className="grid sm:grid-cols-2 gap-4">
          <Field label="Nom" required className="sm:col-span-2"><Input value={f.name} onChange={set("name")} /></Field>
          <Field label="Email"><Input value={f.email} onChange={set("email")} /></Field>
          <Field label="Téléphone"><Input value={f.phone} onChange={set("phone")} /></Field>
          <Field label="Adresse"><Input value={f.address} onChange={set("address")} /></Field>
          <Field label="Ville"><Input value={f.city} onChange={set("city")} /></Field>
          <Field label="Pays"><Input value={f.country} onChange={set("country")} /></Field>
          <Field label="IFU / NIF"><Input value={f.tax_id} onChange={set("tax_id")} /></Field>
          <Field label="TVA par défaut (%)"><Input type="number" min="0" max="100" step="0.01" value={f.default_tax_rate} onChange={set("default_tax_rate")} /></Field>
          <Field label="Devise / Fuseau"><Input value={`${org.currency} · ${org.timezone}`} disabled /></Field>
        </fieldset>
        {editable ? <Button className="mt-5" onClick={save} loading={saving}>Enregistrer</Button> : <p className="text-sm text-slate-500 mt-4">Seuls les propriétaires et administrateurs peuvent modifier ces informations.</p>}
      </CardContent>
    </Card>
  );
}

function TeamTab() {
  const { can, user, role: myRole } = useOrg();
  const { org } = useOrg();
  const toast = useToast();
  const members = useMembers();
  const [addOpen, setAddOpen] = React.useState(false);
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<Role>("cashier");
  const [saving, setSaving] = React.useState(false);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const allowed = can(PERMS.manageMembers);
  const add = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast.error("Email invalide");
    setSaving(true);
    const { error } = await supabase.rpc("add_member_by_email", { p_org: org.id, p_email: email.trim(), p_role: role });
    setSaving(false);
    if (error) return toast.error("Ajout impossible", errorMessage(error));
    toast.success("Membre ajouté");
    setAddOpen(false);
    setEmail("");
    members.reload();
  };
  const changeRole = async (id: string, r: Role) => {
    const { error } = await supabase.rpc("update_member_role", { p_member: id, p_role: r });
    if (error) return toast.error("Modification impossible", errorMessage(error));
    toast.success("Rôle mis à jour");
    members.reload();
  };
  const remove = async () => {
    if (!removing) return;
    const { error } = await supabase.rpc("remove_member", { p_member: removing });
    setRemoving(null);
    if (error) return toast.error("Retrait impossible", errorMessage(error));
    toast.success("Membre retiré");
    members.reload();
  };
  const roles = (Object.keys(ROLE_LABELS) as Role[]).filter((r) => r !== "owner" || myRole === "owner");
  return (
    <div className="grid min-w-0 xl:grid-cols-3 gap-6">
      <Card className="xl:col-span-2">
        <CardHeader className="flex-row items-center justify-between"><div><CardTitle>Équipe</CardTitle><CardDescription>{members.data?.length ?? 0} membre(s)</CardDescription></div>
          {allowed && <Button onClick={() => setAddOpen(true)}><UserPlus /> Ajouter</Button>}</CardHeader>
        {members.loading ? <TableSkeleton rows={3} /> : !members.data?.length ? <EmptyState icon={Users} title="Aucun membre" /> : (
          <Table>
            <THead><tr><TH>Membre</TH><TH>Rôle</TH><TH className="w-16"></TH></tr></THead>
            <tbody>{members.data.map((m) => (
              <TR key={m.id}>
                <TD><div className="flex items-center gap-3"><div className="h-9 w-9 rounded-full bg-[#0b1530] text-white flex items-center justify-center text-sm font-semibold">{(m.profile?.full_name ?? m.profile?.email ?? "?").charAt(0).toUpperCase()}</div>
                  <div><p className="font-medium">{m.profile?.full_name ?? "—"} {m.user_id === user.id && <span className="text-xs text-slate-400">(vous)</span>}</p><p className="text-xs text-slate-500">{m.profile?.email}</p></div></div></TD>
                <TD>{allowed && m.user_id !== user.id && (m.role !== "owner" || myRole === "owner") ? (
                  <Select value={m.role} onChange={(e) => changeRole(m.id, e.target.value as Role)} className="h-8 w-44 text-xs">{roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select>
                ) : <Badge tone={m.role === "owner" ? "violet" : "blue"}>{ROLE_LABELS[m.role]}</Badge>}</TD>
                <TD>{allowed && m.user_id !== user.id && m.role !== "owner" && <Button variant="ghost" size="icon" onClick={() => setRemoving(m.id)} aria-label="Retirer"><Trash2 className="text-red-500" /></Button>}</TD>
              </TR>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-sky-500" /> Rôles & permissions</CardTitle><CardDescription>Appliqués côté base de données (RLS + fonctions sécurisées).</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {(Object.keys(ROLE_DESC) as Role[]).map((r) => <div key={r}><p className="text-sm font-medium">{ROLE_LABELS[r]}</p><p className="text-xs text-slate-500">{ROLE_DESC[r]}</p></div>)}
        </CardContent>
      </Card>
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="Ajouter un membre" description="L'utilisateur doit déjà avoir créé un compte Gestia." size="sm"
        footer={<><Button variant="outline" onClick={() => setAddOpen(false)}>Annuler</Button><Button onClick={add} loading={saving}>Ajouter</Button></>}>
        <div className="space-y-4">
          <Field label="Email du compte" required><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
          <Field label="Rôle" hint={ROLE_DESC[role]}><Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select></Field>
        </div>
      </Dialog>
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} title="Retirer le membre" message="Ce membre perdra immédiatement l'accès aux données de l'entreprise." confirmLabel="Retirer" />
    </div>
  );
}

function ProfileTab() {
  const { profile, user, refresh } = useAuth();
  const toast = useToast();
  const [name, setName] = React.useState(profile?.full_name ?? "");
  const [phone, setPhone] = React.useState(profile?.phone ?? "");
  const [pw, setPw] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    if (name.trim().length < 2) return toast.error("Nom invalide");
    setSaving(true);
    const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: phone || null }).eq("id", user!.id);
    await supabase.auth.updateUser({ data: { full_name: name.trim() } });
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    await refresh();
    toast.success("Profil mis à jour");
  };
  const changePw = async () => {
    if (pw.length < 8) return toast.error("8 caractères minimum");
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return toast.error("Erreur", errorMessage(error));
    setPw("");
    toast.success("Mot de passe modifié");
  };
  return (
    <div className="grid min-w-0 lg:grid-cols-2 gap-6 max-w-4xl">
      <Card><CardHeader><CardTitle>Mon profil</CardTitle><CardDescription>{user?.email}</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <Field label="Nom complet"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Téléphone"><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Button onClick={save} loading={saving}>Enregistrer</Button>
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Sécurité</CardTitle><CardDescription>Modifier votre mot de passe</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <Field label="Nouveau mot de passe"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Button variant="outline" onClick={changePw}>Changer le mot de passe</Button>
          {!isEnvConfigured && <div className="pt-4 border-t border-slate-100">
            <p className="text-sm font-medium flex items-center gap-2"><Database className="h-4 w-4" /> Connexion Supabase</p>
            <Button variant="ghost" size="sm" className="mt-2 text-red-600" onClick={() => { clearSupabaseConfig(); window.location.reload(); }}>Réinitialiser la connexion</Button>
          </div>}
        </CardContent></Card>
    </div>
  );
}

function AuditTab() {
  const { orgId, can } = useOrg();
  const [page, setPage] = React.useState(0);
  const logs = useAsync(async () => {
    const { data, error } = await supabase.from("audit_logs").select("id, action, entity_type, entity_id, created_at, user_id").eq("organization_id", orgId).order("created_at", { ascending: false }).range(page * 30, page * 30 + 29);
    if (error) throw error;
    return data ?? [];
  }, [orgId, page]);
  if (!can(PERMS.manageMembers)) return <Card><EmptyState icon={ShieldCheck} title="Accès réservé" description="Le journal d'audit est réservé aux propriétaires et administrateurs." /></Card>;
  const labels: Record<string, string> = { insert: "Création", update: "Modification", delete: "Suppression" };
  const entities: Record<string, string> = { customers: "Client", products: "Produit", services: "Service", sales: "Vente", invoices: "Facture", quotes: "Devis", payments: "Paiement", expenses: "Dépense", stock_movements: "Mouvement de stock", purchase_orders: "Commande fournisseur", service_orders: "Intervention", suppliers: "Fournisseur" };
  return (
    <Card>
      <CardHeader><CardTitle>Journal d'audit</CardTitle><CardDescription>Trace immuable de toutes les opérations sensibles.</CardDescription></CardHeader>
      {logs.loading ? <TableSkeleton /> : !logs.data?.length ? <EmptyState title="Aucune entrée" /> : (
        <Table>
          <THead><tr><TH>Date</TH><TH>Action</TH><TH>Élément</TH><TH>Identifiant</TH></tr></THead>
          <tbody>{logs.data.map((l) => (
            <TR key={l.id}><TD className="whitespace-nowrap">{formatDateTime(l.created_at)}</TD>
              <TD><Badge tone={l.action === "delete" ? "red" : l.action === "insert" ? "green" : "blue"}>{labels[l.action] ?? l.action}</Badge></TD>
              <TD>{entities[l.entity_type] ?? l.entity_type}</TD><TD className="font-mono text-xs text-slate-400">{l.entity_id?.slice(0, 8)}</TD></TR>
          ))}</tbody>
        </Table>
      )}
      <div className="flex justify-end gap-2 p-4 border-t border-slate-100">
        <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</Button>
        <Button variant="outline" size="sm" disabled={(logs.data?.length ?? 0) < 30} onClick={() => setPage(page + 1)}>Suivant</Button>
      </div>
    </Card>
  );
}

function LicenseTab() {
  const { org, orgId, can } = useOrg();
  const { user } = useAuth();
  const license = useAsync(async () => {
    const { data, error } = await supabase.from("organization_licenses")
      .select("activated_at, duration_days, max_users, expires_at, is_active")
      .eq("organization_id", orgId).maybeSingle();
    if (error) throw error;
    return data ?? null;
  }, [orgId]);
  const active = Boolean(license.data?.is_active && license.data.expires_at && new Date(license.data.expires_at).getTime() > Date.now());
  const status = !license.data ? "Aucune licence"
    : active ? "Active"
      : !license.data.is_active ? "Désactivée"
        : "Expirée";
  return (
    <div className="min-w-0 max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-sky-500" /> Licence de {org.name}</CardTitle>
          <CardDescription>Durée, dates d’activation et état de la licence de cette entreprise.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {license.error ? (
            <p className="text-sm text-red-600">Impossible de vérifier la licence : {license.error}</p>
          ) : license.loading ? (
            <p className="text-sm text-slate-500">Vérification en cours…</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-3">
                <Badge tone={active ? "green" : license.data && !license.data.is_active ? "amber" : "red"}>{status}</Badge>
                <span className="text-sm text-slate-600">Durée : <b>{licenseDurationLabel(license.data?.duration_days ?? null)}</b></span>
                <span className="text-sm text-slate-600">Utilisateurs : <b>{licenseUserLimitLabel(license.data?.max_users ?? null)}</b></span>
              </div>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div><dt className="text-xs text-slate-500">Date d’activation</dt><dd className="mt-1 text-sm font-medium">{license.data?.activated_at ? formatDateTime(license.data.activated_at) : "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Date d’expiration</dt><dd className="mt-1 text-sm font-medium">{license.data?.expires_at ? formatDateTime(license.data.expires_at) : "—"}</dd></div>
              </dl>
            </>
          )}
          {can(["owner", "admin"]) && <Link to="/licence" className="inline-flex h-10 items-center justify-center rounded-lg bg-sky-500 px-4 text-sm font-medium text-white hover:bg-sky-600">Activer un code</Link>}
        </CardContent>
      </Card>
      {isLicenseAdmin(user?.email) && (
        <Card>
          <CardHeader><CardTitle>Administration</CardTitle><CardDescription>Gérez les licences de toutes les entreprises.</CardDescription></CardHeader>
          <CardContent><Link to="/admin/licences" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Ouvrir la gestion des licences</Link></CardContent>
        </Card>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = React.useState<"org" | "team" | "profile" | "audit" | "license">("org");
  return (
    <div>
      <PageHeader title="Paramètres" description="Entreprise, équipe, profil et sécurité." />
      <div className="mb-6 min-w-0"><Tabs value={tab} onChange={setTab} tabs={[{ value: "org", label: "Entreprise" }, { value: "team", label: "Équipe & rôles" }, { value: "profile", label: "Mon profil" }, { value: "audit", label: "Journal d'audit" }, { value: "license", label: "Licence" }]} /></div>
      {tab === "org" && <OrgTab />}
      {tab === "team" && <TeamTab />}
      {tab === "profile" && <ProfileTab />}
      {tab === "audit" && <AuditTab />}
      {tab === "license" && <LicenseTab />}
    </div>
  );
}
