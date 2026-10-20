import {
  ITEM_STATUS_LABELS,
  PRICING_UNIT_LABELS,
  PRICING_UNITS,
  type PricingUnit,
} from '@chimi/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2, Upload } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { ApiRequestError } from '../../../lib/api';
import { formatDateLong, todayIso } from '../../../lib/format';
import { addDays } from '@chimi/shared';
import { Button } from '../../../ui/Button';
import { cx } from '../../../ui/cx';
import { Field, Select, TextArea, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { ErrorState, LoadingState } from '../../../ui/States';
import {
  useAdminOffering,
  useCalendar,
  useCategories,
  useDeleteOffering,
  useDeletePhoto,
  useSaveOffering,
  useUploadPhoto,
} from '../../hooks';
import type { AdminOffering } from '../../types';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Card, PageHeader } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { MoneyInput } from '../../ui/widgets';

const intText = (label: string, { required = false, min = 0 } = {}) =>
  z
    .string()
    .trim()
    .refine((v) => (required ? v !== '' : true), `Indiquez ${label}.`)
    .refine(
      (v) => v === '' || (/^\d+$/.test(v) && Number(v) >= min),
      `Indiquez un nombre entier${min > 0 ? ` d’au moins ${min}` : ''}.`,
    );

const schema = z
  .object({
    type: z.enum(['RENTAL', 'SERVICE']),
    name: z.string().trim().min(2, 'Indiquez le nom (2 caractères minimum).').max(120),
    shortDescription: z
      .string()
      .trim()
      .min(5, 'Écrivez une phrase courte (5 caractères minimum).')
      .max(200, '200 caractères maximum.'),
    description: z.string().trim().min(5, 'Décrivez l’élément (5 caractères minimum).').max(5000),
    categoryId: z.string(),
    pricingUnit: z.enum(PRICING_UNITS),
    priceAmount: z.number().int().min(0).nullable(),
    minQuantity: intText('la quantité minimale', { required: true, min: 1 }),
    maxQuantityPerRequest: intText('la quantité maximale', { min: 1 }),
    bookingConditions: z.string().trim().max(2000),
    isActive: z.boolean(),
    isFeatured: z.boolean(),
    stockQuantity: intText('le stock'),
    itemStatus: z.enum(['AVAILABLE', 'MAINTENANCE', 'RETIRED']),
    turnaroundDays: intText('le nombre de jours'),
    dailyCapacity: intText('la capacité', { min: 1 }),
    setupDays: intText('le nombre de jours'),
    teardownDays: intText('le nombre de jours'),
    leadTimeDays: intText('le délai'),
  })
  .superRefine((values, ctx) => {
    if (values.pricingUnit !== 'ON_QUOTE' && values.priceAmount === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['priceAmount'],
        message: 'Indiquez un prix (ex. 12,50) ou choisissez « sur devis ».',
      });
    }
    if (values.type === 'RENTAL' && values.stockQuantity === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['stockQuantity'],
        message: 'Indiquez la quantité totale que vous possédez.',
      });
    }
    if (values.type === 'SERVICE' && values.dailyCapacity === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['dailyCapacity'],
        message: 'Indiquez combien d’événements peuvent être servis le même jour.',
      });
    }
    if (
      values.maxQuantityPerRequest !== '' &&
      Number(values.maxQuantityPerRequest) < Number(values.minQuantity)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxQuantityPerRequest'],
        message: 'Doit être supérieure ou égale à la quantité minimale.',
      });
    }
  });

type Values = z.infer<typeof schema>;

const str = (value: number | null | undefined) =>
  value === null || value === undefined ? '' : String(value);

