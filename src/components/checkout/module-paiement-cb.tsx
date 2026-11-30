'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Elements,
  ExpressCheckoutElement,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js';
import type {
  Stripe,
  StripeElements,
  StripeExpressCheckoutElementClickEvent,
  StripeExpressCheckoutElementConfirmEvent,
  StripeExpressCheckoutElementReadyEvent,
} from '@stripe/stripe-js';
import { Clock, Lock, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { clearStoredCart, type StoredCartItem } from '@/lib/cart-storage';
import { formatEuroCents } from '@/lib/format';
import type {
  CheckoutPaymentStatusResult,
  InitiatePaymentResult,
} from '@/modules/checkout-orders';
import type {
  CartEvaluationResult,
  CheckoutShippingQuote,
} from '@/modules/pricing-shipping';
import type { StoreSettings } from '@/modules/settings';

export interface ActiveCheckoutReservation {
  checkoutIntentId: string;
  paymentIntentId: string;
  clientSecret: string;
  expiresAt: string;
  amountCents: number;
}

export interface CheckoutCustomerFormValues {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  countryCode: string;
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  billingSameAsShipping: boolean;
  billingFullName: string;
  billingAddressLine1: string;
  billingPostalCode: string;
  billingCity: string;
  billingCountryCode: string;
}

export interface ModulePaiementCbProps {
  cart: CartEvaluationResult;
  quote: CheckoutShippingQuote;
  storeSettings: StoreSettings;
  customer: CheckoutCustomerFormValues;
  cartItems: StoredCartItem[];
  promoCode: string | null;
  relayPointName: string;
  stripePromise: Promise<Stripe | null> | null;
  hasExternalElementsProvider?: boolean;
  reservation: ActiveCheckoutReservation | null;
  onInitiationStart?: () => void;
  onReservationCreated: (reservation: ActiveCheckoutReservation) => void;
  onReservationCleared: () => void;
  onPriceChanged: (serverTotalTtcCents?: number) => Promise<void>;
  onPaymentConfirmed?: () => void;
  pollIntervalMs?: number;
  maxPollDurationMs?: number;
  initialReturnStatus?: string | null;
}

export function getTerminalPaymentFailureMessage(status: string): string {
  if (status === 'EXPIRED_REFUNDED' || status === 'OVERSOLD_REFUNDED') {
    return 'Votre paiement a été remboursé automatiquement car le délai de réservation a expiré ou les articles n’étaient plus disponibles.';
  }
  return 'Le paiement n’a pas abouti ou la réservation a expiré. Vos articles n’ont pas été facturés ; vous pouvez réessayer.';
}

type PaymentFlowPhase =
  | 'idle'
  | 'polling'
  | 'polling_timeout'
  | 'confirmed';

const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_MAX_POLL_DURATION_MS = 25_000;
const TWO_MINUTES_MS = 2 * 60 * 1_000;

/**
 * Formats an ISO timestamp or Date as `HH:MM` in `Europe/Paris`.
 */
export function formatParisTimeHhMm(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }
  const formatter = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

function buildBillingDetails(
  customer: CheckoutCustomerFormValues,
): {
  name: string;
  email: string;
  phone?: string;
  address: {
    line1: string;
    line2?: string;
    postal_code: string;
    city: string;
    country: string;
  };
} {
  if (!customer.billingSameAsShipping && customer.billingFullName.trim()) {
    return {
      name: customer.billingFullName.trim(),
      email: customer.email.trim(),
      ...(customer.phone.trim() ? { phone: customer.phone.trim() } : {}),
      address: {
        line1: customer.billingAddressLine1.trim() || customer.addressLine1.trim(),
        postal_code: customer.billingPostalCode.trim() || customer.postalCode.trim(),
        city: customer.billingCity.trim() || customer.city.trim(),
        country: customer.billingCountryCode || customer.countryCode,
      },
    };
  }
  return {
    name: `${customer.firstName.trim()} ${customer.lastName.trim()}`.trim(),
    email: customer.email.trim(),
    ...(customer.phone.trim() ? { phone: customer.phone.trim() } : {}),
    address: {
      line1: customer.addressLine1.trim(),
      ...(customer.addressLine2.trim() ? { line2: customer.addressLine2.trim() } : {}),
      postal_code: customer.postalCode.trim(),
      city: customer.city.trim(),
      country: customer.countryCode,
    },
  };
}

/**
 * Synchronizes Stripe Deferred Elements `amount` whenever the Step 2/3 total changes.
 */
export function StripeElementsAmountSync({
  amountCents,
  initialAmountCents,
}: {
  amountCents: number;
  initialAmountCents?: number;
}) {
  const elements = useElements();
  const normalizedAmount = amountCents > 0 ? amountCents : 50;
  const normalizedInitial =
    initialAmountCents !== undefined
      ? initialAmountCents > 0
        ? initialAmountCents
        : 50
      : null;
  const lastAmountRef = React.useRef<number | null>(normalizedInitial);

  React.useEffect(() => {
    if (!elements) {
      return;
    }
    if (lastAmountRef.current === null) {
      lastAmountRef.current = normalizedAmount;
      return;
    }
    if (lastAmountRef.current !== normalizedAmount) {
      lastAmountRef.current = normalizedAmount;
      elements.update({ amount: normalizedAmount });
    }
  }, [elements, normalizedAmount]);

  return null;
}

interface InnerModuleProps extends Omit<ModulePaiementCbProps, 'stripePromise' | 'hasExternalElementsProvider'> {
  stripe: Stripe | null;
  elements: StripeElements | null;
  hasStripeElements: boolean;
}

function ensureIframeTitles(containerEl: HTMLElement | null): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (containerEl) {
    const containerIframes = containerEl.querySelectorAll('iframe');
    containerIframes.forEach((iframe) => {
      if (!iframe.getAttribute('title')?.trim()) {
        iframe.setAttribute(
          'title',
          'Formulaire sécurisé de paiement par carte bancaire',
        );
      }
    });
  }

  const stripeIframes = document.querySelectorAll(
    'iframe[name^="__privateStripeFrame"], iframe[src*="stripe.com"], iframe[src*="3ds"]',
  );
  stripeIframes.forEach((iframe) => {
    if (!iframe.getAttribute('title')?.trim()) {
      const src = iframe.getAttribute('src') ?? '';
      iframe.setAttribute(
        'title',
        src.includes('3ds') || src.includes('challenge')
          ? 'Authentification sécurisée 3D Secure'
          : 'Formulaire sécurisé de paiement par carte bancaire',
      );
    }
  });
}

