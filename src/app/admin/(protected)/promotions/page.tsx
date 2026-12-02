import { AdminSectionPlaceholder } from '@/components/admin/admin-section-placeholder';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export default async function AdminPromotionsPage() {
  await requireAdmin();

  return (
    <AdminSectionPlaceholder
      title="Promotions"
      description="Campagnes promotionnelles automatiques et codes promo."
      storyReference="Story 4.4"
    />
  );
}
