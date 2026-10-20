import { addDays, inclusiveDayCount, isIsoDate } from '@chimi/shared';
import { z } from 'zod';
import type { BookingRequestPayload } from '../../lib/types';
import type { Selection } from '../../lib/selection';

/** Mêmes règles que l'API (qui reste seule juge) : les erreurs sont signalées avant l'envoi. */
export const PHONE_PATTERN = /^[+()\d\s.-]{7,25}(\s*(poste|ext\.?|x)\s*\d+)?$/i;
export const MAX_EVENT_DAYS = 31;

export function requestFormSchema(today: string) {
  const optionalText = (max: number) => z.string().trim().max(max, `${max} caractères maximum.`);
  return z.object({
    event: z
      .object({
        type: z
          .string()
          .trim()
          .min(2, 'Indiquez le type d’événement.')
          .max(80, '80 caractères maximum.'),
        startDate: z
          .string()
          .refine(isIsoDate, 'Choisissez la date de début de l’événement.')
          .refine(
            (date) => !isIsoDate(date) || date >= today,
            'Cette date est déjà passée. Choisissez une date à venir.',
          )
          .refine(
            (date) => !isIsoDate(date) || date <= addDays(today, 730),
            'Les réservations sont ouvertes jusqu’à deux ans à l’avance.',
          ),
        endDate: z.string().refine(isIsoDate, 'Choisissez la date de fin de l’événement.'),
        venueName: optionalText(120),
        venueAddress: optionalText(250),
        venueCity: z
          .string()
          .trim()
          .min(2, 'Indiquez la ville de l’événement.')
          .max(80, '80 caractères maximum.'),
        guestCount: z
          .string()
          .trim()
          .refine(
            (value) => value === '' || (/^\d+$/.test(value) && Number(value) >= 1),
            'Indiquez un nombre d’invités (ex. 120).',
          ),
      })
      .superRefine((event, ctx) => {
        if (!isIsoDate(event.startDate) || !isIsoDate(event.endDate)) return;
        if (event.endDate < event.startDate) {
          ctx.addIssue({
            code: 'custom',
            path: ['endDate'],
            message: 'La date de fin doit être identique ou postérieure à la date de début.',
          });
        } else if (inclusiveDayCount(event.startDate, event.endDate) > MAX_EVENT_DAYS) {
          ctx.addIssue({
            code: 'custom',
            path: ['endDate'],
            message: `Un événement ne peut pas dépasser ${MAX_EVENT_DAYS} jours. Pour une location plus longue, contactez-nous.`,
          });
        }
      }),
    customer: z.object({
      fullName: z
        .string()
        .trim()
        .min(2, 'Indiquez votre nom complet.')
        .max(120, '120 caractères maximum.'),
      email: z
        .string()
        .trim()
        .pipe(z.email('Indiquez une adresse e-mail valide (ex. nom@exemple.com).')),
      phone: z
        .string()
        .trim()
        .regex(PHONE_PATTERN, 'Indiquez un numéro de téléphone valide (ex. 514 555-1234).'),
      organization: optionalText(120),
    }),
    message: optionalText(3000),
    consent: z
      .boolean()
      .refine(
        (value) => value,
        'Pour envoyer votre demande, acceptez que nous utilisions vos coordonnées pour la traiter.',
      ),
    /** Champ piège invisible : un humain le laisse vide. */
    website: z.string(),
  });
}

export type RequestFormValues = z.infer<ReturnType<typeof requestFormSchema>>;

export const STEP_FIELDS = [
  [
    'event.type',
    'event.startDate',
    'event.endDate',
    'event.venueName',
    'event.venueAddress',
    'event.venueCity',
    'event.guestCount',
  ],
  ['customer.fullName', 'customer.email', 'customer.phone', 'customer.organization'],
  ['message', 'consent'],
] as const;

export const STEP_LABELS = ['Votre événement', 'Vos coordonnées', 'Vérification et envoi'] as const;

/** Étape du formulaire où se trouve un champ signalé par l'API. */
export function stepOfField(field: string): number {
  if (field.startsWith('event')) return 0;
  if (field.startsWith('customer')) return 1;
  return 2;
}

export function defaultValues(selection: Selection): RequestFormValues {
  return {
    event: {
      type: '',
      startDate: selection.startDate,
      endDate: selection.endDate || selection.startDate,
      venueName: '',
      venueAddress: '',
      venueCity: '',
      guestCount: '',
    },
    customer: { fullName: '', email: '', phone: '', organization: '' },
    message: '',
    consent: false,
    website: '',
  };
}

const orUndefined = (value: string) => (value.trim() ? value.trim() : undefined);

export function toPayload(values: RequestFormValues, selection: Selection): BookingRequestPayload {
  return {
    customer: {
      fullName: values.customer.fullName.trim(),
      email: values.customer.email.trim(),
      phone: values.customer.phone.trim(),
      organization: orUndefined(values.customer.organization),
    },
    event: {
      type: values.event.type.trim(),
      startDate: values.event.startDate,
      endDate: values.event.endDate,
      venueName: orUndefined(values.event.venueName),
      venueAddress: orUndefined(values.event.venueAddress),
      venueCity: values.event.venueCity.trim(),
      guestCount: values.event.guestCount.trim() ? Number(values.event.guestCount) : undefined,
    },
    items: selection.items.map((item) => ({
      offeringId: item.offeringId,
      quantity: item.quantity,
    })),
    message: orUndefined(values.message),
    consent: values.consent,
    website: values.website || undefined,
  };
}
