import {
  Armchair,
  BarChart3,
  CalendarCheck,
  FileText,
  Home,
  Inbox,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { usePublicSettings } from '../lib/queries';
import { cx } from '../ui/cx';
import { useDashboard, useLogout } from './hooks';
import type { AdminUser } from './types';

/** Menu organisé selon les activités de l'entreprise, dans l'ordre du quotidien. */
const MENU = [
  { to: '/admin', label: 'Accueil', icon: Home, end: true },
  { to: '/admin/demandes', label: 'Demandes', icon: Inbox, badge: 'requests' as const },
  { to: '/admin/reservations', label: 'Réservations', icon: CalendarCheck },
  { to: '/admin/services', label: 'Services', icon: Sparkles },
  { to: '/admin/materiel', label: 'Matériel', icon: Armchair },
  { to: '/admin/clients', label: 'Clients', icon: Users },
  { to: '/admin/documents', label: 'Devis et factures', icon: FileText },
  { to: '/admin/statistiques', label: 'Statistiques', icon: BarChart3 },
  { to: '/admin/parametres', label: 'Paramètres', icon: Settings },
];

export function AdminLayout({ admin }: { admin: AdminUser }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const settings = usePublicSettings();
  const dashboard = useDashboard();
  const logout = useLogout();
  const navigate = useNavigate();
  const newRequests = dashboard.data?.todo.find((t) => t.kind === 'NEW_REQUESTS')?.count ?? 0;

  const nav = (
    <nav aria-label="Menu de l’administration">
      <ul className="space-y-1">
        {MENU.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                cx(
                  'flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium',
                  isActive ? 'bg-white text-brand-800' : 'text-brand-50 hover:bg-white/10',
                )
              }
            >
              <item.icon aria-hidden="true" className="size-5 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.badge === 'requests' && newRequests > 0 && (
                <span className="rounded-full bg-champagne-400 px-2 text-sm font-semibold text-brand-900">
                  {newRequests}
                  <span className="sr-only"> nouvelle{newRequests > 1 ? 's' : ''}</span>
                </span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );

  const signOut = () =>
    logout.mutate(undefined, { onSettled: () => navigate('/admin/connexion', { replace: true }) });

  return (
    <div className="min-h-screen bg-canvas lg:flex">
      <a
        href="#contenu-admin"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        Aller au contenu
      </a>

      {/* Menu latéral (ordinateur) */}
      <aside className="hidden w-64 shrink-0 flex-col bg-brand-900 p-4 lg:flex">
        <Link to="/admin" className="mb-6 px-3 font-display text-2xl font-semibold text-white">
          {settings.data?.businessName ?? 'Chimi Events'}
        </Link>
        {nav}
        <div className="mt-auto space-y-2 border-t border-brand-800 px-3 pt-4 text-sm text-brand-100">
          <p>
            Connecté : <span className="font-medium text-white">{admin.name}</span>
          </p>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-2 font-medium text-white hover:underline"
          >
            <LogOut aria-hidden="true" className="size-4" />
            Se déconnecter
          </button>
          <Link to="/" className="block hover:underline">
            Voir le site public
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barre supérieure (tablette et téléphone) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-brand-900 px-4 py-3 lg:hidden">
          <Link to="/admin" className="font-display text-xl font-semibold text-white">
            {settings.data?.businessName ?? 'Chimi Events'}
          </Link>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-700 px-3 text-white"
            aria-expanded={menuOpen}
            aria-controls="menu-admin-mobile"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <X aria-hidden="true" className="size-5" />
            ) : (
              <Menu aria-hidden="true" className="size-5" />
            )}
            Menu
          </button>
        </header>
        {menuOpen && (
          <div id="menu-admin-mobile" className="bg-brand-900 px-4 pb-4 lg:hidden">
            {nav}
            <button
              type="button"
              onClick={signOut}
              className="mt-3 inline-flex min-h-11 items-center gap-2 px-3 font-medium text-white"
            >
              <LogOut aria-hidden="true" className="size-4" />
              Se déconnecter ({admin.name})
            </button>
          </div>
        )}

        {dashboard.data?.demoMode && (
          <p className="bg-champagne-200 px-4 py-2 text-center text-sm font-medium text-champagne-800">
            Mode démonstration : les données affichées sont fictives.
          </p>
        )}

        <main
          id="contenu-admin"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:py-8"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
