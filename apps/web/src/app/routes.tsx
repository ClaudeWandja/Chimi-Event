import type { RouteObject } from 'react-router';
import { RouteErrorPage } from './RouteErrorPage';
import { PublicLayout } from '../public-site/PublicLayout';
import { HomePage } from '../public-site/HomePage';
import { NotFoundPage } from '../public-site/NotFoundPage';

export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
