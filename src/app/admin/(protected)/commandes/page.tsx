import { AdminSectionPlaceholder } from '@/components/admin/admin-section-placeholder';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export default async function AdminCommandesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const activeFilter = typeof params.filtre === 'string' ? params.filtre : null;

  return (
    <AdminSectionPlaceholder
      title="Commandes & Précommandes"
      description="Suivi des expéditions, retraits Toulouse et remboursements."
      storyReference="Story 4.5"
      activeFilter={activeFilter}
    />
  );
}
