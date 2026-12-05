export const TIMEZONE = "Africa/Ouagadougou";

export function formatMoney(value: number | string | null | undefined, currency = "XOF") {
  const n = Number(value ?? 0);
  const formatted = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(n));
  return currency === "XOF" ? `${formatted} FCFA` : `${formatted} ${currency}`;
}

export function formatNumber(value: number | string | null | undefined, digits = 0) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(Number(value ?? 0));
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" && value.length === 10 ? new Date(value + "T12:00:00Z") : new Date(value);
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TIMEZONE, day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: TIMEZONE, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(value));
}

/** Date du jour (YYYY-MM-DD) dans le fuseau Africa/Ouagadougou */
export function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(new Date());
}

export function addDaysISO(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function startOfMonthISO() {
  return todayISO().slice(0, 8) + "01";
}

export function startOfYearISO() {
  return todayISO().slice(0, 4) + "-01-01";
}

/** Bornes UTC pour filtrer une colonne timestamptz sur des dates locales */
export function dayStartUTC(iso: string) {
  return `${iso}T00:00:00+00:00`;
}
export function dayEndUTC(iso: string) {
  return `${iso}T23:59:59.999+00:00`;
}

export const PAYMENT_METHODS: Record<string, string> = {
  cash: "Espèces",
  mobile_money: "Mobile Money",
  card: "Carte bancaire",
  bank_transfer: "Virement",
  cheque: "Chèque",
  other: "Autre",
};

export const ROLE_LABELS: Record<string, string> = {
  owner: "Propriétaire",
  admin: "Administrateur",
  manager: "Gestionnaire",
  cashier: "Caissier",
  employee: "Employé",
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" | "slate" | "blue" }> = {
  paid: { label: "Payé", tone: "green" },
  partial: { label: "Partiel", tone: "amber" },
  unpaid: { label: "Impayé", tone: "red" },
};

export const SERVICE_STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" | "slate" | "blue" }> = {
  pending: { label: "En attente", tone: "slate" },
  in_progress: { label: "En cours", tone: "blue" },
  completed: { label: "Terminé", tone: "green" },
  cancelled: { label: "Annulé", tone: "red" },
};

export const QUOTE_STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" | "slate" | "blue" }> = {
  draft: { label: "Brouillon", tone: "slate" },
  sent: { label: "Envoyé", tone: "blue" },
  accepted: { label: "Accepté", tone: "green" },
  rejected: { label: "Refusé", tone: "red" },
  converted: { label: "Converti", tone: "green" },
};

export const MOVEMENT_TYPES: Record<string, string> = {
  initial: "Stock initial",
  in: "Entrée",
  out: "Sortie",
  adjustment: "Inventaire",
  sale: "Vente",
  sale_cancel: "Annulation",
  purchase: "Réception achat",
  invoice: "Facture",
};

export function toCSV(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [headers.map(esc).join(";"), ...rows.map((r) => headers.map((h) => esc(r[h])).join(";"))].join("\n");
}

export function downloadCSV(filename: string, rows: Record<string, unknown>[]) {
  const blob = new Blob(["\ufeff" + toCSV(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
