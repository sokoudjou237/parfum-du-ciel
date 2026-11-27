import { Resend } from 'resend';
import type { EmailSender, SendEmailInput, SendEmailResult } from '@/ports';

const DEFAULT_EMAIL_FROM = 'PARFUM DU CIEL <contact@parfumduciel.fr>';

export interface ResendEmailSenderOptions {
  apiKey?: string;
  from?: string;
}

/**
 * Resend email adapter with safe no-op fallback (no PII logged) when RESEND_API_KEY is missing.
 */
export function createResendEmailSender(
  options: ResendEmailSenderOptions = {},
): EmailSender {
  return {
    async send(input: SendEmailInput): Promise<SendEmailResult> {
      const apiKey = (options.apiKey ?? process.env.RESEND_API_KEY ?? '').trim();
      const from =
        (options.from ?? process.env.EMAIL_FROM ?? '').trim() || DEFAULT_EMAIL_FROM;

      if (!apiKey) {
        console.info('[email] RESEND_API_KEY absent, delivery skipped (no-op)');
        return { messageId: 'noop-no-api-key' };
      }

      const resend = new Resend(apiKey);
      const { data, error } = await resend.emails.send({
        from,
        to: input.to,
        ...(input.replyTo ? { replyTo: input.replyTo } : {}),
        subject: input.subject,
        html: input.html,
        text: input.text,
        attachments: input.attachments?.map((att) => ({
          filename: att.filename,
          content: att.content,
          contentType: att.contentType,
        })),
        tags: input.tags?.map((tag, idx) => ({
          name: idx === 0 ? 'category' : `tag_${idx}`,
          value: tag.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default',
        })),
      });

      if (error || !data?.id) {
        throw new Error('Resend email delivery failed');
      }

      return { messageId: data.id };
    },
  };
}