function toValues(offering: AdminOffering | undefined, type: 'RENTAL' | 'SERVICE'): Values {
  return {
    type: offering?.type ?? type,
    name: offering?.name ?? '',
    shortDescription: offering?.shortDescription ?? '',
    description: offering?.description ?? '',
    categoryId: offering?.categoryId ?? '',
    pricingUnit: offering?.pricingUnit ?? (type === 'RENTAL' ? 'PER_ITEM_PER_DAY' : 'PER_EVENT'),
    priceAmount: offering?.priceAmount ?? null,
    minQuantity: str(offering?.minQuantity ?? 1),
    maxQuantityPerRequest: str(offering?.maxQuantityPerRequest),
    bookingConditions: offering?.bookingConditions ?? '',
    isActive: offering?.isActive ?? true,
    isFeatured: offering?.isFeatured ?? false,
    stockQuantity: str(offering?.stockQuantity),
    itemStatus: offering?.itemStatus ?? 'AVAILABLE',
    turnaroundDays: str(offering?.turnaroundDays ?? 0),
    dailyCapacity: str(offering?.dailyCapacity ?? (type === 'SERVICE' ? 1 : null)),
    setupDays: str(offering?.setupDays ?? 0),
    teardownDays: str(offering?.teardownDays ?? 0),
    leadTimeDays: str(offering?.leadTimeDays ?? 0),
  };
}

function toPayload(values: Values) {
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const isRental = values.type === 'RENTAL';
  return {
    type: values.type,
    name: values.name,
    shortDescription: values.shortDescription,
    description: values.description,
    categoryId: values.categoryId || null,
    pricingUnit: values.pricingUnit,
    priceAmount: values.pricingUnit === 'ON_QUOTE' ? null : values.priceAmount,
    minQuantity: num(values.minQuantity),
    maxQuantityPerRequest:
      values.maxQuantityPerRequest === '' ? null : Number(values.maxQuantityPerRequest),
    bookingConditions: values.bookingConditions || undefined,
    isActive: values.isActive,
    isFeatured: values.isFeatured,
    leadTimeDays: num(values.leadTimeDays),
    ...(isRental
      ? {
          stockQuantity: num(values.stockQuantity),
          itemStatus: values.itemStatus,
          turnaroundDays: num(values.turnaroundDays),
        }
      : {
          dailyCapacity: num(values.dailyCapacity),
          setupDays: num(values.setupDays),
          teardownDays: num(values.teardownDays),
        }),
  };
}

export function OfferingEditPage() {
  const { id } = useParams();
  const offering = useAdminOffering(id);
  if (id && offering.isPending) return <LoadingState label="Chargement…" />;
  if (id && offering.isError)
    return <ErrorState message={offering.error.message} onRetry={() => void offering.refetch()} />;
  return <OfferingForm key={offering.data?.id ?? 'nouveau'} offering={offering.data} />;
}

