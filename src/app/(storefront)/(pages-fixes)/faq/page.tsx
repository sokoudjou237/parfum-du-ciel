import type { Metadata } from 'next';
import { ContenuMarkdown } from '@/components/storefront/contenu-markdown';
import { PageEditorialeShell } from '@/components/storefront/page-editoriale-shell';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function generateMetadata(): Promise<Metadata> {
  const page = await getContainer().editorial.getEditorialPage('faq');
  return {
    title: `${page.title} — PARFUM DU CIEL`,
    description: page.seoDescription ?? undefined,
  };
}

export default async function FaqPage() {
  const page = await getContainer().editorial.getEditorialPage('faq');

  return (
    <PageEditorialeShell title={page.title} subtitle={page.subtitle}>
      <ContenuMarkdown markdown={page.bodyMarkdown} variant="faq" />
    </PageEditorialeShell>
  );
}
