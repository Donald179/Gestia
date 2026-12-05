import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Sparkles, Mail, Lock, User, Building2, ShieldCheck, BarChart3, Package, Database, ArrowLeft, CheckCircle2 } from "lucide-react";
import { supabase, errorMessage, saveSupabaseConfig } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";

const redirectUrl = () => window.location.origin + window.location.pathname;

function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      <div className="hidden lg:flex flex-col justify-between bg-[#0b1530] p-12 relative overflow-hidden">
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="absolute bottom-0 -left-20 h-80 w-80 rounded-full bg-blue-600/20 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-sky-400 flex items-center justify-center"><Sparkles className="h-5 w-5 text-[#0b1530]" /></div>
          <span className="text-xl font-bold text-white">Gestia</span>
        </div>
        <div className="relative space-y-8">
          <h2 className="text-4xl font-bold text-white leading-tight">Pilotez votre entreprise,<br /><span className="text-sky-400">ventes, services et stock</span><br />en un seul endroit.</h2>
          <div className="space-y-4">
            {[
              { icon: BarChart3, t: "Tableau de bord en temps réel", d: "Chiffre d'affaires, bénéfices et impayés en FCFA." },
              { icon: Package, t: "Stock toujours à jour", d: "Mouvements automatiques à chaque vente confirmée." },
              { icon: ShieldCheck, t: "Sécurité multi-entreprise", d: "Rôles et isolation stricte des données." },
            ].map((f) => (
              <div key={f.t} className="flex gap-4">
                <div className="h-10 w-10 rounded-lg bg-white/10 flex items-center justify-center shrink-0"><f.icon className="h-5 w-5 text-sky-400" /></div>
                <div><p className="font-semibold text-white">{f.t}</p><p className="text-sm text-slate-400">{f.d}</p></div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} Gestia — Ouagadougou, Burkina Faso</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <div className="h-9 w-9 rounded-lg bg-[#0b1530] flex items-center justify-center"><Sparkles className="h-5 w-5 text-sky-400" /></div>
            <span className="text-xl font-bold">Gestia</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-slate-500 mt-1.5 mb-8">{subtitle}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

function Alert({ kind, children }: { kind: "error" | "success"; children: React.ReactNode }) {
  return (
    <div className={`rounded-lg px-4 py-3 text-sm mb-4 ${kind === "error" ? "bg-red-50 text-red-700 border border-red-100" : "bg-emerald-50 text-emerald-700 border border-emerald-100"}`}>{children}</div>
  );
}

function IconInput({ icon: Icon, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="relative">
      <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
      <Input {...props} className="pl-9 h-11" />
    </div>
  );
}

export function SetupPage() {
  const [url, setUrl] = React.useState("");
  const [key, setKey] = React.useState("");
  const [err, setErr] = React.useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^https:\/\/.+/.test(url.trim())) return setErr("L'URL doit commencer par https://");
    if (key.trim().length < 30) return setErr("Clé anonyme invalide");
    saveSupabaseConfig({ url: url.trim().replace(/\/$/, ""), anonKey: key.trim() });
    window.location.reload();
  };
  return (
    <AuthShell title="Connecter votre base Supabase" subtitle="Première configuration : renseignez votre projet Supabase.">
      <div className="rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm text-slate-700 mb-6 space-y-2">
        <p className="font-semibold flex items-center gap-2"><Database className="h-4 w-4 text-sky-600" /> Étapes</p>
        <ol className="list-decimal pl-5 space-y-1 text-slate-600">
          <li>Créez un projet sur supabase.com</li>
          <li>Ouvrez <b>SQL Editor</b> et exécutez le fichier <code className="bg-white px-1 rounded">supabase/schema.sql</code></li>
          <li>Copiez l'URL et la clé <b>anon</b> (Settings → API)</li>
        </ol>
        <p className="text-xs text-slate-500">Astuce : définissez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY pour éviter cette étape.</p>
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="URL du projet" required><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" /></Field>
        <Field label="Clé anonyme (anon key)" required><Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="eyJhbGciOi..." /></Field>
        <Button type="submit" className="w-full h-11">Enregistrer et continuer</Button>
      </form>
    </AuthShell>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) return setErr(errorMessage(error));
    navigate("/");
  };
  return (
    <AuthShell title="Bon retour 👋" subtitle="Connectez-vous à votre espace de gestion.">
      {err && <Alert kind="error">{err}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Adresse email"><IconInput icon={Mail} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@entreprise.com" autoComplete="email" /></Field>
        <Field label="Mot de passe"><IconInput icon={Lock} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" /></Field>
        <div className="flex justify-end"><Link to="/mot-de-passe-oublie" className="text-sm text-sky-600 hover:underline">Mot de passe oublié ?</Link></div>
        <Button type="submit" className="w-full h-11" loading={loading}>Se connecter</Button>
      </form>
      <p className="text-sm text-slate-500 text-center mt-8">Pas encore de compte ? <Link to="/inscription" className="text-sky-600 font-medium hover:underline">Créer un compte</Link></p>
    </AuthShell>
  );
}

