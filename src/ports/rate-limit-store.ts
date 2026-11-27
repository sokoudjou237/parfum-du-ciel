export interface RateLimitConsumeInput {
  key: string;
  limit: number;
  windowSeconds: number;
  now?: Date;
}

export interface RateLimitConsumeResult {
  allowed: boolean;
  count: number;
  remaining: number;
  resetAt: Date;
}

/**
 * Ephemeral rate-limit counter port (implemented via PostgreSQL UNLOGGED table).
 */
export interface RateLimitStore {
  consume(input: RateLimitConsumeInput): Promise<RateLimitConsumeResult>;
}
