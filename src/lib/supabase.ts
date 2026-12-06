import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const CONFIG_KEY = "gestia.supabase.config";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (envUrl && envKey) return { url: envUrl, anonKey: envKey };
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SupabaseConfig;
      if (parsed.url && parsed.anonKey) return parsed;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function saveSupabaseConfig(cfg: SupabaseConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
}

export function clearSupabaseConfig() {
  localStorage.removeItem(CONFIG_KEY);
}

export const isEnvConfigured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;
const cfg = getSupabaseConfig();
if (cfg) {
  client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
}

/** Client Supabase (non nul une fois l'application configurée). */
export const supabase = client as SupabaseClient;
export const isSupabaseConfigured = client !== null;

/** Traduit les erreurs Supabase/PostgreSQL en messages lisibles en français. */
export function errorMessage(err: unknown): string {
  if (!err) return "Erreur inconnue";
  const e = err as { message?: string; code?: string; details?: string };
  const msg = e.message ?? String(err);
  if (e.code === "23505") return "Cet enregistrement existe déjà (doublon).";
  if (e.code === "23503") return "Opération impossible : cet élément est utilisé ailleurs.";
  if (e.code === "42501" || /row-level security/i.test(msg)) return "Accès refusé : vous n'avez pas les permissions nécessaires.";
  if (/Invalid login credentials/i.test(msg)) return "Email ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(msg)) return "Veuillez confirmer votre adresse email avant de vous connecter.";
  if (/User already registered/i.test(msg)) return "Un compte existe déjà avec cet email.";
  if (/Password should be at least/i.test(msg)) return "Le mot de passe doit contenir au moins 6 caractères.";
  if (/Failed to fetch/i.test(msg)) return "Connexion au serveur impossible. Vérifiez votre connexion internet.";
  if (
    ["42P01", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(e.code ?? "") ||
    /function .* does not exist|relation .* does not exist|could not find the (function|table|column).*schema cache/i.test(msg)
  ) return "Le schéma Supabase est incomplet ou pas encore à jour. Exécutez la version actuelle de supabase/schema.sql dans SQL Editor. Si l’erreur persiste, actualisez le cache du schéma API Supabase.";
  return msg;
}

export function newIdempotencyKey() {
  return crypto.randomUUID();
}
