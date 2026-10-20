import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ADMIN_ME_KEY } from '../app/query-client';
import { apiRequest, ApiRequestError } from '../lib/api';
import type { Page } from '../lib/types';
import type {
  AdminAccount,
  AdminCategory,
  AdminOffering,
  AdminUser,
  AuditEntry,
  AvailabilityBlock,
  BusinessSettings,
  CalendarDay,
  Conflict,
  CustomerDetail,
  CustomerListItem,
  Dashboard,
  InvoiceDetail,
  InvoiceListItem,
  NotificationItem,
  QuoteDetail,
  QuoteListItem,
  RequestDetail,
  RequestListItem,
  Statistics,
  TaxRate,
} from './types';

/** Construit une chaîne de requête en ignorant les valeurs vides. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

const post = <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body });
const patch = <T>(path: string, body: unknown) => apiRequest<T>(path, { method: 'PATCH', body });
const del = (path: string) => apiRequest<void>(path, { method: 'DELETE' });

// ───────────── Session ─────────────

export function useAdminMe() {
  return useQuery({
    queryKey: ADMIN_ME_KEY,
    queryFn: async () => {
      try {
        return (await apiRequest<{ admin: AdminUser }>('/auth/me')).admin;
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      post<{ admin: AdminUser }>('/auth/login', input),
    onSuccess: (data) => {
      client.clear();
      client.setQueryData(ADMIN_ME_KEY, data.admin);
    },
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => post<void>('/auth/logout'),
    onSettled: () => {
      client.clear();
      client.setQueryData(ADMIN_ME_KEY, null);
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      post<void>('/auth/change-password', input),
  });
}

// ───────────── Tableau de bord et statistiques ─────────────

export function useDashboard() {
  return useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: () => apiRequest<Dashboard>('/admin/dashboard'),
    refetchInterval: 60_000,
  });
}

export function useStatistics(months: number) {
  return useQuery({
    queryKey: ['admin', 'statistics', months],
    queryFn: () => apiRequest<Statistics>(`/admin/statistics${qs({ months })}`),
  });
}

export function useConflicts() {
  return useQuery({
    queryKey: ['admin', 'conflicts'],
    queryFn: () => apiRequest<Conflict[]>('/admin/availability/conflicts'),
  });
}

// ───────────── Demandes et réservations ─────────────

export interface RequestFilters {
  status?: string;
  q?: string;
  from?: string;
  to?: string;
  sort?: 'submitted' | 'event';
  page?: number;
}

export function useRequests(filters: RequestFilters, reservations = false) {
  return useQuery({
    queryKey: ['admin', reservations ? 'reservations' : 'requests', filters],
    queryFn: () =>
      apiRequest<Page<RequestListItem>>(
        `/admin/${reservations ? 'reservations' : 'booking-requests'}${qs({ ...filters, pageSize: 20 })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useRequest(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'request', id],
    queryFn: () => apiRequest<RequestDetail>(`/admin/booking-requests/${id}`),
    enabled: Boolean(id),
  });
}

/** Après une action sur une demande : la fiche est remplacée par la réponse et les listes rafraîchies. */
function useRequestMutation<TInput>(id: string, fn: (input: TInput) => Promise<RequestDetail>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (detail) => {
      client.setQueryData(['admin', 'request', id], detail);
      void client.invalidateQueries({
        queryKey: ['admin'],
        predicate: (q) => q.queryKey[1] !== 'request' && q.queryKey[1] !== 'me',
      });
    },
  });
}

export function useChangeStatus(id: string) {
  return useRequestMutation(
    id,
    (input: {
      toStatus: string;
      version: number;
      note?: string;
      phoneConfirmed?: boolean;
      notifyCustomer?: boolean;
    }) => post<RequestDetail>(`/admin/booking-requests/${id}/status`, input),
  );
}

export function useUpdateRequest(id: string) {
  return useRequestMutation(id, (input: Record<string, unknown>) =>
    patch<RequestDetail>(`/admin/booking-requests/${id}`, input),
  );
}

export function useAddContact(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { channel: string; outcome: string; note?: string }) =>
      post(`/admin/booking-requests/${id}/contacts`, input),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'request', id] }),
  });
}

// ───────────── Catalogue ─────────────

export interface OfferingFilters {
  type?: 'RENTAL' | 'SERVICE';
  q?: string;
  isActive?: boolean;
  page?: number;
}

