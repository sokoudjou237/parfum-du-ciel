import { AdminSectionPlaceholder } from '@/components/admin/admin-section-placeholder';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export default async function AdminAvisPage() {
  await requireAdmin();

  return (
    <AdminSectionPlaceholder
      title="Avis clients"
      description="Modération des avis clients déposés sur les fiches produits."
      storyReference="Story 5.3"
    />
  );
}
