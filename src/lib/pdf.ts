import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Organization } from "./types";
import { formatDate, PAYMENT_METHODS } from "./format";

// jsPDF (polices standard) ne gère pas les espaces insécables fines de fr-FR
const money = (v: number | string) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(Number(v || 0))).replace(/[\u202f\u00a0]/g, " ") + " FCFA";
const clean = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

export interface PdfDocument {
  kind: "FACTURE" | "DEVIS" | "REÇU" | "BON DE COMMANDE";
  number: string;
  date: string;
  dueDate?: string | null;
  customer?: { name: string; phone?: string | null; email?: string | null; address?: string | null } | null;
  items: { description: string; quantity: number; unit_price: number; total: number }[];
  subtotal: number;
  discount?: number;
  taxRate?: number;
  tax?: number;
  total: number;
  amountPaid?: number;
  payments?: { amount: number; method: string; paid_at: string }[];
  notes?: string | null;
  status?: string;
}

export function generatePDF(org: Organization, doc: PdfDocument, receipt = false) {
  const pdf = receipt ? new jsPDF({ unit: "mm", format: [80, 200 + doc.items.length * 8] }) : new jsPDF({ unit: "mm", format: "a4" });
  if (receipt) return generateReceipt(pdf, org, doc);

  const W = pdf.internal.pageSize.getWidth();
  // Bandeau
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, W, 38, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(clean(org.name), 15, 17);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  const orgLine = [org.address, org.city, org.phone, org.email].filter(Boolean).join("  •  ");
  if (orgLine) pdf.text(clean(orgLine), 15, 25);
  if (org.tax_id) pdf.text(`IFU / NIF : ${org.tax_id}`, 15, 31);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(20);
  pdf.setTextColor(56, 189, 248);
  pdf.text(doc.kind, W - 15, 17, { align: "right" });
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text(doc.number, W - 15, 25, { align: "right" });

  // Infos
  pdf.setTextColor(71, 85, 105);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  let y = 52;
  pdf.text(`Date : ${clean(formatDate(doc.date))}`, W - 15, y, { align: "right" });
  if (doc.dueDate) pdf.text(`${doc.kind === "DEVIS" ? "Valable jusqu'au" : "Échéance"} : ${clean(formatDate(doc.dueDate))}`, W - 15, y + 6, { align: "right" });
  if (doc.status) pdf.text(`Statut : ${doc.status}`, W - 15, y + 12, { align: "right" });

  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.kind === "BON DE COMMANDE" ? "Fournisseur" : "Client", 15, y);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(71, 85, 105);
  const c = doc.customer;
  const lines = c ? [c.name, c.phone, c.email, c.address].filter(Boolean) as string[] : ["Client comptoir"];
  lines.forEach((l, i) => pdf.text(clean(l), 15, y + 6 + i * 5));
  y = Math.max(y + 24, y + 8 + lines.length * 5);

  autoTable(pdf, {
    startY: y,
    head: [["Désignation", "Qté", "Prix unitaire", "Total"]],
    body: doc.items.map((i) => [clean(i.description), String(Number(i.quantity)), money(i.unit_price), money(i.total)]),
    theme: "striped",
    headStyles: { fillColor: [14, 165, 233], textColor: 255, fontStyle: "bold" },
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 1: { halign: "center", cellWidth: 18 }, 2: { halign: "right", cellWidth: 35 }, 3: { halign: "right", cellWidth: 38 } },
    margin: { left: 15, right: 15 },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let ty = (pdf as any).lastAutoTable.finalY + 8;
  const row = (label: string, value: string, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    pdf.text(label, W - 75, ty);
    pdf.text(value, W - 15, ty, { align: "right" });
    ty += 6;
  };
  row("Sous-total", money(doc.subtotal));
  if (doc.discount) row("Remise", "- " + money(doc.discount));
  if (doc.taxRate) row(`TVA (${doc.taxRate}%)`, money(doc.tax ?? 0));
  pdf.setDrawColor(226, 232, 240);
  pdf.line(W - 75, ty - 3, W - 15, ty - 3);
  ty += 1;
  pdf.setFontSize(12);
  row("TOTAL", money(doc.total), true);
  pdf.setFontSize(10);
  if (doc.amountPaid !== undefined && doc.kind !== "DEVIS") {
    row("Montant payé", money(doc.amountPaid));
    row("Reste à payer", money(doc.total - doc.amountPaid), true);
  }

  if (doc.payments?.length) {
    ty += 4;
    pdf.setFont("helvetica", "bold");
    pdf.text("Paiements reçus", 15, ty);
    autoTable(pdf, {
      startY: ty + 2,
      head: [["Date", "Mode", "Montant"]],
      body: doc.payments.map((p) => [clean(formatDate(p.paid_at)), PAYMENT_METHODS[p.method] ?? p.method, money(p.amount)]),
      theme: "plain", styles: { fontSize: 8 }, margin: { left: 15, right: W / 2 },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ty = (pdf as any).lastAutoTable.finalY + 4;
  }

  if (doc.notes) {
    ty += 6;
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(15, 23, 42);
    pdf.text("Notes", 15, ty);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(71, 85, 105);
    pdf.text(pdf.splitTextToSize(clean(doc.notes), W - 30), 15, ty + 5);
  }

  const H = pdf.internal.pageSize.getHeight();
  pdf.setFontSize(8);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`Document généré par Gestia — ${clean(org.name)}`, W / 2, H - 10, { align: "center" });
  pdf.save(`${doc.kind.toLowerCase().replace(/\s/g, "-")}-${doc.number}.pdf`);
}

function generateReceipt(pdf: jsPDF, org: Organization, doc: PdfDocument) {
  const W = 80;
  let y = 10;
  const center = (t: string, size = 9, bold = false) => {
    pdf.setFont("courier", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.text(clean(t), W / 2, y, { align: "center" });
    y += size * 0.5;
  };
  const lr = (l: string, r: string, bold = false) => {
    pdf.setFont("courier", bold ? "bold" : "normal");
    pdf.setFontSize(8);
    pdf.text(clean(l).slice(0, 24), 5, y);
    pdf.text(r, W - 5, y, { align: "right" });
    y += 4.5;
  };
  const sep = () => { pdf.setFontSize(8); pdf.text("-".repeat(40), W / 2, y, { align: "center" }); y += 4; };
  center(org.name, 12, true);
  y += 1;
  if (org.address || org.city) center([org.address, org.city].filter(Boolean).join(", "), 7);
  if (org.phone) center("Tél : " + org.phone, 7);
  y += 2;
  center("REÇU " + doc.number, 9, true);
  center(formatDate(doc.date), 7);
  if (doc.customer) center("Client : " + doc.customer.name, 7);
  sep();
  doc.items.forEach((i) => {
    lr(i.description, "");
    y -= 1;
    lr(`  ${Number(i.quantity)} x ${money(i.unit_price)}`, money(i.total));
  });
  sep();
  lr("Sous-total", money(doc.subtotal));
  if (doc.discount) lr("Remise", "-" + money(doc.discount));
  lr("TOTAL", money(doc.total), true);
  lr("Payé", money(doc.amountPaid ?? 0));
  lr("Reste", money(doc.total - (doc.amountPaid ?? 0)), true);
  sep();
  y += 2;
  center("Merci pour votre confiance !", 8);
  pdf.save(`recu-${doc.number}.pdf`);
}
