import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiRequestError } from '../lib/api';

export const ADMIN_ME_KEY = ['admin', 'me'] as const;

export function createQueryClient(): QueryClient {
  // Session expirée pendant l'utilisation : on oublie l'administrateur connecté,
  // ce qui renvoie vers la page de connexion (sans perdre l'adresse demandée).
  const onError = (error: Error) => {
    if (error instanceof ApiRequestError && error.status === 401) {
      client.setQueryData(ADMIN_ME_KEY, null);
    }
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // On ne réessaie pas une requête refusée par le serveur (droits, validation, introuvable).
        retry: (failureCount, error) =>
          !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) &&
          failureCount < 2,
      },
    },
  });
  return client;
}
