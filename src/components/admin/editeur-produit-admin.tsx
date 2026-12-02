'use client';

import * as React from 'react';
import Image from 'next/image';
import { ArrowLeft, Boxes, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import type { ActionResult } from '@/lib/action-result';
import { useNotificationToast } from '@/components/storefront/notification-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PRODUCT_SALE_MODE_LABELS } from '@/lib/format';
import type { AdminCategorySummary, AdminProductListItem } from '@/modules/catalog';

interface DraftImage {
  localId: string;
  r2Key: string;
  previewUrl: string | null;
  altText: string;
  isDecorative: boolean;
  isPrimary: boolean;
  isHoverAlt: boolean;
}

export interface ProductSaveActions {
  createProduct: (
    rawInput: unknown,
  ) => Promise<ActionResult<{ id: string; slug: string; categorySlugs: string[] }>>;
  updateProduct: (
    productId: string,
    rawInput: unknown,
  ) => Promise<
    ActionResult<{
      id: string;
      slug: string;
      previousSlug: string;
      categorySlugs: string[];
    }>
  >;
}

interface EditeurProduitAdminProps {
  product: AdminProductListItem | null;
  categories: AdminCategorySummary[];
  actions: ProductSaveActions;
  onCancel: () => void;
  onSaved: (slug: string) => void;
  onOpenStockPanel?: (product: AdminProductListItem) => void;
}

const ACCEPTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function slugifyClient(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

function centsToEuroInput(cents: number | null): string {
  if (cents === null || !Number.isFinite(cents)) {
    return '';
  }
  return (cents / 100).toFixed(2).replace('.', ',');
}

function parseEuroToCents(raw: string): number | null {
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) {
    return null;
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) {
    return null;
  }
  const euros = Number.parseInt(match[1] ?? '0', 10);
  const cents = Number.parseInt((match[2] ?? '').padEnd(2, '0'), 10);
  const total = euros * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

async function uploadProductImageToR2(file: File): Promise<{ r2Key: string; previewUrl: string }> {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    throw new Error('Le format SVG est interdit. Utilisez JPEG, PNG, WebP ou AVIF.');
  }
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Format non supporté. Formats acceptés : JPEG, PNG, WebP ou AVIF.');
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error('La taille du fichier doit être comprise entre 1 octet et 10 Mo.');
  }

  const presignResponse = await fetch('/api/admin/uploads/presign', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      scope: 'products',
      contentType: file.type,
      fileSizeBytes: file.size,
      filename: file.name,
    }),
  });

  const presignPayload = (await presignResponse.json().catch(() => null)) as {
    uploadUrl?: string;
    key?: string;
    publicUrl?: string;
    requiredHeaders?: Record<string, string>;
    message?: string;
  } | null;

  if (!presignResponse.ok || !presignPayload?.uploadUrl || !presignPayload.key) {
    throw new Error(presignPayload?.message ?? 'Impossible de préparer le téléversement R2.');
  }

  const putResponse = await fetch(presignPayload.uploadUrl, {
    method: 'PUT',
    headers: presignPayload.requiredHeaders ?? {
      'Content-Type': file.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
    body: file,
  });

  if (!putResponse.ok) {
    throw new Error('Le téléversement direct vers Cloudflare R2 a échoué.');
  }

  return {
    r2Key: presignPayload.key,
    previewUrl: presignPayload.publicUrl ?? URL.createObjectURL(file),
  };
}