function ModulePaiementCbInner({
  cart,
  quote,
  storeSettings,
  customer,
  cartItems,
  promoCode,
  relayPointName,
  reservation,
  onInitiationStart,
  onReservationCreated,
  onReservationCleared,
  onPriceChanged,
  onPaymentConfirmed,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  maxPollDurationMs = DEFAULT_MAX_POLL_DURATION_MS,
  initialReturnStatus = null,
  stripe,
  elements,
  hasStripeElements,
}: InnerModuleProps) {
  const [cgvAccepted, setCgvAccepted] = React.useState(false);
  // null = Stripe n'a pas encore indiqué si Apple Pay / Google Pay sont proposables sur cet appareil.
  const [walletsAvailable, setWalletsAvailable] = React.useState<boolean | null>(null);
  const [cgvError, setCgvError] = React.useState<string | null>(null);
  const [paymentError, setPaymentError] = React.useState<string | null>(null);
  const [paymentErrorSeq, setPaymentErrorSeq] = React.useState(0);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [phase, setPhase] = React.useState<PaymentFlowPhase>('idle');
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const [isRefreshingStatus, setIsRefreshingStatus] = React.useState(false);

  const cgvCheckboxRef = React.useRef<HTMLInputElement | null>(null);
  const paymentErrorRef = React.useRef<HTMLDivElement | null>(null);
  const paymentSectionRef = React.useRef<HTMLDivElement | null>(null);
  const pollingRunIdRef = React.useRef(0);
  const pollTimerRef = React.useRef<number | null>(null);
  const isMountedRef = React.useRef(true);
  const handledInitialReturnRef = React.useRef(false);

  const clearPollTimer = React.useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      pollingRunIdRef.current += 1;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  const focusPaymentError = React.useCallback((message: string) => {
    setPaymentError(message);
    setPaymentErrorSeq((prev) => prev + 1);
  }, []);

  React.useEffect(() => {
    if (paymentError && paymentErrorSeq > 0) {
      paymentErrorRef.current?.focus();
    }
  }, [paymentError, paymentErrorSeq]);

  // Ensure all Stripe / 3DS2 iframes carry an accessible `title` attribute
  React.useEffect(() => {
    if (!hasStripeElements || typeof MutationObserver === 'undefined') {
      return;
    }
    ensureIframeTitles(paymentSectionRef.current);
    const observer = new MutationObserver(() => {
      ensureIframeTitles(paymentSectionRef.current);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['title', 'src', 'name'],
    });
    return () => {
      observer.disconnect();
    };
  }, [hasStripeElements, cgvAccepted]);

  // Tick once per second while an active reservation exists
  React.useEffect(() => {
    if (!reservation) {
      return;
    }
    const initTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, [reservation]);

  const formattedTime = reservation
    ? formatParisTimeHhMm(reservation.expiresAt)
    : null;
  const expiresAtMs = reservation ? new Date(reservation.expiresAt).getTime() : 0;
  const remainingMs = reservation ? expiresAtMs - nowMs : 0;
  const isExpired = Boolean(reservation && remainingMs <= 0);
  const ttlAnnouncement = !reservation || !formattedTime
    ? null
    : isExpired
      ? `Votre réservation jusqu’à ${formattedTime} a expiré. Relancez le paiement pour vérifier la disponibilité.`
      : remainingMs <= TWO_MINUTES_MS
        ? `Vos articles sont réservés jusqu’à ${formattedTime}. Attention : il reste moins de 2 minutes.`
        : `Vos articles sont réservés jusqu’à ${formattedTime}.`;

  const fetchPaymentStatusOnce = React.useCallback(async (): Promise<
    | { ok: true; data: CheckoutPaymentStatusResult }
    | { ok: false; status: number; message: string }
  > => {
    try {
      const response = await fetch('/api/checkout/status', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const payload = (await response.json().catch(() => null)) as
        | { ok: true; data: CheckoutPaymentStatusResult }
        | { ok: false; message?: string }
        | null;

      if (!response.ok || !payload || !payload.ok) {
        return {
          ok: false,
          status: response.status,
          message:
            (payload && !payload.ok && payload.message) ||
            'Impossible de vérifier le statut du paiement.',
        };
      }

      return { ok: true, data: payload.data };
    } catch {
      return {
        ok: false,
        status: 0,
        message: 'Erreur réseau lors de la vérification du paiement.',
      };
    }
  }, []);

  const startStatusPolling = React.useCallback(async () => {
    clearPollTimer();
    const runId = ++pollingRunIdRef.current;
    setPhase('polling');
    const startedAt = Date.now();

    const stepPoll = async () => {
      if (pollingRunIdRef.current !== runId || !isMountedRef.current) {
        return;
      }

      const result = await fetchPaymentStatusOnce();
      if (pollingRunIdRef.current !== runId || !isMountedRef.current) {
        return;
      }

      if (!result.ok) {
        if (result.status === 401 || result.status === 404) {
          setPhase('idle');
          onReservationCleared();
          focusPaymentError(
            result.message || 'Votre session de paiement a expiré ou est invalide.',
          );
          return;
        }
      } else {
        if (result.data.isConfirmed) {
          setPhase('confirmed');
          clearStoredCart();
          onPaymentConfirmed?.();
          return;
        }
        if (result.data.isTerminalFailure) {
          setPhase('idle');
          onReservationCleared();
          focusPaymentError(getTerminalPaymentFailureMessage(result.data.status));
          return;
        }
      }

      if (Date.now() - startedAt + pollIntervalMs > maxPollDurationMs) {
        setPhase('polling_timeout');
        return;
      }

      clearPollTimer();
      pollTimerRef.current = window.setTimeout(() => {
        void stepPoll();
      }, pollIntervalMs);
    };

    await stepPoll();
  }, [
    clearPollTimer,
    fetchPaymentStatusOnce,
    focusPaymentError,
    maxPollDurationMs,
    onPaymentConfirmed,
    onReservationCleared,
    pollIntervalMs,
  ]);

  // Handle redirect return from 3DS2 if mounted with return status
  React.useEffect(() => {
    if (!initialReturnStatus || handledInitialReturnRef.current) {
      return;
    }
    handledInitialReturnRef.current = true;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) {
        return;
      }
      if (initialReturnStatus === 'failed') {
        focusPaymentError(
          'L’authentification bancaire (3D Secure) ou le paiement a été refusé. Veuillez vérifier vos informations ou essayer une autre carte.',
        );
        return;
      }
      void startStatusPolling();
    });
    return () => {
      cancelled = true;
    };
  }, [focusPaymentError, initialReturnStatus, startStatusPolling]);

  const handleManualRefreshStatus = async () => {
    if (isRefreshingStatus) {
      return;
    }
    setIsRefreshingStatus(true);
    setPaymentError(null);
    try {
      const result = await fetchPaymentStatusOnce();
      if (!result.ok) {
        if (result.status === 401 || result.status === 404) {
          setPhase('idle');
          onReservationCleared();
        }
        focusPaymentError(result.message);
        return;
      }
      if (result.data.isConfirmed) {
        setPhase('confirmed');
        clearStoredCart();
        onPaymentConfirmed?.();
        return;
      }
      if (result.data.isTerminalFailure) {
        setPhase('idle');
        onReservationCleared();
        focusPaymentError(getTerminalPaymentFailureMessage(result.data.status));
        return;
      }
      setPhase('polling_timeout');
    } finally {
      setIsRefreshingStatus(false);
    }
  };

  const requireCgvAcceptance = React.useCallback((): boolean => {
    if (cgvAccepted) {
      setCgvError(null);
      return true;
    }
    setCgvError('Veuillez accepter les CGV pour continuer');
    cgvCheckboxRef.current?.focus();
    return false;
  }, [cgvAccepted]);

  const initiateAndConfirmPayment = React.useCallback(
    async (mode: 'card_form' | 'express_wallet'): Promise<boolean> => {
      if (isSubmitting || phase === 'polling' || phase === 'confirmed') {
        return false;
      }
      if (!requireCgvAcceptance()) {
        return false;
      }
      if (hasStripeElements && (!stripe || !elements)) {
        focusPaymentError(
          'Le formulaire bancaire est en cours de chargement. Merci de patienter quelques instants.',
        );
        return false;
      }
      if (!quote.selectedOption) {
        focusPaymentError('Aucun mode de livraison sélectionné.');
        return false;
      }

      setPaymentError(null);
      setIsSubmitting(true);

      try {
        if (hasStripeElements && elements) {
          const submitResult = await elements.submit();
          if (submitResult.error) {
            if (isMountedRef.current) {
              focusPaymentError(
                submitResult.error.message ||
                  'Veuillez vérifier les informations de votre moyen de paiement.',
              );
            }
            return false;
          }
        }

        if (!isMountedRef.current) {
          return false;
        }
        onInitiationStart?.();

        const initiateResponse = await fetch('/api/checkout/initiate-payment', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          cache: 'no-store',
          credentials: 'same-origin',
          body: JSON.stringify({
            items: cartItems,
            promoCode,
            expectedTotalTtcCents: quote.totalTtcCents,
            cgvAccepted: true,
            customer: {
              email: customer.email.trim(),
              firstName: customer.firstName.trim(),
              lastName: customer.lastName.trim(),
              phone: customer.phone.trim() || null,
              addressLine1: customer.addressLine1.trim(),
              addressLine2: customer.addressLine2.trim() || null,
              postalCode: customer.postalCode.trim(),
              city: customer.city.trim(),
              countryCode: customer.countryCode,
              billingSameAsShipping: customer.billingSameAsShipping,
              billingFullName: customer.billingSameAsShipping
                ? null
                : customer.billingFullName.trim() || null,
              billingAddressLine1: customer.billingSameAsShipping
                ? null
                : customer.billingAddressLine1.trim() || null,
              billingPostalCode: customer.billingSameAsShipping
                ? null
                : customer.billingPostalCode.trim() || null,
              billingCity: customer.billingSameAsShipping
                ? null
                : customer.billingCity.trim() || null,
              billingCountryCode: customer.billingSameAsShipping
                ? null
                : customer.billingCountryCode || customer.countryCode,
            },
            shipping: {
              selectedZoneCode: quote.selectedOption.zoneCode,
              selectedRateId: quote.selectedOption.rateId,
              selectedCarrierMethod: quote.selectedOption.carrierMethod,
              relayPointName: quote.selectedOption.requiresRelayPoint
                ? relayPointName.trim() || null
                : null,
            },
          }),
        });

        const payload = (await initiateResponse.json().catch(() => null)) as
          | { ok: true; data: InitiatePaymentResult }
          | {
              ok: false;
              reason?: string;
              message?: string;
              details?: { serverTotalTtcCents?: number };
            }
          | null;

        if (!isMountedRef.current) {
          if (initiateResponse.ok && payload && payload.ok) {
            void fetch('/api/checkout/release-draft', {
              method: 'POST',
              cache: 'no-store',
              credentials: 'same-origin',
            }).catch(() => {});
            onReservationCleared();
          }
          return false;
        }

        if (!initiateResponse.ok || !payload || !payload.ok) {
          if (initiateResponse.status !== 429) {
            onReservationCleared();
          }
          if (initiateResponse.status === 409 && payload && !payload.ok && payload.reason === 'PRICE_CHANGED') {
            await onPriceChanged(payload.details?.serverTotalTtcCents);
            focusPaymentError(
              payload.message ||
                'Le montant de votre commande a évolué depuis votre dernier calcul. Veuillez vérifier le récapitulatif mis à jour.',
            );
            return false;
          }

          focusPaymentError(
            (payload && !payload.ok && payload.message) ||
              'Impossible d’initialiser le paiement pour le moment. Merci de réessayer.',
          );
          return false;
        }

        const initiated = payload.data;
        onReservationCreated({
          checkoutIntentId: initiated.checkoutIntentId,
          paymentIntentId: initiated.paymentIntentId,
          clientSecret: initiated.clientSecret,
          expiresAt: initiated.expiresAt,
          amountCents: initiated.amountCents,
        });

        if (hasStripeElements && stripe && elements) {
          const returnUrl =
            typeof window !== 'undefined'
              ? `${window.location.origin}/commande?payment_return=1`
              : '/commande?payment_return=1';

          const confirmResult = await stripe.confirmPayment({
            elements,
            clientSecret: initiated.clientSecret,
            confirmParams: {
              return_url: returnUrl,
              ...(mode === 'card_form'
                ? {
                    payment_method_data: {
                      billing_details: buildBillingDetails(customer),
                    },
                  }
                : {}),
            },
            redirect: 'if_required',
          });

          if (!isMountedRef.current) {
            return false;
          }

          if (confirmResult.error) {
            focusPaymentError(
              confirmResult.error.message ||
                'Le paiement par carte bancaire n’a pas pu être validé (3D Secure ou carte refusée).',
            );
            return false;
          }
        } else if (mode === 'express_wallet') {
          focusPaymentError('Le paiement express nécessite Stripe.');
          return false;
        }

        await startStatusPolling();
        return true;
      } catch {
        if (isMountedRef.current) {
          focusPaymentError(
            'Une erreur réseau est survenue pendant l’initialisation du paiement. Vos articles n’ont pas été débités.',
          );
        }
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [
      cartItems,
      customer,
      elements,
      focusPaymentError,
      hasStripeElements,
      isSubmitting,
      onInitiationStart,
      onPriceChanged,
      onReservationCleared,
      onReservationCreated,
      phase,
      promoCode,
      quote.selectedOption,
      quote.totalTtcCents,
      relayPointName,
      requireCgvAcceptance,
      startStatusPolling,
      stripe,
    ],
  );

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await initiateAndConfirmPayment('card_form');
  };

  const handleExpressReady = (event: StripeExpressCheckoutElementReadyEvent) => {
    const methods = event.availablePaymentMethods;
    setWalletsAvailable(Boolean(methods && (methods.applePay || methods.googlePay)));
  };

  const handleExpressClick = (event: StripeExpressCheckoutElementClickEvent) => {
    if (!cgvAccepted) {
      requireCgvAcceptance();
      event.reject();
      return;
    }
    event.resolve();
  };

  const handleExpressConfirm = async (
    event: StripeExpressCheckoutElementConfirmEvent,
  ) => {
    const ok = await initiateAndConfirmPayment('express_wallet');
    if (!ok) {
      event.paymentFailed({ reason: 'fail' });
    }
  };

  return (
    <div
      ref={paymentSectionRef}
      data-module-paiement-cb="true"
      className="space-y-4"
    >
      {/* Au-dessus des CGV : encart débit immédiat précommande */}
      {cart.hasPreorderItems ? (
        <div
          data-preorder-immediate-debit="true"
          className="rounded-[12px] border border-[#E5D3A1] bg-[#FAF3E1] p-4 text-xs leading-relaxed text-[#6E4F0E]"
        >
          <p className="font-bold">Débit immédiat à la commande</p>
          <p className="mt-1">
            Pour les créations en précommande, votre carte bancaire est débitée
            immédiatement lors de la validation afin de garantir la réservation de
            votre exemplaire et son atelier de fabrication.
          </p>
        </div>
      ) : null}

      {/* Au-dessus des CGV : récapitulatif fiscal (art. 293 B du CGI ou HT/TVA/TTC) */}
      <div
        data-checkout-fiscal-recap="true"
        className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 text-xs leading-relaxed text-[#52525B]"
      >
        {quote.vatEnabled ? (
          <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>
              Total HT :{' '}
              <strong className="font-semibold text-[#18181B]">
                {formatEuroCents(quote.totalHtCents)}
              </strong>{' '}
              · TVA :{' '}
              <strong className="font-semibold text-[#18181B]">
                {formatEuroCents(quote.vatCents)}
              </strong>
            </span>
            <span className="text-sm font-semibold text-[#18181B]">
              Total TTC : {formatEuroCents(quote.totalTtcCents)}
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>{quote.vatMention || storeSettings.vatMention}</span>
            <span className="text-sm font-semibold text-[#18181B]">
              Total net à payer : {formatEuroCents(quote.totalTtcCents)}
            </span>
          </div>
        )}
      </div>

      {/* Bandeau TTL horodaté (Europe/Paris, tabular-nums, aria-live="polite" à l'init et <= 2 min) */}
      {reservation && formattedTime ? (
        <div
          data-ttl-banner="true"
          role="status"
          aria-live="polite"
          className="flex items-start gap-2.5 rounded-[12px] border border-[#E5D3A1] bg-[#FAF3E1] p-4 text-xs leading-relaxed text-[#6E4F0E]"
        >
          <Clock
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.6}
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="font-semibold text-[#18181B]">
              Vos articles sont réservés jusqu’à{' '}
              <span data-ttl-time="true" className="tabular-nums font-bold">
                {formattedTime}
              </span>
            </p>
            <p className="sr-only">{ttlAnnouncement}</p>
            {isExpired ? (
              <p className="font-medium text-[#B91C1C]">
                Cette réservation a expiré. Relancez le paiement pour vérifier la
                disponibilité.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {phase === 'confirmed' ? (
        <div
          data-payment-confirmed="true"
          role="status"
          aria-live="polite"
          className="space-y-2 rounded-[12px] border border-[#7E5E16] bg-[#FAF9F7] p-5 text-sm text-[#18181B]"
        >
          <p className="flex items-center gap-2 font-serif text-lg font-semibold text-[#18181B]">
            <ShieldCheck className="h-5 w-5 text-[#7E5E16]" aria-hidden="true" />
            <span>Paiement confirmé</span>
          </p>
          <p className="text-xs leading-relaxed text-[#52525B]">
            Votre règlement par carte bancaire a bien été confirmé. Merci pour
            votre commande auprès de {storeSettings.storeName}.
          </p>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(event) => void handleFormSubmit(event)}
          className="space-y-4"
        >
          {/* Garde CGV (non pré-cochée, >= 44x44 px, /cgv nouvel onglet sans perte de saisie) */}
          <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4">
            <div className="flex items-start gap-3">
              <label
                htmlFor="checkout-cgv-checkbox"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[8px]"
              >
                <input
                  ref={cgvCheckboxRef}
                  id="checkout-cgv-checkbox"
                  data-cgv-checkbox="true"
                  type="checkbox"
                  checked={cgvAccepted}
                  onChange={(event) => {
                    const nextChecked = event.target.checked;
                    setCgvAccepted(nextChecked);
                    if (nextChecked && cgvError) {
                      setCgvError(null);
                    }
                  }}
                  aria-required="true"
                  aria-invalid={cgvError ? 'true' : undefined}
                  aria-describedby={cgvError ? 'checkout-cgv-error' : undefined}
                  className="focus-ring-light h-5 w-5 cursor-pointer rounded-[4px] border border-[#71717A] accent-[#7E5E16]"
                />
              </label>

              <div className="min-w-0 flex-1 pt-2 text-xs leading-relaxed text-[#18181B]">
                <label
                  htmlFor="checkout-cgv-checkbox"
                  className="cursor-pointer font-medium"
                >
                  J&apos;ai lu et j&apos;accepte les{' '}
                </label>
                <Link
                  href="/cgv"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-cgv-link="true"
                  className="focus-ring-light rounded-[4px] font-semibold text-[#7E5E16] underline underline-offset-4 hover:text-[#6E4F0E]"
                >
                  Conditions Générales de Vente (nouvel onglet)
                </Link>
                <span>.</span>
              </div>
            </div>

            {cgvError ? (
              <p
                id="checkout-cgv-error"
                data-cgv-error="true"
                role="alert"
                aria-live="assertive"
                className="mt-2 rounded-[8px] border border-[#B91C1C]/30 bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#B91C1C]"
              >
                {cgvError}
              </p>
            ) : null}
          </div>

          {/* Zone paiement SAQ A (Stripe PaymentElement + ExpressCheckoutElement ou repli Dev/CI) */}
          <div className="space-y-3 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-semibold text-[#18181B]">
                <Lock className="h-4 w-4 shrink-0 text-[#7E5E16]" aria-hidden="true" />
                <span>Paiement sécurisé par carte bancaire (EUR · 3D Secure)</span>
              </p>
              <span className="text-xs font-medium text-[#52525B] tabular-nums">
                {formatEuroCents(quote.totalTtcCents)}
              </span>
            </div>

            {hasStripeElements ? (
              <div className="space-y-3" data-stripe-elements-container="true">
                {/* Ne jamais démonter l'ExpressCheckoutElement (elements.submit() du groupe) : on le masque en CSS. */}
                <section
                  data-express-section="true"
                  aria-label="Paiement express Apple Pay et Google Pay"
                  hidden={walletsAvailable === false}
                  className="space-y-2 rounded-[12px] border border-[#7E5E16]/40 bg-[#FFFFFF] p-3"
                >
                  {walletsAvailable === true || !cgvAccepted ? (
                    <p
                      data-express-heading="true"
                      className="text-xs font-semibold uppercase tracking-wide text-[#7E5E16]"
                    >
                      Paiement express · Apple Pay et Google Pay
                    </p>
                  ) : null}
                  {cgvAccepted ? (
                    <div data-express-checkout-wrapper="true">
                      <ExpressCheckoutElement
                        options={{
                          buttonHeight: 48,
                          buttonTheme: { applePay: 'black', googlePay: 'black' },
                          buttonType: { applePay: 'plain', googlePay: 'plain' },
                          layout: { maxColumns: 1, overflow: 'never' },
                          paymentMethodOrder: ['apple_pay', 'google_pay'],
                          wallets: {
                            applePay: 'auto',
                            googlePay: 'auto',
                          },
                        }}
                        onReady={handleExpressReady}
                        onClick={handleExpressClick}
                        onConfirm={(event) => void handleExpressConfirm(event)}
                      />
                      {walletsAvailable === true ? (
                        <p
                          data-express-caption="true"
                          className="mt-2 text-xs text-[#52525B]"
                        >
                          Règlement immédiat · commande avec obligation de paiement.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p
                      data-express-checkout-locked="true"
                      className="rounded-[8px] border border-[#E4E2DD] bg-[#FAF9F7] px-3 py-2 text-xs text-[#52525B]"
                    >
                      Acceptez les CGV ci-dessus pour activer le règlement par carte,
                      Apple Pay ou Google Pay.
                    </p>
                  )}
                </section>

                {walletsAvailable !== false ? (
                  <div
                    data-express-separator="true"
                    role="separator"
                    className="flex items-center gap-3 text-xs text-[#52525B]"
                  >
                    <span className="h-px flex-1 bg-[#E4E2DD]" aria-hidden="true" />
                    <span>ou payer par carte bancaire</span>
                    <span className="h-px flex-1 bg-[#E4E2DD]" aria-hidden="true" />
                  </div>
                ) : null}

                <PaymentElement
                  options={{
                    layout: 'tabs',
                    business: { name: storeSettings.storeName },
                    fields: {
                      billingDetails: 'never',
                    },
                    wallets: {
                      applePay: 'never',
                      googlePay: 'never',
                    },
                    defaultValues: {
                      billingDetails: buildBillingDetails(customer),
                    },
                  }}
                />
              </div>
            ) : (
              <div
                data-stripe-fallback="true"
                className="rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-3 text-xs leading-relaxed text-[#52525B]"
              >
                <p className="font-semibold text-[#18181B]">
                  Mode paiement sécurisé prêt (environnement sans clé publique Stripe)
                </p>
                <p className="mt-1">
                  En production, le formulaire chiffré Stripe (carte bancaire 3D
                  Secure, Apple Pay, Google Pay) s&apos;affiche ici sans transit
                  de données bancaires sur nos serveurs.
                </p>
              </div>
            )}
          </div>

          {/* Alerte erreur paiement / post-3DS2 (#B91C1C + focus restitué) */}
          {paymentError ? (
            <div
              ref={paymentErrorRef}
              tabIndex={-1}
              data-payment-error="true"
              role="alert"
              aria-live="assertive"
              className="focus-ring-light flex items-start gap-2.5 rounded-[12px] border border-[#B91C1C]/40 bg-[#FFFFFF] p-4 text-xs leading-relaxed text-[#B91C1C]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="font-medium">{paymentError}</p>
            </div>
          ) : null}

          {/* Sonde post-3DS2 (max 25 s -> Actualiser le statut + /contact ; texte statique sous prefers-reduced-motion) */}
          {phase === 'polling' ? (
            <div
              data-payment-polling="true"
              role="status"
              aria-live="polite"
              className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 text-xs leading-relaxed text-[#52525B]"
            >
              <p className="font-semibold text-[#18181B]">
                Vérification de votre paiement en cours…
              </p>
              <p className="mt-1">
                Nous attendons la confirmation bancaire finale. Merci de ne pas
                fermer cette fenêtre.
              </p>
            </div>
          ) : phase === 'polling_timeout' ? (
            <div
              data-payment-polling-timeout="true"
              role="status"
              aria-live="polite"
              className="space-y-3 rounded-[12px] border border-[#E5D3A1] bg-[#FAF3E1] p-4 text-xs leading-relaxed text-[#6E4F0E]"
            >
              <p className="font-semibold text-[#18181B]">
                La confirmation bancaire prend un peu plus de temps que prévu.
              </p>
              <p>
                Vous pouvez actualiser le statut ci-dessous ou contacter notre
                atelier si votre paiement a été validé auprès de votre banque.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-refresh-payment-status="true"
                  aria-disabled={isRefreshingStatus ? 'true' : undefined}
                  onClick={() => void handleManualRefreshStatus()}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Actualiser le statut</span>
                </Button>
                <Link
                  href="/contact"
                  data-payment-contact-link="true"
                  className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[8px] px-2 font-semibold text-[#18181B] underline underline-offset-4 hover:text-[#7E5E16]"
                >
                  Contacter l&apos;atelier
                </Link>
              </div>
            </div>
          ) : null}

          <Button
            type="submit"
            size="lg"
            data-pay-cta="true"
            aria-disabled={isSubmitting || phase === 'polling' ? 'true' : undefined}
            className="h-auto w-full rounded-full whitespace-normal py-3 text-center leading-snug"
          >
            {isSubmitting
              ? `Validation en cours — ${formatEuroCents(quote.totalTtcCents)}`
              : phase === 'polling'
                ? 'Vérification du paiement en cours…'
                : `Payer ${formatEuroCents(quote.totalTtcCents)} (commande avec obligation de paiement)`}
          </Button>
        </form>
      )}
    </div>
  );
}

export function ModulePaiementCb(props: ModulePaiementCbProps) {
  if (props.hasExternalElementsProvider) {
    return <ModulePaiementCbWithElements {...props} />;
  }

  if (props.stripePromise) {
    const amount = props.quote.totalTtcCents > 0 ? props.quote.totalTtcCents : 50;
    return (
      <Elements
        stripe={props.stripePromise}
        options={{
          mode: 'payment',
          amount,
          currency: 'eur',
          locale: 'fr',
        }}
      >
        <StripeElementsAmountSync amountCents={props.quote.totalTtcCents} />
        <ModulePaiementCbWithElements {...props} />
      </Elements>
    );
  }

  return (
    <ModulePaiementCbInner
      {...props}
      stripe={null}
      elements={null}
      hasStripeElements={false}
    />
  );
}

function ModulePaiementCbWithElements(props: ModulePaiementCbProps) {
  const stripe = useStripe();
  const elements = useElements();

  return (
    <ModulePaiementCbInner
      {...props}
      stripe={stripe}
      elements={elements}
      hasStripeElements={true}
    />
  );
}
