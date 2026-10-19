import type { RouteObject } from 'react-router';
import { AdminEntry } from './AdminEntry';
import { RouteErrorPage } from './RouteErrorPage';
import { CatalogPage } from '../public-site/catalog/CatalogPage';
import { OfferingPage } from '../public-site/catalog/OfferingPage';
import { HomePage } from '../public-site/HomePage';
import { NotFoundPage } from '../public-site/NotFoundPage';
import { PrivacyPage } from '../public-site/PrivacyPage';
import { PublicLayout } from '../public-site/PublicLayout';
import { MyRequestPage } from '../public-site/request/MyRequestPage';
import { RequestFormPage } from '../public-site/request/RequestFormPage';
import { RequestSentPage } from '../public-site/request/RequestSentPage';
import { TrackingByTokenPage, TrackingLookupPage } from '../public-site/tracking/TrackingPages';

export const routes: RouteObject[] = [
  {
    path: 'admin/*',
    errorElement: <RouteErrorPage />,
    element: <AdminEntry />,
  },
  {
    element: <PublicLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'catalogue', element: <CatalogPage /> },
      { path: 'catalogue/:slug', element: <OfferingPage /> },
      { path: 'ma-demande', element: <MyRequestPage /> },
      { path: 'ma-demande/envoyer', element: <RequestFormPage /> },
      { path: 'demande-envoyee', element: <RequestSentPage /> },
      { path: 'suivi', element: <TrackingLookupPage /> },
      { path: 'suivi/:token', element: <TrackingByTokenPage /> },
      { path: 'confidentialite', element: <PrivacyPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
