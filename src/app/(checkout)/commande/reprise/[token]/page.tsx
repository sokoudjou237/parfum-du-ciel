import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import {
  RepriseCommande,
  type RepriseLine,
} from '@/components/checkout/reprise-commande';
import { getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';
import type { CartEvaluationResult } from '@/modules/pricing-shipping';
import type { ResumeBuyerFormState } from '@/lib/checkout-resume';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Reprendre ma commande — PARFUM DU CIEL',
  robots: { index: false, follow: false },
};

function Neutral({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[640px] px-4 py-12" data-checkout-reprise="neutral">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="mt-4 space-y-4 text-base">{children}</div>
    </main>
  );
}

function Unavailable() {
  return (
    <Neutral title="Service momentanément indisponible">
      <p>Réessayez dans quelques instants.</p>
    </Neutral>
  );
}

const linkClass = 'inline-flex min-h-11 min-w-11 items-center underline';

export default async function ReprisePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const clientIpKey = getClientIpFromHeaders(await headers());
  const container = getContainer();

  const recovery = await container.checkoutOrders.getRecoveryIntent(token, {
    clientIpKey,
  });

  if (recovery.kind === 'rate_limited') {
    return (
      <Neutral title="Un instant">
        <p>Réessayez dans quelques minutes.</p>
      </Neutral>
    );
  }

  if (recovery.kind === 'error') {
    return <Unavailable />;
  }

  if (recovery.kind === 'invalid') {
    return (
      <Neutral title="Lien invalide ou expiré">
        <p>Ce lien de reprise de commande n’est plus valide.</p>
        <p>
          <Link href="/collections/toutes" className={linkClass}>
            Découvrir les collections
          </Link>
        </p>
        <p>
          <Link href="/contact" className={linkClass}>
            Nous contacter
          </Link>
        </p>
      </Neutral>
    );
  }

  if (recovery.kind === 'confirmed') {
    return (
      <Neutral title="Votre commande est déjà confirmée">
        <p>Aucune action n’est nécessaire : votre paiement a bien été reçu.</p>
        <p>
          <Link href="/collections/toutes" className={linkClass}>
            Continuer mes achats
          </Link>
        </p>
      </Neutral>
    );
  }

  let cart: CartEvaluationResult | null = null;
  try {
    const evaluation = await container.pricingShipping.evaluateCart(
      {
        items: recovery.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
        })),
        promoCode: recovery.promoCode,
      },
      clientIpKey,
    );
    cart = evaluation.ok ? evaluation.data : null;
  } catch {
    cart = null;
  }
  if (!cart) {
    return <Unavailable />;
  }

  const requested = new Map(recovery.items.map((i) => [i.productId, i]));
  const lines: RepriseLine[] = [];
  const seen = new Set<string>();

  {
    for (const line of cart.items) {
      if (line.quantity <= 0) {
        continue;
      }
      seen.add(line.productId);
      const wanted = requested.get(line.productId)?.quantity ?? line.quantity;
      lines.push({
        productId: line.productId,
        title: line.title,
        quantity: line.quantity,
        status: line.quantity < wanted ? 'REDUCED' : 'AVAILABLE',
        lineTotalCents: line.lineTotalCents,
      });
    }
  }
  for (const item of recovery.items) {
    if (!seen.has(item.productId)) {
      lines.push({
        productId: item.productId,
        title: item.title,
        quantity: 0,
        status: 'SOLD_OUT',
        lineTotalCents: 0,
      });
    }
  }

  const c = recovery.customer;
  const buyer: ResumeBuyerFormState = {
    email: c.email,
    firstName: c.firstName,
    lastName: c.lastName,
    phone: c.phone ?? '',
    countryCode: c.countryCode,
    addressLine1: c.addressLine1,
    addressLine2: c.addressLine2 ?? '',
    postalCode: c.postalCode,
    city: c.city,
    billingSameAsShipping: c.billingSameAsShipping,
    billingFullName: c.billingFullName ?? '',
    billingAddressLine1: c.billingAddressLine1 ?? '',
    billingPostalCode: c.billingPostalCode ?? '',
    billingCity: c.billingCity ?? '',
    billingCountryCode: c.billingCountryCode ?? 'FR',
  };

  const promoApplied = cart.appliedPromo != null;
  const promoRejectedMessage =
    recovery.promoCode && !promoApplied
      ? (cart.promoRejection?.message ?? 'Votre code promotionnel n’est plus applicable.')
      : null;

  return (
    <RepriseCommande
      firstName={recovery.firstName}
      lines={lines}
      totalTtcCents={cart.totalTtcCents}
      promoCode={promoApplied ? recovery.promoCode : null}
      promoRejectedMessage={promoRejectedMessage}
      buyer={buyer}
    />
  );
}