export function EditeurProduitAdmin({
  product,
  categories,
  actions,
  onCancel,
  onSaved,
  onOpenStockPanel,
}: EditeurProduitAdminProps) {
  const { notify } = useNotificationToast();
  const isEditing = product !== null;

  const [title, setTitle] = React.useState(product?.title ?? '');
  const [slug, setSlug] = React.useState(product?.slug ?? '');
  const [slugManuallyEdited, setSlugManuallyEdited] = React.useState(Boolean(product));
  const [sku, setSku] = React.useState(product?.sku ?? '');
  const [subtitle, setSubtitle] = React.useState(product?.subtitle ?? '');
  const [description, setDescription] = React.useState(product?.description ?? '');
  const [priceEur, setPriceEur] = React.useState(
    product ? centsToEuroInput(product.priceCents) : '',
  );
  const [compareAtEur, setCompareAtEur] = React.useState(
    product ? centsToEuroInput(product.compareAtPriceCents) : '',
  );
  const [weightGrams, setWeightGrams] = React.useState(
    product ? String(product.weightGrams) : '350',
  );
  const [shippingFormat, setShippingFormat] = React.useState<'STANDARD' | 'GRAND_FORMAT'>(
    product?.shippingFormat ?? 'STANDARD',
  );
  const [saleMode, setSaleMode] = React.useState<'CLASSIC' | 'PREORDER'>(
    product?.saleMode ?? 'CLASSIC',
  );
  const [stockQuantity, setStockQuantity] = React.useState(
    product ? String(product.stockQuantity) : '0',
  );
  const [preorderQuota, setPreorderQuota] = React.useState(
    product ? String(product.preorderQuota) : '0',
  );
  const [preorderShipWindow, setPreorderShipWindow] = React.useState(
    product?.preorderShipWindow ?? '',
  );
  const [lowStockThreshold, setLowStockThreshold] = React.useState(
    product ? String(product.lowStockThreshold) : '3',
  );
  const [sortOrder, setSortOrder] = React.useState(product ? String(product.sortOrder) : '0');
  const [isActive, setIsActive] = React.useState(product?.isActive ?? true);
  const [isFeatured, setIsFeatured] = React.useState(product?.isFeatured ?? false);
  const [selectedCategoryIds, setSelectedCategoryIds] = React.useState<string[]>(
    product?.categoryIds ?? [],
  );
  const [images, setImages] = React.useState<DraftImage[]>(() =>
    (product?.images ?? []).map((img) => ({
      localId: img.id,
      r2Key: img.r2Key,
      previewUrl: img.url,
      altText: img.altText,
      isDecorative: img.isDecorative,
      isPrimary: img.isPrimary,
      isHoverAlt: img.isHoverAlt,
    })),
  );

  const [uploading, setUploading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const addFileInputRef = React.useRef<HTMLInputElement>(null);

  function showError(message: string) {
    setErrorMessage(message);
    notify({
      variant: 'destructive',
      title: 'Enregistrement impossible',
      description: message,
    });
  }

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    if (!slugManuallyEdited) {
      setSlug(slugifyClient(nextTitle));
    }
  }

  function toggleCategory(categoryId: string) {
    setSelectedCategoryIds((prev) =>
      prev.includes(categoryId) ? prev.filter((id) => id !== categoryId) : [...prev, categoryId],
    );
  }

  async function handleAddFiles(files: FileList | null) {
    if (!files || files.length === 0) {
      return;
    }
    setUploading(true);
    setErrorMessage(null);
    try {
      const uploaded: DraftImage[] = [];
      for (const file of Array.from(files)) {
        const result = await uploadProductImageToR2(file);
        uploaded.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          r2Key: result.r2Key,
          previewUrl: result.previewUrl,
          altText: '',
          isDecorative: false,
          isPrimary: false,
          isHoverAlt: false,
        });
      }
      setImages((prev) => {
        const merged = [...prev, ...uploaded];
        if (!merged.some((item) => item.isPrimary) && merged[0]) {
          merged[0] = { ...merged[0], isPrimary: true };
        }
        return merged;
      });
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Erreur lors du téléversement.');
    } finally {
      setUploading(false);
      if (addFileInputRef.current) {
        addFileInputRef.current.value = '';
      }
    }
  }

  async function handleReplaceImage(localId: string, file: File | null) {
    if (!file) {
      return;
    }
    setUploading(true);
    setErrorMessage(null);
    try {
      const result = await uploadProductImageToR2(file);
      setImages((prev) =>
        prev.map((img) =>
          img.localId === localId
            ? { ...img, r2Key: result.r2Key, previewUrl: result.previewUrl }
            : img,
        ),
      );
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Impossible de remplacer le visuel.');
    } finally {
      setUploading(false);
    }
  }

  function removeImage(localId: string) {
    setImages((prev) => {
      const next = prev.filter((img) => img.localId !== localId);
      if (next.length > 0 && !next.some((img) => img.isPrimary)) {
        next[0] = { ...next[0]!, isPrimary: true, isHoverAlt: false };
      }
      return next;
    });
  }

  function setPrimaryImage(localId: string) {
    setImages((prev) =>
      prev.map((img) => ({
        ...img,
        isPrimary: img.localId === localId,
        isHoverAlt: img.localId === localId ? false : img.isHoverAlt,
      })),
    );
  }

  function setHoverAltImage(localId: string) {
    setImages((prev) =>
      prev.map((img) => ({
        ...img,
        isHoverAlt: img.localId === localId && !img.isPrimary ? !img.isHoverAlt : false,
      })),
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || uploading) {
      return;
    }
    setErrorMessage(null);

    const priceCents = parseEuroToCents(priceEur);
    if (priceCents === null) {
      showError('Veuillez saisir un prix TTC valide (ex. 29,00).');
      return;
    }

    const trimmedCompare = compareAtEur.trim();
    const compareAtPriceCents = trimmedCompare ? parseEuroToCents(trimmedCompare) : null;
    if (trimmedCompare && compareAtPriceCents === null) {
      showError('Veuillez saisir un prix barré valide (ex. 34,00) ou laisser vide.');
      return;
    }

    const parsedWeight = Number.parseInt(weightGrams.trim(), 10);
    if (!Number.isInteger(parsedWeight) || parsedWeight < 1) {
      showError('Le poids doit être un entier positif en grammes (minimum 1 g).');
      return;
    }

    const parsedStock = Number.parseInt(stockQuantity.trim(), 10);
    const parsedQuota = Number.parseInt(preorderQuota.trim(), 10);
    const parsedThreshold = Number.parseInt(lowStockThreshold.trim(), 10);
    const parsedSort = Number.parseInt(sortOrder.trim() || '0', 10);

    for (const img of images) {
      if (!img.isDecorative && img.altText.trim().length === 0) {
        showError('Chaque image non décorative doit comporter un texte alternatif (alt).');
        return;
      }
    }

    const basePayload = {
      title: title.trim(),
      slug: slug.trim().toLowerCase(),
      sku: sku.trim(),
      subtitle: subtitle.trim() || null,
      description: description.trim(),
      priceCents,
      compareAtPriceCents,
      weightGrams: parsedWeight,
      shippingFormat,
      lowStockThreshold: Number.isInteger(parsedThreshold) ? parsedThreshold : -1,
      sortOrder: Number.isInteger(parsedSort) ? parsedSort : 0,
      isActive,
      isFeatured,
      categoryIds: selectedCategoryIds,
      images: images.map((img, index) => ({
        r2Key: img.r2Key,
        altText: img.isDecorative ? null : img.altText.trim(),
        isDecorative: img.isDecorative,
        isPrimary: img.isPrimary,
        isHoverAlt: img.isHoverAlt,
        sortOrder: index,
      })),
    };

    const payload = isEditing
      ? basePayload
      : {
          ...basePayload,
          saleMode,
          stockQuantity: Number.isInteger(parsedStock) ? parsedStock : -1,
          preorderQuota: Number.isInteger(parsedQuota) ? parsedQuota : -1,
          preorderShipWindow: preorderShipWindow.trim() || null,
        };

    setSaving(true);
    try {
      const result = isEditing
        ? await actions.updateProduct(product.id, payload)
        : await actions.createProduct(payload);

      if (!result.ok) {
        showError(result.message);
        return;
      }

      notify({
        title: isEditing ? 'Produit mis à jour' : 'Produit créé',
        description: `La fiche « ${title.trim()} » est immédiatement à jour en boutique.`,
      });
      onSaved(result.data.slug);
    } catch {
      showError('Une erreur technique est survenue lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-6 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4 sm:p-6"
      data-admin="product-editor"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E2DD] pb-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#18181B]">
            {isEditing ? `Modifier : ${product.title}` : 'Nouveau produit'}
          </h2>
          <p className="text-sm text-[#52525B]">
            Les prix TTC sont saisis en euros et enregistrés en centimes. Les visuels utilisent
            exclusivement des clés Cloudflare R2.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={onCancel} className="rounded-[8px]">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          Retour à la liste
        </Button>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          aria-live="assertive"
          data-admin="product-editor-error"
          className="rounded-[8px] border border-[#B91C1C] bg-[#B91C1C]/5 px-4 py-3 text-sm font-semibold text-[#B91C1C]"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="prod-title" className="block text-sm font-semibold text-[#18181B]">
            Titre *
          </label>
          <Input
            id="prod-title"
            name="title"
            required
            maxLength={200}
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="prod-slug" className="block text-sm font-semibold text-[#18181B]">
            Slug URL *
          </label>
          <Input
            id="prod-slug"
            name="slug"
            required
            maxLength={160}
            value={slug}
            onChange={(e) => {
              setSlugManuallyEdited(true);
              setSlug(e.target.value);
            }}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="prod-sku" className="block text-sm font-semibold text-[#18181B]">
            Code SKU *
          </label>
          <Input
            id="prod-sku"
            name="sku"
            required
            maxLength={80}
            value={sku}
            onChange={(e) => setSku(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="prod-subtitle" className="block text-sm font-semibold text-[#18181B]">
            Sous-titre
          </label>
          <Input
            id="prod-subtitle"
            name="subtitle"
            maxLength={280}
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="prod-description" className="block text-sm font-semibold text-[#18181B]">
          Description *
        </label>
        <textarea
          id="prod-description"
          name="description"
          required
          rows={4}
          maxLength={8000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="focus-ring-light flex w-full rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B]"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <label htmlFor="prod-price" className="block text-sm font-semibold text-[#18181B]">
            Prix TTC (€) *
          </label>
          <Input
            id="prod-price"
            name="priceEur"
            required
            inputMode="decimal"
            placeholder="29,00"
            value={priceEur}
            onChange={(e) => setPriceEur(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="prod-compare" className="block text-sm font-semibold text-[#18181B]">
            Prix barré (€)
          </label>
          <Input
            id="prod-compare"
            name="compareAtEur"
            inputMode="decimal"
            placeholder="34,00"
            value={compareAtEur}
            onChange={(e) => setCompareAtEur(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="prod-weight" className="block text-sm font-semibold text-[#18181B]">
            Poids (grammes) *
          </label>
          <Input
            id="prod-weight"
            name="weightGrams"
            type="number"
            min={1}
            required
            value={weightGrams}
            onChange={(e) => setWeightGrams(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="prod-format" className="block text-sm font-semibold text-[#18181B]">
            Format d’expédition *
          </label>
          <select
            id="prod-format"
            name="shippingFormat"
            value={shippingFormat}
            onChange={(e) =>
              setShippingFormat(e.target.value === 'GRAND_FORMAT' ? 'GRAND_FORMAT' : 'STANDARD')
            }
            className="focus-ring-light flex min-h-[44px] w-full rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B]"
          >
            <option value="STANDARD">Format standard</option>
            <option value="GRAND_FORMAT">Grand format</option>
          </select>
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-4">
          <div
            data-admin="product-editor-stock-readonly"
            className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg font-semibold text-[#18181B]">
                  Stock &amp; Précommande (lecture seule)
                </h3>
                <p className="text-xs text-[#52525B]">
                  Les arrivages, quotas de précommande et bascules de mode sont pilotés dans le
                  panneau dédié avec journal d’audit et protection des réservations.
                </p>
              </div>
              {onOpenStockPanel ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenStockPanel(product)}
                  className="max-w-full whitespace-normal rounded-[8px] text-center"
                  data-admin="open-stock-panel-from-editor"
                >
                  <Boxes className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                  Gérer Stock &amp; Précommande
                </Button>
              ) : null}
            </div>

            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-3">
                <dt className="text-xs text-[#52525B]">Mode actuel</dt>
                <dd className="mt-0.5 font-semibold text-[#18181B]">
                  {PRODUCT_SALE_MODE_LABELS[product.saleMode]}
                </dd>
              </div>
              <div className="rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-3">
                <dt className="text-xs text-[#52525B]">Disponible vente</dt>
                <dd className="mt-0.5 tabular-nums font-semibold text-[#18181B]">
                  {product.availability.availableForSale} ({product.availability.label})
                </dd>
              </div>
              <div className="rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-3">
                <dt className="text-xs text-[#52525B]">Stock physique / Quota</dt>
                <dd className="mt-0.5 tabular-nums font-semibold text-[#18181B]">
                  {product.stockQuantity} phys. · {product.preorderQuota} quota (
                  {product.preorderSoldCount} vend.)
                </dd>
              </div>
              <div className="rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-3">
                <dt className="text-xs text-[#52525B]">Dues PREORDER_PAID</dt>
                <dd className="mt-0.5 tabular-nums font-semibold text-[#18181B]">
                  {product.pendingPreorderOwedUnits}
                </dd>
              </div>
            </dl>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="prod-threshold" className="block text-sm font-semibold text-[#18181B]">
                Seuil alerte bas
              </label>
              <Input
                id="prod-threshold"
                name="lowStockThreshold"
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="prod-sort" className="block text-sm font-semibold text-[#18181B]">
                Ordre d’affichage
              </label>
              <Input
                id="prod-sort"
                name="sortOrder"
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label htmlFor="prod-mode" className="block text-sm font-semibold text-[#18181B]">
                Mode de vente
              </label>
              <select
                id="prod-mode"
                name="saleMode"
                value={saleMode}
                onChange={(e) =>
                  setSaleMode(e.target.value === 'PREORDER' ? 'PREORDER' : 'CLASSIC')
                }
                className="focus-ring-light flex min-h-[44px] w-full rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B]"
              >
                <option value="CLASSIC">Classique</option>
                <option value="PREORDER">Précommande</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="prod-stock" className="block text-sm font-semibold text-[#18181B]">
                Stock physique
              </label>
              <Input
                id="prod-stock"
                name="stockQuantity"
                type="number"
                min={0}
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="prod-quota" className="block text-sm font-semibold text-[#18181B]">
                Quota précommande
              </label>
              <Input
                id="prod-quota"
                name="preorderQuota"
                type="number"
                min={0}
                value={preorderQuota}
                onChange={(e) => setPreorderQuota(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="prod-threshold" className="block text-sm font-semibold text-[#18181B]">
                Seuil alerte bas
              </label>
              <Input
                id="prod-threshold"
                name="lowStockThreshold"
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="prod-sort" className="block text-sm font-semibold text-[#18181B]">
                Ordre d’affichage
              </label>
              <Input
                id="prod-sort"
                name="sortOrder"
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
          </div>

          {saleMode === 'PREORDER' ? (
            <div className="space-y-1">
              <label
                htmlFor="prod-ship-window"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Fenêtre d’expédition précommande
              </label>
              <Input
                id="prod-ship-window"
                name="preorderShipWindow"
                placeholder="Expédition estimée : mi-novembre 2026"
                value={preorderShipWindow}
                onChange={(e) => setPreorderShipWindow(e.target.value)}
              />
            </div>
          ) : null}
        </>
      )}

      <fieldset className="space-y-2 rounded-[8px] border border-[#E4E2DD] bg-[#FAF9F7] p-4">
        <legend className="px-1 text-sm font-semibold text-[#18181B]">Catégories</legend>
        {categories.length === 0 ? (
          <p className="text-sm text-[#52525B]">Aucune catégorie créée pour l’instant.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => {
              const checked = selectedCategoryIds.includes(cat.id);
              return (
                <label
                  key={cat.id}
                  className="focus-within:ring-2 focus-within:ring-[#18181B] inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(cat.id)}
                    className="h-4 w-4 accent-[#7E5E16]"
                  />
                  <span>{cat.name}</span>
                  {!cat.isActive ? (
                    <span className="text-xs text-[#52525B]">(inactive)</span>
                  ) : null}
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-4">
        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-[#18181B]">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 accent-[#7E5E16]"
          />
          <span>Produit actif en boutique</span>
        </label>

        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-[#18181B]">
          <input
            type="checkbox"
            checked={isFeatured}
            onChange={(e) => setIsFeatured(e.target.checked)}
            className="h-4 w-4 accent-[#7E5E16]"
          />
          <span>Mettre en avant sur la boutique</span>
        </label>
      </div>

      {/* Section visuels R2 */}
      <section className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-semibold text-[#18181B]">
              Visuels produit (R2)
            </h3>
            <p className="text-xs text-[#52525B]">
              JPEG, PNG, WebP ou AVIF (max 10 Mo, SVG interdit). Le texte alternatif (alt) est
              obligatoire sauf image décorative.
            </p>
          </div>
          <div>
            <input
              ref={addFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              multiple
              disabled={uploading}
              onChange={(e) => void handleAddFiles(e.target.files)}
              className="sr-only"
              id="admin-product-image-upload"
              data-admin="product-image-input"
            />
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={() => addFileInputRef.current?.click()}
              className="rounded-[8px]"
              data-admin="add-product-image"
            >
              <ImagePlus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
              {uploading ? 'Téléversement…' : 'Téléverser une image'}
            </Button>
          </div>
        </div>

        {images.length === 0 ? (
          <p className="text-sm text-[#52525B]">Aucun visuel associé pour le moment.</p>
        ) : (
          <ul className="space-y-3" data-admin="product-images-list">
            {images.map((img, idx) => (
              <li
                key={img.localId}
                className="flex flex-col gap-3 rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-4 sm:flex-row sm:items-start"
              >
                <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-[6px] border border-[#E4E2DD] bg-[#FAF9F7]">
                  {img.previewUrl ? (
                    <Image
                      src={img.previewUrl}
                      alt={img.isDecorative ? '' : img.altText || 'Aperçu visuel'}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-[#52525B]">
                      R2
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <p className="truncate text-xs text-[#52525B]" title={img.r2Key}>
                    Clé : <code>{img.r2Key}</code>
                  </p>

                  <div className="space-y-1">
                    <label
                      htmlFor={`img-alt-${img.localId}`}
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Texte alternatif (alt) {img.isDecorative ? '(désactivé)' : '*'}
                    </label>
                    <Input
                      id={`img-alt-${img.localId}`}
                      value={img.altText}
                      disabled={img.isDecorative}
                      maxLength={240}
                      placeholder="Ex. Couverture dorée de l’Agenda 2027"
                      onChange={(e) => {
                        const value = e.target.value;
                        setImages((prev) =>
                          prev.map((item) =>
                            item.localId === img.localId ? { ...item, altText: value } : item,
                          ),
                        );
                      }}
                      data-admin={`image-alt-${idx}`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-xs font-medium text-[#18181B]">
                      <input
                        type="checkbox"
                        checked={img.isDecorative}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setImages((prev) =>
                            prev.map((item) =>
                              item.localId === img.localId
                                ? {
                                    ...item,
                                    isDecorative: checked,
                                    altText: checked ? '' : item.altText,
                                  }
                                : item,
                            ),
                          );
                        }}
                      />
                      <span>Image décorative (alt=&quot;&quot;)</span>
                    </label>

                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-xs font-medium text-[#18181B]">
                      <input
                        type="radio"
                        name="primary-image"
                        checked={img.isPrimary}
                        onChange={() => setPrimaryImage(img.localId)}
                      />
                      <span>Image principale</span>
                    </label>

                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-xs font-medium text-[#18181B]">
                      <input
                        type="checkbox"
                        checked={img.isHoverAlt}
                        disabled={img.isPrimary}
                        onChange={() => setHoverAltImage(img.localId)}
                      />
                      <span>Image au survol</span>
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 sm:flex-col">
                  <label className="focus-within:ring-2 focus-within:ring-[#18181B] inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#FAF9F7]">
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                    <span>Remplacer</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      disabled={uploading}
                      className="sr-only"
                      onChange={(e) =>
                        void handleReplaceImage(img.localId, e.target.files?.[0] ?? null)
                      }
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => removeImage(img.localId)}
                    className="rounded-[8px] text-[#B91C1C]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                    Retirer
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E4E2DD] pt-4">
        <Button type="button" variant="outline" onClick={onCancel} className="rounded-[8px]">
          Annuler
        </Button>
        <Button
          type="submit"
          variant="card"
          disabled={saving || uploading}
          data-admin="product-save"
        >
          {saving ? 'Enregistrement…' : isEditing ? 'Enregistrer les modifications' : 'Créer le produit'}
        </Button>
      </div>
    </form>
  );
}
