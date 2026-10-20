import { formatRate } from '@chimi/shared';
import { type FormEvent, useState } from 'react';
import { ApiRequestError } from '../../../lib/api';
import { Button } from '../../../ui/Button';
import { Field, TextArea, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { ErrorState, LoadingState } from '../../../ui/States';
import { useSaveSettings, useSaveTaxRate, useSettings, useTaxRates } from '../../hooks';
import type { BusinessSettings, TaxRate } from '../../types';
import { Card } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { ToneBadge } from '../../ui/widgets';

const TEXT_FIELDS: Array<{
  key: keyof BusinessSettings;
  label: string;
  hint?: string;
  multiline?: boolean;
  type?: string;
}> = [
  {
    key: 'businessName',
    label: 'Nom affiché',
    hint: 'Sur le site, les courriels et les documents.',
  },
  {
    key: 'legalName',
    label: 'Raison sociale',
    hint: 'Nom légal affiché sur les devis et factures (sinon : nom affiché).',
  },
  { key: 'phone', label: 'Téléphone', type: 'tel' },
  { key: 'email', label: 'Adresse e-mail de contact', type: 'email' },
  { key: 'website', label: 'Site web', type: 'url' },
  { key: 'notifyEmail', label: 'Adresse prévenue à chaque nouvelle demande', type: 'email' },
  { key: 'addressLines', label: 'Adresse', hint: 'Une ligne par élément.', multiline: true },
  {
    key: 'legalIdentifiers',
    label: 'Numéros d’entreprise',
    hint: 'Ex. NEQ. Les numéros de TPS et TVQ se saisissent dans « Taxes ».',
  },
  {
    key: 'quoteTerms',
    label: 'Conditions des devis',
    hint: 'Acompte, délais, livraison… reprises dans chaque nouveau devis.',
    multiline: true,
  },
  { key: 'invoiceFooter', label: 'Pied de page des factures', multiline: true },
];

export function BusinessSection() {
  const settings = useSettings();
  if (settings.isPending) return <LoadingState />;
  if (settings.isError)
    return <ErrorState message={settings.error.message} onRetry={() => void settings.refetch()} />;
  return <BusinessForm key={settings.data.businessName} settings={settings.data} />;
}

function BusinessForm({ settings }: { settings: BusinessSettings }) {
  const [values, setValues] = useState(
    () =>
      ({
        ...Object.fromEntries(
          TEXT_FIELDS.map((f) => [f.key, (settings[f.key] as string | null) ?? '']),
        ),
        quoteValidityDays: String(settings.quoteValidityDays),
        invoicePaymentTermsDays: String(settings.invoicePaymentTermsDays),
        dataRetentionMonths: String(settings.dataRetentionMonths),
      }) as Record<string, string>,
  );
  const save = useSaveSettings();
  const toast = useToast();
  const fieldError = (key: string) =>
    save.error instanceof ApiRequestError
      ? save.error.fieldErrors.find((e) => e.field === key)?.messages[0]
      : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const payload: Record<string, string | number> = {};
    for (const field of TEXT_FIELDS) {
      const value = values[field.key]!.trim();
      // Un champ vidé n'est pas envoyé (les champs facultatifs gardent leur valeur actuelle).
      if (value) payload[field.key] = value;
    }
    payload['quoteValidityDays'] = Number(values['quoteValidityDays']);
    payload['invoicePaymentTermsDays'] = Number(values['invoicePaymentTermsDays']);
    payload['dataRetentionMonths'] = Number(values['dataRetentionMonths']);
    try {
      await save.mutateAsync(payload);
      toast('Paramètres enregistrés.');
    } catch {
      // Erreurs affichées dans le formulaire.
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card
        title="Informations de l’entreprise"
        description="Affichées sur le site public, dans les courriels et sur les documents."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {TEXT_FIELDS.slice(0, 8).map((field) => (
            <Field
              key={field.key}
              label={field.label}
              hint={field.hint}
              error={fieldError(field.key)}
              className={field.multiline ? 'sm:col-span-2' : undefined}
            >
              {(props) =>
                field.multiline ? (
                  <TextArea
                    {...props}
                    value={values[field.key]}
                    onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                    className="min-h-20"
                  />
                ) : (
                  <TextInput
                    {...props}
                    type={field.type ?? 'text'}
                    value={values[field.key]}
                    onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                  />
                )
              }
            </Field>
          ))}
        </div>
      </Card>
      <Card title="Devis, factures et données">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label="Durée de validité des devis (jours)"
            error={fieldError('quoteValidityDays')}
          >
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={values['quoteValidityDays']}
                onChange={(e) => setValues({ ...values, quoteValidityDays: e.target.value })}
              />
            )}
          </Field>
          <Field
            label="Délai de paiement des factures (jours)"
            error={fieldError('invoicePaymentTermsDays')}
          >
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={values['invoicePaymentTermsDays']}
                onChange={(e) => setValues({ ...values, invoicePaymentTermsDays: e.target.value })}
              />
            )}
          </Field>
          <Field
            label="Conservation des demandes (mois)"
            hint="Durée avant anonymisation (Loi 25)."
            error={fieldError('dataRetentionMonths')}
          >
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={values['dataRetentionMonths']}
                onChange={(e) => setValues({ ...values, dataRetentionMonths: e.target.value })}
              />
            )}
          </Field>
          {TEXT_FIELDS.slice(8).map((field) => (
            <Field key={field.key} label={field.label} hint={field.hint} className="sm:col-span-3">
              {(props) => (
                <TextArea
                  {...props}
                  value={values[field.key]}
                  onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                  className="min-h-20"
                />
              )}
            </Field>
          ))}
        </div>
        <p className="mt-4 text-sm text-ink-muted">
          Devise : {settings.currency} · Fuseau horaire : {settings.timezone}
        </p>
      </Card>
      {save.isError &&
        !(save.error instanceof ApiRequestError && save.error.fieldErrors.length) && (
          <Notice tone="error">{save.error.message}</Notice>
        )}
      <Button type="submit" loading={save.isPending}>
        Enregistrer les paramètres
      </Button>
    </form>
  );
}

