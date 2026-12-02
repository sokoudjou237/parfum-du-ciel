import { GestionProduitsAdmin } from '@/components/admin/gestion-produits-admin';
import { requireAdmin } from '@/lib/admin-auth';
import { getContainer } from '@/lib/container';
import {
  applyAdminStockOperationAction,
  createAdminCategoryAction,
  createAdminProductAction,
  deleteAdminCategoryAction,
  deleteAdminProductAction,
  getAdminProductInventoryAction,
  updateAdminCategoryAction,
  updateAdminProductAction,
} from './actions';

export const dynamic = 'force-dynamic';

export default async function AdminProduitsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const onglet = params.onglet === 'categories' ? 'categories' : 'produits';

  const listing = await getContainer().catalog.listAdminCatalog({
    filtre: params.filtre,
    tri: params.tri,
    q: params.q,
    page: params.page,
  });

  return (
    <GestionProduitsAdmin
      listing={listing}
      initialTab={onglet}
      actions={{
        createProduct: createAdminProductAction,
        updateProduct: updateAdminProductAction,
        deleteProduct: deleteAdminProductAction,
        createCategory: createAdminCategoryAction,
        updateCategory: updateAdminCategoryAction,
        deleteCategory: deleteAdminCategoryAction,
        getProductInventory: getAdminProductInventoryAction,
        applyStockOperation: applyAdminStockOperationAction,
      }}
    />
  );
}
