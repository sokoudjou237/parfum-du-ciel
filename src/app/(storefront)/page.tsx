import type { Metadata } from 'next';
import { AccueilMinistere } from '@/components/storefront/accueil-ministere';
import { MINISTRY_HOME_DESCRIPTION, MINISTRY_HOME_TITLE } from '@/lib/ministry-content';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: { absolute: MINISTRY_HOME_TITLE },
  description: MINISTRY_HOME_DESCRIPTION,
};

export default function StorefrontHomePage() {
  return <AccueilMinistere />;
}
