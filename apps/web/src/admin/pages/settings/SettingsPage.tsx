import { NavLink, Navigate, Route, Routes } from 'react-router';
import { cx } from '../../../ui/cx';
import { PageHeader } from '../../ui/PageHeader';
import { AccountsSection } from './AccountsSection';
import { PrivacySection } from './PrivacySection';
import { AuditSection, NotificationsSection } from './LogsSections';
import { BlocksSection, CategoriesSection } from './CatalogSettingsSections';
import { BusinessSection, TaxesSection } from './BusinessSections';

const SECTIONS = [
  { path: 'entreprise', label: 'Entreprise' },
  { path: 'taxes', label: 'Taxes' },
  { path: 'categories', label: 'Catégories' },
  { path: 'fermetures', label: 'Fermetures' },
  { path: 'confidentialite', label: 'Confidentialité (Loi 25)' },
  { path: 'comptes', label: 'Comptes et mot de passe' },
  { path: 'courriels', label: 'Courriels envoyés' },
  { path: 'journal', label: 'Journal des opérations' },
];

export function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Paramètres"
        description="Les informations de l’entreprise et les réglages de l’application. Chaque modification est enregistrée dans le journal."
      />
      <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Rubriques des paramètres">
          <ul className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
            {SECTIONS.map((section) => (
              <li key={section.path} className="shrink-0">
                <NavLink
                  to={`/admin/parametres/${section.path}`}
                  className={({ isActive }) =>
                    cx(
                      'block min-h-11 whitespace-nowrap rounded-lg px-3 py-2.5 font-medium',
                      isActive ? 'bg-brand-700 text-white' : 'text-ink hover:bg-brand-50',
                    )
                  }
                >
                  {section.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          <Routes>
            <Route index element={<Navigate to="entreprise" replace />} />
            <Route path="entreprise" element={<BusinessSection />} />
            <Route path="taxes" element={<TaxesSection />} />
            <Route path="categories" element={<CategoriesSection />} />
            <Route path="fermetures" element={<BlocksSection />} />
            <Route path="confidentialite" element={<PrivacySection />} />
            <Route path="comptes" element={<AccountsSection />} />
            <Route path="courriels" element={<NotificationsSection />} />
            <Route path="journal" element={<AuditSection />} />
            <Route path="*" element={<Navigate to="entreprise" replace />} />
          </Routes>
        </div>
      </div>
    </>
  );
}
