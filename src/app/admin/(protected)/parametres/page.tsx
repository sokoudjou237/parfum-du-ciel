import { AdminSectionPlaceholder } from '@/components/admin/admin-section-placeholder';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export default async function AdminParametresPage() {
  await requireAdmin();

  return (
    <AdminSectionPlaceholder
      title="Livraison & Paramètres"
      description="Grilles multi-zones, retrait Toulouse, TTL de réservation et régime TVA."
      storyReference="Story 4.4"
    />
  );
}
