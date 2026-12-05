import * as React from "react";
import { CheckCircle2, XCircle, Info, X } from "lucide-react";
import { cn } from "@/utils/cn";

type ToastKind = "success" | "error" | "info";
interface ToastItem { id: number; kind: ToastKind; title: string; description?: string }

const ToastCtx = React.createContext<{
  toast: (kind: ToastKind, title: string, description?: string) => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const toast = React.useCallback((kind: ToastKind, title: string, description?: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, kind, title, description }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), kind === "error" ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm">
        {items.map((t) => (
          <div key={t.id} className={cn("flex gap-3 rounded-xl border bg-white p-4 shadow-lg animate-in slide-in-from-bottom",
            t.kind === "error" ? "border-red-200" : t.kind === "success" ? "border-emerald-200" : "border-sky-200")}>
            {t.kind === "success" ? <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" /> :
              t.kind === "error" ? <XCircle className="h-5 w-5 text-red-500 shrink-0" /> : <Info className="h-5 w-5 text-sky-500 shrink-0" />}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900">{t.title}</p>
              {t.description && <p className="text-sm text-slate-500 mt-0.5 break-words">{t.description}</p>}
            </div>
            <button onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = React.useContext(ToastCtx);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return {
    success: (t: string, d?: string) => ctx.toast("success", t, d),
    error: (t: string, d?: string) => ctx.toast("error", t, d),
    info: (t: string, d?: string) => ctx.toast("info", t, d),
  };
}
