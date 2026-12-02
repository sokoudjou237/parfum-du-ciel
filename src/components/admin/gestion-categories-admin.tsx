'use client';

import * as React from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ActionResult } from '@/lib/action-result';
import { useNotificationToast } from '@/components/storefront/notification-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AdminCategorySummary } from '@/modules/catalog';
import { ModaleAdmin } from './modale-admin';

function slugifyCategory(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export interface CategoryCrudActions {
  createCategory: (rawInput: unknown) => Promise<ActionResult<AdminCategorySummary>>;
  updateCategory: (
    categoryId: string,
    rawInput: unknown,
  ) => Promise<ActionResult<{ category: AdminCategorySummary; previousSlug: string }>>;
  deleteCategory: (categoryId: string) => Promise<ActionResult<{ slug: string }>>;
}

export function GestionCategoriesAdmin({
  categories,
  actions,
}: {
  categories: AdminCategorySummary[];
  actions: CategoryCrudActions;
}) {
  const router = useRouter();
  const { notify } = useNotificationToast();

  const [editing, setEditing] = React.useState<AdminCategorySummary | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [description, setDescription] = React.useState('');
  const [sortOrder, setSortOrder] = React.useState('0');
  const [isActive, setIsActive] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = React.useState<AdminCategorySummary | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  function openNewForm() {
    setEditing(null);
    setName('');
    setSlug('');
    setSlugTouched(false);
    setDescription('');
    setSortOrder('0');
    setIsActive(true);
    setErrorMessage(null);
    setFormOpen(true);
  }

  function openEditForm(cat: AdminCategorySummary) {
    setEditing(cat);
    setName(cat.name);
    setSlug(cat.slug);
    setSlugTouched(true);
    setDescription(cat.description ?? '');
    setSortOrder(String(cat.sortOrder));
    setIsActive(cat.isActive);
    setErrorMessage(null);
    setFormOpen(true);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) {
      return;
    }
    setSaving(true);
    setErrorMessage(null);

    const parsedOrder = Number.parseInt(sortOrder.trim() || '0', 10);
    const payload = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      description: description.trim() || null,
      sortOrder: Number.isInteger(parsedOrder) ? parsedOrder : 0,
      isActive,
    };

    try {
      const result = editing
        ? await actions.updateCategory(editing.id, payload)
        : await actions.createCategory(payload);

      if (!result.ok) {
        setErrorMessage(result.message);
        notify({
          variant: 'destructive',
          title: 'Catégorie non enregistrée',
          description: result.message,
        });
        return;
      }

      notify({
        title: editing ? 'Catégorie mise à jour' : 'Catégorie créée',
        description: `La catégorie « ${payload.name} » est enregistrée.`,
      });
      setFormOpen(false);
      router.refresh();
    } catch {
      const msg = 'Une erreur technique est survenue.';
      setErrorMessage(msg);
      notify({ variant: 'destructive', title: 'Erreur', description: msg });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) {
      return;
    }
    setDeleting(true);
    try {
      const result = await actions.deleteCategory(pendingDelete.id);
      if (!result.ok) {
        notify({
          variant: 'destructive',
          title: 'Suppression impossible',
          description: result.message,
        });
        return;
      }
      notify({
        title: 'Catégorie supprimée',
        description: `La catégorie « ${pendingDelete.name} » a été supprimée.`,
      });
      setPendingDelete(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#52525B]">
          Organisez vos collections et pilules de navigation boutique.
        </p>
        <Button
          type="button"
          variant="card"
          onClick={openNewForm}
          data-admin="new-category"
        >
          <Plus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          Nouvelle catégorie
        </Button>
      </div>

      {formOpen ? (
        <form
          onSubmit={onSubmit}
          data-admin="category-form"
          className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-5"
        >
          <h2 className="font-serif text-xl font-semibold text-[#18181B]">
            {editing ? `Modifier : ${editing.name}` : 'Créer une catégorie'}
          </h2>

          {errorMessage ? (
            <p
              role="alert"
              aria-live="assertive"
              className="rounded-[8px] border border-[#B91C1C] bg-[#FFFFFF] px-3 py-2 text-sm font-semibold text-[#B91C1C]"
            >
              {errorMessage}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="cat-name" className="block text-sm font-semibold text-[#18181B]">
                Nom *
              </label>
              <Input
                id="cat-name"
                required
                maxLength={160}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugTouched) {
                    setSlug(slugifyCategory(e.target.value));
                  }
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cat-slug" className="block text-sm font-semibold text-[#18181B]">
                Slug URL *
              </label>
              <Input
                id="cat-slug"
                required
                maxLength={120}
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cat-sort" className="block text-sm font-semibold text-[#18181B]">
                Ordre
              </label>
              <Input
                id="cat-sort"
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="cat-desc" className="block text-sm font-semibold text-[#18181B]">
              Description
            </label>
            <Input
              id="cat-desc"
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-[#18181B]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-[#7E5E16]"
            />
            <span>Catégorie active en boutique</span>
          </label>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormOpen(false)}
              className="rounded-[8px]"
            >
              Annuler
            </Button>
            <Button type="submit" variant="card" disabled={saving} data-admin="category-save">
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="overflow-hidden rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF]">
        {categories.length === 0 ? (
          <p className="p-6 text-sm text-[#52525B]">Aucune catégorie enregistrée.</p>
        ) : (
          <ul className="divide-y divide-[#E4E2DD]" data-admin="categories-list">
            {categories.map((cat) => (
              <li
                key={cat.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#18181B]">{cat.name}</span>
                    <Badge variant={cat.isActive ? 'default' : 'unavailable'}>
                      {cat.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                    <span className="tabular-nums text-xs text-[#52525B]">
                      {cat.productCount} produit(s)
                    </span>
                  </div>
                  <p className="text-xs text-[#52525B]">
                    /collections/{cat.slug} · ordre {cat.sortOrder}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEditForm(cat)}
                    className="rounded-[8px]"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                    Modifier
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPendingDelete(cat)}
                    className="rounded-[8px] text-[#B91C1C]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                    Supprimer
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ModaleAdmin
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
          }
        }}
        title="Supprimer la catégorie ?"
        description={
          pendingDelete
            ? `La catégorie « ${pendingDelete.name} » sera dissociée de ses ${pendingDelete.productCount} produit(s) puis supprimée.`
            : ''
        }
        confirmLabel="Supprimer la catégorie"
        pending={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
