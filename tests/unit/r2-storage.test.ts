import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import {
  buildR2S3Client,
  createR2ObjectStorage,
  R2ConfigurationError,
  R2ValidationError,
} from '@/infra/r2';
import { ADMIN_UPLOAD_CACHE_CONTROL, ADMIN_UPLOAD_MAX_BYTES } from '@/lib/admin-uploads';

const TEST_ENV = {
  R2_ENDPOINT_URL: 'https://1234567890abcdef.r2.cloudflarestorage.com',
  R2_PUBLIC_BUCKET: 'parfum-public',
  R2_PUBLIC_BASE_URL: 'https://media.parfumduciel.fr',
  R2_PRIVATE_BUCKET: 'parfum-private',
  R2_ACCESS_KEY_ID: 'test-access-key',
  R2_SECRET_ACCESS_KEY: 'test-secret-key',
};

describe('buildR2S3Client', () => {
  it('configures WHEN_REQUIRED checksums, auto region, and path-style endpoint for R2 (AD-8)', async () => {
    const client = buildR2S3Client({
      endpointUrl: TEST_ENV.R2_ENDPOINT_URL,
      publicBucket: TEST_ENV.R2_PUBLIC_BUCKET,
      publicBaseUrl: TEST_ENV.R2_PUBLIC_BASE_URL,
      privateBucket: TEST_ENV.R2_PRIVATE_BUCKET,
      accessKeyId: TEST_ENV.R2_ACCESS_KEY_ID,
      secretAccessKey: TEST_ENV.R2_SECRET_ACCESS_KEY,
    });

    expect(client.config.forcePathStyle).toBe(true);
    await expect(client.config.region()).resolves.toBe('auto');
    await expect(client.config.requestChecksumCalculation()).resolves.toBe('WHEN_REQUIRED');
    await expect(client.config.responseChecksumValidation()).resolves.toBe('WHEN_REQUIRED');
  });
});

describe('createR2ObjectStorage', () => {
  it('signs a valid SigV4 PUT URL for products/ and editorial/ with Cache-Control and zero CRC32 checksum query params', async () => {
    const fixedNow = new Date('2026-12-02T12:00:00.000Z');
    const storage = createR2ObjectStorage({
      env: TEST_ENV,
      now: () => fixedNow,
    });

    const result = await storage.createPresignedUploadUrl({
      key: 'products/2026/12/agenda-essentiel.webp',
      contentType: 'image/webp',
      contentLength: 2048,
      maxBytes: ADMIN_UPLOAD_MAX_BYTES,
    });

    expect(result.key).toBe('products/2026/12/agenda-essentiel.webp');
    expect(result.publicUrl).toBe(
      'https://media.parfumduciel.fr/products/2026/12/agenda-essentiel.webp',
    );
    expect(result.requiredHeaders).toEqual({
      'Content-Type': 'image/webp',
      'Cache-Control': ADMIN_UPLOAD_CACHE_CONTROL,
    });
    expect(result.expiresAt).toBe('2026-12-02T12:05:00.000Z');

    const signed = new URL(result.uploadUrl);
    expect(signed.origin).toBe('https://1234567890abcdef.r2.cloudflarestorage.com');
    expect(signed.pathname).toBe('/parfum-public/products/2026/12/agenda-essentiel.webp');
    expect(signed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    const signedHeaders = (signed.searchParams.get('X-Amz-SignedHeaders') ?? '').split(';');
    expect(signedHeaders).toEqual(
      expect.arrayContaining(['cache-control', 'content-length', 'content-type', 'host']),
    );
    expect(signed.searchParams.has('x-amz-checksum-crc32')).toBe(false);
    expect(signed.searchParams.has('x-amz-sdk-checksum-algorithm')).toBe(false);
  });

  it('rejects SVG, oversized payloads, invalid prefixes, and missing configuration', async () => {
    const storage = createR2ObjectStorage({ env: TEST_ENV });

    await expect(
      storage.createPresignedUploadUrl({
        key: 'products/2026/12/logo.svg',
        contentType: 'image/png',
        contentLength: 1024,
        maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      }),
    ).rejects.toThrow(R2ValidationError);

    await expect(
      storage.createPresignedUploadUrl({
        key: 'products/2026/12/ok.png',
        contentType: 'image/svg+xml' as never,
        contentLength: 1024,
        maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      }),
    ).rejects.toThrow(R2ValidationError);

    await expect(
      storage.createPresignedUploadUrl({
        key: 'products/2026/12/ok.png',
        contentType: 'image/png',
        contentLength: ADMIN_UPLOAD_MAX_BYTES + 1,
        maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      }),
    ).rejects.toThrow(R2ValidationError);

    await expect(
      storage.createPresignedUploadUrl({
        key: 'products/2026/12/ok.png',
        contentType: 'image/png',
        contentLength: 0,
        maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      }),
    ).rejects.toThrow(R2ValidationError);

    await expect(
      storage.createPresignedUploadUrl({
        key: 'private/2026/12/ok.png',
        contentType: 'image/png',
        contentLength: 100,
        maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      }),
    ).rejects.toThrow(R2ValidationError);

    await expect(
      storage.createPresignedUploadUrl({
        key: 'products/../evil/ok.png',
        contentType: 'image/png',
        contentLength: 100,
        maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      }),
    ).rejects.toThrow(R2ValidationError);

    const unconfigured = createR2ObjectStorage({ env: {} });
    await expect(
      unconfigured.createPresignedUploadUrl({
        key: 'editorial/2026/12/hero.jpg',
        contentType: 'image/jpeg',
        contentLength: 100,
        maxBytes: ADMIN_UPLOAD_MAX_BYTES,
      }),
    ).rejects.toThrow(R2ConfigurationError);
  });

  it('sends DeleteObjectCommand for valid R2 keys and rejects invalid/local keys', async () => {
    const sendMock = vi.fn(async () => ({}));
    const storage = createR2ObjectStorage({
      env: TEST_ENV,
      clientFactory: () => ({ send: sendMock }) as unknown as S3Client,
    });

    await storage.deleteObject('editorial/2026/12/banner.avif');
    expect(sendMock).toHaveBeenCalledTimes(1);
    const command = (sendMock.mock.calls[0] as unknown as [DeleteObjectCommand])[0];
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({
      Bucket: 'parfum-public',
      Key: 'editorial/2026/12/banner.avif',
    });

    await expect(storage.deleteObject('/images/logo.jpeg')).rejects.toThrow(R2ValidationError);
    await expect(storage.deleteObject('invoices/2026/inv.pdf')).rejects.toThrow(R2ValidationError);
  });
});
