import { type FormEvent, useState } from 'react';
import { ApiRequestError } from '../../../lib/api';
import { formatDateTime } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Field, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { LoadingState } from '../../../ui/States';
import {
  useAdminMe,
  useAdmins,
  useChangePassword,
  useCreateAdmin,
  useSetAdminActive,
} from '../../hooks';
import type { AdminAccount } from '../../types';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Card } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { ToneBadge } from '../../ui/widgets';

export function AccountsSection() {
  return (
    <div className="space-y-6">
      <ChangePassword />
      <Accounts />
    </div>
  );
}

function ChangePassword() {
  const [values, setValues] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const change = useChangePassword();
  const toast = useToast();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (values.newPassword.length < 12)
      return setError(
        'Le nouveau mot de passe doit contenir au moins 12 caractères. Une phrase facile à retenir convient très bien.',
      );
    if (values.newPassword !== values.confirm)
      return setError('Les deux nouveaux mots de passe ne correspondent pas.');
    setError(null);
    try {
      await change.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      setValues({ currentPassword: '', newPassword: '', confirm: '' });
      toast('Mot de passe changé. Vos autres sessions ont été fermées.');
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'Changement impossible.');
    }
  };

  return (
    <Card
      title="Mon mot de passe"
      description="Changer de mot de passe déconnecte vos autres appareils."
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3 sm:items-end">
        <Field label="Mot de passe actuel">
          {(props) => (
            <TextInput
              {...props}
              type="password"
              autoComplete="current-password"
              value={values.currentPassword}
              onChange={(e) => setValues({ ...values, currentPassword: e.target.value })}
            />
          )}
        </Field>
        <Field label="Nouveau mot de passe" hint="12 caractères minimum.">
          {(props) => (
            <TextInput
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.newPassword}
              onChange={(e) => setValues({ ...values, newPassword: e.target.value })}
            />
          )}
        </Field>
        <Field label="Confirmer le nouveau mot de passe">
          {(props) => (
            <TextInput
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.confirm}
              onChange={(e) => setValues({ ...values, confirm: e.target.value })}
            />
          )}
        </Field>
        <div className="sm:col-span-3">
          {error && (
            <Notice tone="error" className="mb-3">
              {error}
            </Notice>
          )}
          <Button
            type="submit"
            loading={change.isPending}
            disabled={!values.currentPassword || !values.newPassword}
          >
            Changer mon mot de passe
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Accounts() {
  const admins = useAdmins();
  const me = useAdminMe();
  const create = useCreateAdmin();
  const setActive = useSetAdminActive();
  const toast = useToast();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [toToggle, setToToggle] = useState<AdminAccount | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await create.mutateAsync(values);
      toast(`Compte créé pour ${values.name}. Transmettez-lui son mot de passe de vive voix.`);
      setValues({ name: '', email: '', password: '' });
    } catch {
      // Message affiché ci-dessous.
    }
  };

  return (
    <Card
      title="Comptes de l’équipe"
      description="Chaque personne a son propre compte : le journal indique qui a fait quoi."
    >
      {admins.isPending && <LoadingState />}
      {admins.data && (
        <ul className="mb-6 divide-y divide-line">
          {admins.data.map((admin) => (
            <li key={admin.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <span className="font-medium">{admin.name}</span>{' '}
                <span className="text-ink-muted">{admin.email}</span>{' '}
                {admin.isActive ? (
                  <ToneBadge tone="success">Actif</ToneBadge>
                ) : (
                  <ToneBadge tone="neutral">Désactivé</ToneBadge>
                )}
                <span className="block text-sm text-ink-muted">
                  {admin.lastLoginAt
                    ? `Dernière connexion : ${formatDateTime(admin.lastLoginAt)}`
                    : 'Jamais connecté'}
                </span>
              </span>
              {admin.id !== me.data?.id && (
                <Button
                  variant={admin.isActive ? 'ghost' : 'secondary'}
                  size="sm"
                  onClick={() => setToToggle(admin)}
                >
                  {admin.isActive ? 'Désactiver' : 'Réactiver'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={submit}
        className="grid gap-4 rounded-lg bg-canvas p-4 sm:grid-cols-3 sm:items-end"
      >
        <h3 className="font-semibold sm:col-span-3">Ajouter une personne</h3>
        <Field label="Nom">
          {(props) => (
            <TextInput
              {...props}
              value={values.name}
              onChange={(e) => setValues({ ...values, name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Adresse e-mail">
          {(props) => (
            <TextInput
              {...props}
              type="email"
              autoComplete="off"
              value={values.email}
              onChange={(e) => setValues({ ...values, email: e.target.value })}
            />
          )}
        </Field>
        <Field label="Mot de passe provisoire" hint="12 caractères minimum.">
          {(props) => (
            <TextInput
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.password}
              onChange={(e) => setValues({ ...values, password: e.target.value })}
            />
          )}
        </Field>
        <div className="sm:col-span-3">
          {create.isError && (
            <Notice tone="error" className="mb-3">
              {create.error instanceof ApiRequestError && create.error.fieldErrors.length
                ? create.error.fieldErrors.map((e) => e.messages[0]).join(' ')
                : create.error.message}
            </Notice>
          )}
          <Button
            type="submit"
            loading={create.isPending}
            disabled={!values.name || !values.email || !values.password}
          >
            Créer le compte
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={toToggle !== null}
        onOpenChange={(open) => !open && setToToggle(null)}
        title={
          toToggle?.isActive
            ? `Désactiver le compte de ${toToggle?.name} ?`
            : `Réactiver le compte de ${toToggle?.name} ?`
        }
        description={
          toToggle?.isActive
            ? 'La personne sera déconnectée immédiatement et ne pourra plus se connecter.'
            : 'La personne pourra de nouveau se connecter.'
        }
        confirmLabel={toToggle?.isActive ? 'Désactiver' : 'Réactiver'}
        tone={toToggle?.isActive ? 'danger' : 'primary'}
        loading={setActive.isPending}
        error={setActive.error?.message}
        onConfirm={async () => {
          await setActive.mutateAsync({ id: toToggle!.id, isActive: !toToggle!.isActive });
          toast('Compte mis à jour.');
          setToToggle(null);
        }}
      />
    </Card>
  );
}
