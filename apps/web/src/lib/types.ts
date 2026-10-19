import type { BookingStatus, OfferingType, PricingUnit } from '@chimi/shared';

/** Réponses de l'API publique (voir Swagger : /api/docs). */

export interface Page<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; pageCount: number };
}

export interface PublicSettings {
  businessName: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  addressLines: string | null;
  currency: string;
  timezone: string;
  taxes: Array<{ label: string; ratePerMillion: number }>;
  demoMode: boolean;
}

export interface Category {
  name: string;
  slug: string;
  description: string | null;
}

export interface Offering {
  id: string;
  type: OfferingType;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  category: { name: string; slug: string } | null;
  priceAmount: number | null;
  pricingUnit: PricingUnit;
  minQuantity: number;
  maxQuantityPerRequest: number | null;
  bookingConditions: string | null;
  leadTimeDays: number;
  isFeatured: boolean;
  photos: Array<{ url: string; altText: string }>;
}

export type PublicAvailability = 'AVAILABLE' | 'LIMITED' | 'TO_CONFIRM' | 'UNAVAILABLE';

export interface AvailabilityCheck {
  notice: string;
  items: Array<{ offeringId: string; status: PublicAvailability; label: string }>;
}

export interface BookingRequestPayload {
  customer: { fullName: string; email: string; phone: string; organization?: string };
  event: {
    type: string;
    startDate: string;
    endDate: string;
    venueName?: string;
    venueAddress?: string;
    venueCity: string;
    guestCount?: number;
  };
  items: Array<{ offeringId: string; quantity: number; notes?: string }>;
  message?: string;
  consent: boolean;
  website?: string;
}

export interface BookingRequestCreated {
  reference: string;
  trackingToken: string;
  status: BookingStatus;
  statusLabel: string;
  estimatedTotal: number;
  hasItemsOnQuote: boolean;
  currency: string;
  nextStep: string;
}

export interface TrackingView {
  reference: string;
  status: BookingStatus;
  statusLabel: string;
  statusDescription: string;
  nextStep: string;
  submittedAt: string;
  statusChangedAt: string;
  event: { type: string; startDate: string; endDate: string; city: string };
  items: Array<{ name: string; quantity: number }>;
  history: Array<{ status: BookingStatus; label: string; date: string }>;
  contact: { customerFirstName: string; maskedEmail: string | null };
  business: { name: string; phone: string | null; email: string | null };
}
