import type { OrderType, ProductSaleMode } from '@/db/schema';

/** Centralized French status labels for the guest tracking pages. */
export const TRACKING_STATUS_LABELS: Record<string, string> = {
  PAID: 'Confirmée',
  PREORDER_PAID: "En attente d'arrivage",
  PREPARING: 'En préparation',
  READY_FOR_PICKUP: 'Prête au retrait',
  SHIPPED: 'Expédiée',
  DELIVERED: 'Livrée',
  CANCELED: 'Annulée',
  REFUNDED: 'Remboursée',
};

export function trackingStatusLabel(status: string): string {
  return TRACKING_STATUS_LABELS[status] ?? 'En cours de traitement';
}

export interface TrackingOrderRecord {
  orderId: string;
  orderNumber: string;
  status: string;
  orderType: OrderType;
  consolidatedShipWindow: string | null;
  guestEmail: string;
  customerEmail: string;
  firstName: string;
  lastName: string;
  addressLine1: string;
  addressLine2: string | null;
  postalCode: string;
  city: string;
  countryCode: string;
  carrierMethod: string;
  shippingLabel: string;
  paymentIntentId: string;
  receiptUrl: string | null;
  totalTtcCents: number;
  paidAt: Date;
  lines: Array<{
    title: string;
    quantity: number;
    lineTotalCents: number;
    reservedPool: ProductSaleMode;
    shipWindow: string | null;
  }>;
}

export type TrackingLookupKey =
  | { orderNumber: string }
  | { trackingTokenHash: string };

export interface TrackingLineView {
  title: string;
  quantity: number;
  lineTotalCents: number;
  shipWindow: string | null;
}

/** Data visible before the secondary verification. */
export interface TrackingSummary {
  orderNumber: string;
  status: string;
  statusLabel: string;
  isPreorder: boolean;
  consolidatedShipWindow: string | null;
  lines: TrackingLineView[];
}

/** Full detail visible only after the secondary verification. */
export interface TrackingDetail extends TrackingSummary {
  totalTtcCents: number;
  paidAt: string;
  address: {
    fullName: string;
    line1: string;
    line2: string | null;
    postalCode: string;
    city: string;
    countryCode: string;
  };
  shippingLabel: string;
  pickup: { address: string | null; instructions: string } | null;
  receiptUrl: string | null;
}

export type TrackingVerifiedResult =
  | {
      kind: 'verified';
      detail: TrackingDetail;
      proofCookie: { value: string; maxAgeSeconds: number };
    }
  | { kind: 'neutral' }
  | { kind: 'rate_limited' }
  | { kind: 'error' };

export type TrackingTokenResult =
  | { kind: 'neutral' }
  | { kind: 'error' }
  | { kind: 'unverified'; summary: TrackingSummary }
  | { kind: 'verified'; detail: TrackingDetail };

/** Row of the customer account history (`/compte`), scoped by `orders.user_id`. */
export interface AccountOrderRecord {
  orderNumber: string;
  status: string;
  orderType: OrderType;
  totalTtcCents: number;
  paidAt: Date;
  receiptUrl: string | null;
}

export interface AccountOrderSummary {
  orderNumber: string;
  status: string;
  statusLabel: string;
  isPreorder: boolean;
  totalTtcCents: number;
  paidAt: string;
  receiptUrl: string | null;
}
