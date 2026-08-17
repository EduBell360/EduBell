export interface WhatsAppMessage {
  to: string; // E.164
  text: string;
  templateName?: string;
  variables?: Record<string, string>;
}

/// Vendor-agnostic WhatsApp abstraction (spec §6-7, §42). Used for the
/// deterministic Friday-night weekly summary — never for AI-generated prose.
export interface WhatsAppProvider {
  sendMessage(message: WhatsAppMessage): Promise<{ providerMessageId?: string }>;
}

export const WHATSAPP_PROVIDER = Symbol("WHATSAPP_PROVIDER");
