import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { formatDateRange, todayIso } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Field, Select, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { EmptyState, ErrorState, LoadingState } from '../../../ui/States';
import {
  useAdminOfferings,
  useBlocks,
  useCategories,
  useDeleteBlock,
  useDeleteCategory,
  useSaveBlock,
  useSaveCategory,
} from '../../hooks';
import type { AdminCategory } from '../../types';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Card } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { ToneBadge } from '../../ui/widgets';

export function CategoriesSection() {
  const categories = useCategories();
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const toast = useToast();
  const [name, setName] = useState('');
  const [toDelete, setToDelete] = useState<AdminCategory | null>(null);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return;
    try {
      await save.mutateAsync({ data: { name: name.trim() } });
      toast(`Catégorie « ${name.trim()} » ajoutée.`);
      setName('');
    } catch {
      // Message affiché ci-dessous.
    }
  };

  return (
    <Card
      title="Catégories du catalogue"
      description="Elles regroupent les services et le matériel sur le site. Une catégorie désactivée masque ses éléments."
    >
      <form onSubmit={add} className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Nouvelle catégorie" className="flex-1">
          {(props) => (
            <TextInput
              {...props}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Éclairage"
            />
          )}
        </Field>
        <Button
          type="submit"
          disabled={name.trim().length < 2}
          loading={save.isPending}
          icon={<Plus aria-hidden="true" className="size-4" />}
        >
          Ajouter
        </Button>
      </form>
      {save.isError && (
        <Notice tone="error" className="mb-4">
          {save.error.message}
        </Notice>
      )}
      {categories.isPending && <LoadingState />}
      {categories.isError && <ErrorState message={categories.error.message} />}
      {categories.data && categories.data.length === 0 && (
        <p className="text-ink-muted">Aucune catégorie pour l’instant.</p>
      )}
      {categories.data && categories.data.length > 0 && (
        <ul className="divide-y divide-line">
          {categories.data.map((category) => (
            <li
              key={category.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <span className="flex items-center gap-2">
                <span className="font-medium">{category.name}</span>
                <span className="text-sm text-ink-muted">
                  ({category.offeringCount} élément{category.offeringCount > 1 ? 's' : ''})
                </span>
                {!category.isActive && <ToneBadge tone="neutral">Masquée</ToneBadge>}
              </span>
              <span className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    save.mutate(
                      { id: category.id, data: { isActive: !category.isActive } },
                      {
                        onSuccess: () =>
                          toast(
                            category.isActive
                              ? `« ${category.name} » est masquée sur le site.`
                              : `« ${category.name} » est visible sur le site.`,
                          ),
                      },
                    )
                  }
                >
                  {category.isActive ? 'Masquer' : 'Afficher'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Supprimer la catégorie ${category.name}`}
                  onClick={() => setToDelete(category)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Supprimer la catégorie « ${toDelete?.name} » ?`}
        description="Possible seulement si elle ne contient aucun élément. Sinon, masquez-la."
        confirmLabel="Supprimer"
        tone="danger"
        loading={remove.isPending}
        error={remove.error?.message}
        onConfirm={async () => {
          await remove.mutateAsync(toDelete!.id);
          toast('Catégorie supprimée.');
          setToDelete(null);
        }}
      />
    </Card>
  );
}

export function BlocksSection() {
  const today = todayIso();
  const blocks = useBlocks();
  const offerings = useAdminOfferings({});
  const save = useSaveBlock();
  const remove = useDeleteBlock();
  const toast = useToast();
  const [form, setForm] = useState({
    offeringId: '',
    startDate: today,
    endDate: today,
    reason: '',
  });
  const [toDelete, setToDelete] = useState<string | null>(null);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await save.mutateAsync({
        ...form,
        offeringId: form.offeringId || null,
        reason: form.reason.trim(),
      });
      toast('Période d’indisponibilité ajoutée.');
      setForm({ ...form, reason: '' });
    } catch {
      // Message affiché ci-dessous.
    }
  };

  const upcoming = blocks.data?.filter((block) => block.endDate >= today) ?? [];

  return (
    <Card
      title="Fermetures et indisponibilités"
      description="Vacances, entretien… Aucune réservation ne pourra être confirmée sur ces dates."
    >
      <form onSubmit={add} className="mb-6 grid gap-4 sm:grid-cols-2">
        <Field label="Concerne">
          {(props) => (
            <Select
              {...props}
              value={form.offeringId}
              onChange={(e) => setForm({ ...form, offeringId: e.target.value })}
            >
              <option value="">Toute l’entreprise (fermeture)</option>
              {offerings.data?.data.map((offering) => (
                <option key={offering.id} value={offering.id}>
                  {offering.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Raison">
          {(props) => (
            <TextInput
              {...props}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Ex. Vacances annuelles"
            />
          )}
        </Field>
        <Field label="Du">
          {(props) => (
            <TextInput
              {...props}
              type="date"
              min={today}
              value={form.startDate}
              onChange={(e) =>
                setForm({
                  ...form,
                  startDate: e.target.value,
                  endDate: e.target.value > form.endDate ? e.target.value : form.endDate,
                })
              }
            />
          )}
        </Field>
        <Field label="Au (inclus)">
          {(props) => (
            <TextInput
              {...props}
              type="date"
              min={form.startDate}
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          )}
        </Field>
        <div className="sm:col-span-2">
          {save.isError && (
            <Notice tone="error" className="mb-3">
              {save.error.message}
            </Notice>
          )}
          <Button type="submit" disabled={form.reason.trim().length < 2} loading={save.isPending}>
            Ajouter la période
          </Button>
        </div>
      </form>
      {blocks.isPending && <LoadingState />}
      {upcoming.length === 0 && blocks.isSuccess && (
        <EmptyState
          title="Aucune fermeture prévue"
          description="Ajoutez une période ci-dessus si l’entreprise ou un article est indisponible."
        />
      )}
      {upcoming.length > 0 && (
        <ul className="divide-y divide-line">
          {upcoming.map((block) => (
            <li key={block.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <span className="font-medium">
                  {formatDateRange(block.startDate, block.endDate)}
                </span>{' '}
                · {block.offeringName ?? 'Toute l’entreprise'} · {block.reason}
              </span>
              <Button variant="ghost" size="sm" onClick={() => setToDelete(block.id)}>
                Supprimer
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Supprimer cette période ?"
        description="Les réservations redeviendront possibles sur ces dates."
        confirmLabel="Supprimer"
        tone="danger"
        loading={remove.isPending}
        error={remove.error?.message}
        onConfirm={async () => {
          await remove.mutateAsync(toDelete!);
          toast('Période supprimée.');
          setToDelete(null);
        }}
      />
    </Card>
  );
}
