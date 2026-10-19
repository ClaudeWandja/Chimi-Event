import { EVENT_TYPE_SUGGESTIONS, estimateRequest, formatDateRange } from '@chimi/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Send } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type FieldPath, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { ApiRequestError } from '../../lib/api';
import { money, todayIso } from '../../lib/format';
import { usePublicSettings, useSubmitBookingRequest } from '../../lib/queries';
import { selectionStore, useSelection } from '../../lib/selection';
import { Button, ButtonLink } from '../../ui/Button';
import { Field, TextArea, TextInput } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { EmptyState } from '../../ui/States';
import { Stepper } from '../../ui/Stepper';
import {
  defaultValues,
  type RequestFormValues,
  requestFormSchema,
  STEP_FIELDS,
  STEP_LABELS,
  stepOfField,
  toPayload,
} from './request-form';
import { saveLastRequest } from './last-request';

/** Codes d'erreur métier de l'API rattachés à un champ précis du formulaire. */
const FIELD_FOR_CODE: Record<string, FieldPath<RequestFormValues>> = {
  DATE_IN_PAST: 'event.startDate',
  INVALID_DATES: 'event.endDate',
  EVENT_TOO_LONG: 'event.endDate',
  DATE_TOO_FAR: 'event.startDate',
  INVALID_PHONE: 'customer.phone',
};

