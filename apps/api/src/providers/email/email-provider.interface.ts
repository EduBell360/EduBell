export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /// Optional HTML version; `text` stays the fallback.
  html?: string;
  /// Set by the Support module so support@edubell360.com can reply straight
  /// to the parent's given contact email — never the sole recipient.
  replyTo?: string;
  attachments?: EmailAttachment[];
}

/// Vendor-agnostic email abstraction (spec §7 pattern — same shape as
/// WhatsAppProvider/PushNotificationProvider). Used to mirror a WhatsApp
/// weekly summary to email for accounts that have added one; never the
/// sole channel, since phone+OTP remains the only login mechanism and an
/// email is always optional. Also backs the Support module's contact form
/// (apps/api/src/support), the one caller that uses replyTo/attachments.
export interface EmailProvider {
  sendMessage(message: EmailMessage): Promise<{ providerMessageId?: string }>;
}

export const EMAIL_PROVIDER = Symbol("EMAIL_PROVIDER");
