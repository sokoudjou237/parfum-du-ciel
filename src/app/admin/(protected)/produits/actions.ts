'use server';

import { actionError, actionOk, type ActionResult } from '@/lib/action-result';
import { requireAdminAction } from '@/lib/admin-auth';
import { invalidateCatalogCache } from '@/lib/cache-invalidation';
import { getContainer } from '@/lib/container';
import type { AdminCategorySummary, AdminProductDeleteResult } from '@/modules/catalog';
import type { AdminProductInventoryContext } from '@/modules/inventory';

export async function createAdminProductAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string; slug: string; categorySlugs: string[] }>> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  const result = await getContainer().catalog.createAdminProduct(rawInput);
  if (result.ok) {
    invalidateCatalogCache({
      productSlugs: [result.data.slug],
      categorySlugs: result.data.categorySlugs,
    });
  }
  return result;
}

export async function updateAdminProductAction(
  productId: string,
  rawInput: unknown,
): Promise<
  ActionResult<{
    id: string;
    slug: string;
    previousSlug: string;
    categorySlugs: string[];
  }>
> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  const result = await getContainer().catalog.updateAdminProduct(productId, rawInput, auth.user.id);
  if (result.ok) {
    invalidateCatalogCache({
      productSlugs: [result.data.previousSlug, result.data.slug],
      categorySlugs: result.data.categorySlugs,
    });
  }
  return result;
}

export async function deleteAdminProductAction(
  productId: string,
): Promise<ActionResult<AdminProductDeleteResult>> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  const result = await getContainer().catalog.deleteAdminProduct(productId);
  if (result.ok) {
    invalidateCatalogCache({
      productSlugs: [result.data.slug],
    });
  }
  return result;
}

export async function createAdminCategoryAction(
  rawInput: unknown,
): Promise<ActionResult<AdminCategorySummary>> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  const result = await getContainer().catalog.createAdminCategory(rawInput);
  if (result.ok) {
    invalidateCatalogCache({
      categorySlugs: [result.data.slug],
    });
  }
  return result;
}

export async function updateAdminCategoryAction(
  categoryId: string,
  rawInput: unknown,
): Promise<ActionResult<{ category: AdminCategorySummary; previousSlug: string }>> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  const result = await getContainer().catalog.updateAdminCategory(categoryId, rawInput);
  if (result.ok) {
    invalidateCatalogCache({
      categorySlugs: [result.data.previousSlug, result.data.category.slug],
    });
  }
  return result;
}

export async function deleteAdminCategoryAction(
  categoryId: string,
): Promise<ActionResult<{ slug: string }>> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  const result = await getContainer().catalog.deleteAdminCategory(categoryId);
  if (result.ok) {
    invalidateCatalogCache({
      categorySlugs: [result.data.slug],
    });
  }
  return result;
}

export async function getAdminProductInventoryAction(
  productId: string,
): Promise<ActionResult<AdminProductInventoryContext>> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  return getContainer().inventory.getAdminProductInventoryContext(productId);
}

export async function applyAdminStockOperationAction(
  rawInput: unknown,
): Promise<ActionResult<AdminProductInventoryContext>> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  const result = await getContainer().inventory.applyAdminStockOperation(auth.user.id, rawInput);
  if (!result.ok) {
    return result;
  }

  invalidateCatalogCache({
    productSlugs: [result.data.slug],
    categorySlugs: result.data.categorySlugs,
  });

  return actionOk(result.data.context);
}
