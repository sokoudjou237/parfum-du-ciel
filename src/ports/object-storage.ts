export type AllowedImageMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif';

export class StorageConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConfigurationError';
  }
}

export class StorageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageValidationError';
  }
}

export interface PresignedUploadInput {
  key: string;
  contentType: AllowedImageMimeType;
  contentLength: number;
  maxBytes: number;
  cacheControl?: string;
  expiresInSeconds?: number;
}

export interface PresignedUploadResult {
  uploadUrl: string;
  key: string;
  publicUrl: string;
  requiredHeaders: {
    'Content-Type': AllowedImageMimeType;
    'Cache-Control': string;
  };
  expiresAt: string;
}

/**
 * Object storage abstraction (Cloudflare R2 public & private buckets in V1).
 */
export interface ObjectStorage {
  createPresignedUploadUrl(input: PresignedUploadInput): Promise<PresignedUploadResult>;
  deleteObject(key: string): Promise<void>;
  putPrivateObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getPrivateObjectStream(key: string): Promise<ReadableStream<Uint8Array> | null>;
}
