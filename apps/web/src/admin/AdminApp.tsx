import { Navigate, Route, Routes, useLocation } from 'react-router';
import { LoadingState } from '../ui/States';
import { AdminLayout } from './AdminLayout';
import { useAdminMe } from './hooks';
import { LoginPage } from './LoginPage';
import { CatalogListPage } from './pages/catalog/CatalogListPage';
import { OfferingEditPage } from './pages/catalog/OfferingEditPage';
import { CustomerDetailPage } from './pages/customers/CustomerDetailPage';
import { CustomersPage } from './pages/customers/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentsPage } from './pages/documents/DocumentsPage';
import { InvoicePage } from './pages/documents/InvoicePage';
import { QuotePage } from './pages/documents/QuotePage';
import { RequestDetailPage } from './pages/requests/RequestDetailPage';
import { RequestsPage } from './pages/requests/RequestsPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { ToastProvider } from './ui/toast';

/** Toutes les pages protégées exigent une session administrateur. */
function RequireAdmin() {
  const me = useAdminMe();
  const location = useLocation();
  if (me.isPending) return <LoadingState label="Vérification de votre session…" />;
  if (!me.data) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/admin/connexion?suite=${next}`} replace />;
  }
  return <AdminLayout admin={me.data} />;
}

/** Administration (chargée à part du site public). */
export default function AdminApp() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="connexion" element={<LoginPage />} />
        <Route element={<RequireAdmin />}>
          <Route index element={<DashboardPage />} />
          <Route path="demandes" element={<RequestsPage mode="requests" />} />
          <Route path="demandes/:id" element={<RequestDetailPage />} />
          <Route path="reservations" element={<RequestsPage mode="reservations" />} />
          <Route path="services" element={<CatalogListPage type="SERVICE" />} />
          <Route path="materiel" element={<CatalogListPage type="RENTAL" />} />
          <Route path="catalogue/nouveau" element={<OfferingEditPage />} />
          <Route path="catalogue/:id" element={<OfferingEditPage />} />
          <Route path="clients" element={<CustomersPage />} />
          <Route path="clients/:id" element={<CustomerDetailPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="devis/:id" element={<QuotePage />} />
          <Route path="factures/:id" element={<InvoicePage />} />
          <Route path="statistiques" element={<StatisticsPage />} />
          <Route path="parametres/*" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}
