export const CHECKOUT_RESUME_STORAGE_KEY = 'pdc_checkout_resume_v1';

export interface ResumeBuyerFormState {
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

const STRING_KEYS: ReadonlyArray<keyof ResumeBuyerFormState> = [
  'email',
  'firstName',
  'lastName',
  'phone',
  'countryCode',
  'addressLine1',
  'addressLine2',
  'postalCode',
  'city',
  'billingFullName',
  'billingAddressLine1',
  'billingPostalCode',
  'billingCity',
  'billingCountryCode',
];

/**
 * Parses the one-shot resume payload; returns `null` when malformed.
 * Never contains card data (SAQ A).
 */
export function parseResumeBuyerJson(raw: string | null): ResumeBuyerFormState | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of STRING_KEYS) {
      const value = record[key];
      out[key] = typeof value === 'string' ? value.slice(0, 200) : '';
    }
    out.billingSameAsShipping = record.billingSameAsShipping !== false;
    return out as unknown as ResumeBuyerFormState;
  } catch {
    return null;
  }
}
