import Link from 'next/link';
import { CarteKpiAdmin } from '@/components/admin/carte-kpi-admin';
import { requireAdmin } from '@/lib/admin-auth';
import { getContainer } from '@/lib/container';
import { formatEuroCents, PRODUCT_SALE_MODE_LABELS } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  await requireAdmin();
  const kpis = await getContainer().checkoutOrders.getAdminDashboardKpis();

  return (
    <div className="space-y-8">
      <header className="space-y-1 border-b border-[#E4E2DD] pb-4">
        <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Tableau de bord</h1>
        <p className="text-sm text-[#52525B]">
          Indicateurs temps réel de la boutique PARFUM DU CIEL.
        </p>
      </header>

      <section aria-labelledby="admin-kpis-heading" className="space-y-4">
        <h2 id="admin-kpis-heading" className="sr-only">
          Indicateurs clés
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <CarteKpiAdmin
            id="orders-today"
            label="Commandes du jour"
            value={kpis.ordersTodayCount}
            detail={`CA TTC : ${formatEuroCents(kpis.ordersTodayRevenueCents)}`}
            href="/admin/commandes?filtre=jour"
          />
          <CarteKpiAdmin
            id="pending-preorders"
            label="Précommandes en attente"
            value={kpis.pendingPreordersCount}
            detail="Commandes en attente d’expédition"
            href="/admin/commandes?filtre=precommandes"
          />
          <CarteKpiAdmin
            id="active-reservations"
            label="Réservations actives"
            value={kpis.activeReservedUnits}
            detail={`${kpis.activeReservationsCount} panier(s) en paiement`}
            href="/admin/produits?filtre=reservations"
          />
          <CarteKpiAdmin
            id="low-stock"
            label="Alertes seuil bas"
            value={kpis.lowStockCount}
            detail={
              kpis.lowStockCount > 0
                ? 'Produit(s) sous le seuil d’alerte'
                : 'Aucune alerte active'
            }
            href="/admin/produits?filtre=seuil-bas"
            tone={kpis.lowStockCount > 0 ? 'alert' : 'default'}
          />
          <CarteKpiAdmin
            id="pending-reviews"
            label="Avis en attente"
            value={kpis.pendingReviewsCount}
            detail="Modération (Épic 5)"
            href="/admin/avis"
          />
        </div>
      </section>

      <section
        aria-labelledby="admin-low-stock-heading"
        className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="admin-low-stock-heading" className="font-serif text-xl font-semibold text-[#18181B]">
              Alertes de stock bas
            </h2>
            <p className="text-sm text-[#52525B]">
              Produits actifs dont le disponible à la vente est inférieur ou égal au seuil.
            </p>
          </div>
          <Link
            href="/admin/produits?filtre=seuil-bas"
            className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[8px] border border-[#71717A] px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-[#FAF9F7]"
          >
            Voir les produits
          </Link>
        </div>

        {kpis.lowStockProducts.length === 0 ? (
          <p className="text-sm text-[#52525B]" data-admin="low-stock-empty">
            Tous les produits actifs disposent d’un stock supérieur à leur seuil d’alerte.
          </p>
        ) : (
          <ul className="divide-y divide-[#E4E2DD]" data-admin="low-stock-list">
            {kpis.lowStockProducts.map((item) => (
              <li
                key={item.productId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#18181B]">{item.title}</p>
                  <p className="text-xs text-[#52525B]">
                    SKU {item.sku} · Mode {PRODUCT_SALE_MODE_LABELS[item.saleMode]}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular-nums rounded-full border border-[#C5A049] bg-[#FAF3E1] px-3 py-1 text-xs font-semibold text-[#6E4F0E]">
                    {item.availableForSale} disponible(s) / seuil {item.lowStockThreshold}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
