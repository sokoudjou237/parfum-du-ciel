export type AllowedImageMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif';

export interface PresignedUploadInput {
  key: string;
  contentType: AllowedImageMimeType;
  maxBytes: number;
  expiresInSeconds?: number;
}

export interface PresignedUploadResult {
  uploadUrl: string;
  key: string;
  publicUrl: string;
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
