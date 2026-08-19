export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/// Vendor-agnostic email abstraction (spec §7 pattern — same shape as
/// WhatsAppProvider/PushNotificationProvider). Used to mirror a WhatsApp
/// weekly summary to email for accounts that have added one; never the
/// sole channel, since phone+OTP remains the only login mechanism and an
/// email is always optional.
export interface EmailProvider {
  sendMessage(message: EmailMessage): Promise<{ providerMessageId?: string }>;
}

export const EMAIL_PROVIDER = Symbol("EMAIL_PROVIDER");
