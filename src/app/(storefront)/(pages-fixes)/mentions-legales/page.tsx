import type { Metadata } from 'next';
import { ContenuMarkdown } from '@/components/storefront/contenu-markdown';
import { InformationsMaison } from '@/components/storefront/informations-maison';
import { PageEditorialeShell } from '@/components/storefront/page-editoriale-shell';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function generateMetadata(): Promise<Metadata> {
  const page = await getContainer().editorial.getEditorialPage('mentions-legales');
  return {
    title: `${page.title} — PARFUM DU CIEL`,
    description: page.seoDescription ?? undefined,
  };
}

export default async function MentionsLegalesPage() {
  const container = getContainer();
  const [page, storeSettings] = await Promise.all([
    container.editorial.getEditorialPage('mentions-legales'),
    container.settings.getStoreSettings(),
  ]);

  return (
    <PageEditorialeShell title={page.title} subtitle={page.subtitle}>
      <div className="space-y-8">
        <InformationsMaison
          storeSettings={storeSettings}
          heading="Identité de l'éditeur"
        />
        <ContenuMarkdown markdown={page.bodyMarkdown} />
      </div>
    </PageEditorialeShell>
  );
}