export function useAdminOfferings(filters: OfferingFilters) {
  return useQuery({
    queryKey: ['admin', 'offerings', filters],
    queryFn: () =>
      apiRequest<Page<AdminOffering> & { date: string }>(
        `/admin/offerings${qs({ ...filters, pageSize: 50 })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useAdminOffering(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'offering', id],
    queryFn: () => apiRequest<AdminOffering>(`/admin/offerings/${id}`),
    enabled: Boolean(id),
  });
}

export function useSaveOffering() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: Record<string, unknown> }) =>
      id
        ? patch<AdminOffering>(`/admin/offerings/${id}`, data)
        : post<AdminOffering>('/admin/offerings', data),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useDeleteOffering() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/admin/offerings/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useUploadPhoto(offeringId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, altText }: { file: File; altText: string }) => {
      const form = new FormData();
      form.set('file', file);
      form.set('altText', altText);
      let response: Response;
      try {
        response = await fetch(`/api/v1/admin/offerings/${offeringId}/photos`, {
          method: 'POST',
          body: form,
          credentials: 'include',
        });
      } catch {
        throw new ApiRequestError(
          0,
          'NETWORK_ERROR',
          'Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.',
        );
      }
      const payload = (await response.json().catch(() => undefined)) as
        { error?: { code?: string; message?: string; details?: unknown } } | undefined;
      if (!response.ok) {
        throw new ApiRequestError(
          response.status,
          payload?.error?.code ?? 'UNKNOWN_ERROR',
          payload?.error?.message ??
            (response.status === 413
              ? 'La photo est trop lourde (5 Mo maximum).'
              : 'L’envoi de la photo a échoué.'),
          payload?.error?.details,
        );
      }
      return payload;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'offering', offeringId] }),
  });
}

export function useDeletePhoto(offeringId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (photoId: string) => del(`/admin/offerings/${offeringId}/photos/${photoId}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'offering', offeringId] }),
  });
}

export function useCalendar(offeringId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['admin', 'calendar', offeringId, from, to],
    queryFn: () =>
      apiRequest<{ capacity: number; days: CalendarDay[] }>(
        `/admin/availability/calendar${qs({ offeringId, from, to })}`,
      ),
    enabled: Boolean(offeringId),
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: () => apiRequest<AdminCategory[]>('/admin/categories'),
  });
}

export function useSaveCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: Record<string, unknown> }) =>
      id ? patch(`/admin/categories/${id}`, data) : post('/admin/categories', data),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'categories'] }),
  });
}

export function useDeleteCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/admin/categories/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'categories'] }),
  });
}

// ───────────── Clients ─────────────

export function useCustomers(q: string, page: number) {
  return useQuery({
    queryKey: ['admin', 'customers', q, page],
    queryFn: () =>
      apiRequest<Page<CustomerListItem>>(`/admin/customers${qs({ q, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
}

export function useCustomer(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'customer', id],
    queryFn: () => apiRequest<CustomerDetail>(`/admin/customers/${id}`),
    enabled: Boolean(id),
  });
}

export function useUpdateCustomer(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) => patch(`/admin/customers/${id}`, data),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

// ───────────── Devis et factures ─────────────

export function useQuotes(status: string, page: number) {
  return useQuery({
    queryKey: ['admin', 'quotes', status, page],
    queryFn: () =>
      apiRequest<Page<QuoteListItem>>(`/admin/quotes${qs({ status, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
}

export function useQuote(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'quote', id],
    queryFn: () => apiRequest<QuoteDetail>(`/admin/quotes/${id}`),
    enabled: Boolean(id),
  });
}

/** Actions sur un devis : la réponse remplace la fiche affichée. */
export function useQuoteAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      action,
      body,
    }: {
      action: 'update' | 'send' | 'accept' | 'decline';
      body?: unknown;
    }) =>
      action === 'update'
        ? patch<QuoteDetail>(`/admin/quotes/${id}`, body)
        : post<QuoteDetail>(`/admin/quotes/${id}/${action}`),
    onSuccess: (quote) => {
      client.setQueryData(['admin', 'quote', id], quote);
      void client.invalidateQueries({
        queryKey: ['admin'],
        predicate: (q) => q.queryKey[1] !== 'quote' && q.queryKey[1] !== 'me',
      });
    },
  });
}

