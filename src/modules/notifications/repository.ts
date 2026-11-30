import type { EmailLogType } from '@/db/schema';

export interface ClaimEmailLogInput {
  type: EmailLogType;
  relatedId: string;
  recipientEmail: string;
  now: Date;
}

/**
 * Persistence for the `email_logs` journal (idempotence via UNIQUE(type, related_id)).
 */
export interface EmailLogRepository {
  /**
   * Inserts a `PENDING` row. Returns `true` when the caller owns the send
   * (new row, or a previous `FAILED` row flipped back to `PENDING`);
   * `false` when a `PENDING`/`SENT` row already exists (never resend).
   */
  claim(input: ClaimEmailLogInput): Promise<boolean>;
  markSent(input: {
    type: EmailLogType;
    relatedId: string;
    providerMessageId: string;
    now: Date;
  }): Promise<void>;
  markFailed(input: {
    type: EmailLogType;
    relatedId: string;
    errorCode: string;
    now: Date;
  }): Promise<void>;
}