function OfferingForm({ offering }: { offering: AdminOffering | undefined }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const categories = useCategories();
  const save = useSaveOffering();
  const initialType = (params.get('type') === 'SERVICE' ? 'SERVICE' : 'RENTAL') as
    'RENTAL' | 'SERVICE';
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: toValues(offering, initialType),
  });
  const { register, formState, control, setError } = form;
  const errors = formState.errors;
  const type = useWatch({ control, name: 'type' });
  const pricingUnit = useWatch({ control, name: 'pricingUnit' });
  const isRental = type === 'RENTAL';
  const listPath = isRental ? '/admin/materiel' : '/admin/services';

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync({ id: offering?.id, data: toPayload(values) });
      toast(offering ? 'Modifications enregistrées.' : `« ${saved.name} » a été ajouté.`);
      if (!offering) navigate(`/admin/catalogue/${saved.id}`, { replace: true });
    } catch (error) {
      if (error instanceof ApiRequestError) {
        for (const fieldError of error.fieldErrors) {
          setError(fieldError.field as keyof Values, {
            type: 'server',
            message: fieldError.messages[0],
          });
        }
      }
    }
  });

  return (
    <>
      <PageHeader
        back={{ to: listPath, label: isRental ? 'Retour au matériel' : 'Retour aux services' }}
        title={offering ? offering.name : isRental ? 'Nouvel article' : 'Nouveau service'}
        description={
          offering ? undefined : 'Les champs marqués « facultatif » peuvent être laissés vides.'
        }
      />

      <form onSubmit={onSubmit} noValidate className="space-y-6">
        {!offering && (
          <Card title="Type d’élément">
            <div className="grid gap-3 sm:grid-cols-2">
              {(['RENTAL', 'SERVICE'] as const).map((value) => (
                <label
                  key={value}
                  className={cx(
                    'flex cursor-pointer gap-3 rounded-lg border p-4',
                    type === value ? 'border-brand-700 bg-brand-50' : 'border-line',
                  )}
                >
                  <input
                    type="radio"
                    value={value}
                    {...register('type')}
                    className="mt-1 size-4 accent-brand-700"
                  />
                  <span>
                    <strong>
                      {value === 'RENTAL' ? 'Matériel à louer' : 'Prestation sur place'}
                    </strong>
                    <span className="block text-sm text-ink-muted">
                      {value === 'RENTAL'
                        ? 'Chaises, tables, nappes… géré en stock.'
                        : 'Décoration, installation… gérée en nombre d’événements par jour.'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </Card>
        )}

        <Card title="Présentation sur le site">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom" error={errors.name?.message} className="sm:col-span-2">
              {(props) => <TextInput {...props} {...register('name')} />}
            </Field>
            <Field
              label="Description courte"
              hint="Une phrase affichée dans le catalogue."
              error={errors.shortDescription?.message}
              className="sm:col-span-2"
            >
              {(props) => <TextInput {...props} {...register('shortDescription')} />}
            </Field>
            <Field
              label="Description complète"
              error={errors.description?.message}
              className="sm:col-span-2"
            >
              {(props) => <TextArea {...props} {...register('description')} />}
            </Field>
            <Field
              label="Catégorie"
              optional
              hint={
                <>
                  Les catégories se gèrent dans{' '}
                  <Link to="/admin/parametres/categories" className="text-brand-700 underline">
                    Paramètres
                  </Link>
                  .
                </>
              }
            >
              {(props) => (
                <Select {...props} {...register('categoryId')}>
                  <option value="">Sans catégorie</option>
                  {categories.data?.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="space-y-3 self-end">
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  {...register('isActive')}
                  className="size-5 accent-brand-700"
                />
                <span>Proposé sur le site</span>
              </label>
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  {...register('isFeatured')}
                  className="size-5 accent-brand-700"
                />
                <span>Mis en avant sur la page d’accueil</span>
              </label>
            </div>
          </div>
        </Card>

        <Card
          title="Prix et quantités"
          description="Prix indicatif hors taxes, affiché sur le site et repris dans les devis."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mode de tarification">
              {(props) => (
                <Select {...props} {...register('pricingUnit')}>
                  {PRICING_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit === 'ON_QUOTE'
                        ? 'Sur devis (pas de prix affiché)'
                        : `Prix ${PRICING_UNIT_LABELS[unit as PricingUnit]}`}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {pricingUnit !== 'ON_QUOTE' && (
              <Field label="Prix" hint="En dollars, ex. 12,50" error={errors.priceAmount?.message}>
                {(props) => (
                  <Controller
                    control={control}
                    name="priceAmount"
                    render={({ field }) => (
                      <MoneyInput {...props} value={field.value} onChange={field.onChange} />
                    )}
                  />
                )}
              </Field>
            )}
            <Field label="Quantité minimale par demande" error={errors.minQuantity?.message}>
              {(props) => <TextInput {...props} inputMode="numeric" {...register('minQuantity')} />}
            </Field>
            <Field
              label="Quantité maximale par demande"
              optional
              error={errors.maxQuantityPerRequest?.message}
            >
              {(props) => (
                <TextInput {...props} inputMode="numeric" {...register('maxQuantityPerRequest')} />
              )}
            </Field>
          </div>
        </Card>

        {isRental ? (
          <Card
            title="Stock et disponibilité"
            description="Le système compte les réservations confirmées : vous n’avez qu’à tenir le stock total à jour."
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Quantité totale possédée" error={errors.stockQuantity?.message}>
                {(props) => (
                  <TextInput {...props} inputMode="numeric" {...register('stockQuantity')} />
                )}
              </Field>
              <Field label="État" hint="« En entretien » : plus réservable.">
                {(props) => (
                  <Select {...props} {...register('itemStatus')}>
                    {Object.entries(ITEM_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field
                label="Jours bloqués avant et après"
                hint="Livraison, retour, nettoyage."
                error={errors.turnaroundDays?.message}
              >
                {(props) => (
                  <TextInput {...props} inputMode="numeric" {...register('turnaroundDays')} />
                )}
              </Field>
            </div>
          </Card>
        ) : (
          <Card
            title="Capacité de l’équipe"
            description="Pour éviter d’accepter plus d’événements que votre équipe ne peut en servir."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Événements possibles le même jour"
                error={errors.dailyCapacity?.message}
              >
                {(props) => (
                  <TextInput {...props} inputMode="numeric" {...register('dailyCapacity')} />
                )}
              </Field>
              <Field
                label="Délai minimal de commande (jours)"
                hint="0 = aucun délai."
                error={errors.leadTimeDays?.message}
              >
                {(props) => (
                  <TextInput {...props} inputMode="numeric" {...register('leadTimeDays')} />
                )}
              </Field>
              <Field
                label="Jours de préparation avant l’événement"
                error={errors.setupDays?.message}
              >
                {(props) => <TextInput {...props} inputMode="numeric" {...register('setupDays')} />}
              </Field>
              <Field
                label="Jours de démontage après l’événement"
                error={errors.teardownDays?.message}
              >
                {(props) => (
                  <TextInput {...props} inputMode="numeric" {...register('teardownDays')} />
                )}
              </Field>
            </div>
          </Card>
        )}

        <Card title="Conditions de réservation">
          <Field
            label="Conditions affichées au client"
            optional
            hint="Ex. livraison dans un rayon de 50 km, caution…"
          >
            {(props) => <TextArea {...props} {...register('bookingConditions')} />}
          </Field>
        </Card>

        {save.isError &&
          !(save.error instanceof ApiRequestError && save.error.fieldErrors.length) && (
            <Notice tone="error" title="Enregistrement impossible">
              {save.error.message}
            </Notice>
          )}
        {Object.keys(errors).length > 0 && (
          <Notice tone="warning">
            Certaines informations sont à corriger (voir les messages en rouge ci-dessus).
          </Notice>
        )}
        <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-card sm:border">
          <Button type="submit" loading={save.isPending}>
            {offering
              ? 'Enregistrer les modifications'
              : isRental
                ? 'Ajouter l’article'
                : 'Ajouter le service'}
          </Button>
          <Link
            to={listPath}
            className="inline-flex min-h-11 items-center rounded-lg px-4 font-medium text-brand-700 hover:bg-brand-50"
          >
            Annuler
          </Link>
        </div>
      </form>

      {offering && (
        <div className="mt-8 space-y-6">
          <PhotosCard offering={offering} />
          <AvailabilityCard offering={offering} />
          <DeleteCard offering={offering} listPath={listPath} />
        </div>
      )}
    </>
  );
}

function PhotosCard({ offering }: { offering: AdminOffering }) {
  const upload = useUploadPhoto(offering.id);
  const remove = useDeletePhoto(offering.id);
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [altText, setAltText] = useState('');
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return setLocalError('Choisissez une photo.');
    if (altText.trim().length < 3)
      return setLocalError('Décrivez la photo en quelques mots (utile aux personnes malvoyantes).');
    setLocalError(null);
    try {
      await upload.mutateAsync({ file, altText: altText.trim() });
      toast('Photo ajoutée.');
      setAltText('');
      if (fileRef.current) fileRef.current.value = '';
    } catch {
      // Message affiché sous le formulaire.
    }
  };

  return (
    <Card
      title="Photos"
      description="JPEG, PNG ou WebP, 5 Mo maximum. La première photo est utilisée dans le catalogue."
    >
      {offering.photos.length > 0 ? (
        <ul className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {offering.photos.map((photo) => (
            <li key={photo.id} className="overflow-hidden rounded-lg border border-line">
              <img
                src={photo.url}
                alt={photo.altText}
                className="aspect-[4/3] w-full object-cover"
                loading="lazy"
              />
              <div className="flex items-center justify-between gap-2 p-2">
                <p className="text-sm text-ink-muted">{photo.altText}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Supprimer la photo « ${photo.altText} »`}
                  onClick={() => setToDelete(photo.id)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-5 text-ink-muted">
          Aucune photo : un visuel neutre est affiché sur le site.
        </p>
      )}
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Photo">
          {(props) => (
            <input
              {...props}
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="min-h-11 w-full text-sm"
            />
          )}
        </Field>
        <Field
          label="Description de la photo"
          hint="Ex. « Chaises dorées autour d’une table dressée »"
        >
          {(props) => (
            <TextInput
              {...props}
              value={altText}
              onChange={(event) => setAltText(event.target.value)}
            />
          )}
        </Field>
        <Button
          type="submit"
          loading={upload.isPending}
          icon={<Upload aria-hidden="true" className="size-4" />}
        >
          Ajouter la photo
        </Button>
      </form>
      {(localError || upload.error) && (
        <Notice tone="error" className="mt-3">
          {localError ?? upload.error?.message}
        </Notice>
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Supprimer cette photo ?"
        description="La photo sera retirée du site. Cette action est définitive."
        confirmLabel="Supprimer la photo"
        tone="danger"
        loading={remove.isPending}
        error={remove.error?.message}
        onConfirm={async () => {
          await remove.mutateAsync(toDelete!);
          toast('Photo supprimée.');
          setToDelete(null);
        }}
      />
    </Card>
  );
}

function AvailabilityCard({ offering }: { offering: AdminOffering }) {
  const from = todayIso();
  const to = addDays(from, 41);
  const calendar = useCalendar(offering.id, from, to);
  return (
    <Card
      title="Disponibilités des 6 prochaines semaines"
      description={
        offering.type === 'RENTAL'
          ? 'Nombre d’articles encore disponibles chaque jour (réservations confirmées).'
          : 'Nombre d’événements encore possibles chaque jour.'
      }
    >
      {calendar.isPending && <LoadingState label="Chargement du calendrier…" />}
      {calendar.isError && <Notice tone="error">{calendar.error.message}</Notice>}
      {calendar.data && (
        <>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {calendar.data.days.map((day) => {
              const full = day.available === 0 || day.blocked;
              const low = !full && day.available < Math.max(1, Math.ceil(day.capacity * 0.2));
              return (
                <li
                  key={day.date}
                  className={cx(
                    'rounded-lg border p-2 text-sm',
                    full
                      ? 'border-status-danger-bg bg-status-danger-bg/60'
                      : low
                        ? 'border-status-warning-bg bg-status-warning-bg/60'
                        : 'border-line',
                  )}
                >
                  <p className="font-medium">{formatDateLong(day.date).replace(/ \d{4}$/, '')}</p>
                  <p>{day.blocked ? 'Fermé' : `${day.available} / ${day.capacity} libres`}</p>
                  {day.requestedNotConfirmed > 0 && (
                    <p className="text-xs text-ink-muted">
                      +{day.requestedNotConfirmed} demandé(s)
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-sm text-ink-muted">
            Rouge : complet ou fermé. Orange : presque complet. « Demandé » : demandes pas encore
            confirmées.
          </p>
        </>
      )}
    </Card>
  );
}

function DeleteCard({ offering, listPath }: { offering: AdminOffering; listPath: string }) {
  const [open, setOpen] = useState(false);
  const remove = useDeleteOffering();
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <Card
      title="Supprimer"
      description="Possible seulement si l’élément n’a jamais été demandé. Sinon, décochez « Proposé sur le site » pour le retirer du catalogue."
    >
      <Button
        variant="danger"
        onClick={() => setOpen(true)}
        icon={<Trash2 aria-hidden="true" className="size-4" />}
      >
        Supprimer définitivement
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Supprimer « ${offering.name} » ?`}
        description="L’élément et ses photos seront supprimés définitivement."
        confirmLabel="Supprimer définitivement"
        tone="danger"
        loading={remove.isPending}
        error={remove.error?.message}
        onConfirm={async () => {
          await remove.mutateAsync(offering.id);
          toast(`« ${offering.name} » a été supprimé.`);
          navigate(listPath);
        }}
      />
    </Card>
  );
}
