/**
 * Client HTTP unique vers l'API. Toutes les erreurs sont converties en
 * `ApiRequestError` dont le message peut être affiché tel quel à l'utilisateur.
 */

// `||` et non `??` : une variable définie mais vide dans .env doit aussi donner la valeur par défaut.
export const API_BASE_URL: string = import.meta.env.VITE_API_URL || '/api/v1';

export interface FieldError {
  field: string;
  messages: string[];
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }

  /** Erreurs de validation par champ, si l'API en a renvoyé. */
  get fieldErrors(): FieldError[] {
    return Array.isArray(this.details) ? (this.details as FieldError[]) : [];
  }
}

const NETWORK_ERROR_MESSAGE =
  'Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.';
const UNKNOWN_ERROR_MESSAGE = 'Une erreur inattendue est survenue. Réessayez dans un instant.';

interface ErrorPayload {
  error?: { code?: unknown; message?: unknown; details?: unknown };
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      credentials: 'include',
      ...rest,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiRequestError(0, 'NETWORK_ERROR', NETWORK_ERROR_MESSAGE);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const error = (payload as ErrorPayload | undefined)?.error;
    throw new ApiRequestError(
      response.status,
      typeof error?.code === 'string' ? error.code : 'UNKNOWN_ERROR',
      typeof error?.message === 'string' ? error.message : UNKNOWN_ERROR_MESSAGE,
      error?.details,
    );
  }

  return payload as T;
}
