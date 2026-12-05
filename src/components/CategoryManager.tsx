import * as React from "react";
import { Plus, Trash2, Pencil, Check, X, Tags } from "lucide-react";
import { supabase, errorMessage } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useCategories } from "@/hooks/useData";
import { PERMS } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Card } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";

export function CategoryManager({ type, title }: { type: "product" | "service" | "expense" | "income"; title: string }) {
  const { orgId, can } = useOrg();
  const toast = useToast();
  const cats = useCategories(type);
  const [name, setName] = React.useState("");
  const [editId, setEditId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const allowed = can(PERMS.manageCatalog);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("categories").insert({ organization_id: orgId, name: name.trim(), type });
    setBusy(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    setName("");
    cats.reload();
    toast.success("Catégorie ajoutée");
  };
  const rename = async (id: string) => {
    if (!editName.trim()) return;
    const { error } = await supabase.from("categories").update({ name: editName.trim() }).eq("id", id).eq("organization_id", orgId);
    if (error) return toast.error("Erreur", errorMessage(error));
    setEditId(null);
    cats.reload();
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("categories").delete().eq("id", id).eq("organization_id", orgId);
    if (error) return toast.error("Suppression impossible", errorMessage(error));
    cats.reload();
    toast.success("Catégorie supprimée");
  };

  return (
    <Card className="p-5 max-w-2xl">
      <h3 className="font-semibold mb-4">{title}</h3>
      {allowed && (
        <form onSubmit={add} className="flex gap-2 mb-4">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nouvelle catégorie…" />
          <Button type="submit" loading={busy}><Plus /> Ajouter</Button>
        </form>
      )}
      {cats.loading ? <Skeleton className="h-24" /> : !cats.data?.length ? <EmptyState icon={Tags} title="Aucune catégorie" /> : (
        <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
          {cats.data.map((c) => (
            <div key={c.id} className="flex items-center gap-2 px-4 py-2.5">
              {editId === c.id ? (
                <>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-8" autoFocus onKeyDown={(e) => e.key === "Enter" && rename(c.id)} />
                  <Button size="icon" variant="ghost" onClick={() => rename(c.id)} aria-label="Valider"><Check className="text-emerald-600" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => setEditId(null)} aria-label="Annuler"><X /></Button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm">{c.name}</span>
                  {allowed && <>
                    <Button size="icon" variant="ghost" onClick={() => { setEditId(c.id); setEditName(c.name); }} aria-label="Renommer"><Pencil /></Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(c.id)} aria-label="Supprimer"><Trash2 className="text-red-500" /></Button>
                  </>}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
