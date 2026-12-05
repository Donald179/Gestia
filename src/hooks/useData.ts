import * as React from "react";
import { supabase, errorMessage } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import type { Category, Customer, Product, Service, Supplier } from "@/lib/types";

/** Exécute une fonction asynchrone avec états de chargement / erreur et rechargement. */
export function useAsync<T>(fn: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fn()
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = React.useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload, setData };
}

export function useDebounced<T>(value: T, delay = 300) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    // Neutralise les caractères réservés de la syntaxe de filtre PostgREST (or=, ilike…)
    const clean = (typeof value === "string" ? value.replace(/[,()*%\\:"]/g, " ").trim() : value) as T;
    const t = setTimeout(() => setV(clean), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/** Listes de référence pour les formulaires (limitées à l'organisation courante via RLS + filtre). */
export function useCustomersList() {
  const { orgId } = useOrg();
  return useAsync(async () => {
    const { data, error } = await supabase.from("customers").select("id, name, phone").eq("organization_id", orgId).order("name").limit(1000);
    if (error) throw error;
    return data as Pick<Customer, "id" | "name" | "phone">[];
  }, [orgId]);
}

export function useProductsList(activeOnly = true) {
  const { orgId } = useOrg();
  return useAsync(async () => {
    let q = supabase.from("products").select("id, name, sku, selling_price, purchase_price, quantity, unit, min_stock, is_active").eq("organization_id", orgId).order("name").limit(2000);
    if (activeOnly) q = q.eq("is_active", true);
    const { data, error } = await q;
    if (error) throw error;
    return data as Product[];
  }, [orgId, activeOnly]);
}

export function useServicesList() {
  const { orgId } = useOrg();
  return useAsync(async () => {
    const { data, error } = await supabase.from("services").select("id, name, price, is_active, description, estimated_duration, category_id").eq("organization_id", orgId).eq("is_active", true).order("name");
    if (error) throw error;
    return data as Service[];
  }, [orgId]);
}

export function useSuppliersList() {
  const { orgId } = useOrg();
  return useAsync(async () => {
    const { data, error } = await supabase.from("suppliers").select("id, name").eq("organization_id", orgId).order("name");
    if (error) throw error;
    return data as Pick<Supplier, "id" | "name">[];
  }, [orgId]);
}

export function useCategories(type: "product" | "service" | "expense" | "income") {
  const { orgId } = useOrg();
  return useAsync(async () => {
    const { data, error } = await supabase.from("categories").select("id, name, type").eq("organization_id", orgId).eq("type", type).order("name");
    if (error) throw error;
    return data as Category[];
  }, [orgId, type]);
}

export function useMembers() {
  const { orgId } = useOrg();
  return useAsync(async () => {
    const { data, error } = await supabase.from("organization_members").select("id, user_id, role, is_active, created_at").eq("organization_id", orgId);
    if (error) throw error;
    const ids = (data ?? []).map((m) => m.user_id);
    const { data: profiles } = ids.length
      ? await supabase.from("profiles").select("id, full_name, email, phone").in("id", ids)
      : { data: [] as { id: string; full_name: string | null; email: string | null; phone: string | null }[] };
    return (data ?? []).map((m) => ({ ...m, profile: profiles?.find((p) => p.id === m.user_id) ?? null }));
  }, [orgId]);
}

export const PAGE_SIZE = 15;
