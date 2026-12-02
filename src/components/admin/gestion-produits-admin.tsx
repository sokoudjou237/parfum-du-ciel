'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Boxes, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { ActionResult } from '@/lib/action-result';
import { useNotificationToast } from '@/components/storefront/notification-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatEuroCents, PRODUCT_SALE_MODE_LABELS } from '@/lib/format';
import type {
  AdminCatalogListingResult,
  AdminProductDeleteResult,
  AdminProductFilter,
  AdminProductListItem,
  AdminProductSort,
} from '@/modules/catalog';
import { EditeurProduitAdmin, type ProductSaveActions } from './editeur-produit-admin';
import { GestionCategoriesAdmin, type CategoryCrudActions } from './gestion-categories-admin';
import { ModaleAdmin } from './modale-admin';
import {
  PanneauStockPrecommandeAdmin,
  type StockPrecommandeActions,
} from './panneau-stock-precommande-admin';

export interface AdminCatalogActions
  extends ProductSaveActions,
    CategoryCrudActions,
    StockPrecommandeActions {
  deleteProduct: (productId: string) => Promise<ActionResult<AdminProductDeleteResult>>;
}

interface GestionProduitsAdminProps {
  listing: AdminCatalogListingResult;
  initialTab: 'produits' | 'categories';
  actions: AdminCatalogActions;
}

const FILTER_TABS: ReadonlyArray<{ id: AdminProductFilter; label: string }> = [
  { id: 'tous', label: 'Tous' },
  { id: 'actifs', label: 'Actifs' },
  { id: 'inactifs', label: 'Inactifs' },
  { id: 'seuil-bas', label: 'Seuil bas' },
  { id: 'reservations', label: 'Réservations' },
];

function buildAdminProductsUrl(params: {
  onglet?: 'produits' | 'categories';
  filtre?: AdminProductFilter;
  tri?: AdminProductSort;
  q?: string | null;
  page?: number;
}): string {
  const sp = new URLSearchParams();
  if (params.onglet && params.onglet !== 'produits') {
    sp.set('onglet', params.onglet);
  }
  if (params.filtre && params.filtre !== 'tous') {
    sp.set('filtre', params.filtre);
  }
  if (params.tri && params.tri !== 'ordre') {
    sp.set('tri', params.tri);
  }
  if (params.q && params.q.trim().length > 0) {
    sp.set('q', params.q.trim());
  }
  if (params.page && params.page > 1) {
    sp.set('page', String(params.page));
  }
  const qs = sp.toString();
  return qs ? `/admin/produits?${qs}` : '/admin/produits';
}

function getAriaSort(
  currentSort: AdminProductSort,
  ascKey: AdminProductSort,
  descKey: AdminProductSort,
): 'ascending' | 'descending' | 'none' {
  if (currentSort === ascKey) {
    return 'ascending';
  }
  if (currentSort === descKey) {
    return 'descending';
  }
  return 'none';
}

function nextSort(
  currentSort: AdminProductSort,
  ascKey: AdminProductSort,
  descKey: AdminProductSort,
): AdminProductSort {
  return currentSort === ascKey ? descKey : ascKey;
}

