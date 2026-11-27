import { z } from 'zod';
import type { StoreSettingsRow } from '@/db/schema';

export function isSafeHttpUrl(value: string | null | undefined): value is string {
  if (!value) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Zod schema aligned strictly with StoreSettingsRow (drizzle-orm 0.45.4 + zod 4.6.7).
 */
export const storeSettingsSchema = z
  .object({
    id: z.literal(1),
    storeName: z.string().min(1),
    brandSubtitle: z.string().min(1),
    contactEmail: z.email(),
    adminAlertEmail: z.email(),
    siret: z.string().nullable(),
    instagramUrl: z
      .url()
      .refine((url) => isSafeHttpUrl(url), {
        message: 'instagramUrl must use http: or https:',
      })
      .nullable(),
    pickupSummary: z.string().min(1),
    pickupAddress: z.string().nullable(),
    pickupInstructions: z.string().min(1),
    reservationTtlMinutes: z.number().int().min(1).max(1440),
    vatEnabled: z.boolean(),
    vatRateBps: z.number().int().min(0).max(10000),
    vatMention: z.string().min(1),
    updatedAt: z.coerce.date(),
  })
  .superRefine((value, ctx) => {
    if (!value.vatEnabled && value.vatRateBps !== 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['vatRateBps'],
        message: 'vatRateBps must be 0 when vatEnabled is false',
      });
    }
    if (value.vatEnabled && value.vatRateBps <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['vatRateBps'],
        message: 'vatRateBps must be greater than 0 when vatEnabled is true',
      });
    }
  }) satisfies z.ZodType<StoreSettingsRow>;

export type StoreSettings = z.infer<typeof storeSettingsSchema>;

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  id: 1,
  storeName: 'PARFUM DU CIEL',
  brandSubtitle: 'Ministère des Femmes',
  contactEmail: 'contact@parfumduciel.fr',
  adminAlertEmail: 'contact@parfumduciel.fr',
  siret: null,
  instagramUrl: null,
  pickupSummary: "Retrait à l'atelier (Toulouse) — Offert",
  pickupAddress: null,
  pickupInstructions:
    "Toulouse — L'adresse exacte et les consignes de retrait vous sont communiquées dès que votre commande est prête.",
  reservationTtlMinutes: 10,
  vatEnabled: false,
  vatRateBps: 0,
  vatMention: 'TVA non applicable, art. 293 B du CGI',
  updatedAt: new Date(0),
};
