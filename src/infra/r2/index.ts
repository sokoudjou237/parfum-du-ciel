import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  ADMIN_UPLOAD_CACHE_CONTROL,
  ADMIN_UPLOAD_EXPIRES_IN_SECONDS,
  ADMIN_UPLOAD_MAX_BYTES,
  ALLOWED_IMAGE_MIME_TYPES,
  isAllowedR2KeyPrefix,
} from '@/lib/admin-uploads';
import { resolveMediaUrl } from '@/lib/media-url';
import {
  StorageConfigurationError,
  StorageValidationError,
  type ObjectStorage,
  type PresignedUploadInput,
  type PresignedUploadResult,
} from '@/ports';

export {
  StorageConfigurationError as R2ConfigurationError,
  StorageValidationError as R2ValidationError,
};

export interface R2ClientConfig {
  endpointUrl: string;
  publicBucket: string;
  publicBaseUrl: string;
  privateBucket: string | null;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface R2ObjectStorageOptions {
  env?: Record<string, string | undefined>;
  getEnv?: () => Record<string, string | undefined>;
  clientFactory?: (config: R2ClientConfig) => S3Client;
  presigner?: typeof getSignedUrl;
  now?: () => Date;
}

function parseHttpUrl(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
  } catch {
    return null;
  }
}

export function resolveR2Config(
  env: Record<string, string | undefined> = process.env,
): R2ClientConfig {
  const endpointUrl = parseHttpUrl(env.R2_ENDPOINT_URL);
  const publicBucket = env.R2_PUBLIC_BUCKET?.trim() ?? '';
  const publicBaseUrl = parseHttpUrl(env.R2_PUBLIC_BASE_URL);
  const privateBucket = env.R2_PRIVATE_BUCKET?.trim() || null;
  const accessKeyId = (env.R2_ACCESS_KEY_ID ?? env.AWS_ACCESS_KEY_ID ?? '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY ?? env.AWS_SECRET_ACCESS_KEY ?? '').trim();

  if (!endpointUrl || !publicBucket || !publicBaseUrl || !accessKeyId || !secretAccessKey) {
    throw new StorageConfigurationError(
      'Missing R2 configuration (R2_ENDPOINT_URL, R2_PUBLIC_BUCKET, R2_PUBLIC_BASE_URL, credentials).',
    );
  }

  return {
    endpointUrl,
    publicBucket,
    publicBaseUrl,
    privateBucket,
    accessKeyId,
    secretAccessKey,
  };
}

export function buildR2S3Client(config: R2ClientConfig): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: config.endpointUrl,
    forcePathStyle: true,
    // AD-8: AWS SDK v3 default flexible checksums break Cloudflare R2 presigned PUTs.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

function clampExpiresInSeconds(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return ADMIN_UPLOAD_EXPIRES_IN_SECONDS;
  }
  return Math.min(900, Math.max(60, Math.trunc(raw)));
}

function isSafePrivateKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed || trimmed.startsWith('/') || trimmed.includes('..') || trimmed.includes('\\')) {
    return false;
  }
  return /^[a-zA-Z0-9][a-zA-Z0-9/._-]*$/.test(trimmed);
}

function isNotFoundS3Error(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === 'NoSuchKey' ||
    err.Code === 'NoSuchKey' ||
    err.$metadata?.httpStatusCode === 404
  );
}

/**
 * Cloudflare R2 implementation of `ObjectStorage` adhering to AD-1 & AD-8.
 * Lazily reads configuration at invocation time so `next build` never requires R2 secrets.
 */
