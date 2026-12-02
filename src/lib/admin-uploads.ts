import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isAllowedR2KeyPrefix, isValidMediaKey } from '@/lib/media-url';
import type { AllowedImageMimeType } from '@/ports';

export const ADMIN_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const ADMIN_UPLOAD_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const ADMIN_UPLOAD_EXPIRES_IN_SECONDS = 300;

export const ALLOWED_UPLOAD_SCOPES = ['products', 'editorial'] as const;
export type AllowedUploadScope = (typeof ALLOWED_UPLOAD_SCOPES)[number];

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export const ALLOWED_IMAGE_MIME_TO_EXT: Record<AllowedImageMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

export const presignUploadRequestSchema = z.object({
  scope: z.enum(ALLOWED_UPLOAD_SCOPES),
  contentType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  fileSizeBytes: z.number().int().min(1).max(ADMIN_UPLOAD_MAX_BYTES),
  filename: z.string().trim().max(200).optional(),
});

export type PresignUploadRequest = z.infer<typeof presignUploadRequestSchema>;

function sanitizeFilenameSlug(rawFilename: string | undefined): string {
  if (!rawFilename) {
    return '';
  }
  const baseName = rawFilename.split(/[\\/]/).pop() ?? '';
  const withoutExt = baseName.replace(/\.[^.]+$/, '');
  const ascii = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return ascii;
}

/**
 * Generates an immutable R2 object key under `products/` or `editorial/`,
 * deriving the file extension exclusively from the validated MIME type.
 */
export function buildImmutableR2Key(input: {
  scope: AllowedUploadScope;
  contentType: AllowedImageMimeType;
  filename?: string;
  now?: Date;
  id?: string;
}): string {
  const date = input.now ?? new Date();
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const uniqueId = (input.id ?? randomUUID()).toLowerCase().replace(/[^a-z0-9-]/g, '');
  const slug = sanitizeFilenameSlug(input.filename);
  const ext = ALLOWED_IMAGE_MIME_TO_EXT[input.contentType];
  const stem = slug ? `${uniqueId}-${slug}` : uniqueId;
  const key = `${input.scope}/${year}/${month}/${stem}.${ext}`;

  if (!isValidMediaKey(key)) {
    throw new Error('Generated R2 media key is invalid');
  }

  return key;
}

/**
 * Checks that a key is a valid relative media key under `products/` or `editorial/` (never `/images/` or SVG).
 */
export { isAllowedR2KeyPrefix };
