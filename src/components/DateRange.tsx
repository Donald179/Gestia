import * as React from "react";
import { CalendarDays } from "lucide-react";
import { addDaysISO, startOfMonthISO, startOfYearISO, todayISO } from "@/lib/format";
import { cn } from "@/utils/cn";

export interface Range { from: string; to: string }

const presets: { key: string; label: string; get: () => Range }[] = [
  { key: "7d", label: "7 jours", get: () => ({ from: addDaysISO(todayISO(), -6), to: todayISO() }) },
  { key: "30d", label: "30 jours", get: () => ({ from: addDaysISO(todayISO(), -29), to: todayISO() }) },
  { key: "month", label: "Ce mois", get: () => ({ from: startOfMonthISO(), to: todayISO() }) },
  { key: "90d", label: "90 jours", get: () => ({ from: addDaysISO(todayISO(), -89), to: todayISO() }) },
  { key: "year", label: "Cette année", get: () => ({ from: startOfYearISO(), to: todayISO() }) },
];

export function defaultRange(): Range {
  return presets[1].get();
}

export function DateRangeFilter({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const active = presets.find((p) => {
    const r = p.get();
    return r.from === value.from && r.to === value.to;
  })?.key;
  const [custom, setCustom] = React.useState(!active);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        {presets.map((p) => (
          <button key={p.key} onClick={() => { setCustom(false); onChange(p.get()); }}
            className={cn("px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition",
              active === p.key && !custom ? "bg-[#0b1530] text-white" : "text-slate-600 hover:bg-slate-100")}>
            {p.label}
          </button>
        ))}
        <button onClick={() => setCustom(true)}
          className={cn("px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1 cursor-pointer",
            custom || !active ? "bg-[#0b1530] text-white" : "text-slate-600 hover:bg-slate-100")}>
          <CalendarDays className="h-3.5 w-3.5" /> Personnalisé
        </button>
      </div>
      {(custom || !active) && (
        <div className="flex max-w-full min-w-0 items-center gap-1.5 text-sm">
          <input type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
            className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-sm" />
          <span className="text-slate-400">→</span>
          <input type="date" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
            className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-sm" />
        </div>
      )}
    </div>
  );
}
