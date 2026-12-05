import * as React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { supabase, errorMessage } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync } from "@/hooks/useData";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Table, TableSkeleton, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";

type DurationKey = "14_days" | "30_days" | "1_year";

const DURATIONS: { value: DurationKey; label: string }[] = [
  { value: "14_days", label: "14 jours" },
  { value: "30_days", label: "30 jours" },
  { value: "1_year", label: "1 an" },
];

type LicenseCodeRecord = {
  license_id: string;
  duration_key: DurationKey;
  created_at: string;
  redeemed_at: string | null;
  organization_name: string | null;
  expires_at: string | null;
};

function expiryLabel(expiresAt: string | null) {
  return expiresAt ? formatDateTime(expiresAt) : "—";
}

export function ActivateLicensePage() {
  const { org, orgId, can } = useOrg();
  const toast = useToast();
  const [code, setCode] = React.useState("");
  const [redeeming, setRedeeming] = React.useState(false);
  const license = useAsync(async () => {
    const { data, error } = await supabase.from("organization_licenses")
      .select("expires_at").eq("organization_id", orgId).maybeSingle();
    if (error) throw error;
    return data?.expires_at ?? null;
  }, [orgId]);
  const canRedeem = can(["owner", "admin"]);

  const redeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return toast.error("Saisissez un code de licence.");
    setRedeeming(true);
    const { error } = await supabase.rpc("redeem_license_code", { p_code: code.trim().toUpperCase(), p_org: orgId });
    setRedeeming(false);
    if (error) return toast.error("Activation impossible", errorMessage(error));
    setCode("");
    license.reload();
    toast.success("Licence activée", "Le code a été appliqué à cette entreprise.");
  };

  const expired = !license.loading && (!license.data || new Date(license.data).getTime() <= Date.now());
  return (
    <div className="space-y-6">
      <PageHeader title="Licence" description={`Licence de l’entreprise ${org.name}.`} />
      {license.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Impossible de vérifier la licence : {license.error}
        </div>
      )}
      {!license.error && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-sky-500" /> État de la licence</CardTitle>
            <CardDescription>Chaque code active une seule entreprise et ne peut être utilisé qu’une fois.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {license.loading ? <p className="text-sm text-slate-500">Vérification en cours…</p> : (
              <div className="flex flex-wrap items-center gap-3">
                {expired
                  ? <Badge tone="red">Licence absente ou expirée — lecture seule</Badge>
                  : <Badge tone="green">Licence active</Badge>}
                <span className="text-sm text-slate-600">
                  Expiration : <b>{expiryLabel(license.data)}</b>
                </span>
              </div>
            )}
            {canRedeem ? (
              <form onSubmit={redeem} className="space-y-4 border-t border-slate-100 pt-5">
                <Field label="Code d’activation" hint="Le code commence par GESTIA-.">
                  <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="GESTIA-XXXX-XXXX-XXXX-XXXX" autoComplete="off" />
                </Field>
                <Button type="submit" loading={redeeming}><KeyRound /> Activer le code</Button>
              </form>
            ) : (
              <p className="border-t border-slate-100 pt-5 text-sm text-slate-500">
                Seuls le propriétaire ou un administrateur de l’entreprise peuvent activer un code.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function makeLicenseCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = new Uint8Array(16);
  crypto.getRandomValues(random);
  const chars = Array.from(random, (value) => alphabet[value & 31]);
  const groups: string[] = [];
  for (let i = 0; i < chars.length; i += 4) groups.push(chars.slice(i, i + 4).join(""));
  return `GESTIA-${groups.join("-")}`;
}

export function AdminLicensesPage() {
  const toast = useToast();
  const codes = useAsync(async () => {
    const { data, error } = await supabase.rpc("admin_list_license_codes");
    if (error) throw error;
    return (data ?? []) as LicenseCodeRecord[];
  }, []);
  const [duration, setDuration] = React.useState<DurationKey>("14_days");
  const [creating, setCreating] = React.useState(false);
  const [newCode, setNewCode] = React.useState<string | null>(null);

  const createCode = async () => {
    setCreating(true);
    const code = makeLicenseCode();
    const { error } = await supabase.rpc("create_license_code", { p_code: code, p_duration_key: duration });
    setCreating(false);
    if (error) return toast.error("Création impossible", errorMessage(error));
    setNewCode(code);
    codes.reload();
    toast.success("Code de licence créé");
  };

  const copyCode = async () => {
    if (!newCode) return;
    try {
      await navigator.clipboard.writeText(newCode);
      toast.success("Code copié");
    } catch {
      toast.error("Copie impossible", "Vous pouvez sélectionner et copier le code affiché.");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" /> Retour à Gestia
        </Link>
        <PageHeader title="Gestion des licences" description="Créez des codes d’activation à transmettre à vos clients." />
        <Card>
          <CardHeader>
            <CardTitle>Créer un code</CardTitle>
            <CardDescription>Les codes sont à usage unique et commencent à courir lors de leur activation.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-w-sm">
              <Field label="Durée">
                <Select value={duration} onChange={(e) => setDuration(e.target.value as DurationKey)}>
                  {DURATIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </Select>
              </Field>
            </div>
            <Button onClick={createCode} loading={creating}><KeyRound /> Générer un code</Button>
            {newCode && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
                <code className="select-all font-mono text-sm font-semibold tracking-wide text-slate-900">{newCode}</code>
                <Button variant="outline" size="sm" onClick={copyCode}><Copy /> Copier</Button>
                <p className="basis-full text-xs text-slate-600">Conservez ce code : il ne sera plus affiché après avoir quitté cette page.</p>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Codes créés</CardTitle><CardDescription>Les codes utilisés sont associés à leur entreprise et à leur date d’expiration.</CardDescription></CardHeader>
          {codes.error ? (
            <p className="px-6 pb-6 text-sm text-red-600">Impossible de charger les codes : {codes.error}</p>
          ) : codes.loading ? <TableSkeleton rows={3} cols={4} /> : !codes.data?.length ? (
            <EmptyState icon={KeyRound} title="Aucun code créé" description="Les codes que vous générerez apparaîtront ici." />
          ) : (
            <Table>
              <THead><tr><TH>Durée</TH><TH>Créé le</TH><TH>État / entreprise</TH><TH>Expiration</TH></tr></THead>
              <tbody>{codes.data.map((item) => (
                <TR key={item.license_id}>
                  <TD>{DURATIONS.find((option) => option.value === item.duration_key)?.label ?? item.duration_key}</TD>
                  <TD className="whitespace-nowrap">{formatDateTime(item.created_at)}</TD>
                  <TD>{item.redeemed_at
                    ? <div><Badge tone="green">Activé</Badge><p className="mt-1 text-xs text-slate-500">{item.organization_name ?? "Entreprise supprimée"}</p></div>
                    : <Badge tone="slate">En attente d’activation</Badge>}</TD>
                  <TD className="whitespace-nowrap">{expiryLabel(item.expires_at)}</TD>
                </TR>
              ))}</tbody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  );
}
