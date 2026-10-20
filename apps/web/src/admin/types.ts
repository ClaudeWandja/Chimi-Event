import type {
  BookingStatus,
  ContactChannel,
  ContactOutcome,
  InvoiceKind,
  InvoiceStatus,
  ItemStatus,
  OfferingType,
  PaymentMethod,
  PaymentStatus,
  PricingUnit,
  QuoteStatus,
} from '@chimi/shared';

/** Réponses de l'API d'administration (référence : Swagger /api/docs). */

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface RequestCard {
  id: string;
  reference: string;
  status: BookingStatus;
  statusLabel: string;
  customerName: string;
  customerPhone: string | null;
  customerPhoneHref: string | null;
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  venueCity: string;
  submittedAt: string;
  statusChangedAt: string;
}

export interface Conflict {
  kind: 'REQUEST_CANNOT_BE_CONFIRMED' | 'CONFIRMED_OVER_CAPACITY';
  bookingRequestId?: string;
  reference?: string;
  customerName?: string;
  eventStartDate?: string;
  offeringId?: string;
  offeringName?: string;
  firstDate?: string;
  messages: string[];
}

export interface TodoSection {
  kind:
    | 'NEW_REQUESTS'
    | 'CALL_CUSTOMERS'
    | 'FOLLOW_UP'
    | 'EVENTS_SOON_UNCONFIRMED'
    | 'AVAILABILITY_CONFLICTS'
    | 'QUOTES_EXPIRING'
    | 'INVOICES_OVERDUE'
    | 'FAILED_EMAILS';
  title: string;
  hint: string;
  count: number;
  items: Array<Record<string, unknown>>;
}

export interface Dashboard {
  today: string;
  demoMode: boolean;
  currency: string;
  todo: TodoSection[];
  upcomingEvents: Array<RequestCard & { items: Array<{ name: string; quantity: number }> }>;
  activity: {
    requestsThisMonth: number;
    confirmedThisMonth: number;
    revenueThisMonth: number;
    outstandingAmount: number;
    openRequests: number;
  };
}

export interface RequestListItem {
  id: string;
  reference: string;
  status: BookingStatus;
  statusLabel: string;
  customer: { id: string; fullName: string; phone: string | null; phoneNormalized: string | null };
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  venueCity: string;
  guestCount: number | null;
  itemCount: number;
  estimatedTotal: number;
  hasItemsOnQuote: boolean;
  currency: string;
  submittedAt: string;
  statusChangedAt: string;
  lastContactAt: string | null;
}

export interface RequestDetail {
  id: string;
  reference: string;
  status: BookingStatus;
  statusLabel: string;
  statusDescription: string;
  version: number;
  allowedTransitions: BookingStatus[];
  customer: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    phoneNormalized: string | null;
    phoneDisplay: string | null;
    organization: string | null;
    internalNotes: string | null;
    possibleDuplicates: Array<{ id: string; fullName: string; email: string | null }>;
  };
  event: {
    type: string;
    startDate: string;
    endDate: string;
    days: number;
    venueName: string | null;
    venueAddress: string | null;
    venueCity: string;
    guestCount: number | null;
    isPast: boolean;
  };
  customerMessage: string | null;
  internalNotes: string | null;
  estimatedTotal: number;
  currency: string;
  items: Array<{
    id: string;
    offering: { id: string; name: string; type: OfferingType; isActive: boolean; slug: string };
    name: string;
    type: OfferingType;
    quantity: number;
    unitPrice: number | null;
    pricingUnit: PricingUnit;
    startDate: string;
    endDate: string;
    notes: string | null;
    availability: {
      sufficient: boolean;
      available: number;
      capacity: number;
      messages: string[];
    } | null;
  }>;
  canBeConfirmed: boolean;
  history: Array<{
    id: string;
    fromStatus: BookingStatus | null;
    toStatus: BookingStatus;
    toLabel: string;
    note: string | null;
    phoneConfirmed: boolean;
    customerNotified: boolean;
    adminName: string | null;
    createdAt: string;
  }>;
  contacts: Array<{
    id: string;
    channel: ContactChannel;
    outcome: ContactOutcome;
    note: string | null;
    adminName: string | null;
    createdAt: string;
  }>;
  quotes: Array<{
    id: string;
    number: string;
    status: QuoteStatus;
    total: number;
    validUntil: string;
    createdAt: string;
  }>;
  invoices: Array<{
    id: string;
    number: string | null;
    kind: InvoiceKind;
    status: InvoiceStatus;
    total: number;
    amountPaid: number;
    issueDate: string | null;
  }>;
  notifications: Array<{
    id: string;
    type: string;
    subject: string;
    status: 'PENDING' | 'SENT' | 'FAILED';
    sentAt: string | null;
    createdAt: string;
    lastError: string | null;
  }>;
  submittedAt: string;
  consentAt: string;
  anonymizedAt: string | null;
  statusChangedAt: string;
}

export interface AdminOffering {
  id: string;
  type: OfferingType;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  category: { id: string; name: string } | null;
  categoryId: string | null;
  priceAmount: number | null;
  pricingUnit: PricingUnit;
  minQuantity: number;
  maxQuantityPerRequest: number | null;
  bookingConditions: string | null;
  isActive: boolean;
  isFeatured: boolean;
  stockQuantity: number | null;
  itemStatus: ItemStatus;
  turnaroundDays: number;
  dailyCapacity: number | null;
  setupDays: number;
  teardownDays: number;
  leadTimeDays: number;
  photos: Array<{ id: string; url: string; altText: string; sortOrder: number }>;
  committedQuantity: number | null;
  upcomingConfirmedBookings?: number;
}

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  offeringCount: number;
}

