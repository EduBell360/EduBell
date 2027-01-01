import { Injectable } from "@nestjs/common";
import * as nodemailer from "nodemailer";
import { AppConfigService } from "../../config/app-config.service";
import type { EmailMessage, EmailProvider } from "./email-provider.interface";

/// Real SMTP implementation (Phase 6 of the Azure production plan) —
/// GoDaddy Professional Email is a plain mailbox product with no REST send
/// API, unlike the vendors ConfigurableHttpEmailProvider's generic
/// HTTP-POST shape was built for (SendGrid/Postmark/SES). Only SMTP works
/// here, via `nodemailer`.
///
/// Real payoff, not just "email works": EmailProvider is already the
/// designed fallback/mirror channel for the WhatsApp weekly summary (see
/// the interface's own doc comment), and shared-OTP already sends the same
/// code to both phone and email (OtpChallengeService.requestSharedChallenge).
/// Wiring this up gives real (non-mock) OTP delivery and weekly-summary
/// delivery immediately, without waiting on either a real SMS OTP vendor
/// or WhatsApp being configured.
@Injectable()
export class SmtpEmailProvider implements EmailProvider {
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    const required = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM_ADDRESS"] as const;
    const missing = required.filter((key) => !this.config.get(key));
    if (missing.length > 0) {
      throw new Error(
        `SmtpEmailProvider selected (EMAIL_PROVIDER=smtp) but missing env vars: ${missing.join(", ")}. ` +
          "See .env.example.",
      );
    }
  }

  private getTransporter(): nodemailer.Transporter {
    this.assertConfigured();
    if (!this.transporter) {
      const port = this.config.get("SMTP_PORT");
      this.transporter = nodemailer.createTransport({
        host: this.config.get("SMTP_HOST"),
        port,
        // Port 465 is implicit TLS; every other port (587 default, GoDaddy's
        // documented STARTTLS port) negotiates TLS after connecting rather
        // than wrapping the whole connection in it — nodemailer's `secure`
        // flag controls exactly this, not merely "use TLS or not".
        secure: port === 465,
        auth: {
          user: this.config.get("SMTP_USER"),
          pass: this.config.get("SMTP_PASSWORD"),
        },
      });
    }
    return this.transporter;
  }

  async sendMessage(message: EmailMessage): Promise<{ providerMessageId?: string }> {
    const transporter = this.getTransporter();
    const info = await transporter.sendMail({
      from: this.config.get("EMAIL_FROM_ADDRESS"),
      to: message.to,
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    });
    return { providerMessageId: info.messageId };
  }
}