export function createR2ObjectStorage(options: R2ObjectStorageOptions = {}): ObjectStorage {
  const getEnv = options.getEnv ?? (() => options.env ?? process.env);
  const clientFactory = options.clientFactory ?? buildR2S3Client;
  const signUrl = options.presigner ?? getSignedUrl;
  const nowFn = options.now ?? (() => new Date());

  let cachedSignature = '';
  let cachedClient: S3Client | null = null;

  function getClientAndConfig(): { client: S3Client; config: R2ClientConfig } {
    const config = resolveR2Config(getEnv());
    const signature = `${config.endpointUrl}|${config.publicBucket}|${config.publicBaseUrl}|${config.privateBucket ?? ''}|${config.accessKeyId}|${config.secretAccessKey}`;
    if (!cachedClient || cachedSignature !== signature) {
      cachedClient = clientFactory(config);
      cachedSignature = signature;
    }
    return { client: cachedClient, config };
  }

  return {
    async createPresignedUploadUrl(input: PresignedUploadInput): Promise<PresignedUploadResult> {
      if (!isAllowedR2KeyPrefix(input.key)) {
        throw new StorageValidationError('Invalid R2 key prefix or extension.');
      }

      if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(input.contentType)) {
        throw new StorageValidationError('Unsupported image MIME type.');
      }

      const maxAllowed = Math.min(
        Number.isFinite(input.maxBytes) ? Math.trunc(input.maxBytes) : ADMIN_UPLOAD_MAX_BYTES,
        ADMIN_UPLOAD_MAX_BYTES,
      );
      if (
        !Number.isInteger(input.contentLength) ||
        input.contentLength < 1 ||
        input.contentLength > maxAllowed
      ) {
        throw new StorageValidationError('Upload content length exceeds allowed bounds.');
      }

      const { client, config } = getClientAndConfig();
      const cacheControl = input.cacheControl?.trim() || ADMIN_UPLOAD_CACHE_CONTROL;
      const expiresIn = clampExpiresInSeconds(input.expiresInSeconds);

      const publicUrl = resolveMediaUrl(input.key, config.publicBaseUrl);
      if (!publicUrl) {
        throw new StorageConfigurationError('Unable to resolve R2 public media URL.');
      }

      const command = new PutObjectCommand({
        Bucket: config.publicBucket,
        Key: input.key,
        ContentType: input.contentType,
        ContentLength: input.contentLength,
        CacheControl: cacheControl,
      });

      const uploadUrl = await signUrl(client, command, {
        expiresIn,
        signableHeaders: new Set(['content-type', 'content-length', 'cache-control']),
      });

      const expiresAt = new Date(nowFn().getTime() + expiresIn * 1000).toISOString();

      return {
        uploadUrl,
        key: input.key,
        publicUrl,
        requiredHeaders: {
          'Content-Type': input.contentType,
          'Cache-Control': cacheControl,
        },
        expiresAt,
      };
    },

    async deleteObject(key: string): Promise<void> {
      if (!isAllowedR2KeyPrefix(key)) {
        throw new StorageValidationError('Refusing to delete invalid or non-R2 key.');
      }

      const { client, config } = getClientAndConfig();
      await client.send(
        new DeleteObjectCommand({
          Bucket: config.publicBucket,
          Key: key,
        }),
      );
    },

    async putPrivateObject(key: string, body: Buffer, contentType: string): Promise<void> {
      if (!isSafePrivateKey(key)) {
        throw new StorageValidationError('Invalid private object key.');
      }
      const { client, config } = getClientAndConfig();
      if (!config.privateBucket) {
        throw new StorageConfigurationError('R2_PRIVATE_BUCKET is required for private storage.');
      }
      await client.send(
        new PutObjectCommand({
          Bucket: config.privateBucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },

    async getPrivateObjectStream(key: string): Promise<ReadableStream<Uint8Array> | null> {
      if (!isSafePrivateKey(key)) {
        throw new StorageValidationError('Invalid private object key.');
      }
      const { client, config } = getClientAndConfig();
      if (!config.privateBucket) {
        throw new StorageConfigurationError('R2_PRIVATE_BUCKET is required for private storage.');
      }
      try {
        const res = await client.send(
          new GetObjectCommand({
            Bucket: config.privateBucket,
            Key: key,
          }),
        );
        const body = res.Body as
          | { transformToWebStream?: () => ReadableStream<Uint8Array> }
          | undefined;
        return body?.transformToWebStream ? body.transformToWebStream() : null;
      } catch (error) {
        if (isNotFoundS3Error(error)) {
          return null;
        }
        throw error;
      }
    },
  };
}