export interface CustomerListItem {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  phoneNormalized: string | null;
  organization: string | null;
  requestCount: number;
  lastEventDate: string | null;
  createdAt: string;
}

export interface CustomerDetail {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  phoneNormalized: string | null;
  organization: string | null;
  internalNotes: string | null;
  anonymizedAt: string | null;
  createdAt: string;
  possibleDuplicates: Array<{ id: string; fullName: string; email: string | null }>;
  bookingRequests: Array<{
    id: string;
    reference: string;
    status: BookingStatus;
    eventType: string;
    eventStartDate: string;
    eventEndDate: string;
    venueCity: string;
    estimatedTotal: number;
    submittedAt: string;
    recentContacts: Array<{
      channel: ContactChannel;
      outcome: ContactOutcome;
      note: string | null;
      adminName: string | null;
      createdAt: string;
    }>;
  }>;
}

export interface TaxLine {
  code: string;
  label: string;
  ratePerMillion: number;
  registrationNumber: string | null;
  amount: number;
}

export interface DocumentLine {
  id?: string;
  offeringId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface QuoteListItem {
  id: string;
  number: string;
  status: QuoteStatus;
  statusLabel: string;
  isExpired: boolean;
  total: number;
  currency: string;
  validUntil: string;
  reference: string;
  customerName: string;
  createdAt: string;
}

export interface QuoteDetail {
  id: string;
  number: string;
  status: QuoteStatus;
  statusLabel: string;
  isExpired: boolean;
  isEditable: boolean;
  bookingRequest: { id: string; reference: string; status: BookingStatus };
  customer: { id: string; fullName: string; email: string | null };
  validUntil: string;
  currency: string;
  lines: DocumentLine[];
  discountType: 'NONE' | 'PERCENT' | 'AMOUNT';
  discountValue: number;
  subtotal: number;
  discountTotal: number;
  taxLines: TaxLine[];
  taxTotal: number;
  total: number;
  terms: string | null;
  notes: string | null;
  warnings: string[];
  sentAt: string | null;
  respondedAt: string | null;
  createdAt: string;
}

export interface InvoiceListItem {
  id: string;
  number: string | null;
  kind: InvoiceKind;
  kindLabel: string;
  status: InvoiceStatus;
  statusLabel: string;
  isOverdue: boolean;
  total: number;
  amountPaid: number;
  balance: number;
  currency: string;
  issueDate: string | null;
  dueDate: string | null;
  reference: string;
  customerName: string;
}

export interface InvoiceDetail {
  id: string;
  number: string | null;
  kind: InvoiceKind;
  kindLabel: string;
  status: InvoiceStatus;
  statusLabel: string;
  isEditable: boolean;
  isOverdue: boolean;
  bookingRequest: { id: string; reference: string };
  customer: { id: string; fullName: string };
  quote: { id: string; number: string } | null;
  correctsInvoice: { id: string; number: string | null } | null;
  creditNote: { id: string; number: string | null } | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  lines: DocumentLine[];
  discountType: 'NONE' | 'PERCENT' | 'AMOUNT';
  discountValue: number;
  subtotal: number;
  discountTotal: number;
  taxLines: TaxLine[];
  taxTotal: number;
  total: number;
  amountPaid: number;
  balance: number;
  payments: Array<{
    id: string;
    amount: number;
    method: PaymentMethod;
    methodLabel: string;
    status: PaymentStatus;
    statusLabel: string;
    receivedOn: string;
    note: string | null;
    cancellationNote: string | null;
  }>;
  notes: string | null;
  cancellationNote: string | null;
  warnings: string[];
  createdAt: string;
}

export interface Statistics {
  period: { from: string; to: string; label: string };
  currency: string;
  monthly: Array<{
    month: string;
    label: string;
    requestsReceived: number;
    eventsConfirmed: number;
    invoicedAmount: number;
  }>;
  topOfferings: Array<{ name: string; quantity: number; bookings: number }>;
  requestsByStatus: Array<{ status: BookingStatus; label: string; count: number }>;
  totals: { requestsReceived: number; requestsConfirmed: number; confirmationRate: number | null };
}

export interface BusinessSettings {
  businessName: string;
  legalName: string | null;
  addressLines: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  legalIdentifiers: string | null;
  currency: string;
  timezone: string;
  quoteValidityDays: number;
  invoicePaymentTermsDays: number;
  quoteTerms: string | null;
  invoiceFooter: string | null;
  notifyEmail: string | null;
  dataRetentionMonths: number;
  demoMode: boolean;
}

export interface TaxRate {
  id: string;
  code: string;
  label: string;
  ratePerMillion: number;
  registrationNumber: string | null;
  isActive: boolean;
}

export interface AdminAccount {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AvailabilityBlock {
  id: string;
  offeringId: string | null;
  offeringName: string | null;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  recipient: string;
  subject: string;
  status: 'PENDING' | 'SENT' | 'FAILED';
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
  bookingReference: string | null;
}

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  adminName: string | null;
  createdAt: string;
}

export interface CalendarDay {
  date: string;
  capacity: number;
  confirmed: number;
  requestedNotConfirmed: number;
  available: number;
  blocked: boolean;
}
