import { describe, expect, it } from 'vitest';
import {
  defaultValues,
  type RequestFormValues,
  requestFormSchema,
  stepOfField,
  toPayload,
} from './request-form';

const TODAY = '2026-05-01';
const schema = requestFormSchema(TODAY);
const selection = {
  items: [
    {
      offeringId: 'chaise',
      slug: 'chaise',
      name: 'Chaise',
      type: 'RENTAL' as const,
      quantity: 40,
      priceAmount: 350,
      pricingUnit: 'PER_ITEM_PER_DAY' as const,
      minQuantity: 1,
      maxQuantityPerRequest: null,
      photoUrl: null,
    },
  ],
  startDate: '2026-06-13',
  endDate: '2026-06-13',
};

function valid(): RequestFormValues {
  const values = defaultValues(selection);
  values.event.type = 'Mariage';
  values.event.venueCity = 'Montréal';
  values.customer = {
    fullName: 'Camille Tremblay',
    email: 'camille@example.test',
    phone: '514 555-1234',
    organization: '',
  };
  values.consent = true;
  return values;
}

function messagesFor(values: RequestFormValues) {
  const result = schema.safeParse(values);
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

describe('formulaire de demande', () => {
  it('accepte une demande complète', () => {
    expect(schema.safeParse(valid()).success).toBe(true);
  });

  it('explique les champs manquants en français', () => {
    const errors = messagesFor(defaultValues({ ...selection, startDate: '', endDate: '' }));
    expect(errors).toMatchObject({
      'event.type': 'Indiquez le type d’événement.',
      'event.startDate': 'Choisissez la date de début de l’événement.',
      'event.venueCity': 'Indiquez la ville de l’événement.',
      'customer.fullName': 'Indiquez votre nom complet.',
      'customer.email': 'Indiquez une adresse e-mail valide (ex. nom@exemple.com).',
      'customer.phone': 'Indiquez un numéro de téléphone valide (ex. 514 555-1234).',
      consent:
        'Pour envoyer votre demande, acceptez que nous utilisions vos coordonnées pour la traiter.',
    });
  });

  it('refuse une date passée, une fin avant le début et un événement trop long', () => {
    const past = valid();
    past.event.startDate = '2026-04-30';
    expect(messagesFor(past)['event.startDate']).toContain('déjà passée');

    const reversed = valid();
    reversed.event.endDate = '2026-06-12';
    expect(messagesFor(reversed)['event.endDate']).toContain('postérieure');

    const tooLong = valid();
    tooLong.event.endDate = '2026-07-20';
    expect(messagesFor(tooLong)['event.endDate']).toContain('31 jours');
  });

  it('valide le nombre d’invités et le téléphone', () => {
    const values = valid();
    values.event.guestCount = 'beaucoup';
    values.customer.phone = 'appelez-moi';
    expect(messagesFor(values)).toMatchObject({
      'event.guestCount': 'Indiquez un nombre d’invités (ex. 120).',
      'customer.phone': expect.stringContaining('téléphone valide'),
    });
  });

  it('prépare les données envoyées à l’API', () => {
    const values = valid();
    values.event.guestCount = ' 120 ';
    values.event.venueName = '  ';
    values.message = '  Housses blanches  ';
    expect(toPayload(values, selection)).toEqual({
      customer: {
        fullName: 'Camille Tremblay',
        email: 'camille@example.test',
        phone: '514 555-1234',
        organization: undefined,
      },
      event: {
        type: 'Mariage',
        startDate: '2026-06-13',
        endDate: '2026-06-13',
        venueName: undefined,
        venueAddress: undefined,
        venueCity: 'Montréal',
        guestCount: 120,
      },
      items: [{ offeringId: 'chaise', quantity: 40 }],
      message: 'Housses blanches',
      consent: true,
      website: undefined,
    });
  });

  it('retrouve l’étape d’un champ signalé par le serveur', () => {
    expect(stepOfField('event.startDate')).toBe(0);
    expect(stepOfField('customer.email')).toBe(1);
    expect(stepOfField('consent')).toBe(2);
  });
});
