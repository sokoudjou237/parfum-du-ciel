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

export interface RateLimitPeekInput {
  key: string;
  limit: number;
  now?: Date;
}

export interface RateLimitPeekResult {
  allowed: boolean;
  count: number;
}

/**
 * Ephemeral rate-limit counter port (implemented via PostgreSQL UNLOGGED table).
 */
export interface RateLimitStore {
  consume(input: RateLimitConsumeInput): Promise<RateLimitConsumeResult>;
  peek?(input: RateLimitPeekInput): Promise<RateLimitPeekResult>;
}
