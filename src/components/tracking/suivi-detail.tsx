import Link from 'next/link';
import type { TrackingDetail, TrackingSummary } from '@/modules/checkout-orders';

const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const linkClass = 'inline-flex min-h-11 min-w-11 items-center underline';

export function SuiviNeutre({ rateLimited = false }: { rateLimited?: boolean }) {
  return (
    <div role="status" aria-live="polite" data-suivi="neutral" className="space-y-3 text-base">
      {rateLimited ? (
        <p>Trop de tentatives pour le moment. Réessayez dans quelques minutes.</p>
      ) : (
        <p>
          Nous n’avons pas pu afficher cette commande avec ces informations. Vérifiez votre
          numéro de commande et votre email ou code postal, ou contactez-nous.
        </p>
      )}
      <p>
        <Link href="/contact" className={linkClass}>
          Nous contacter
        </Link>
      </p>
    </div>
  );
}

function Lines({ summary }: { summary: TrackingSummary }) {
  return (
    <ul className="divide-y divide-[#E4E2DD] rounded-[12px] border border-[#E4E2DD]">
      {summary.lines.map((line, index) => (
        <li key={`${line.title}-${index}`} className="flex justify-between gap-3 px-4 py-3">
          <span className="min-w-0 break-words">
            {line.title} × {line.quantity}
            {line.shipWindow ? (
              <span className="block text-sm text-[#52525B]">
                Expédition : {line.shipWindow}
              </span>
            ) : null}
          </span>
          <span className="shrink-0">{eur.format(line.lineTotalCents / 100)}</span>
        </li>
      ))}
    </ul>
  );
}

export function SuiviResume({ summary }: { summary: TrackingSummary }) {
  return (
    <section aria-label="Résumé de la commande" className="space-y-4" data-suivi="summary">
      <h2 className="text-xl font-semibold">Commande {summary.orderNumber}</h2>
      <p>
        Statut : <strong>{summary.statusLabel}</strong>
      </p>
      {summary.isPreorder && summary.consolidatedShipWindow ? (
        <p>Fenêtre d’expédition : {summary.consolidatedShipWindow}</p>
      ) : null}
      <Lines summary={summary} />
    </section>
  );
}

export function SuiviDetail({ detail }: { detail: TrackingDetail }) {
  const a = detail.address;
  return (
    <div className="space-y-6" data-suivi="detail">
      <SuiviResume summary={detail} />
      <p>
        Total TTC : <strong>{eur.format(detail.totalTtcCents / 100)}</strong>
      </p>
      <section aria-label="Livraison" className="space-y-2">
        <h3 className="text-lg font-semibold">Livraison</h3>
        <p>{detail.shippingLabel}</p>
        <address className="not-italic">
          {a.fullName}
          <br />
          {a.line1}
          {a.line2 ? (
            <>
              <br />
              {a.line2}
            </>
          ) : null}
          <br />
          {a.postalCode} {a.city} ({a.countryCode})
        </address>
      </section>
      {detail.pickup ? (
        <section aria-label="Retrait à Toulouse" className="space-y-2" data-suivi="pickup">
          <h3 className="text-lg font-semibold">Retrait à Toulouse</h3>
          {detail.pickup.address ? <p>{detail.pickup.address}</p> : null}
          <p>{detail.pickup.instructions}</p>
        </section>
      ) : null}
      <section aria-label="Reçu" className="space-y-2">
        <h3 className="text-lg font-semibold">Reçu de paiement</h3>
        {detail.receiptUrl ? (
          <p>
            <a
              href={detail.receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              Consulter mon reçu Stripe
            </a>
          </p>
        ) : (
          <p>Votre reçu n’est pas disponible pour le moment.</p>
        )}
      </section>
      <p className="text-sm text-[#52525B]">
        Demande RGPD (accès, effacement) :{' '}
        <Link href="/contact?objet=rgpd" className={linkClass}>
          nous écrire
        </Link>
      </p>
    </div>
  );
}
