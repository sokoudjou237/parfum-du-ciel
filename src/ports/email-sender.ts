export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface SendEmailInput {
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
  tags?: string[];
}

export interface SendEmailResult {
  messageId: string;
}

/**
 * Transactional email delivery port (Resend + react-email in V1).
 */
export interface EmailSender {
  send(input: SendEmailInput): Promise<SendEmailResult>;
}
