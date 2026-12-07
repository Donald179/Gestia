import { HashRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Analytics } from "@vercel/analytics/react";
import { isSupabaseConfigured } from "@/lib/supabase";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ToastProvider } from "@/components/ui/toast";
import AppLayout from "@/components/layout/AppLayout";
import { ForgotPasswordPage, LoginPage, OnboardingPage, ResetPasswordPage, SetupPage, SignupPage } from "@/pages/Auth";
import Dashboard from "@/pages/Dashboard";
import CustomersPage, { CustomerDetailPage } from "@/pages/Customers";
import ProductsPage from "@/pages/Products";
import ServicesPage from "@/pages/Services";
import SalesPage, { NewSalePage, SaleDetailPage } from "@/pages/Sales";
import InvoicesPage, { DocumentDetailPage, DocumentEditorPage } from "@/pages/Invoices";
import FinancePage from "@/pages/Finance";
import SuppliersPage from "@/pages/Suppliers";
import ReportsPage from "@/pages/Reports";
import SettingsPage from "@/pages/Settings";
import { ActivateLicensePage, AdminLicensesPage } from "@/pages/Licenses";
import { isLicenseAdmin } from "@/lib/licenses";

function FullLoader() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50">
      <Loader2 className="h-8 w-8 animate-spin text-sky-500" />
      <p className="text-sm text-slate-500">Chargement…</p>
    </div>
  );
}

/** Routes publiques : redirige vers l'app si déjà connecté */
function PublicOnly() {
  const { loading, session } = useAuth();
  if (loading) return <FullLoader />;
  return session ? <Navigate to="/" replace /> : <Outlet />;
}

/** Requiert une session */
function RequireAuth() {
  const { loading, session } = useAuth();
  if (loading) return <FullLoader />;
  return session ? <Outlet /> : <Navigate to="/connexion" replace />;
}

/** Requiert une organisation active */
function RequireOrg() {
  const { org, userReady } = useAuth();
  if (!userReady) return <FullLoader />;
  return org ? <Outlet /> : <Navigate to="/onboarding" replace />;
}

function RequireLicenseAdmin() {
  const { loading, user } = useAuth();
  if (loading) return <FullLoader />;
  return isLicenseAdmin(user?.email) ? <AdminLicensesPage /> : <Navigate to="/" replace />;
}

function AppRoutes() {
  const { recovery, session } = useAuth();
  if (recovery && session) return <ResetPasswordPage />;
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/connexion" element={<LoginPage />} />
        <Route path="/inscription" element={<SignupPage />} />
        <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/admin/licences" element={<RequireLicenseAdmin />} />
        <Route path="/reinitialiser" element={<ResetPasswordPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route element={<RequireOrg />}>
          <Route element={<AppLayout />}>
            <Route path="licence" element={<ActivateLicensePage />} />
            <Route index element={<Dashboard />} />
            <Route path="clients" element={<CustomersPage />} />
            <Route path="clients/:id" element={<CustomerDetailPage />} />
            <Route path="produits" element={<ProductsPage />} />
            <Route path="services" element={<ServicesPage />} />
            <Route path="ventes" element={<SalesPage />} />
            <Route path="ventes/nouvelle" element={<NewSalePage />} />
            <Route path="ventes/:id" element={<SaleDetailPage />} />
            <Route path="factures" element={<InvoicesPage />} />
            <Route path="factures/nouveau/:kind" element={<DocumentEditorPage />} />
            <Route path="factures/:kind/:id" element={<DocumentDetailPage />} />
            <Route path="finances" element={<FinancePage />} />
            <Route path="fournisseurs" element={<SuppliersPage />} />
            <Route path="rapports" element={<ReportsPage />} />
            <Route path="parametres" element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <>
        <HashRouter>
          <SetupPage />
        </HashRouter>
        <Analytics />
      </>
    );
  }
  return (
    <ToastProvider>
      <AuthProvider>
        <HashRouter>
          <AppRoutes />
        </HashRouter>
      </AuthProvider>
      <Analytics />
    </ToastProvider>
  );
}