export function SignupPage() {
  const navigate = useNavigate();
  const [form, setForm] = React.useState({ name: "", email: "", password: "", confirm: "" });
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [done, setDone] = React.useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (form.name.trim().length < 2) return setErr("Veuillez saisir votre nom complet.");
    if (form.password.length < 8) return setErr("Le mot de passe doit contenir au moins 8 caractères.");
    if (form.password !== form.confirm) return setErr("Les mots de passe ne correspondent pas.");
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(), password: form.password,
      options: { data: { full_name: form.name.trim() }, emailRedirectTo: redirectUrl() },
    });
    setLoading(false);
    if (error) return setErr(errorMessage(error));
    if (data.session) navigate("/onboarding");
    else setDone(true);
  };
  if (done)
    return (
      <AuthShell title="Vérifiez votre boîte mail">
        <div className="text-center py-6">
          <CheckCircle2 className="h-14 w-14 text-emerald-500 mx-auto mb-4" />
          <p className="text-slate-600">Un lien de confirmation a été envoyé à <b>{form.email}</b>. Cliquez dessus pour activer votre compte, puis connectez-vous.</p>
          <Link to="/connexion"><Button className="mt-6">Aller à la connexion</Button></Link>
        </div>
      </AuthShell>
    );
  return (
    <AuthShell title="Créer votre compte" subtitle="Démarrez la gestion de votre entreprise en 2 minutes.">
      {err && <Alert kind="error">{err}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom complet"><IconInput icon={User} required value={form.name} onChange={set("name")} placeholder="Awa Ouédraogo" /></Field>
        <Field label="Adresse email"><IconInput icon={Mail} type="email" required value={form.email} onChange={set("email")} placeholder="vous@entreprise.com" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mot de passe"><IconInput icon={Lock} type="password" required value={form.password} onChange={set("password")} placeholder="8 caractères min." /></Field>
          <Field label="Confirmation"><IconInput icon={Lock} type="password" required value={form.confirm} onChange={set("confirm")} placeholder="••••••••" /></Field>
        </div>
        <Button type="submit" className="w-full h-11" loading={loading}>Créer mon compte</Button>
      </form>
      <p className="text-sm text-slate-500 text-center mt-8">Déjà inscrit ? <Link to="/connexion" className="text-sky-600 font-medium hover:underline">Se connecter</Link></p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [msg, setMsg] = React.useState<{ kind: "error" | "success"; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectUrl() });
    setLoading(false);
    setMsg(error ? { kind: "error", text: errorMessage(error) } : { kind: "success", text: "Si un compte existe, un email de réinitialisation vient d'être envoyé." });
  };
  return (
    <AuthShell title="Mot de passe oublié" subtitle="Recevez un lien pour définir un nouveau mot de passe.">
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Adresse email"><IconInput icon={Mail} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@entreprise.com" /></Field>
        <Button type="submit" className="w-full h-11" loading={loading}>Envoyer le lien</Button>
      </form>
      <Link to="/connexion" className="flex items-center justify-center gap-1 text-sm text-slate-500 mt-8 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> Retour à la connexion</Link>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { clearRecovery } = useAuth();
  const navigate = useNavigate();
  const [pw, setPw] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setErr("Le mot de passe doit contenir au moins 8 caractères.");
    if (pw !== confirm) return setErr("Les mots de passe ne correspondent pas.");
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setLoading(false);
    if (error) return setErr(errorMessage(error));
    clearRecovery();
    navigate("/");
  };
  return (
    <AuthShell title="Nouveau mot de passe" subtitle="Choisissez un mot de passe sécurisé.">
      {err && <Alert kind="error">{err}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nouveau mot de passe"><IconInput icon={Lock} type="password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="Confirmer"><IconInput icon={Lock} type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        <Button type="submit" className="w-full h-11" loading={loading}>Mettre à jour</Button>
      </form>
    </AuthShell>
  );
}

