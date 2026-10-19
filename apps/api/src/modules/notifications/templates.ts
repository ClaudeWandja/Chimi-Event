import {
  BOOKING_STATUS_INFO,
  type BookingStatus,
  formatDateRange,
  formatMoney,
} from '@chimi/shared';

/** Courriels rédigés en français simple. Chaque message existe en texte brut et en HTML. */

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface Business {
  name: string;
  phone: string | null;
  email: string | null;
}

function layout(
  business: Business,
  title: string,
  paragraphs: string[],
  action?: { label: string; url: string },
) {
  const contact = [business.phone, business.email].filter(Boolean).join(' · ');
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#faf7f5;font-family:Segoe UI,Arial,sans-serif;color:#1f1a1d">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font-size:20px;font-weight:600;color:#47203d;margin:0 0 16px">${escapeHtml(business.name)}</p>
<div style="background:#fff;border:1px solid #e6dfe3;border-radius:12px;padding:24px">
<h1 style="font-size:18px;margin:0 0 16px">${escapeHtml(title)}</h1>
${paragraphs.map((p) => `<p style="line-height:1.5;margin:0 0 12px">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
${action ? `<p style="margin:20px 0 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#5b2a4e;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px">${escapeHtml(action.label)}</a></p>` : ''}
</div>
${contact ? `<p style="font-size:13px;color:#5a5157;margin:16px 0 0">${escapeHtml(contact)}</p>` : ''}
</div></body></html>`;
  const text = [
    business.name,
    '',
    title,
    '',
    ...paragraphs.flatMap((p) => [p, '']),
    ...(action ? [`${action.label} : ${action.url}`, ''] : []),
    contact,
  ].join('\n');
  return { html, text };
}

export interface RequestSummary {
  reference: string;
  customerName: string;
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  venueCity: string;
  items: Array<{ name: string; quantity: number }>;
}

function itemsList(items: RequestSummary['items']): string {
  return items.map((item) => `• ${item.name} × ${item.quantity}`).join('\n');
}

export function bookingReceivedMail(
  business: Business,
  request: RequestSummary,
  trackingUrl: string,
): RenderedMail {
  const title = `Nous avons bien reçu votre demande ${request.reference}`;
  const { html, text } = layout(
    business,
    title,
    [
      `Bonjour ${request.customerName},`,
      `Merci pour votre demande pour votre événement « ${request.eventType} » ${formatDateRange(request.eventStartDate, request.eventEndDate)} à ${request.venueCity}.`,
      `Prestations demandées :\n${itemsList(request.items)}`,
      'Important : votre demande n’est pas encore une réservation confirmée. Un membre de notre équipe vous appellera pour vérifier les détails et confirmer la disponibilité.',
      'Vous pouvez suivre l’avancement de votre demande à tout moment grâce au lien ci-dessous. Conservez ce courriel : ce lien est personnel.',
    ],
    { label: 'Suivre ma demande', url: trackingUrl },
  );
  return { subject: `${business.name} — Demande ${request.reference} reçue`, html, text };
}

export function newRequestAdminMail(
  business: Business,
  request: RequestSummary & { customerPhone: string | null },
  adminUrl: string,
): RenderedMail {
  const { html, text } = layout(
    business,
    `Nouvelle demande ${request.reference}`,
    [
      `${request.customerName}${request.customerPhone ? ` (${request.customerPhone})` : ''} a envoyé une demande pour « ${request.eventType} » ${formatDateRange(request.eventStartDate, request.eventEndDate)} à ${request.venueCity}.`,
      `Prestations :\n${itemsList(request.items)}`,
      'Prochaine étape : ouvrir la demande, vérifier les disponibilités et appeler le client.',
    ],
    { label: 'Voir la demande', url: adminUrl },
  );
  return { subject: `Nouvelle demande ${request.reference} — ${request.customerName}`, html, text };
}

const CUSTOMER_STATUS_MESSAGES: Partial<Record<BookingStatus, string>> = {
  TO_CONTACT: 'Notre équipe a examiné votre demande et va vous appeler prochainement.',
  AWAITING_CUSTOMER:
    'Nous attendons votre réponse pour finaliser votre demande. N’hésitez pas à nous rappeler.',
  CONFIRMED: 'Bonne nouvelle : votre réservation est confirmée.',
  REFUSED: 'Nous sommes désolés : nous ne pouvons pas donner suite à votre demande.',
  CANCELLED: 'Votre demande a été annulée.',
  COMPLETED: 'Merci d’avoir fait appel à nous pour votre événement !',
};

export function statusChangedMail(
  business: Business,
  request: RequestSummary,
  status: BookingStatus,
  note: string | null,
  trackingUrl: string,
): RenderedMail {
  const label = BOOKING_STATUS_INFO[status].label;
  const { html, text } = layout(
    business,
    `Votre demande ${request.reference} : ${label}`,
    [
      `Bonjour ${request.customerName},`,
      CUSTOMER_STATUS_MESSAGES[status] ?? `Le statut de votre demande est maintenant : ${label}.`,
      ...(note ? [`Message de notre équipe : ${note}`] : []),
    ],
    { label: 'Suivre ma demande', url: trackingUrl },
  );
  return { subject: `${business.name} — Demande ${request.reference} : ${label}`, html, text };
}

export function quoteSentMail(
  business: Business,
  input: {
    customerName: string;
    reference: string;
    quoteNumber: string;
    total: number;
    currency: string;
    validUntil: string;
  },
): RenderedMail {
  const { html, text } = layout(business, `Votre devis ${input.quoteNumber}`, [
    `Bonjour ${input.customerName},`,
    `Vous trouverez ci-joint le devis ${input.quoteNumber} pour votre demande ${input.reference}, d’un montant total de ${formatMoney(input.total, input.currency)} taxes incluses.`,
    `Ce devis est valable jusqu’au ${formatDateRange(input.validUntil, input.validUntil)}.`,
    'Pour l’accepter ou poser une question, répondez à ce courriel ou appelez-nous.',
  ]);
  return { subject: `${business.name} — Devis ${input.quoteNumber}`, html, text };
}
