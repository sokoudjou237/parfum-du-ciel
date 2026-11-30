'use client';

import {
  CHECKOUT_RESUME_STORAGE_KEY,
  parseResumeBuyerJson,
  type ResumeBuyerFormState,
} from '@/lib/checkout-resume';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Elements } from '@stripe/react-stripe-js';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { ArrowLeft, Check, MapPin, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useNotificationToast } from '@/components/storefront/notification-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ActionResult } from '@/lib/action-result';
import {
  clearStoredCart,
  readStoredCart,
  writeStoredCart,
  type StoredCartState,
} from '@/lib/cart-storage';
import { formatEuroCents } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CheckoutPaymentStatusResult } from '@/modules/checkout-orders';
import type {
  CartEvaluationResult,
  CheckoutShippingQuote,
  ShippingOptionQuote,
} from '@/modules/pricing-shipping';
import type { StoreSettings } from '@/modules/settings';
import { CheckoutSummary } from './checkout-summary';
import {
  ModulePaiementCb,
  StripeElementsAmountSync,
  getTerminalPaymentFailureMessage,
  type ActiveCheckoutReservation,
} from './module-paiement-cb';
import { CustomsNoticeCard, SelecteurLivraison } from './selecteur-livraison';

export type RecalculateCheckoutCartAction = (
  payload: unknown,
) => Promise<ActionResult<CartEvaluationResult>>;

export type QuoteCheckoutShippingAction = (
  payload: unknown,
) => Promise<ActionResult<CheckoutShippingQuote>>;

interface CheckoutCountryOption {
  code: string;
  label: string;
}

const CHECKOUT_COUNTRIES: readonly CheckoutCountryOption[] = [
  { code: 'FR', label: 'France métropolitaine & DROM (971–976)' },
  { code: 'RE', label: 'La Réunion (974)' },
  { code: 'GP', label: 'Guadeloupe (971)' },
  { code: 'MQ', label: 'Martinique (972)' },
  { code: 'GF', label: 'Guyane (973)' },
  { code: 'YT', label: 'Mayotte (976)' },
  { code: 'MU', label: 'Île Maurice' },
  { code: 'MG', label: 'Madagascar' },
  { code: 'BE', label: 'Belgique' },
  { code: 'CH', label: 'Suisse' },
  { code: 'LU', label: 'Luxembourg' },
  { code: 'DE', label: 'Allemagne' },
  { code: 'ES', label: 'Espagne' },
  { code: 'IT', label: 'Italie' },
  { code: 'PT', label: 'Portugal' },
  { code: 'NL', label: 'Pays-Bas' },
  { code: 'GB', label: 'Royaume-Uni' },
  { code: 'CA', label: 'Canada' },
  { code: 'US', label: 'États-Unis' },
] as const;

const FRENCH_DROM_COUNTRIES = new Set(['FR', 'RE', 'GP', 'MQ', 'GF', 'YT']);

function getCountryLabel(code: string): string {
  return (
    CHECKOUT_COUNTRIES.find((entry) => entry.code === code)?.label ?? code
  );
}

function validateClientPostalCode(countryCode: string, postalCode: string): string | null {
  const normalizedCountry = countryCode.trim().toUpperCase();
  const normalizedPostal = postalCode.trim();
  if (FRENCH_DROM_COUNTRIES.has(normalizedCountry)) {
    if (!/^\d{5}$/.test(normalizedPostal)) {
      return 'Veuillez saisir un code postal à 5 chiffres valide (ex. 75001 ou 97400).';
    }
    return null;
  }
  if (!/^(?=.*[A-Za-z0-9])[A-Za-z0-9\s-]{2,16}$/.test(normalizedPostal)) {
    return 'Veuillez saisir un code postal valide (2 à 16 caractères).';
  }
  return null;
}

type BuyerFormState = ResumeBuyerFormState;

const INITIAL_BUYER_FORM: BuyerFormState = {
  email: '',
  firstName: '',
  lastName: '',
  phone: '',
  countryCode: 'FR',
  addressLine1: '',
  addressLine2: '',
  postalCode: '',
  city: '',
  billingSameAsShipping: true,
  billingFullName: '',
  billingAddressLine1: '',
  billingPostalCode: '',
  billingCity: '',
  billingCountryCode: 'FR',
};

type CheckoutStep = 1 | 2 | 3;

interface QuoteOverrides {
  selectedRateId?: string | null;
  selectedZoneCode?: CheckoutShippingQuote['routedZoneCode'] | null;
  selectedCarrierMethod?:
    | NonNullable<CheckoutShippingQuote['selectedOption']>['carrierMethod']
    | null;
}

const STEP1_BASE_FIELDS = new Set([
  'email',
  'firstName',
  'lastName',
  'phone',
  'countryCode',
  'addressLine1',
  'postalCode',
  'city',
]);

const STEP1_BILLING_FIELDS = new Set([
  'billingFullName',
  'billingAddressLine1',
  'billingPostalCode',
  'billingCity',
]);

export interface TunnelCheckoutProps {
  storeSettings: StoreSettings;
  recalculateCartAction: RecalculateCheckoutCartAction;
  quoteShippingAction: QuoteCheckoutShippingAction;
  stripePublishableKey?: string | null;
  pollIntervalMs?: number;
  maxPollDurationMs?: number;
}

const stripePromiseCache = new Map<string, Promise<Stripe | null>>();

function getCachedStripePromise(
  publishableKey: string | null | undefined,
): Promise<Stripe | null> | null {
  const trimmed = publishableKey?.trim();
  if (!trimmed) {
    return null;
  }
  const existing = stripePromiseCache.get(trimmed);
  if (existing) {
    return existing;
  }
  const created = loadStripe(trimmed);
  stripePromiseCache.set(trimmed, created);
  return created;
}

