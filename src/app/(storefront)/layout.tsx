import { StorefrontChrome } from '@/components/storefront/storefront-chrome';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function StorefrontLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <StorefrontChrome>{children}</StorefrontChrome>;
}
