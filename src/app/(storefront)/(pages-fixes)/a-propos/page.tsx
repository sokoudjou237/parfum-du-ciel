import type { Metadata } from 'next';
import Image from 'next/image';
import { ContenuMarkdown } from '@/components/storefront/contenu-markdown';
import { PageEditorialeShell } from '@/components/storefront/page-editoriale-shell';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function generateMetadata(): Promise<Metadata> {
  const page = await getContainer().editorial.getEditorialPage('a-propos');
  return {
    title: `${page.title} — PARFUM DU CIEL`,
    description: page.seoDescription ?? undefined,
  };
}

export default async function AProposPage() {
  const page = await getContainer().editorial.getEditorialPage('a-propos');

  return (
    <PageEditorialeShell
      title={page.title}
      subtitle={page.subtitle}
      leading={
        <Image
          src="/images/logo.jpeg"
          alt="Médaillon PARFUM DU CIEL — Ministère des Femmes"
          width={96}
          height={96}
          priority
          className="h-20 w-20 rounded-full border border-[#C5A049] object-cover sm:h-24 sm:w-24"
        />
      }
    >
      <ContenuMarkdown markdown={page.bodyMarkdown} />
    </PageEditorialeShell>
  );
}