export function TaxesSection() {
  const taxes = useTaxRates();
  if (taxes.isPending) return <LoadingState />;
  if (taxes.isError)
    return <ErrorState message={taxes.error.message} onRetry={() => void taxes.refetch()} />;
  return (
    <div className="space-y-6">
      <Notice tone="info" title="Taxes de vente au Québec">
        La TPS (5 %) et la TVQ (9,975 %) sont calculées séparément sur le montant après réduction.
        Les numéros d’inscription sont obligatoires pour émettre une facture. Faites valider les
        taux par votre comptable ; si votre entreprise n’est pas inscrite (petit fournisseur),
        désactivez les taxes.
      </Notice>
      {taxes.data.map((tax) => (
        <TaxCard
          key={tax.id + tax.ratePerMillion + (tax.registrationNumber ?? '') + tax.isActive}
          tax={tax}
        />
      ))}
    </div>
  );
}

function TaxCard({ tax }: { tax: TaxRate }) {
  const [label, setLabel] = useState(tax.label);
  const [rate, setRate] = useState(String(tax.ratePerMillion / 10_000).replace('.', ','));
  const [number, setNumber] = useState(tax.registrationNumber ?? '');
  const [isActive, setIsActive] = useState(tax.isActive);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveTaxRate();
  const toast = useToast();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const percent = Number(rate.replace(',', '.'));
    if (Number.isNaN(percent) || percent < 0 || percent > 100) {
      setError('Indiquez un taux entre 0 et 100 (ex. 9,975).');
      return;
    }
    setError(null);
    try {
      await save.mutateAsync({
        id: tax.id,
        data: {
          label: label.trim(),
          ratePerMillion: Math.round(percent * 10_000),
          registrationNumber: number.trim() || undefined,
          isActive,
        },
      });
      toast(`${label} enregistrée.`);
    } catch {
      // Message affiché ci-dessous.
    }
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {tax.label} ({formatRate(tax.ratePerMillion)})
          {tax.isActive ? (
            <ToneBadge tone="success">Appliquée</ToneBadge>
          ) : (
            <ToneBadge tone="neutral">Désactivée</ToneBadge>
          )}
          {tax.isActive && !tax.registrationNumber && (
            <ToneBadge tone="warning">Numéro manquant</ToneBadge>
          )}
        </span>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3 sm:items-end">
        <Field label="Libellé">
          {(props) => (
            <TextInput {...props} value={label} onChange={(e) => setLabel(e.target.value)} />
          )}
        </Field>
        <Field label="Taux (%)">
          {(props) => (
            <TextInput
              {...props}
              inputMode="decimal"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Numéro d’inscription"
          hint={
            tax.code === 'TPS'
              ? 'Ex. 123456789 RT0001'
              : tax.code === 'TVQ'
                ? 'Ex. 1234567890 TQ0001'
                : undefined
          }
        >
          {(props) => (
            <TextInput {...props} value={number} onChange={(e) => setNumber(e.target.value)} />
          )}
        </Field>
        <label className="flex items-center gap-3 sm:col-span-2">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="size-5 accent-brand-700"
          />
          Appliquer cette taxe aux nouveaux devis et factures
        </label>
        <Button type="submit" variant="secondary" loading={save.isPending}>
          Enregistrer
        </Button>
      </form>
      {(error || save.error) && (
        <Notice tone="error" className="mt-3">
          {error ?? save.error?.message}
        </Notice>
      )}
    </Card>
  );
}
