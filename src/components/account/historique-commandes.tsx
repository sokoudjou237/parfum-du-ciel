import type { AccountOrderSummary } from '@/modules/checkout-orders';
import { formatEuroCents } from '@/lib/format';

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeZone: 'Europe/Paris',
});

export function HistoriqueCommandes({ orders }: { orders: AccountOrderSummary[] }) {
  if (orders.length === 0) {
    return (
      <p data-account="empty">
        Vous n’avez pas encore de commande associée à ce compte. Les commandes passées sans être
        connectée n’y apparaissent pas : vous pouvez les retrouver depuis la page de suivi.
      </p>
    );
  }

  return (
    <ul className="space-y-4" data-account="orders">
      {orders.map((order) => (
        <li
          key={order.orderNumber}
          data-order-number={order.orderNumber}
          className="rounded-[8px] border border-[#E4E2DD] bg-white p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="break-all text-base font-semibold">{order.orderNumber}</p>
            <p
              data-order-kind={order.isPreorder ? 'preorder' : 'classic'}
              className={
                order.isPreorder
                  ? 'rounded-full border border-[#7E5E16] px-3 py-1 text-sm font-medium text-[#7E5E16]'
                  : 'rounded-full border border-[#71717A] px-3 py-1 text-sm font-medium text-[#18181B]'
              }
            >
              {order.isPreorder ? 'Précommande' : 'Commande classique'}
            </p>
          </div>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base">
            <dt className="text-[#52525B]">Date</dt>
            <dd>
              <time dateTime={order.paidAt}>{dateFormatter.format(new Date(order.paidAt))}</time>
            </dd>
            <dt className="text-[#52525B]">Statut</dt>
            <dd data-order-status>{order.statusLabel}</dd>
            <dt className="text-[#52525B]">Total</dt>
            <dd>{formatEuroCents(order.totalTtcCents)}</dd>
          </dl>
          {order.receiptUrl ? (
            <a
              href={order.receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-11 items-center text-base underline underline-offset-4"
            >
              Voir le reçu de paiement
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
