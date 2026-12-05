import * as React from "react";
import { supabase, errorMessage, newIdempotencyKey } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { Dialog } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { formatMoney, PAYMENT_METHODS, todayISO } from "@/lib/format";

export function PaymentDialog({ open, onClose, targetType, targetId, remaining, label, onSaved }: {
  open: boolean; onClose: () => void; targetType: "sale" | "invoice" | "purchase_order"; targetId: string; remaining: number; label: string; onSaved: () => void;
}) {
  const { orgId } = useOrg();
  const toast = useToast();
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState("cash");
  const [reference, setReference] = React.useState("");
  const [date, setDate] = React.useState(todayISO());
  const [saving, setSaving] = React.useState(false);
  // Clé d'idempotence stable pendant toute la vie du formulaire : un double clic ne crée qu'un paiement
  const keyRef = React.useRef(newIdempotencyKey());
  React.useEffect(() => {
    if (open) {
      setAmount(String(Math.max(0, remaining)));
      setMethod("cash");
      setReference("");
      setDate(todayISO());
      keyRef.current = newIdempotencyKey();
    }
  }, [open, remaining]);

  const save = async () => {
    const n = Number(amount);
    if (!n || n <= 0) return toast.error("Montant invalide");
    if (n > remaining + 0.001) return toast.error("Le montant dépasse le solde restant", formatMoney(remaining));
    setSaving(true);
    const paidAt = date === todayISO() ? new Date().toISOString() : `${date}T12:00:00Z`;
    const { error } = await supabase.rpc("record_payment", {
      p_org: orgId, p_target_type: targetType, p_target_id: targetId, p_amount: n, p_method: method,
      p_reference: reference || null, p_paid_at: paidAt, p_idempotency_key: keyRef.current,
    });
    setSaving(false);
    if (error) return toast.error("Paiement refusé", errorMessage(error));
    toast.success("Paiement enregistré", formatMoney(n));
    onSaved();
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} title="Enregistrer un paiement" description={label} size="sm"
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Valider le paiement</Button></>}>
      <div className="space-y-4">
        <div className="rounded-xl bg-amber-50 border border-amber-100 p-3 text-sm flex justify-between"><span className="text-amber-800">Reste à payer</span><b className="text-amber-900">{formatMoney(remaining)}</b></div>
        <Field label="Montant (FCFA)" required hint="Paiement partiel autorisé">
          <Input type="number" min="1" max={remaining} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <div className="flex gap-2">
          {[0.25, 0.5, 1].map((r) => <button key={r} type="button" onClick={() => setAmount(String(Math.round(remaining * r)))} className="text-xs rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50 cursor-pointer">{r === 1 ? "Totalité" : `${r * 100} %`}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mode"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Date"><Input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Référence" hint="N° transaction Mobile Money, chèque…"><Input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
