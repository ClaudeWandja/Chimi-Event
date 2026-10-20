import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest } from './api';
import type {
  AvailabilityCheck,
  BookingRequestCreated,
  BookingRequestPayload,
  Category,
  Offering,
  Page,
  PublicSettings,
  TrackingView,
} from './types';

/** Accès aux données du site public. Une seule source pour toutes les pages. */

export function usePublicSettings() {
  return useQuery({
    queryKey: ['settings', 'public'],
    queryFn: () => apiRequest<PublicSettings>('/settings/public'),
    staleTime: 5 * 60_000,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => apiRequest<Category[]>('/catalog/categories'),
    staleTime: 5 * 60_000,
  });
}

export interface CatalogFilters {
  q?: string;
  category?: string;
  type?: 'RENTAL' | 'SERVICE';
  featured?: boolean;
  page?: number;
  pageSize?: number;
}

export function catalogQueryString(filters: CatalogFilters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.type) params.set('type', filters.type);
  if (filters.featured) params.set('featured', 'true');
  params.set('page', String(filters.page ?? 1));
  params.set('pageSize', String(filters.pageSize ?? 12));
  return params.toString();
}

export function useOfferings(filters: CatalogFilters) {
  return useQuery({
    queryKey: ['catalog', 'offerings', filters],
    queryFn: () => apiRequest<Page<Offering>>(`/catalog/offerings?${catalogQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

export function useOffering(slug: string | undefined) {
  return useQuery({
    queryKey: ['catalog', 'offering', slug],
    queryFn: () => apiRequest<Offering>(`/catalog/offerings/${encodeURIComponent(slug ?? '')}`),
    enabled: Boolean(slug),
  });
}

export function useAvailabilityCheck(input: {
  startDate?: string;
  endDate?: string;
  items: Array<{ offeringId: string; quantity: number }>;
}) {
  const ready = Boolean(
    input.startDate && input.endDate && input.endDate >= input.startDate && input.items.length > 0,
  );
  return useQuery({
    queryKey: ['availability', input],
    queryFn: () =>
      apiRequest<AvailabilityCheck>('/availability/check', {
        method: 'POST',
        body: { startDate: input.startDate, endDate: input.endDate, items: input.items },
      }),
    enabled: ready,
    staleTime: 30_000,
  });
}

export function useSubmitBookingRequest() {
  return useMutation({
    mutationFn: (payload: BookingRequestPayload) =>
      apiRequest<BookingRequestCreated>('/booking-requests', { method: 'POST', body: payload }),
  });
}

export function useTracking(token: string | undefined) {
  return useQuery({
    queryKey: ['tracking', token],
    queryFn: () => apiRequest<TrackingView>(`/tracking/${encodeURIComponent(token ?? '')}`),
    enabled: Boolean(token),
  });
}

export function useTrackingLookup() {
  return useMutation({
    mutationFn: (input: { reference: string; email: string }) =>
      apiRequest<TrackingView>('/tracking/lookup', { method: 'POST', body: input }),
  });
}
