import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GalerieFicheProduit } from '@/components/storefront/galerie-fiche-produit';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const container = getContainer();
  const product = await container.catalog.getProductBySlug(slug);

  if (!product) {
    return {
      title: 'Création introuvable — PARFUM DU CIEL',
    };
  }

  return {
    title: `${product.title} — PARFUM DU CIEL`,
    description: product.subtitle ?? product.description.slice(0, 160),
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const container = getContainer();
  const [product, storeSettings] = await Promise.all([
    container.catalog.getProductBySlug(slug),
    container.settings.getStoreSettings(),
  ]);

  if (!product) {
    notFound();
  }

  return (
    <div className="bg-[#FFFFFF]">
      <div className="mx-auto max-w-[1200px] px-3 py-8 sm:px-8 sm:py-10">
        <GalerieFicheProduit
          key={product.id}
          product={product}
          storeSettings={storeSettings}
        />
      </div>
    </div>
  );
}