export function RequestFormPage() {
  const selection = useSelection();
  const settings = usePublicSettings();
  const navigate = useNavigate();
  const submit = useSubmitBookingRequest();
  const today = todayIso();
  const schema = useMemo(() => requestFormSchema(today), [today]);
  const [step, setStep] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const form = useForm<RequestFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValues(selection),
    mode: 'onTouched',
  });
  const { register, formState, trigger, handleSubmit, getValues, setError, setFocus } = form;
  const errors = formState.errors;

  const goTo = (next: number) => {
    setStep(next);
    setFormError(null);
  };

  // À chaque changement d'étape (pas au premier affichage), le titre reçoit le focus :
  // les lecteurs d'écran annoncent la nouvelle étape.
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const next = async () => {
    const fields = STEP_FIELDS[step]!;
    const valid = await trigger([...fields]);
    if (valid) {
      goTo(step + 1);
      return;
    }
    // Le curseur se place sur le premier champ à corriger.
    const firstInvalid = fields.find((field) => form.getFieldState(field).invalid);
    if (firstInvalid) setFocus(firstInvalid);
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    selectionStore.setDates(values.event.startDate, values.event.endDate);
    try {
      const result = await submit.mutateAsync(toPayload(values, selectionStore.get()));
      saveLastRequest(result);
      selectionStore.clear();
      navigate('/demande-envoyee', { replace: true });
    } catch (error) {
      if (!(error instanceof ApiRequestError)) {
        setFormError('Une erreur inattendue est survenue. Réessayez dans un instant.');
        return;
      }
      const fieldErrors = error.fieldErrors.filter(
        (e) => e.field !== 'items' && e.field !== 'website',
      );
      const mapped = FIELD_FOR_CODE[error.code];
      if (fieldErrors.length > 0 || mapped) {
        const targets = mapped ? [{ field: mapped, messages: [error.message] }] : fieldErrors;
        for (const target of targets) {
          setError(target.field as FieldPath<RequestFormValues>, {
            type: 'server',
            message: target.messages[0],
          });
        }
        const firstStep = Math.min(...targets.map((t) => stepOfField(t.field)));
        goTo(firstStep);
        setTimeout(() => setFocus(targets[0]!.field as FieldPath<RequestFormValues>), 50);
        if (firstStep !== 2) return;
      }
      setFormError(error.message);
    }
  });

  if (selection.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Votre demande est vide"
          description="Ajoutez d’abord au moins une prestation depuis le catalogue."
          action={<ButtonLink to="/catalogue">Parcourir le catalogue</ButtonLink>}
        />
      </div>
    );
  }

  const values = getValues();
  const currency = settings.data?.currency ?? 'CAD';
  const estimate = estimateRequest(
    selection.items.map((item) => ({
      unitPrice: item.priceAmount,
      pricingUnit: item.pricingUnit,
      quantity: item.quantity,
      startDate: values.event.startDate || today,
      endDate: values.event.endDate || values.event.startDate || today,
    })),
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <Link
        to="/ma-demande"
        className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Retour à ma demande
      </Link>
      <h1 className="mt-4 font-display text-5xl font-semibold text-brand-800">
        Envoyer ma demande
      </h1>
      <p className="mt-2 text-ink-muted">
        Trois étapes rapides. Aucun compte n’est nécessaire, et votre demande ne vous engage pas.
      </p>

      <div className="mt-8">
        <Stepper steps={STEP_LABELS} current={step} />
      </div>

      <form
        onSubmit={onSubmit}
        noValidate
        className="mt-8 space-y-6 rounded-card border border-line bg-surface p-5 sm:p-8"
      >
        <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold focus:outline-none">
          {STEP_LABELS[step]}
        </h2>

        {/* Champ piège invisible pour les robots (ignoré par les lecteurs d'écran). */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="site-web">Ne pas remplir ce champ</label>
          <input
            id="site-web"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            {...register('website')}
          />
        </div>

        {step === 0 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Type d’événement"
              error={errors.event?.type?.message}
              hint="Ex. mariage, anniversaire, fête d’entreprise"
              className="sm:col-span-2"
            >
              {(props) => (
                <>
                  <TextInput
                    {...props}
                    list="types-evenement"
                    autoComplete="off"
                    {...register('event.type')}
                  />
                  <datalist id="types-evenement">
                    {EVENT_TYPE_SUGGESTIONS.map((type) => (
                      <option key={type} value={type} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
            <Field label="Date de début" error={errors.event?.startDate?.message}>
              {(props) => (
                <TextInput {...props} type="date" min={today} {...register('event.startDate')} />
              )}
            </Field>
            <Field label="Date de fin" error={errors.event?.endDate?.message}>
              {(props) => (
                <TextInput {...props} type="date" min={today} {...register('event.endDate')} />
              )}
            </Field>
            <Field
              label="Nom du lieu"
              optional
              error={errors.event?.venueName?.message}
              className="sm:col-span-2"
            >
              {(props) => (
                <TextInput
                  {...props}
                  placeholder="Ex. Salle Les Érables"
                  {...register('event.venueName')}
                />
              )}
            </Field>
            <Field
              label="Adresse du lieu"
              optional
              error={errors.event?.venueAddress?.message}
              className="sm:col-span-2"
            >
              {(props) => (
                <TextInput
                  {...props}
                  autoComplete="street-address"
                  {...register('event.venueAddress')}
                />
              )}
            </Field>
            <Field label="Ville" error={errors.event?.venueCity?.message}>
              {(props) => (
                <TextInput
                  {...props}
                  autoComplete="address-level2"
                  {...register('event.venueCity')}
                />
              )}
            </Field>
            <Field label="Nombre d’invités" optional error={errors.event?.guestCount?.message}>
              {(props) => (
                <TextInput {...props} inputMode="numeric" {...register('event.guestCount')} />
              )}
            </Field>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Nom complet"
              error={errors.customer?.fullName?.message}
              className="sm:col-span-2"
            >
              {(props) => (
                <TextInput {...props} autoComplete="name" {...register('customer.fullName')} />
              )}
            </Field>
            <Field
              label="Adresse e-mail"
              hint="Pour vous envoyer la confirmation et le lien de suivi."
              error={errors.customer?.email?.message}
            >
              {(props) => (
                <TextInput
                  {...props}
                  type="email"
                  autoComplete="email"
                  {...register('customer.email')}
                />
              )}
            </Field>
            <Field
              label="Téléphone"
              hint="Nous vous appellerons pour confirmer les détails."
              error={errors.customer?.phone?.message}
            >
              {(props) => (
                <TextInput
                  {...props}
                  type="tel"
                  autoComplete="tel"
                  {...register('customer.phone')}
                />
              )}
            </Field>
            <Field
              label="Entreprise ou organisme"
              optional
              error={errors.customer?.organization?.message}
              className="sm:col-span-2"
            >
              {(props) => (
                <TextInput
                  {...props}
                  autoComplete="organization"
                  {...register('customer.organization')}
                />
              )}
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <dl className="grid gap-4 rounded-lg bg-canvas p-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-ink-muted">Événement</dt>
                <dd className="font-medium">
                  {values.event.type} —{' '}
                  {formatDateRange(values.event.startDate, values.event.endDate)}
                </dd>
                <dd>
                  {[values.event.venueName, values.event.venueCity].filter(Boolean).join(', ')}
                </dd>
                <dd>
                  <button
                    type="button"
                    className="text-sm font-medium text-brand-700 underline"
                    onClick={() => goTo(0)}
                  >
                    Modifier l’événement
                  </button>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-ink-muted">Vos coordonnées</dt>
                <dd className="font-medium">{values.customer.fullName}</dd>
                <dd>{values.customer.email}</dd>
                <dd>{values.customer.phone}</dd>
                <dd>
                  <button
                    type="button"
                    className="text-sm font-medium text-brand-700 underline"
                    onClick={() => goTo(1)}
                  >
                    Modifier mes coordonnées
                  </button>
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-sm text-ink-muted">Prestations</dt>
                <dd>
                  <ul className="mt-1 list-disc pl-5">
                    {selection.items.map((item) => (
                      <li key={item.offeringId}>
                        {item.name} × {item.quantity}
                      </li>
                    ))}
                  </ul>
                </dd>
                <dd className="mt-2 text-sm text-ink-muted">
                  Estimation indicative :{' '}
                  <strong className="text-ink">{money(estimate.total, currency)}</strong> hors taxes
                  {estimate.hasItemsOnQuote && ' (hors prestations sur devis)'}.
                </dd>
              </div>
            </dl>

            <Field
              label="Besoins particuliers"
              optional
              hint="Thème, couleurs, horaires de livraison, accès au lieu…"
              error={errors.message?.message}
            >
              {(props) => <TextArea {...props} {...register('message')} />}
            </Field>

            <div>
              <div className="flex items-start gap-3">
                <input
                  id="consentement"
                  type="checkbox"
                  className="mt-1 size-5 shrink-0 accent-brand-700"
                  aria-invalid={errors.consent ? true : undefined}
                  aria-describedby={errors.consent ? 'consentement-erreur' : undefined}
                  {...register('consent')}
                />
                <label htmlFor="consentement" className="text-ink">
                  J’accepte que {settings.data?.businessName ?? 'l’entreprise'} utilise mes
                  coordonnées pour traiter ma demande et me contacter à son sujet.{' '}
                  <Link
                    to="/confidentialite"
                    target="_blank"
                    className="font-medium text-brand-700 underline"
                  >
                    Protection des renseignements personnels
                  </Link>
                </label>
              </div>
              {errors.consent && (
                <p
                  id="consentement-erreur"
                  className="mt-1.5 text-sm font-medium text-status-danger-fg"
                >
                  {errors.consent.message}
                </p>
              )}
            </div>

            <Notice tone="info">
              Votre demande n’est pas une réservation confirmée : nous vous appellerons pour
              vérifier les disponibilités et les détails avant de la confirmer.
            </Notice>
          </div>
        )}

        {formError && (
          <Notice tone="error" title="Votre demande n’a pas pu être envoyée">
            {formError}
          </Notice>
        )}

        <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-6">
          {step > 0 ? (
            <Button
              variant="secondary"
              onClick={() => goTo(step - 1)}
              icon={<ArrowLeft aria-hidden="true" className="size-4" />}
            >
              Étape précédente
            </Button>
          ) : (
            <span />
          )}
          {step < 2 ? (
            <Button key="suivant" onClick={() => void next()}>
              Étape suivante
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          ) : (
            <Button
              key="envoyer"
              type="submit"
              size="lg"
              loading={submit.isPending}
              icon={<Send aria-hidden="true" className="size-4" />}
            >
              {submit.isPending ? 'Envoi en cours…' : 'Envoyer ma demande'}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
