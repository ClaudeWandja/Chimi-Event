import { phoneHref } from '@chimi/shared';
import { ClipboardList, Menu, Phone, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { usePublicSettings } from '../lib/queries';
import { useSelection } from '../lib/selection';
import { cx } from '../ui/cx';

const NAV = [
  { to: '/', label: 'Accueil', end: true },
  { to: '/catalogue', label: 'Catalogue', end: false },
  { to: '/suivi', label: 'Suivre ma demande', end: false },
];

/** Gabarit du site public : en-tête, contenu, pied de page. */
export function PublicLayout() {
  const settings = usePublicSettings();
  const selection = useSelection();
  const [menuOpen, setMenuOpen] = useState(false);
  const businessName = settings.data?.businessName ?? 'Chimi Events';
  const count = selection.items.length;

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        Aller au contenu
      </a>

      {settings.data?.demoMode && (
        <p className="bg-champagne-200 px-4 py-2 text-center text-sm text-champagne-800">
          Site de démonstration : les prestations, prix et coordonnées affichés sont fictifs.
        </p>
      )}

      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-4">
          <Link
            to="/"
            className="whitespace-nowrap font-display text-xl font-semibold text-brand-800 sm:text-2xl"
          >
            {businessName}
          </Link>

          <nav aria-label="Navigation principale" className="hidden md:block">
            <ul className="flex items-center gap-1">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cx(
                        'rounded-lg px-3 py-2 font-medium hover:bg-brand-50',
                        isActive
                          ? 'text-brand-800 underline decoration-champagne-400 decoration-2 underline-offset-8'
                          : 'text-ink',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/ma-demande"
              aria-label={`Ma demande, ${count} prestation${count > 1 ? 's' : ''} choisie${count > 1 ? 's' : ''}`}
              className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-brand-700 px-3 font-medium text-white hover:bg-brand-800 sm:px-4"
            >
              <ClipboardList aria-hidden="true" className="size-5" />
              <span>Ma demande</span>
              <span
                aria-hidden="true"
                className="rounded-full bg-white px-2 text-sm font-semibold text-brand-800"
              >
                {count}
              </span>
            </Link>
            <button
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-lg border border-line md:hidden"
              aria-expanded={menuOpen}
              aria-controls="menu-mobile"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? (
                <X aria-hidden="true" className="size-5" />
              ) : (
                <Menu aria-hidden="true" className="size-5" />
              )}
              <span className="sr-only">{menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}</span>
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav
            id="menu-mobile"
            aria-label="Navigation principale"
            className="border-t border-line md:hidden"
          >
            <ul className="mx-auto max-w-6xl px-4 py-2">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    // Le menu se referme dès qu’une page est choisie.
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      cx(
                        'block rounded-lg px-3 py-3 font-medium',
                        isActive ? 'bg-brand-50 text-brand-800' : 'text-ink',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      <main id="contenu" className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-16 border-t border-line bg-brand-900 text-brand-50">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3">
          <div>
            <p className="font-display text-2xl font-semibold text-white">{businessName}</p>
            <p className="mt-2 text-sm text-brand-100">
              Location de matériel, mobilier et décoration pour vos événements.
            </p>
          </div>
          <div className="text-sm">
            <p className="font-semibold text-white">Nous joindre</p>
            {settings.data?.phone && (
              <a
                href={phoneHref(settings.data.phone)}
                className="mt-2 flex items-center gap-2 underline-offset-4 hover:underline"
              >
                <Phone aria-hidden="true" className="size-4" />
                {settings.data.phone}
              </a>
            )}
            {settings.data?.email && (
              <a
                href={`mailto:${settings.data.email}`}
                className="mt-1 block underline-offset-4 hover:underline"
              >
                {settings.data.email}
              </a>
            )}
            {settings.data?.addressLines && (
              <p className="mt-2 whitespace-pre-line text-brand-100">
                {settings.data.addressLines}
              </p>
            )}
          </div>
          <div className="text-sm">
            <p className="font-semibold text-white">Informations</p>
            <ul className="mt-2 space-y-1">
              <li>
                <Link to="/catalogue" className="underline-offset-4 hover:underline">
                  Catalogue
                </Link>
              </li>
              <li>
                <Link to="/suivi" className="underline-offset-4 hover:underline">
                  Suivre ma demande
                </Link>
              </li>
              <li>
                <Link to="/confidentialite" className="underline-offset-4 hover:underline">
                  Protection des renseignements personnels
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="border-t border-brand-800 py-4 text-center text-xs text-brand-100">
          © {new Date().getFullYear()} {businessName}
        </p>
      </footer>
    </div>
  );
}
