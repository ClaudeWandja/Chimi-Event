import { zodResolver } from '@hookform/resolvers/zod';
import { Search } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { ApiRequestError } from '../../lib/api';
import { useTracking, useTrackingLookup } from '../../lib/queries';
import { Button, ButtonLink } from '../../ui/Button';
import { Field, TextInput } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { EmptyState, ErrorState, LoadingState } from '../../ui/States';
import { TrackingDetails } from './TrackingDetails';

/** Suivi par le lien personnel reçu par courriel. */
export function TrackingByTokenPage() {
  const { token } = useParams();
  const tracking = useTracking(token);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="mb-8 font-display text-5xl font-semibold text-brand-800">
        Suivi de ma demande
      </h1>
      {tracking.isPending && <LoadingState label="Recherche de votre demande…" />}
      {tracking.isError &&
        (tracking.error instanceof ApiRequestError && tracking.error.status === 404 ? (
          <EmptyState
            title="Ce lien de suivi n’est pas valide"
            description="Vérifiez que vous avez copié le lien en entier, ou retrouvez votre demande avec sa référence et votre adresse e-mail."
            action={<ButtonLink to="/suivi">Rechercher ma demande</ButtonLink>}
          />
        ) : (
          <ErrorState message={tracking.error.message} onRetry={() => void tracking.refetch()} />
        ))}
      {tracking.isSuccess && <TrackingDetails tracking={tracking.data} />}
    </div>
  );
}

const lookupSchema = z.object({
  reference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^CHM-[A-Z0-9]{4}-[A-Z0-9]{4}$/,
      'La référence ressemble à CHM-7KQ2-9XHD (indiquée dans votre courriel).',
    ),
  email: z.string().trim().pipe(z.email('Indiquez l’adresse e-mail utilisée pour la demande.')),
});

type LookupValues = z.input<typeof lookupSchema>;

/** Suivi par référence + adresse e-mail (la référence seule ne suffit pas). */
export function TrackingLookupPage() {
  const [params] = useSearchParams();
  const lookup = useTrackingLookup();
  const form = useForm<LookupValues, unknown, z.output<typeof lookupSchema>>({
    resolver: zodResolver(lookupSchema),
    defaultValues: { reference: params.get('reference') ?? '', email: '' },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => lookup.mutate(values));

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-display text-5xl font-semibold text-brand-800">Suivre ma demande</h1>
      <p className="mt-3 text-lg text-ink-muted">
        Le plus simple : utilisez le lien reçu par courriel. Sinon, indiquez la référence de votre
        demande et l’adresse e-mail utilisée.
      </p>

      <form
        onSubmit={onSubmit}
        noValidate
        className="mt-8 grid gap-5 rounded-card border border-line bg-surface p-5 sm:grid-cols-2 sm:p-6"
      >
        <Field label="Référence de la demande" error={errors.reference?.message}>
          {(props) => (
            <TextInput
              {...props}
              placeholder="CHM-XXXX-XXXX"
              autoCapitalize="characters"
              {...form.register('reference')}
            />
          )}
        </Field>
        <Field label="Adresse e-mail" error={errors.email?.message}>
          {(props) => (
            <TextInput {...props} type="email" autoComplete="email" {...form.register('email')} />
          )}
        </Field>
        <div className="sm:col-span-2">
          <Button
            type="submit"
            loading={lookup.isPending}
            icon={<Search aria-hidden="true" className="size-4" />}
          >
            Afficher ma demande
          </Button>
        </div>
      </form>

      <div className="mt-8" aria-live="polite">
        {lookup.isError && (
          <Notice
            tone={
              lookup.error instanceof ApiRequestError && lookup.error.status === 404
                ? 'warning'
                : 'error'
            }
            title="Demande introuvable"
          >
            {lookup.error.message}
          </Notice>
        )}
        {lookup.isSuccess && <TrackingDetails tracking={lookup.data} />}
      </div>

      <p className="mt-8 text-sm text-ink-muted">
        Vous n’avez pas encore fait de demande ?{' '}
        <Link to="/catalogue" className="font-medium text-brand-700 underline">
          Parcourez le catalogue
        </Link>
        .
      </p>
    </div>
  );
}