export function OnboardingPage() {
  const { refresh, memberships, signOut } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = React.useState({ name: "", business_type: "mixte", phone: "", email: "", city: "Ouagadougou", address: "" });
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) return setErr("Le nom de l'entreprise est obligatoire.");
    setLoading(true);
    setErr("");
    const { error } = await supabase.rpc("create_organization", {
      p_name: form.name.trim(), p_business_type: form.business_type, p_phone: form.phone || null, p_email: form.email || null,
      p_address: form.address || null, p_city: form.city || null, p_currency: "XOF", p_timezone: "Africa/Ouagadougou",
    });
    if (error) {
      setLoading(false);
      return setErr(errorMessage(error));
    }
    await refresh();
    setLoading(false);
    navigate("/");
  };
  return (
    <AuthShell title={params.get("new") ? "Nouvelle entreprise" : "Configurez votre entreprise"} subtitle="Ces informations apparaîtront sur vos factures et reçus.">
      {err && <Alert kind="error">{err}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom de l'entreprise" required>
          <div className="relative"><Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" /><Input className="pl-9 h-11" value={form.name} onChange={set("name")} placeholder="Ex : Ets Kaboré & Fils" required /></div>
        </Field>
        <Field label="Type d'activité">
          <Select value={form.business_type} onChange={set("business_type")}>
            <option value="mixte">Produits et services</option>
            <option value="commerce">Commerce (vente de produits)</option>
            <option value="services">Prestations de services</option>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Téléphone"><Input value={form.phone} onChange={set("phone")} placeholder="+226 70 00 00 00" /></Field>
          <Field label="Email"><Input type="email" value={form.email} onChange={set("email")} placeholder="contact@…" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ville"><Input value={form.city} onChange={set("city")} /></Field>
          <Field label="Adresse"><Input value={form.address} onChange={set("address")} placeholder="Secteur, rue…" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2"><span className="text-slate-500">Devise :</span> <b>XOF (FCFA)</b></div>
          <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2"><span className="text-slate-500">Fuseau :</span> <b>Ouagadougou</b></div>
        </div>
        <Button type="submit" className="w-full h-11" loading={loading}>Créer l'entreprise</Button>
      </form>
      <div className="text-center mt-6">
        {memberships.length > 0 ? (
          <button onClick={() => navigate("/")} className="text-sm text-slate-500 hover:text-slate-800 cursor-pointer">Annuler</button>
        ) : (
          <button onClick={async () => { await signOut(); navigate("/connexion"); }} className="text-sm text-slate-500 hover:text-slate-800 cursor-pointer">Se déconnecter</button>
        )}
      </div>
    </AuthShell>
  );
}
