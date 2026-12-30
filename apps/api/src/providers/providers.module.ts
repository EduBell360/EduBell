import { Module } from "@nestjs/common";
import { AppConfigModule } from "../config/app-config.module";
import { AppConfigService } from "../config/app-config.service";

import { STORAGE_PROVIDER } from "./storage/storage-provider.interface";
import { LocalDiskStorageProvider } from "./storage/local-disk-storage.provider";
import { CloudflareR2Provider } from "./storage/cloudflare-r2.provider";
import { AzureBlobStorageProvider } from "./storage/azure-blob-storage.provider";

import { QUEUE_PROVIDER } from "./queue/queue-provider.interface";
import { LocalInProcessQueueProvider } from "./queue/local-in-process-queue.provider";
import { FileSystemQueueProvider } from "./queue/filesystem-queue.provider";
import { PostgresQueueProvider } from "./queue/postgres-queue.provider";

import { OTP_PROVIDER } from "./otp/otp-provider.interface";
import { MockOTPProvider } from "./otp/mock-otp.provider";
import { ConfigurableHttpOTPProvider } from "./otp/configurable-http-otp.provider";

import { WHATSAPP_PROVIDER } from "./whatsapp/whatsapp-provider.interface";
import { ConsoleWhatsAppProvider } from "./whatsapp/console-whatsapp.provider";
import { ConfigurableHttpWhatsAppProvider } from "./whatsapp/configurable-http-whatsapp.provider";

import { EMAIL_PROVIDER } from "./email/email-provider.interface";
import { ConsoleEmailProvider } from "./email/console-email.provider";
import { ConfigurableHttpEmailProvider } from "./email/configurable-http-email.provider";
import { SmtpEmailProvider } from "./email/smtp-email.provider";

import { PUSH_PROVIDER } from "./push/push-provider.interface";
import { ConsolePushNotificationProvider } from "./push/console-push.provider";
import { FcmApnsPushProvider } from "./push/fcm-apns.provider";

import { DOCUMENT_AI_PROVIDER } from "./ai/document-ai-provider.interface";
import { ClaudeDocumentAiProvider } from "./ai/claude-document-ai.provider";
import { BedrockDocumentAiProvider } from "./ai/bedrock-document-ai.provider";

/// Single place where every *_PROVIDER env switch resolves to a concrete class.
/// Feature modules inject the interface tokens (STORAGE_PROVIDER, etc.) and
/// never know or care which concrete provider is behind them (spec §7).
@Module({
  imports: [AppConfigModule],
  providers: [
    LocalDiskStorageProvider,
    CloudflareR2Provider,
    AzureBlobStorageProvider,
    {
      provide: STORAGE_PROVIDER,
      useFactory: (
        config: AppConfigService,
        local: LocalDiskStorageProvider,
        r2: CloudflareR2Provider,
        azureBlob: AzureBlobStorageProvider,
      ) => {
        const setting = config.get("STORAGE_PROVIDER");
        if (setting === "azure-blob") return azureBlob;
        if (setting === "r2") return r2;
        return local;
      },
      inject: [AppConfigService, LocalDiskStorageProvider, CloudflareR2Provider, AzureBlobStorageProvider],
    },

    LocalInProcessQueueProvider,
    FileSystemQueueProvider,
    PostgresQueueProvider,
    {
      provide: QUEUE_PROVIDER,
      useFactory: (
        config: AppConfigService,
        local: LocalInProcessQueueProvider,
        fileSystem: FileSystemQueueProvider,
        postgres: PostgresQueueProvider,
      ) => {
        const setting = config.get("QUEUE_PROVIDER");
        if (setting === "postgres") return postgres;
        if (setting === "local-fs") return fileSystem;
        return local;
      },
      inject: [AppConfigService, LocalInProcessQueueProvider, FileSystemQueueProvider, PostgresQueueProvider],
    },

    MockOTPProvider,
    ConfigurableHttpOTPProvider,
    {
      provide: OTP_PROVIDER,
      useFactory: (config: AppConfigService, mock: MockOTPProvider, http: ConfigurableHttpOTPProvider) =>
        config.get("OTP_PROVIDER") === "http" ? http : mock,
      inject: [AppConfigService, MockOTPProvider, ConfigurableHttpOTPProvider],
    },

    ConsoleWhatsAppProvider,
    ConfigurableHttpWhatsAppProvider,
    {
      provide: WHATSAPP_PROVIDER,
      useFactory: (
        config: AppConfigService,
        dev: ConsoleWhatsAppProvider,
        http: ConfigurableHttpWhatsAppProvider,
      ) => (config.get("WHATSAPP_PROVIDER") === "http" ? http : dev),
      inject: [AppConfigService, ConsoleWhatsAppProvider, ConfigurableHttpWhatsAppProvider],
    },

    ConsoleEmailProvider,
    ConfigurableHttpEmailProvider,
    SmtpEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      useFactory: (
        config: AppConfigService,
        dev: ConsoleEmailProvider,
        http: ConfigurableHttpEmailProvider,
        smtp: SmtpEmailProvider,
      ) => {
        const setting = config.get("EMAIL_PROVIDER");
        if (setting === "smtp") return smtp;
        if (setting === "http") return http;
        return dev;
      },
      inject: [AppConfigService, ConsoleEmailProvider, ConfigurableHttpEmailProvider, SmtpEmailProvider],
    },

    ConsolePushNotificationProvider,
    FcmApnsPushProvider,
    {
      provide: PUSH_PROVIDER,
      useFactory: (
        config: AppConfigService,
        dev: ConsolePushNotificationProvider,
        fcmApns: FcmApnsPushProvider,
      ) => (config.get("PUSH_PROVIDER") === "fcm-apns" ? fcmApns : dev),
      inject: [AppConfigService, ConsolePushNotificationProvider, FcmApnsPushProvider],
    },

    // Document Engine extraction provider (brief §10, D2) — the Node-side
    // Claude (default) / AWS Bedrock India (fallback) provider behind every
    // upload's extraction call, selected purely by DOCUMENT_AI_PROVIDER.
    ClaudeDocumentAiProvider,
    BedrockDocumentAiProvider,
    {
      provide: DOCUMENT_AI_PROVIDER,
      useFactory: (config: AppConfigService, claude: ClaudeDocumentAiProvider, bedrock: BedrockDocumentAiProvider) =>
        config.get("DOCUMENT_AI_PROVIDER") === "bedrock" ? bedrock : claude,
      inject: [AppConfigService, ClaudeDocumentAiProvider, BedrockDocumentAiProvider],
    },
  ],
  exports: [
    STORAGE_PROVIDER,
    QUEUE_PROVIDER,
    OTP_PROVIDER,
    WHATSAPP_PROVIDER,
    EMAIL_PROVIDER,
    PUSH_PROVIDER,
    DOCUMENT_AI_PROVIDER,
  ],
})
export class ProvidersModule {}
