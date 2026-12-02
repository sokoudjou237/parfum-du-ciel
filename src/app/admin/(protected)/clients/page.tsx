import { AdminSectionPlaceholder } from '@/components/admin/admin-section-placeholder';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export default async function AdminClientsPage() {
  await requireAdmin();

  return (
    <AdminSectionPlaceholder
      title="Clients & RGPD"
      description="Annuaire unifié des clientes, demandes de contact et traitement RGPD."
      storyReference="Story 4.6"
    />
  );
}
