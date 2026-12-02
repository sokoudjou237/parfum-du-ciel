import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import {
  ADMIN_UPLOAD_CACHE_CONTROL,
  ADMIN_UPLOAD_EXPIRES_IN_SECONDS,
  ADMIN_UPLOAD_MAX_BYTES,
  buildImmutableR2Key,
  presignUploadRequestSchema,
} from '@/lib/admin-uploads';
import { buildRateLimitKey, getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';
import { StorageConfigurationError, StorageValidationError } from '@/ports';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRESIGN_RATE_LIMIT_MAX = 60;
const PRESIGN_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;
const PRESIGN_RATE_LIMIT_SCOPE = 'admin:upload-presign';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

function jsonNoStore(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest): Promise<Response> {
  const auth = await requireAdminApi(request.headers);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const key = buildRateLimitKey(
      PRESIGN_RATE_LIMIT_SCOPE,
      getClientIpFromHeaders(request.headers),
    );
    const limit = await getContainer().rateLimitStore.consume({
      key,
      limit: PRESIGN_RATE_LIMIT_MAX,
      windowSeconds: PRESIGN_RATE_LIMIT_WINDOW_SECONDS,
    });
    if (!limit.allowed) {
      return jsonNoStore(429, {
        code: 'RATE_LIMITED',
        message: 'Trop de demandes de téléversement. Veuillez patienter quelques minutes.',
      });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = presignUploadRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const hasMimeIssue = parsed.error.issues.some((issue) => issue.path[0] === 'contentType');
      if (hasMimeIssue) {
        return jsonNoStore(400, {
          code: 'INVALID_MIME_TYPE',
          message: 'Formats d’image acceptés : JPEG, PNG, WebP ou AVIF (SVG interdit).',
        });
      }

      const hasSizeIssue = parsed.error.issues.some((issue) => issue.path[0] === 'fileSizeBytes');
      if (hasSizeIssue) {
        return jsonNoStore(400, {
          code: 'FILE_TOO_LARGE',
          message: 'La taille de l’image doit être comprise entre 1 octet et 10 Mo.',
        });
      }

      return jsonNoStore(400, {
        code: 'VALIDATION_ERROR',
        message: 'Requête de téléversement invalide.',
      });
    }

    const objectKey = buildImmutableR2Key({
      scope: parsed.data.scope,
      contentType: parsed.data.contentType,
      filename: parsed.data.filename,
    });

    const presigned = await getContainer().objectStorage.createPresignedUploadUrl({
      key: objectKey,
      contentType: parsed.data.contentType,
      contentLength: parsed.data.fileSizeBytes,
      maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      cacheControl: ADMIN_UPLOAD_CACHE_CONTROL,
      expiresInSeconds: ADMIN_UPLOAD_EXPIRES_IN_SECONDS,
    });

    return jsonNoStore(200, {
      uploadUrl: presigned.uploadUrl,
      key: presigned.key,
      publicUrl: presigned.publicUrl,
      requiredHeaders: presigned.requiredHeaders,
      maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      expiresAt: presigned.expiresAt,
    });
  } catch (error) {
    if (error instanceof StorageConfigurationError) {
      return jsonNoStore(503, {
        code: 'STORAGE_NOT_CONFIGURED',
        message: 'Le stockage média R2 n’est pas configuré sur ce serveur.',
      });
    }
    if (error instanceof StorageValidationError) {
      return jsonNoStore(400, {
        code: 'VALIDATION_ERROR',
        message: 'Requête de téléversement invalide.',
      });
    }
    console.error('[api/admin/uploads/presign] failed');
    return jsonNoStore(500, {
      code: 'INTERNAL_ERROR',
      message: 'Impossible de préparer le téléversement.',
    });
  }
}
