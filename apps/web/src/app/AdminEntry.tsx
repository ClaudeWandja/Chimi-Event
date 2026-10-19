import { lazy, Suspense } from 'react';
import { LoadingState } from '../ui/States';

// L'administration est chargée à part : les visiteurs du site ne la téléchargent jamais.
const AdminApp = lazy(() => import('../admin/AdminApp'));

export function AdminEntry() {
  return (
    <Suspense fallback={<LoadingState label="Chargement de l’administration…" />}>
      <AdminApp />
    </Suspense>
  );
}
