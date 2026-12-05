import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

async function bootstrap() {
  // Liens email Supabase (confirmation / réinitialisation) : les jetons arrivent dans le hash.
  // On laisse Supabase les consommer avant que le HashRouter n'interprète l'URL.
  const hash = window.location.hash;
  const search = window.location.search;
  if (/type=recovery/.test(hash) || /type=recovery/.test(search)) sessionStorage.setItem("gestia.recovery", "1");
  if (isSupabaseConfigured && (/access_token|error_description/.test(hash) || /[?&]code=/.test(search))) {
    try {
      await supabase.auth.getSession();
    } catch {
      /* ignore */
    }
    window.history.replaceState(null, "", window.location.pathname + "#/");
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

bootstrap();

// PWA : enregistrement du service worker (hors développement)
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  });
}