export function TunnelCheckout({
  storeSettings,
  recalculateCartAction,
  quoteShippingAction,
  stripePublishableKey = null,
  pollIntervalMs,
  maxPollDurationMs,
}: TunnelCheckoutProps) {
  const router = useRouter();
  const { notify } = useNotificationToast();
  const routerRef = React.useRef(router);
  const notifyRef = React.useRef(notify);
  const recalculateCartActionRef = React.useRef(recalculateCartAction);
  React.useEffect(() => {
    routerRef.current = router;
    notifyRef.current = notify;
    recalculateCartActionRef.current = recalculateCartAction;
  }, [router, notify, recalculateCartAction]);

  const [step, setStep] = React.useState<CheckoutStep>(1);
  const [storedCart, setStoredCart] = React.useState<StoredCartState | null>(null);
  const [cart, setCart] = React.useState<CartEvaluationResult | null>(null);
  const [quote, setQuote] = React.useState<CheckoutShippingQuote | null>(null);
  const [isInitialLoading, setIsInitialLoading] = React.useState(true);
  const [isRedirectingEmpty, setIsRedirectingEmpty] = React.useState(false);
  const [networkError, setNetworkError] = React.useState<string | null>(null);
  const [promoRateLimitNotice, setPromoRateLimitNotice] = React.useState<
    string | null
  >(null);
  const [isQuotingShipping, setIsQuotingShipping] = React.useState(false);
  const [pendingRateId, setPendingRateId] = React.useState<string | null>(null);

  const [form, setForm] = React.useState<BuyerFormState>(INITIAL_BUYER_FORM);
  React.useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(CHECKOUT_RESUME_STORAGE_KEY);
      if (raw === null) {
        return;
      }
      window.sessionStorage.removeItem(CHECKOUT_RESUME_STORAGE_KEY);
      const resumed = parseResumeBuyerJson(raw);
      if (resumed) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot client-only hydration from sessionStorage
        setForm(resumed);
      }
    } catch {
      // sessionStorage unavailable
    }
  }, []);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [relayPointName, setRelayPointName] = React.useState('');
  const [relayPointError, setRelayPointError] = React.useState<string | null>(null);
  const [hasReachedStep3, setHasReachedStep3] = React.useState(false);
  const [activeReservation, setActiveReservation] =
    React.useState<ActiveCheckoutReservation | null>(null);
  const hasAttemptedInitiationRef = React.useRef(false);
  const [isReleasingDraft, setIsReleasingDraft] = React.useState(false);
  const [redirectReturnState, setRedirectReturnState] = React.useState<{
    active: boolean;
    phase: 'polling' | 'polling_timeout' | 'confirmed' | 'error';
    errorMessage: string | null;
    isRefreshing: boolean;
  }>({
    active: false,
    phase: 'polling',
    errorMessage: null,
    isRefreshing: false,
  });

  const stripePromise = React.useMemo(
    () => getCachedStripePromise(stripePublishableKey),
    [stripePublishableKey],
  );
  const [elementsInitialAmount, setElementsInitialAmount] = React.useState<
    number | null
  >(null);
  const redirectErrorRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (redirectReturnState.active && redirectReturnState.phase === 'error') {
      redirectErrorRef.current?.focus();
    }
  }, [redirectReturnState.active, redirectReturnState.phase, redirectReturnState.errorMessage]);

  const step1HeadingRef = React.useRef<HTMLHeadingElement | null>(null);
  const step2HeadingRef = React.useRef<HTMLHeadingElement | null>(null);
  const step3HeadingRef = React.useRef<HTMLHeadingElement | null>(null);
  const prevStepRef = React.useRef<CheckoutStep | null>(null);
  const relayPointInputRef = React.useRef<HTMLInputElement | null>(null);
  const quoteRequestSeqRef = React.useRef(0);
  const lastQuoteAttemptRef = React.useRef<QuoteOverrides | undefined>(undefined);

  const focusFormField = React.useCallback((fieldKey: string) => {
    const idMap: Record<string, string> = {
      email: 'checkout-email',
      firstName: 'checkout-first-name',
      lastName: 'checkout-last-name',
      phone: 'checkout-phone',
      countryCode: 'checkout-country',
      addressLine1: 'checkout-address-line1',
      postalCode: 'checkout-postal-code',
      city: 'checkout-city',
      billingFullName: 'checkout-billing-fullname',
      billingAddressLine1: 'checkout-billing-line1',
      billingPostalCode: 'checkout-billing-postal',
      billingCity: 'checkout-billing-city',
    };
    const domId = idMap[fieldKey];
    if (domId && typeof document !== 'undefined') {
      document.getElementById(domId)?.focus();
    }
  }, []);

  const redirectEmptyCart = React.useCallback(
    (description?: string) => {
      setIsRedirectingEmpty(true);
      setIsInitialLoading(false);
      notifyRef.current({
        id: 'empty-cart-redirect',
        title: 'Votre panier est vide',
        description:
          description ??
          'Ajoutez une création avant d’accéder au passage en caisse.',
      });
      routerRef.current.replace('/collections/toutes');
    },
    [],
  );

  const hydrateInitialCart = React.useCallback(async () => {
    const localCart = readStoredCart();
    if (localCart.items.length === 0) {
      redirectEmptyCart();
      return;
    }

    setStoredCart(localCart);
    setIsInitialLoading(true);
    setNetworkError(null);
    setPromoRateLimitNotice(null);

    try {
      let result = await recalculateCartActionRef.current({
        items: localCart.items,
        promoCode: localCart.promoCode,
      });

      let clearedPromoDueToRateLimit = false;
      if (!result.ok && result.code === 'RATE_LIMITED' && localCart.promoCode) {
        const fallbackResult = await recalculateCartActionRef.current({
          items: localCart.items,
          promoCode: null,
        });
        result = fallbackResult;
        if (fallbackResult.ok) {
          clearedPromoDueToRateLimit = true;
        }
      }

      if (!result.ok) {
        setNetworkError(result.message);
        setIsInitialLoading(false);
        return;
      }

      if (result.data.items.length === 0) {
        clearStoredCart();
        redirectEmptyCart(
          result.data.notices[0] ??
            'Aucun article de votre panier n’est actuellement disponible.',
        );
        return;
      }

      const syncedState: StoredCartState = {
        items: result.data.items.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
        })),
        promoCode: clearedPromoDueToRateLimit
          ? null
          : (result.data.appliedPromo?.code ?? null),
      };
      writeStoredCart(syncedState);
      setStoredCart(syncedState);
      setCart(result.data);
      if (clearedPromoDueToRateLimit) {
        setPromoRateLimitNotice(
          'Votre code promotionnel n’a pas pu être vérifié après plusieurs tentatives ; votre panier a été chargé sans code promo.',
        );
      }
      setIsInitialLoading(false);
    } catch {
      setNetworkError(
        'Impossible de charger votre panier pour le moment. Vos articles restent conservés localement.',
      );
      setIsInitialLoading(false);
    }
  }, [redirectEmptyCart]);

  React.useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const hasReturnMarker =
      params.get('payment_return') === '1' || params.has('redirect_status');

    if (!hasReturnMarker) {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (!cancelled) {
          void hydrateInitialCart();
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const redirectStatus = params.get('redirect_status');
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch {
      // Ignore history errors in restricted environments
    }

    let cancelled = false;
    let pollTimerId: number | null = null;
    const startedAt = Date.now();
    const interval = pollIntervalMs ?? 2_000;
    const maxDuration = maxPollDurationMs ?? 25_000;

    const clearTimer = () => {
      if (pollTimerId !== null) {
        window.clearTimeout(pollTimerId);
        pollTimerId = null;
      }
    };

    const pollOnce = async () => {
      if (cancelled) {
        return;
      }
      try {
        const res = await fetch('/api/checkout/status', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
        });
        const payload = (await res.json().catch(() => null)) as
          | { ok: true; data: CheckoutPaymentStatusResult }
          | { ok: false; message?: string }
          | null;

        if (cancelled) {
          return;
        }

        if (!res.ok || !payload || !payload.ok) {
          if (res.status === 401 || res.status === 404) {
            setRedirectReturnState({
              active: true,
              phase: 'error',
              errorMessage:
                (payload && !payload.ok && payload.message) ||
                'Session de paiement absente ou invalide.',
              isRefreshing: false,
            });
            return;
          }
        } else if (payload.data.isConfirmed) {
          clearStoredCart();
          setRedirectReturnState({
            active: true,
            phase: 'confirmed',
            errorMessage: null,
            isRefreshing: false,
          });
          return;
        } else if (payload.data.isTerminalFailure) {
          setRedirectReturnState({
            active: true,
            phase: 'error',
            errorMessage: getTerminalPaymentFailureMessage(payload.data.status),
            isRefreshing: false,
          });
          return;
        }
      } catch {
        // Retry until timeout
      }

      if (Date.now() - startedAt + interval > maxDuration) {
        setRedirectReturnState((prev) => ({
          ...prev,
          phase: 'polling_timeout',
        }));
        return;
      }

      clearTimer();
      pollTimerId = window.setTimeout(() => {
        void pollOnce();
      }, interval);
    };

    void Promise.resolve().then(() => {
      if (cancelled) {
        return;
      }
      setIsInitialLoading(false);
      setIsRedirectingEmpty(false);

      if (redirectStatus === 'failed') {
        setRedirectReturnState({
          active: true,
          phase: 'error',
          errorMessage:
            'L’authentification bancaire (3D Secure) ou le paiement a été refusé. Veuillez réessayer.',
          isRefreshing: false,
        });
        return;
      }

      setRedirectReturnState({
        active: true,
        phase: 'polling',
        errorMessage: null,
        isRefreshing: false,
      });
      void pollOnce();
    });

    return () => {
      cancelled = true;
      clearTimer();
    };
  }, [hydrateInitialCart, maxPollDurationMs, pollIntervalMs]);

  // Focus target <h2> on step transitions 1 <-> 2 <-> 3
  React.useEffect(() => {
    if (isInitialLoading || isRedirectingEmpty || !cart) {
      return;
    }

    if (prevStepRef.current === null) {
      prevStepRef.current = step;
      return;
    }

    if (prevStepRef.current === step) {
      return;
    }

    prevStepRef.current = step;
    if (step === 1) {
      step1HeadingRef.current?.focus();
    } else if (step === 2) {
      step2HeadingRef.current?.focus();
    } else {
      step3HeadingRef.current?.focus();
    }
  }, [step, isInitialLoading, isRedirectingEmpty, cart]);

  const updateFormField = <K extends keyof BuyerFormState>(
    key: K,
    value: BuyerFormState[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === 'countryCode' || key === 'postalCode') {
      setQuote(null);
      setRelayPointName('');
      setRelayPointError(null);
      setHasReachedStep3(false);
      setActiveReservation(null);
      hasAttemptedInitiationRef.current = false;
      setElementsInitialAmount(null);
    }
    setFieldErrors((prev) => {
      const shouldClearPostal =
        key === 'countryCode' && Boolean(prev.postalCode);
      const shouldClearBillingPostal =
        key === 'billingCountryCode' && Boolean(prev.billingPostalCode);
      if (!prev[key] && !shouldClearPostal && !shouldClearBillingPostal) {
        return prev;
      }
      const next = { ...prev };
      delete next[key];
      if (shouldClearPostal) {
        delete next.postalCode;
      }
      if (shouldClearBillingPostal) {
        delete next.billingPostalCode;
      }
      return next;
    });
  };

  const validateStep1 = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    const emailTrimmed = form.email.trim();
    if (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      errors.email = 'Veuillez saisir une adresse e-mail valide.';
    }
    if (!form.firstName.trim()) {
      errors.firstName = 'Veuillez saisir votre prénom.';
    }
    if (!form.lastName.trim()) {
      errors.lastName = 'Veuillez saisir votre nom.';
    }
    if (!form.addressLine1.trim()) {
      errors.addressLine1 = 'Veuillez saisir votre adresse postale.';
    }
    const postalMsg = validateClientPostalCode(form.countryCode, form.postalCode);
    if (postalMsg) {
      errors.postalCode = postalMsg;
    }
    if (!form.city.trim()) {
      errors.city = 'Veuillez saisir votre ville.';
    }

    if (!form.billingSameAsShipping) {
      if (!form.billingFullName.trim()) {
        errors.billingFullName = 'Veuillez saisir le nom de facturation.';
      }
      if (!form.billingAddressLine1.trim()) {
        errors.billingAddressLine1 =
          'Veuillez saisir l’adresse de facturation.';
      }
      const billingPostalMsg = validateClientPostalCode(
        form.billingCountryCode,
        form.billingPostalCode,
      );
      if (billingPostalMsg) {
        errors.billingPostalCode = billingPostalMsg;
      }
      if (!form.billingCity.trim()) {
        errors.billingCity = 'Veuillez saisir la ville de facturation.';
      }
    }

    return errors;
  };

  const releaseActiveReservationIfNeeded = React.useCallback(async () => {
    if (!activeReservation && !hasAttemptedInitiationRef.current) {
      return;
    }
    setIsReleasingDraft(true);
    try {
      await fetch('/api/checkout/release-draft', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
      });
    } catch {
      // Best-effort release; reservation TTL will expire automatically if offline
    } finally {
      hasAttemptedInitiationRef.current = false;
      setActiveReservation(null);
      setIsReleasingDraft(false);
    }
  }, [activeReservation]);

  const goToStep1 = () => {
    quoteRequestSeqRef.current += 1;
    setIsQuotingShipping(false);
    setPendingRateId(null);
    setStep(1);
  };

  const goToStep2FromStep3 = async () => {
    if (isReleasingDraft) {
      return;
    }
    await releaseActiveReservationIfNeeded();
    setStep(2);
  };

  const goToStep1FromStep3 = async () => {
    if (isReleasingDraft) {
      return;
    }
    await releaseActiveReservationIfNeeded();
    goToStep1();
  };

  const requestShippingQuote = async (
    overrides?: QuoteOverrides,
  ): Promise<CheckoutShippingQuote | null> => {
    if (!storedCart || storedCart.items.length === 0) {
      redirectEmptyCart();
      return null;
    }

    const seq = ++quoteRequestSeqRef.current;
    lastQuoteAttemptRef.current = overrides;
    setIsQuotingShipping(true);
    setNetworkError(null);

    const selectedRateId =
      overrides && 'selectedRateId' in overrides
        ? (overrides.selectedRateId ?? null)
        : (quote?.selectedOption?.rateId ?? null);
    const selectedZoneCode =
      overrides && 'selectedZoneCode' in overrides
        ? (overrides.selectedZoneCode ?? null)
        : (quote?.selectedOption?.zoneCode ?? null);
    const selectedCarrierMethod =
      overrides && 'selectedCarrierMethod' in overrides
        ? (overrides.selectedCarrierMethod ?? null)
        : (quote?.selectedOption?.carrierMethod ?? null);

    try {
      const result = await quoteShippingAction({
        items: storedCart.items,
        promoCode: storedCart.promoCode,
        countryCode: form.countryCode,
        postalCode: form.postalCode.trim(),
        selectedRateId,
        selectedZoneCode,
        selectedCarrierMethod,
      });

      if (seq !== quoteRequestSeqRef.current) {
        return null;
      }

      if (!result.ok) {
        if (result.code === 'VALIDATION_ERROR') {
          const nextErrors = {
            ...(result.fieldErrors ?? {}),
          };
          if (result.field && !nextErrors[result.field]) {
            nextErrors[result.field] = result.message;
          }
          const errorKeys = Object.keys(nextErrors);
          const allRenderedStep1 =
            step === 1 &&
            errorKeys.length > 0 &&
            errorKeys.every(
              (key) =>
                STEP1_BASE_FIELDS.has(key) ||
                (!form.billingSameAsShipping && STEP1_BILLING_FIELDS.has(key)),
            );

          if (allRenderedStep1) {
            setFieldErrors(nextErrors);
            focusFormField(errorKeys[0]!);
          } else {
            setNetworkError(result.message);
          }
        } else {
          setNetworkError(result.message);
        }
        return null;
      }

      if (result.data.cart.items.length === 0) {
        clearStoredCart();
        redirectEmptyCart(
          result.data.cart.notices[0] ??
            'Aucun article de votre panier n’est actuellement disponible.',
        );
        return null;
      }

      const syncedState: StoredCartState = {
        items: result.data.cart.items.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
        })),
        promoCode: result.data.cart.appliedPromo?.code ?? null,
      };
      writeStoredCart(syncedState);
      setStoredCart(syncedState);
      setCart(result.data.cart);
      setQuote(result.data);
      return result.data;
    } catch {
      if (seq !== quoteRequestSeqRef.current) {
        return null;
      }
      setNetworkError(
        'Impossible de recalculer les frais de livraison pour le moment. Vos saisies restent conservées.',
      );
      return null;
    } finally {
      if (seq === quoteRequestSeqRef.current) {
        setIsQuotingShipping(false);
        setPendingRateId(null);
      }
    }
  };

  const submitStep1AndAdvance = async () => {
    if (isQuotingShipping) {
      return;
    }

    const errors = validateStep1();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const firstKey = Object.keys(errors)[0];
      if (firstKey) {
        focusFormField(firstKey);
      }
      return;
    }

    setFieldErrors({});
    const quoted = await requestShippingQuote({
      selectedRateId: null,
      selectedZoneCode: null,
      selectedCarrierMethod: null,
    });
    if (quoted) {
      setRelayPointError(null);
      setStep(2);
    }
  };

  const handleStep1Submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitStep1AndAdvance();
  };

  const handleNetworkRetry = () => {
    if (step === 1) {
      void submitStep1AndAdvance();
      return;
    }
    void requestShippingQuote(lastQuoteAttemptRef.current);
  };

  const handleSelectShippingRate = async (option: ShippingOptionQuote) => {
    setRelayPointError(null);
    setPendingRateId(option.rateId);
    await requestShippingQuote({
      selectedRateId: option.rateId,
      selectedZoneCode: option.zoneCode,
      selectedCarrierMethod: option.carrierMethod,
    });
  };

  const handleStep2Continue = () => {
    if (isQuotingShipping || !quote?.selectedOption) {
      return;
    }
    if (
      quote.selectedOption.requiresRelayPoint &&
      relayPointName.trim().length < 3
    ) {
      setRelayPointError(
        'Veuillez indiquer le Point Relais souhaité (au moins 3 caractères).',
      );
      relayPointInputRef.current?.focus();
      return;
    }
    setRelayPointError(null);
    setElementsInitialAmount((prev) =>
      prev ?? (quote.totalTtcCents > 0 ? quote.totalTtcCents : 50),
    );
    setHasReachedStep3(true);
    setStep(3);
  };

  const handlePriceChangedFromPayment = async (
    serverTotalTtcCents?: number,
  ) => {
    const refreshed = await requestShippingQuote();
    if (refreshed && !refreshed.selectedOption) {
      setHasReachedStep3(false);
      setStep(2);
      return;
    }
    if (!refreshed && typeof serverTotalTtcCents === 'number') {
      setQuote((prev) =>
        prev
          ? {
              ...prev,
              totalTtcCents: serverTotalTtcCents,
            }
          : prev,
      );
    }
  };

  const handleRefreshRedirectReturnStatus = async () => {
    if (redirectReturnState.isRefreshing) {
      return;
    }
    setRedirectReturnState((prev) => ({ ...prev, isRefreshing: true }));
    try {
      const res = await fetch('/api/checkout/status', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const payload = (await res.json().catch(() => null)) as
        | { ok: true; data: CheckoutPaymentStatusResult }
        | { ok: false; message?: string }
        | null;

      if (!res.ok || !payload || !payload.ok) {
        setRedirectReturnState({
          active: true,
          phase: 'error',
          errorMessage:
            (payload && !payload.ok && payload.message) ||
            'Impossible de vérifier le statut du paiement.',
          isRefreshing: false,
        });
        return;
      }

      if (payload.data.isConfirmed) {
        clearStoredCart();
        setRedirectReturnState({
          active: true,
          phase: 'confirmed',
          errorMessage: null,
          isRefreshing: false,
        });
        return;
      }

      if (payload.data.isTerminalFailure) {
        setRedirectReturnState({
          active: true,
          phase: 'error',
          errorMessage: getTerminalPaymentFailureMessage(payload.data.status),
          isRefreshing: false,
        });
        return;
      }

      setRedirectReturnState((prev) => ({
        ...prev,
        phase: 'polling_timeout',
        isRefreshing: false,
      }));
    } catch {
      setRedirectReturnState({
        active: true,
        phase: 'error',
        errorMessage: 'Erreur réseau lors de la vérification du statut.',
        isRefreshing: false,
      });
    }
  };

  if (redirectReturnState.active) {
    return (
      <section
        aria-label="Suivi du paiement"
        data-checkout-redirect-return="true"
        className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-6"
      >
        <h1 className="font-serif text-2xl font-semibold text-[#18181B]">
          Validation de votre paiement
        </h1>

        {redirectReturnState.phase === 'confirmed' ? (
          <div
            data-payment-confirmed="true"
            role="status"
            aria-live="polite"
            className="space-y-2 rounded-[12px] border border-[#7E5E16] bg-[#FAF9F7] p-5 text-sm text-[#18181B]"
          >
            <p className="flex items-center gap-2 font-serif text-lg font-semibold">
              <ShieldCheck className="h-5 w-5 text-[#7E5E16]" aria-hidden="true" />
              <span>Paiement confirmé</span>
            </p>
            <p className="text-xs leading-relaxed text-[#52525B]">
              Votre règlement a bien été confirmé. Merci pour votre commande
              auprès de {storeSettings.storeName}.
            </p>
          </div>
        ) : redirectReturnState.phase === 'error' ? (
          <div className="space-y-4">
            <div
              ref={redirectErrorRef}
              tabIndex={-1}
              data-payment-error="true"
              role="alert"
              aria-live="assertive"
              className="focus-ring-light flex items-start gap-2.5 rounded-[12px] border border-[#B91C1C]/40 bg-[#FFFFFF] p-4 text-xs leading-relaxed text-[#B91C1C]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="font-medium">{redirectReturnState.errorMessage}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  try {
                    window.history.replaceState(null, '', window.location.pathname);
                  } catch {
                    // Ignore history errors
                  }
                }
                setRedirectReturnState((prev) => ({ ...prev, active: false }));
                void hydrateInitialCart();
              }}
            >
              Revenir à ma commande
            </Button>
          </div>
        ) : redirectReturnState.phase === 'polling_timeout' ? (
          <div
            data-payment-polling-timeout="true"
            role="status"
            aria-live="polite"
            className="space-y-3 rounded-[12px] border border-[#E5D3A1] bg-[#FAF3E1] p-4 text-xs leading-relaxed text-[#6E4F0E]"
          >
            <p className="font-semibold text-[#18181B]">
              La confirmation bancaire prend un peu plus de temps que prévu.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-refresh-payment-status="true"
                aria-disabled={redirectReturnState.isRefreshing ? 'true' : undefined}
                onClick={() => void handleRefreshRedirectReturnStatus()}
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
        ) : (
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
        )}
      </section>
    );
  }

  if (isRedirectingEmpty) {
    return (
      <div
        data-checkout-redirecting="true"
        role="status"
        aria-live="polite"
        className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-6 text-center text-sm text-[#52525B]"
      >
        Redirection vers la boutique…
      </div>
    );
  }

  if (isInitialLoading) {
    return (
      <div
        data-checkout-loading="true"
        role="status"
        aria-live="polite"
        className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-8 text-center text-sm text-[#52525B]"
      >
        Préparation de votre commande…
      </div>
    );
  }

  if (!cart) {
    return (
      <div
        role="alert"
        data-checkout-network-error="true"
        className="space-y-3 rounded-[12px] border border-[#B91C1C]/40 bg-[#FFFFFF] p-6 text-sm text-[#B91C1C]"
      >
        <p className="font-medium">
          {networkError ??
            'Impossible de charger votre panier pour le moment.'}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => void hydrateInitialCart()}
        >
          Réessayer
        </Button>
      </div>
    );
  }

  const formattedDeliveryAddress = [
    form.addressLine1.trim(),
    form.addressLine2.trim(),
    `${form.postalCode.trim()} ${form.city.trim()}`.trim(),
    getCountryLabel(form.countryCode),
  ]
    .filter(Boolean)
    .join(', ');

  const formattedBillingAddress = form.billingSameAsShipping
    ? `${form.firstName.trim()} ${form.lastName.trim()} — ${formattedDeliveryAddress}`
    : [
        form.billingFullName.trim(),
        form.billingAddressLine1.trim(),
        `${form.billingPostalCode.trim()} ${form.billingCity.trim()}`.trim(),
        getCountryLabel(form.billingCountryCode),
      ]
        .filter(Boolean)
        .join(', ');

  const selectedOption = quote?.selectedOption ?? null;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#18181B] sm:text-3xl">
          Finaliser votre commande
        </h1>

        <nav aria-label="Étapes de commande">
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[
              { number: 1 as const, label: 'Coordonnées' },
              { number: 2 as const, label: 'Livraison' },
              { number: 3 as const, label: 'Récapitulatif' },
            ].map((item) => {
              const isCurrent = step === item.number;
              const isCompleted = step > item.number;
              return (
                <li key={item.number}>
                  {isCompleted ? (
                    <button
                      type="button"
                      aria-current={undefined}
                      onClick={() => {
                        if (item.number === 1) {
                          if (step === 3) {
                            void goToStep1FromStep3();
                          } else {
                            goToStep1();
                          }
                        } else if (step === 3 && item.number === 2) {
                          void goToStep2FromStep3();
                        } else {
                          setStep(item.number);
                        }
                      }}
                      className="focus-ring-light flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#E4E2DD] bg-[#FAF9F7] px-3.5 py-2 text-left text-xs font-semibold text-[#18181B] transition-colors duration-200 hover:border-[#7E5E16]"
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#7E5E16] text-[#FFFFFF]">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span>
                        {item.number}. {item.label}
                      </span>
                    </button>
                  ) : (
                    <div
                      aria-current={isCurrent ? 'step' : undefined}
                      className={cn(
                        'flex min-h-[44px] items-center gap-2.5 rounded-[10px] border px-3.5 py-2 text-xs font-semibold',
                        isCurrent
                          ? 'border-[#7E5E16] bg-[#FFFFFF] text-[#18181B]'
                          : 'border-[#E4E2DD] bg-[#FAF9F7] text-[#52525B]',
                      )}
                    >
                      <span
                        className={cn(
                          'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums',
                          isCurrent
                            ? 'bg-[#7E5E16] text-[#FFFFFF]'
                            : 'border border-[#71717A] bg-[#FFFFFF] text-[#52525B]',
                        )}
                      >
                        {item.number}
                      </span>
                      <span>
                        {item.number}. {item.label}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {cart.notices.length > 0 || promoRateLimitNotice ? (
        <div
          role="status"
          aria-live="polite"
          data-checkout-cart-notices="true"
          className="space-y-1 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 text-xs leading-relaxed text-[#52525B]"
        >
          {promoRateLimitNotice ? <p>{promoRateLimitNotice}</p> : null}
          {cart.notices.map((notice) => (
            <p key={notice}>{notice}</p>
          ))}
        </div>
      ) : null}

      {networkError ? (
        <div
          role="alert"
          data-checkout-network-error="true"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#B91C1C]/40 bg-[#FFFFFF] p-4 text-xs text-[#B91C1C]"
        >
          <p className="font-medium leading-relaxed">{networkError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleNetworkRetry}
          >
            Réessayer
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="min-w-0">
          {step === 1 ? (
            <section
              aria-labelledby="checkout-step-1-heading"
              data-checkout-step="1"
              className="rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4 sm:p-6"
            >
              <h2
                id="checkout-step-1-heading"
                ref={step1HeadingRef}
                tabIndex={-1}
                className="focus-ring-light rounded-[4px] font-serif text-xl font-semibold text-[#18181B]"
              >
                1. Coordonnées et adresse
              </h2>
              <p className="mt-1 text-xs text-[#52525B]">
                Votre adresse de facturation est saisie une seule fois par défaut.
              </p>

              <form
                noValidate
                onSubmit={(event) => void handleStep1Submit(event)}
                className="mt-5 space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-email"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Adresse e-mail *
                  </label>
                  <Input
                    id="checkout-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={(e) => updateFormField('email', e.target.value)}
                    placeholder="claire@exemple.fr"
                    aria-required="true"
                    aria-invalid={fieldErrors.email ? 'true' : undefined}
                    aria-describedby={
                      fieldErrors.email ? 'checkout-email-error' : undefined
                    }
                  />
                  {fieldErrors.email ? (
                    <p
                      id="checkout-email-error"
                      role="alert"
                      className="text-xs font-medium text-[#B91C1C]"
                    >
                      {fieldErrors.email}
                    </p>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-first-name"
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Prénom *
                    </label>
                    <Input
                      id="checkout-first-name"
                      name="firstName"
                      type="text"
                      autoComplete="given-name"
                      value={form.firstName}
                      onChange={(e) =>
                        updateFormField('firstName', e.target.value)
                      }
                      aria-required="true"
                      aria-invalid={fieldErrors.firstName ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.firstName
                          ? 'checkout-first-name-error'
                          : undefined
                      }
                    />
                    {fieldErrors.firstName ? (
                      <p
                        id="checkout-first-name-error"
                        role="alert"
                        className="text-xs font-medium text-[#B91C1C]"
                      >
                        {fieldErrors.firstName}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-last-name"
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Nom *
                    </label>
                    <Input
                      id="checkout-last-name"
                      name="lastName"
                      type="text"
                      autoComplete="family-name"
                      value={form.lastName}
                      onChange={(e) =>
                        updateFormField('lastName', e.target.value)
                      }
                      aria-required="true"
                      aria-invalid={fieldErrors.lastName ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.lastName
                          ? 'checkout-last-name-error'
                          : undefined
                      }
                    />
                    {fieldErrors.lastName ? (
                      <p
                        id="checkout-last-name-error"
                        role="alert"
                        className="text-xs font-medium text-[#B91C1C]"
                      >
                        {fieldErrors.lastName}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-phone"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Téléphone (recommandé pour le suivi transporteur)
                  </label>
                  <Input
                    id="checkout-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={(e) => updateFormField('phone', e.target.value)}
                    placeholder="06 12 34 56 78"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-country"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Pays ou territoire de destination *
                  </label>
                  <select
                    id="checkout-country"
                    name="countryCode"
                    autoComplete="country"
                    value={form.countryCode}
                    onChange={(e) =>
                      updateFormField('countryCode', e.target.value)
                    }
                    aria-required="true"
                    aria-invalid={fieldErrors.countryCode ? 'true' : undefined}
                    aria-describedby={
                      fieldErrors.countryCode
                        ? 'checkout-country-error'
                        : undefined
                    }
                    className="focus-ring-light min-h-[44px] w-full rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B]"
                  >
                    {CHECKOUT_COUNTRIES.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.label}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.countryCode ? (
                    <p
                      id="checkout-country-error"
                      role="alert"
                      className="text-xs font-medium text-[#B91C1C]"
                    >
                      {fieldErrors.countryCode}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-address-line1"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Adresse postale *
                  </label>
                  <Input
                    id="checkout-address-line1"
                    name="addressLine1"
                    type="text"
                    autoComplete="address-line1"
                    value={form.addressLine1}
                    onChange={(e) =>
                      updateFormField('addressLine1', e.target.value)
                    }
                    placeholder="Numéro et nom de rue"
                    aria-required="true"
                    aria-invalid={fieldErrors.addressLine1 ? 'true' : undefined}
                    aria-describedby={
                      fieldErrors.addressLine1
                        ? 'checkout-address-line1-error'
                        : undefined
                    }
                  />
                  {fieldErrors.addressLine1 ? (
                    <p
                      id="checkout-address-line1-error"
                      role="alert"
                      className="text-xs font-medium text-[#B91C1C]"
                    >
                      {fieldErrors.addressLine1}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-address-line2"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Complément d&apos;adresse (optionnel)
                  </label>
                  <Input
                    id="checkout-address-line2"
                    name="addressLine2"
                    type="text"
                    autoComplete="address-line2"
                    value={form.addressLine2}
                    onChange={(e) =>
                      updateFormField('addressLine2', e.target.value)
                    }
                    placeholder="Appartement, bâtiment, étage…"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-postal-code"
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Code postal *
                    </label>
                    <Input
                      id="checkout-postal-code"
                      name="postalCode"
                      type="text"
                      autoComplete="postal-code"
                      value={form.postalCode}
                      onChange={(e) =>
                        updateFormField('postalCode', e.target.value)
                      }
                      placeholder="Ex. 31300 ou 97400"
                      aria-required="true"
                      aria-invalid={fieldErrors.postalCode ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.postalCode
                          ? 'checkout-postal-code-error'
                          : undefined
                      }
                    />
                    {fieldErrors.postalCode ? (
                      <p
                        id="checkout-postal-code-error"
                        role="alert"
                        className="text-xs font-medium text-[#B91C1C]"
                      >
                        {fieldErrors.postalCode}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-city"
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Ville *
                    </label>
                    <Input
                      id="checkout-city"
                      name="city"
                      type="text"
                      autoComplete="address-level2"
                      value={form.city}
                      onChange={(e) => updateFormField('city', e.target.value)}
                      aria-required="true"
                      aria-invalid={fieldErrors.city ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.city ? 'checkout-city-error' : undefined
                      }
                    />
                    {fieldErrors.city ? (
                      <p
                        id="checkout-city-error"
                        role="alert"
                        className="text-xs font-medium text-[#B91C1C]"
                      >
                        {fieldErrors.city}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="border-t border-[#E4E2DD] pt-4">
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-3 text-xs font-medium text-[#18181B]">
                    <input
                      type="checkbox"
                      checked={form.billingSameAsShipping}
                      onChange={(e) =>
                        updateFormField('billingSameAsShipping', e.target.checked)
                      }
                      className="focus-ring-light h-5 w-5 rounded-[4px] border border-[#71717A] accent-[#7E5E16]"
                    />
                    <span>
                      Utiliser la même adresse pour la facturation
                    </span>
                  </label>

                  {!form.billingSameAsShipping ? (
                    <div
                      data-billing-distinct-fields="true"
                      className="mt-3 space-y-3 rounded-[10px] border border-[#E4E2DD] bg-[#FAF9F7] p-4"
                    >
                      <p className="text-xs font-semibold text-[#18181B]">
                        Adresse de facturation distincte
                      </p>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="checkout-billing-fullname"
                          className="block text-xs font-semibold text-[#18181B]"
                        >
                          Nom ou raison sociale de facturation *
                        </label>
                        <Input
                          id="checkout-billing-fullname"
                          type="text"
                          autoComplete="billing name"
                          value={form.billingFullName}
                          onChange={(e) =>
                            updateFormField('billingFullName', e.target.value)
                          }
                          aria-required="true"
                          aria-invalid={
                            fieldErrors.billingFullName ? 'true' : undefined
                          }
                          aria-describedby={
                            fieldErrors.billingFullName
                              ? 'checkout-billing-fullname-error'
                              : undefined
                          }
                        />
                        {fieldErrors.billingFullName ? (
                          <p
                            id="checkout-billing-fullname-error"
                            role="alert"
                            className="text-xs font-medium text-[#B91C1C]"
                          >
                            {fieldErrors.billingFullName}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="checkout-billing-line1"
                          className="block text-xs font-semibold text-[#18181B]"
                        >
                          Adresse de facturation *
                        </label>
                        <Input
                          id="checkout-billing-line1"
                          type="text"
                          autoComplete="billing address-line1"
                          value={form.billingAddressLine1}
                          onChange={(e) =>
                            updateFormField(
                              'billingAddressLine1',
                              e.target.value,
                            )
                          }
                          aria-required="true"
                          aria-invalid={
                            fieldErrors.billingAddressLine1 ? 'true' : undefined
                          }
                          aria-describedby={
                            fieldErrors.billingAddressLine1
                              ? 'checkout-billing-line1-error'
                              : undefined
                          }
                        />
                        {fieldErrors.billingAddressLine1 ? (
                          <p
                            id="checkout-billing-line1-error"
                            role="alert"
                            className="text-xs font-medium text-[#B91C1C]"
                          >
                            {fieldErrors.billingAddressLine1}
                          </p>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="checkout-billing-postal"
                            className="block text-xs font-semibold text-[#18181B]"
                          >
                            Code postal de facturation *
                          </label>
                          <Input
                            id="checkout-billing-postal"
                            type="text"
                            autoComplete="billing postal-code"
                            value={form.billingPostalCode}
                            onChange={(e) =>
                              updateFormField(
                                'billingPostalCode',
                                e.target.value,
                              )
                            }
                            aria-required="true"
                            aria-invalid={
                              fieldErrors.billingPostalCode ? 'true' : undefined
                            }
                            aria-describedby={
                              fieldErrors.billingPostalCode
                                ? 'checkout-billing-postal-error'
                                : undefined
                            }
                          />
                          {fieldErrors.billingPostalCode ? (
                            <p
                              id="checkout-billing-postal-error"
                              role="alert"
                              className="text-xs font-medium text-[#B91C1C]"
                            >
                              {fieldErrors.billingPostalCode}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="checkout-billing-city"
                            className="block text-xs font-semibold text-[#18181B]"
                          >
                            Ville de facturation *
                          </label>
                          <Input
                            id="checkout-billing-city"
                            type="text"
                            autoComplete="billing address-level2"
                            value={form.billingCity}
                            onChange={(e) =>
                              updateFormField('billingCity', e.target.value)
                            }
                            aria-required="true"
                            aria-invalid={
                              fieldErrors.billingCity ? 'true' : undefined
                            }
                            aria-describedby={
                              fieldErrors.billingCity
                                ? 'checkout-billing-city-error'
                                : undefined
                            }
                          />
                          {fieldErrors.billingCity ? (
                            <p
                              id="checkout-billing-city-error"
                              role="alert"
                              className="text-xs font-medium text-[#B91C1C]"
                            >
                              {fieldErrors.billingCity}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="checkout-billing-country"
                          className="block text-xs font-semibold text-[#18181B]"
                        >
                          Pays de facturation *
                        </label>
                        <select
                          id="checkout-billing-country"
                          autoComplete="billing country"
                          value={form.billingCountryCode}
                          onChange={(e) =>
                            updateFormField(
                              'billingCountryCode',
                              e.target.value,
                            )
                          }
                          aria-required="true"
                          className="focus-ring-light min-h-[44px] w-full rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B]"
                        >
                          {CHECKOUT_COUNTRIES.map((country) => (
                            <option key={country.code} value={country.code}>
                              {country.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    aria-disabled={isQuotingShipping ? 'true' : undefined}
                    className="w-full rounded-full sm:w-auto"
                  >
                    {isQuotingShipping
                      ? 'Calcul de la livraison…'
                      : 'Continuer vers la livraison'}
                  </Button>
                </div>
              </form>
            </section>
          ) : (
            (() => {
              const step2And3Body =
                step === 2 && quote ? (
                  <section
                    aria-labelledby="checkout-step-2-heading"
                    data-checkout-step="2"
                    className="space-y-5 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2
                          id="checkout-step-2-heading"
                          ref={step2HeadingRef}
                          tabIndex={-1}
                          className="focus-ring-light rounded-[4px] font-serif text-xl font-semibold text-[#18181B]"
                        >
                          2. Mode de livraison
                        </h2>
                        <p className="mt-1 text-xs text-[#52525B]">
                          Destination :{' '}
                          <strong className="font-semibold text-[#18181B]">
                            {getCountryLabel(quote.destinationCountryCode)} (
                            {quote.destinationPostalCode})
                          </strong>
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={goToStep1}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Modifier les coordonnées</span>
                      </Button>
                    </div>

                    <SelecteurLivraison
                      quote={quote}
                      pendingRateId={pendingRateId}
                      isUpdating={isQuotingShipping}
                      formattedDeliveryAddress={formattedDeliveryAddress}
                      relayPointName={relayPointName}
                      relayPointError={relayPointError}
                      relayPointInputRef={relayPointInputRef}
                      onSelectRate={(option) => void handleSelectShippingRate(option)}
                      onChangeRelayPointName={(value) => {
                        setRelayPointName(value);
                        if (relayPointError) {
                          setRelayPointError(null);
                        }
                      }}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E2DD] pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={goToStep1}
                      >
                        Retour aux coordonnées
                      </Button>

                      <Button
                        type="button"
                        aria-disabled={
                          isQuotingShipping || !selectedOption ? 'true' : undefined
                        }
                        onClick={handleStep2Continue}
                      >
                        Continuer vers le récapitulatif
                      </Button>
                    </div>
                  </section>
                ) : quote && selectedOption ? (
                  <section
                    aria-labelledby="checkout-step-3-heading"
                    data-checkout-step="3"
                    className="space-y-5 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2
                        id="checkout-step-3-heading"
                        ref={step3HeadingRef}
                        tabIndex={-1}
                        className="focus-ring-light rounded-[4px] font-serif text-xl font-semibold text-[#18181B]"
                      >
                        3. Récapitulatif et paiement
                      </h2>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-disabled={isReleasingDraft ? 'true' : undefined}
                        onClick={() => void goToStep2FromStep3()}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retour à la livraison</span>
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1 rounded-[10px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 text-xs leading-relaxed">
                        <p className="font-semibold text-[#18181B]">
                          Coordonnées &amp; facturation
                        </p>
                        <p className="text-[#52525B]">{form.email.trim()}</p>
                        <p className="break-words text-[#52525B]">
                          {formattedBillingAddress}
                        </p>
                      </div>

                      <div className="space-y-1 rounded-[10px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 text-xs leading-relaxed">
                        <p className="font-semibold text-[#18181B]">
                          Mode d&apos;expédition retenu
                        </p>
                        <p className="font-medium text-[#18181B]">
                          {selectedOption.label} —{' '}
                          {formatEuroCents(selectedOption.shippingTotalCents)}
                        </p>
                        <p className="text-[#52525B]">
                          {selectedOption.estimatedDaysLabel}
                        </p>

                        {selectedOption.zoneCode === 'LOCAL_TOULOUSE' ? (
                          <div
                            data-toulouse-pickup-details="true"
                            className="mt-1 space-y-1 text-[#6B3541]"
                          >
                            <p className="flex items-center gap-1 font-semibold">
                              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{selectedOption.pickupDistrict}</span>
                            </p>
                            <p>{selectedOption.pickupInstructions}</p>
                          </div>
                        ) : (
                          <div
                            data-carrier-address-summary="true"
                            className="mt-1 space-y-1 text-[#52525B]"
                          >
                            <p className="break-words">{formattedDeliveryAddress}</p>
                            {selectedOption.requiresRelayPoint &&
                            relayPointName.trim() ? (
                              <p className="font-medium text-[#18181B]">
                                Point Relais : {relayPointName.trim()}
                              </p>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>

                    <CustomsNoticeCard
                      customsMode={selectedOption.customsMode}
                      customsNotice={selectedOption.customsNotice}
                    />

                    {cart.hasPreorderItems ? (
                      <div
                        data-checkout-preorder-notice="true"
                        className="space-y-1 rounded-[12px] border border-[#E5D3A1] bg-[#FAF3E1] p-4 text-xs leading-relaxed text-[#6E4F0E]"
                      >
                        <p className="font-bold">
                          {cart.isMixedPreorderCart
                            ? 'Précommande & expédition consolidée'
                            : 'Article en précommande'}
                        </p>
                        {cart.consolidatedShipWindow ? (
                          <p
                            data-checkout-consolidated-ship-window="true"
                            className="font-semibold"
                          >
                            {cart.isMixedPreorderCart
                              ? `Expédition groupée prévue : ${cart.consolidatedShipWindow}`
                              : `Expédition prévue : ${cart.consolidatedShipWindow}`}
                          </p>
                        ) : null}
                        {cart.preorderShipWindows
                          .filter((win) => win !== cart.consolidatedShipWindow)
                          .map((win) => (
                            <p key={win} className="font-medium">
                              Fenêtre incluse dans l’envoi groupé : {win}
                            </p>
                          ))}
                        {cart.isMixedPreorderCart ? (
                          <p>
                            Votre commande associe des créations en stock et en
                            précommande : un envoi unique sera effectué à la
                            disponibilité complète de votre commande.
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <ModulePaiementCb
                      cart={cart}
                      quote={quote}
                      storeSettings={storeSettings}
                      customer={form}
                      cartItems={storedCart?.items ?? []}
                      promoCode={storedCart?.promoCode ?? null}
                      relayPointName={relayPointName}
                      stripePromise={stripePromise}
                      hasExternalElementsProvider={Boolean(hasReachedStep3 && stripePromise)}
                      reservation={activeReservation}
                      onInitiationStart={() => {
                        hasAttemptedInitiationRef.current = true;
                      }}
                      onReservationCreated={(res) => setActiveReservation(res)}
                      onReservationCleared={() => {
                        hasAttemptedInitiationRef.current = false;
                        setActiveReservation(null);
                      }}
                      onPriceChanged={handlePriceChangedFromPayment}
                      onPaymentConfirmed={() => {
                        hasAttemptedInitiationRef.current = false;
                      }}
                      pollIntervalMs={pollIntervalMs}
                      maxPollDurationMs={maxPollDurationMs}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E2DD] pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        aria-disabled={isReleasingDraft ? 'true' : undefined}
                        onClick={() => void goToStep2FromStep3()}
                      >
                        Retour au mode de livraison
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        aria-disabled={isReleasingDraft ? 'true' : undefined}
                        onClick={() => void goToStep1FromStep3()}
                      >
                        Modifier mes coordonnées
                      </Button>
                    </div>
                  </section>
                ) : (
                  <section
                    aria-labelledby="checkout-step-3-unavailable-heading"
                    data-checkout-step="3"
                    className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4 sm:p-6"
                  >
                    <h2
                      id="checkout-step-3-unavailable-heading"
                      className="font-serif text-xl font-semibold text-[#18181B]"
                    >
                      3. Récapitulatif et paiement
                    </h2>
                    <p className="text-xs leading-relaxed text-[#52525B]">
                      Aucune option de livraison valide n&apos;est sélectionnée pour
                      votre destination. Veuillez vérifier votre mode de livraison.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void goToStep2FromStep3()}
                    >
                      Retour à la livraison
                    </Button>
                  </section>
                );

              if (hasReachedStep3 && quote && stripePromise) {
                const initialAmount =
                  elementsInitialAmount ??
                  (quote.totalTtcCents > 0 ? quote.totalTtcCents : 50);
                return (
                  <Elements
                    stripe={stripePromise}
                    options={{
                      mode: 'payment',
                      amount: initialAmount,
                      currency: 'eur',
                      locale: 'fr',
                    }}
                  >
                    <StripeElementsAmountSync
                      amountCents={quote.totalTtcCents}
                      initialAmountCents={initialAmount}
                    />
                    {step2And3Body}
                  </Elements>
                );
              }

              return step2And3Body;
            })()
          )}
        </div>

        <CheckoutSummary
          cart={cart}
          quote={quote}
          storeSettings={storeSettings}
        />
      </div>
    </div>
  );
}