export function GestionProduitsAdmin({
  listing,
  initialTab,
  actions,
}: GestionProduitsAdminProps) {
  const router = useRouter();
  const { notify } = useNotificationToast();

  const tab = initialTab;
  const [editorMode, setEditorMode] = React.useState<'list' | 'create' | 'edit' | 'stock'>('list');
  const [editingProductId, setEditingProductId] = React.useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<AdminProductListItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const editingProduct = React.useMemo(
    () =>
      editingProductId
        ? (listing.items.find((item) => item.id === editingProductId) ?? null)
        : null,
    [editingProductId, listing.items],
  );

  function openCreate() {
    setEditingProductId(null);
    setEditorMode('create');
  }

  function openEdit(product: AdminProductListItem) {
    setEditingProductId(product.id);
    setEditorMode('edit');
  }

  function openStockPanel(product: AdminProductListItem) {
    setEditingProductId(product.id);
    setEditorMode('stock');
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const q = String(formData.get('q') ?? '').trim();
    router.push(
      buildAdminProductsUrl({
        filtre: listing.filter,
        tri: listing.sort,
        q,
        page: 1,
      }),
    );
  }

  async function handleConfirmDelete() {
    if (!pendingDelete || deleting) {
      return;
    }
    setDeleting(true);
    try {
      const result = await actions.deleteProduct(pendingDelete.id);
      if (!result.ok) {
        notify({
          variant: 'destructive',
          title: 'Suppression impossible',
          description: result.message,
        });
        return;
      }

      notify({
        title:
          result.data.mode === 'soft_deleted'
            ? 'Produit archivé (soft-delete)'
            : 'Produit supprimé définitivement',
        description:
          result.data.mode === 'soft_deleted'
            ? `« ${pendingDelete.title} » est masqué de la boutique tout en préservant l’historique des commandes.`
            : `« ${pendingDelete.title} » et ses visuels R2 ont été supprimés.`,
      });
      setPendingDelete(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  if (tab === 'produits' && editorMode === 'stock' && editingProduct) {
    return (
      <PanneauStockPrecommandeAdmin
        key={editingProduct.id}
        product={editingProduct}
        actions={actions}
        onBack={() => {
          setEditorMode('list');
          setEditingProductId(null);
        }}
        onUpdated={() => {
          router.refresh();
        }}
      />
    );
  }

  if (tab === 'produits' && (editorMode === 'create' || editorMode === 'edit')) {
    return (
      <EditeurProduitAdmin
        key={editingProduct?.id ?? 'new'}
        product={editorMode === 'edit' ? editingProduct : null}
        categories={listing.categories}
        actions={actions}
        onOpenStockPanel={(product) => openStockPanel(product)}
        onCancel={() => {
          setEditorMode('list');
          setEditingProductId(null);
        }}
        onSaved={() => {
          setEditorMode('list');
          setEditingProductId(null);
          router.refresh();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E2DD] pb-4">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Produits & Stocks</h1>
          <p className="text-sm text-[#52525B]">
            Catalogue simple, catégories et visuels Cloudflare R2 synchronisés immédiatement en
            boutique.
          </p>
        </div>

        {tab === 'produits' ? (
          <Button type="button" variant="card" onClick={openCreate} data-admin="new-product">
            <Plus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
            Nouveau produit
          </Button>
        ) : null}
      </header>

      {/* Onglets Produits / Catégories */}
      <div className="flex flex-wrap gap-2 border-b border-[#E4E2DD] pb-3" role="tablist">
        <Link
          href={buildAdminProductsUrl({ onglet: 'produits' })}
          role="tab"
          aria-selected={tab === 'produits'}
          data-admin="tab-produits"
          className={`focus-ring-light inline-flex min-h-[44px] items-center rounded-[8px] px-4 py-2 text-sm font-semibold ${
            tab === 'produits'
              ? 'bg-[#FBF0F2] text-[#6B3541]'
              : 'border border-[#E4E2DD] bg-[#FAF9F7] text-[#18181B]'
          }`}
        >
          Produits ({listing.totalItems})
        </Link>
        <Link
          href={buildAdminProductsUrl({ onglet: 'categories' })}
          role="tab"
          aria-selected={tab === 'categories'}
          data-admin="tab-categories"
          className={`focus-ring-light inline-flex min-h-[44px] items-center rounded-[8px] px-4 py-2 text-sm font-semibold ${
            tab === 'categories'
              ? 'bg-[#FBF0F2] text-[#6B3541]'
              : 'border border-[#E4E2DD] bg-[#FAF9F7] text-[#18181B]'
          }`}
        >
          Catégories ({listing.categories.length})
        </Link>
      </div>

      {tab === 'categories' ? (
        <GestionCategoriesAdmin categories={listing.categories} actions={actions} />
      ) : (
        <div className="space-y-4">
          {/* Filtres rapides + recherche */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="navigation" aria-label="Filtres produits">
              {FILTER_TABS.map((filterItem) => {
                const active = listing.filter === filterItem.id;
                return (
                  <Link
                    key={filterItem.id}
                    href={buildAdminProductsUrl({
                      filtre: filterItem.id,
                      tri: listing.sort,
                      q: listing.query,
                      page: 1,
                    })}
                    aria-current={active ? 'page' : undefined}
                    data-admin-filter={filterItem.id}
                    className={`focus-ring-light inline-flex min-h-[44px] items-center rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#7E5E16] text-[#FFFFFF]'
                        : 'border border-[#71717A] bg-[#FFFFFF] text-[#18181B] hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {filterItem.label}
                  </Link>
                );
              })}
            </div>

            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <label htmlFor="admin-products-search" className="sr-only">
                Rechercher un produit
              </label>
              <Input
                key={listing.query ?? ''}
                id="admin-products-search"
                name="q"
                type="search"
                placeholder="Titre, SKU ou slug…"
                defaultValue={listing.query ?? ''}
                className="w-full sm:w-64"
              />
              <Button type="submit" variant="outline" className="rounded-[8px]">
                <Search className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                Filtrer
              </Button>
            </form>
          </div>

          {listing.items.length === 0 ? (
            <div
              data-admin="products-empty"
              className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-6 text-sm text-[#52525B]"
            >
              Aucun produit ne correspond à ce filtre.
            </div>
          ) : (
            <>
              {/* Mobile < 640 px : cartes empilées */}
              <ul className="space-y-3 sm:hidden" data-admin="products-mobile-cards">
                {listing.items.map((item) => {
                  const primary = item.images.find((i) => i.isPrimary) ?? item.images[0] ?? null;
                  return (
                    <li
                      key={item.id}
                      data-admin-product={item.slug}
                      className="space-y-3 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4"
                    >
                      <div className="flex items-start gap-3">
                        <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-[6px] border border-[#E4E2DD] bg-[#FAF9F7]">
                          {primary?.url ? (
                            <Image
                              src={primary.url}
                              alt={primary.isDecorative ? '' : primary.altText}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-semibold text-[#18181B]">{item.title}</p>
                          <p className="text-xs text-[#52525B]">SKU {item.sku}</p>
                          <p className="tabular-nums text-sm font-semibold text-[#18181B]">
                            {formatEuroCents(item.priceCents)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={item.isActive ? 'default' : 'unavailable'}>
                          {item.isActive ? 'Actif' : 'Inactif'}
                        </Badge>
                        <Badge
                          variant={
                            item.availability.availableForSale <= item.lowStockThreshold
                              ? 'preorder'
                              : 'default'
                          }
                        >
                          <span className="tabular-nums">
                            {item.availability.availableForSale} disp.
                          </span>
                        </Badge>
                        <span className="text-xs text-[#52525B]">
                          {PRODUCT_SALE_MODE_LABELS[item.saleMode]}
                        </span>
                        {item.pendingPreorderOwedUnits > 0 ? (
                          <Badge variant="preorder">
                            <span className="tabular-nums">
                              {item.pendingPreorderOwedUnits} due(s) préco.
                            </span>
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openStockPanel(item)}
                          className="w-full rounded-[8px]"
                          data-admin={`stock-${item.slug}`}
                        >
                          <Boxes className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                          Stock &amp; Précommande
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(item)}
                          className="flex-1 rounded-[8px]"
                          data-admin={`edit-${item.slug}`}
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                          Modifier
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setPendingDelete(item)}
                          className="flex-1 rounded-[8px] text-[#B91C1C]"
                          data-admin={`delete-${item.slug}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                          Supprimer
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop / tablette >= 640 px : tableau focalisable */}
              <div
                tabIndex={0}
                className="focus-ring-light hidden overflow-x-auto rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] sm:block"
                data-admin="products-table-wrapper"
              >
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-[#E4E2DD] bg-[#FAF9F7] text-xs uppercase tracking-[0.04em] text-[#52525B]">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Visuel
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(listing.sort, 'titre-asc', 'titre-desc')}
                        className="px-4 py-3"
                      >
                        <Link
                          href={buildAdminProductsUrl({
                            filtre: listing.filter,
                            tri: nextSort(listing.sort, 'titre-asc', 'titre-desc'),
                            q: listing.query,
                          })}
                          className="focus-ring-light inline-flex min-h-[44px] items-center gap-1 font-semibold text-[#18181B]"
                        >
                          <span>Produit</span>
                          {listing.sort === 'titre-asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : listing.sort === 'titre-desc' ? (
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : null}
                        </Link>
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(listing.sort, 'prix-asc', 'prix-desc')}
                        className="px-4 py-3"
                      >
                        <Link
                          href={buildAdminProductsUrl({
                            filtre: listing.filter,
                            tri: nextSort(listing.sort, 'prix-asc', 'prix-desc'),
                            q: listing.query,
                          })}
                          className="focus-ring-light inline-flex min-h-[44px] items-center gap-1 font-semibold text-[#18181B]"
                        >
                          <span>Prix TTC</span>
                          {listing.sort === 'prix-asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : listing.sort === 'prix-desc' ? (
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : null}
                        </Link>
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(listing.sort, 'stock-asc', 'stock-desc')}
                        className="px-4 py-3"
                      >
                        <Link
                          href={buildAdminProductsUrl({
                            filtre: listing.filter,
                            tri: nextSort(listing.sort, 'stock-asc', 'stock-desc'),
                            q: listing.query,
                          })}
                          className="focus-ring-light inline-flex min-h-[44px] items-center gap-1 font-semibold text-[#18181B]"
                        >
                          <span>Disponible</span>
                          {listing.sort === 'stock-asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : listing.sort === 'stock-desc' ? (
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : null}
                        </Link>
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Statut
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E2DD]">
                    {listing.items.map((item) => {
                      const primary = item.images.find((i) => i.isPrimary) ?? item.images[0] ?? null;
                      return (
                        <tr key={item.id} data-admin-product={item.slug}>
                          <td className="px-4 py-3">
                            <div className="relative h-14 w-12 overflow-hidden rounded-[6px] border border-[#E4E2DD] bg-[#FAF9F7]">
                              {primary?.url ? (
                                <Image
                                  src={primary.url}
                                  alt={primary.isDecorative ? '' : primary.altText}
                                  fill
                                  unoptimized
                                  className="object-cover"
                                />
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#18181B]">{item.title}</p>
                            <p className="text-xs text-[#52525B]">
                              SKU {item.sku} · /produits/{item.slug}
                            </p>
                          </td>
                          <td className="tabular-nums px-4 py-3 font-semibold text-[#18181B]">
                            {formatEuroCents(item.priceCents)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant={
                                  item.availability.availableForSale <= item.lowStockThreshold
                                    ? 'preorder'
                                    : 'default'
                                }
                              >
                                <span className="tabular-nums">
                                  {item.availability.availableForSale} (
                                  {PRODUCT_SALE_MODE_LABELS[item.saleMode]})
                                </span>
                              </Badge>
                              {item.pendingPreorderOwedUnits > 0 ? (
                                <Badge variant="preorder">
                                  <span className="tabular-nums">
                                    {item.pendingPreorderOwedUnits} due(s) préco.
                                  </span>
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={item.isActive ? 'default' : 'unavailable'}>
                              {item.isActive ? 'Actif' : 'Inactif'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openStockPanel(item)}
                                className="rounded-[8px]"
                                data-admin={`stock-${item.slug}`}
                              >
                                <Boxes className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                                Stock &amp; Précommande
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openEdit(item)}
                                className="rounded-[8px]"
                                data-admin={`edit-${item.slug}`}
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                                Modifier
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setPendingDelete(item)}
                                className="rounded-[8px] text-[#B91C1C]"
                                data-admin={`delete-${item.slug}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                                Supprimer
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination serveur explicite */}
              <nav
                aria-label="Pagination produits"
                className="flex flex-wrap items-center justify-between gap-3 pt-2"
              >
                <p className="tabular-nums text-sm text-[#52525B]">
                  Page {listing.page} sur {listing.totalPages} ({listing.totalItems} produit(s))
                </p>
                <div className="flex items-center gap-2">
                  {listing.page > 1 ? (
                    <Link
                      href={buildAdminProductsUrl({
                        filtre: listing.filter,
                        tri: listing.sort,
                        q: listing.query,
                        page: listing.page - 1,
                      })}
                      className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-[#FAF9F7]"
                    >
                      Précédent
                    </Link>
                  ) : null}
                  {listing.page < listing.totalPages ? (
                    <Link
                      href={buildAdminProductsUrl({
                        filtre: listing.filter,
                        tri: listing.sort,
                        q: listing.query,
                        page: listing.page + 1,
                      })}
                      className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-[#FAF9F7]"
                    >
                      Suivant
                    </Link>
                  ) : null}
                </div>
              </nav>
            </>
          )}
        </div>
      )}

      <ModaleAdmin
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
          }
        }}
        title={
          pendingDelete?.hasOrderOrReservationRefs
            ? 'Archiver ce produit (soft-delete) ?'
            : 'Supprimer définitivement ce produit ?'
        }
        description={
          pendingDelete
            ? pendingDelete.hasOrderOrReservationRefs
              ? `« ${pendingDelete.title} » est déjà référencé par des commandes ou réservations. Il sera archivé (masqué en boutique) tout en conservant l’intégrité comptable.`
              : `« ${pendingDelete.title} » n’a jamais été commandé ni réservé. La fiche et ses visuels R2 associés seront définitivement supprimés.`
            : ''
        }
        confirmLabel={
          pendingDelete?.hasOrderOrReservationRefs ? 'Archiver le produit' : 'Supprimer le produit'
        }
        pending={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
