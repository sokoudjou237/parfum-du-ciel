import type { Metadata } from 'next';
import { ContenuMarkdown } from '@/components/storefront/contenu-markdown';
import { FormulaireContact } from '@/components/storefront/formulaire-contact';
import { InformationsMaison } from '@/components/storefront/informations-maison';
import { PageEditorialeShell } from '@/components/storefront/page-editoriale-shell';
import { getContainer } from '@/lib/container';
import { resolveInitialContactSubject } from '@/modules/editorial';
import { submitContactAction } from './actions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function generateMetadata(): Promise<Metadata> {
  const page = await getContainer().editorial.getEditorialPage('contact');
  return {
    title: `${page.title} — PARFUM DU CIEL`,
    description: page.seoDescription ?? undefined,
  };
}

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ objet?: string | string[] }>;
}) {
  const container = getContainer();
  const [page, storeSettings, resolvedParams] = await Promise.all([
    container.editorial.getEditorialPage('contact'),
    container.settings.getStoreSettings(),
    searchParams,
  ]);
  const initialSubject = resolveInitialContactSubject(resolvedParams.objet);

  return (
    <PageEditorialeShell title={page.title} subtitle={page.subtitle}>
      <div className="space-y-8">
        <ContenuMarkdown markdown={page.bodyMarkdown} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
          <FormulaireContact
            key={initialSubject}
            initialSubject={initialSubject}
            submitAction={submitContactAction}
          />
          <InformationsMaison
            storeSettings={storeSettings}
            heading="Coordonnées de la boutique"
          />
        </div>
      </div>
    </PageEditorialeShell>
  );
}
