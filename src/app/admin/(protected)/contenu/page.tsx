import { AdminSectionPlaceholder } from '@/components/admin/admin-section-placeholder';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export default async function AdminContenuPage() {
  await requireAdmin();

  return (
    <AdminSectionPlaceholder
      title="Bannières & Pages"
      description="Édition des bannières planifiées et des 5 pages informatives fixes."
      storyReference="Story 4.6"
    />
  );
}