export function useCreateQuote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (bookingRequestId: string) =>
      post<QuoteDetail>(`/admin/booking-requests/${bookingRequestId}/quotes`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useDuplicateQuote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => post<QuoteDetail>(`/admin/quotes/${id}/duplicate`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useDeleteQuote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/admin/quotes/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useInvoices(status: string, page: number) {
  return useQuery({
    queryKey: ['admin', 'invoices', status, page],
    queryFn: () =>
      apiRequest<Page<InvoiceListItem>>(`/admin/invoices${qs({ status, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
}

export function useInvoice(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'invoice', id],
    queryFn: () => apiRequest<InvoiceDetail>(`/admin/invoices/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateInvoice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { bookingRequestId: string; quoteId?: string }) =>
      post<InvoiceDetail>('/admin/invoices', input),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useInvoiceAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      path,
      body,
      method = 'POST',
    }: {
      path: string;
      body?: unknown;
      method?: 'POST' | 'PATCH';
    }) => apiRequest<InvoiceDetail>(`/admin/${path}`, { method, body }),
    onSuccess: (invoice) => {
      if (invoice.id === id) client.setQueryData(['admin', 'invoice', id], invoice);
      void client.invalidateQueries({
        queryKey: ['admin'],
        predicate: (q) => q.queryKey[1] !== 'me',
      });
    },
  });
}

export function useDeleteInvoice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/admin/invoices/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

// ───────────── Paramètres ─────────────

export function useSettings() {
  return useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => apiRequest<BusinessSettings>('/admin/settings'),
  });
}

export function useSaveSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<BusinessSettings>) =>
      patch<BusinessSettings>('/admin/settings', data),
    onSuccess: (settings) => {
      client.setQueryData(['admin', 'settings'], settings);
      void client.invalidateQueries({ queryKey: ['settings', 'public'] });
    },
  });
}

export function useTaxRates() {
  return useQuery({
    queryKey: ['admin', 'tax-rates'],
    queryFn: () => apiRequest<TaxRate[]>('/admin/tax-rates'),
  });
}

export function useSaveTaxRate() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<TaxRate> }) =>
      patch<TaxRate>(`/admin/tax-rates/${id}`, data),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'tax-rates'] }),
  });
}

export function useBlocks() {
  return useQuery({
    queryKey: ['admin', 'blocks'],
    queryFn: () => apiRequest<AvailabilityBlock[]>('/admin/availability-blocks'),
  });
}

export function useSaveBlock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      offeringId?: string | null;
      startDate: string;
      endDate: string;
      reason: string;
    }) => post('/admin/availability-blocks', data),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useDeleteBlock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/admin/availability-blocks/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useAdmins() {
  return useQuery({
    queryKey: ['admin', 'admins'],
    queryFn: () => apiRequest<AdminAccount[]>('/admin/admins'),
  });
}

export function useCreateAdmin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: { email: string; name: string; password: string }) =>
      post<AdminAccount>('/admin/admins', data),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'admins'] }),
  });
}

export function useSetAdminActive() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      patch(`/admin/admins/${id}/active`, { isActive }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'admins'] }),
  });
}

export function useNotifications(status: string, page: number) {
  return useQuery({
    queryKey: ['admin', 'notifications', status, page],
    queryFn: () =>
      apiRequest<Page<NotificationItem>>(
        `/admin/notifications${qs({ status, page, pageSize: 20 })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useRetryNotification() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => post<void>(`/admin/notifications/${id}/retry`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  });
}

export function useAuditLog(page: number) {
  return useQuery({
    queryKey: ['admin', 'audit', page],
    queryFn: () => apiRequest<Page<AuditEntry>>(`/admin/audit-log${qs({ page, pageSize: 25 })}`),
    placeholderData: keepPreviousData,
  });
}

export function usePaymentProvider() {
  return useQuery({
    queryKey: ['admin', 'payment-provider'],
    queryFn: () =>
      apiRequest<{ enabled: boolean; name: string | null; message: string }>(
        '/admin/payments/provider',
      ),
    staleTime: Infinity,
  });
}

// ───────────── Protection des renseignements personnels (Loi 25) ─────────────

export interface PrivacyPreview {
  retentionMonths: number;
  cutoffDate: string;
  eligibleRequests: number;
  alreadyAnonymizedRequests: number;
  anonymizedCustomers: number;
  automatic: boolean;
}

export function usePrivacy() {
  return useQuery({
    queryKey: ['admin', 'privacy'],
    queryFn: () => apiRequest<PrivacyPreview>('/admin/privacy'),
  });
}

export function useAnonymizeExpired() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      post<{ anonymizedRequests: number; anonymizedCustomers: number }>('/admin/privacy/anonymize'),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useAnonymizeCustomer(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => post<{ anonymizedRequests: number }>(`/admin/customers/${id}/anonymize`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}
