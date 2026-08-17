import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { EnqueueOptions, QueueMessage, QueueProvider } from "./queue-provider.interface";

/// Real Azure Service Bus implementation (spec §6). Code-complete once
/// @azure/service-bus is wired in Part 4 and AZURE_SERVICE_BUS_CONNECTION_STRING
/// is set — no business logic elsewhere needs to change.
@Injectable()
export class AzureServiceBusProvider implements QueueProvider {
  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    if (!this.config.get("AZURE_SERVICE_BUS_CONNECTION_STRING")) {
      throw new Error(
        "AzureServiceBusProvider selected (QUEUE_PROVIDER=azure-service-bus) but " +
          "AZURE_SERVICE_BUS_CONNECTION_STRING is not set. See .env.example.",
      );
    }
  }

  async enqueue<T>(_queueName: string, _payload: T, _options?: EnqueueOptions): Promise<void> {
    this.assertConfigured();
    throw new Error("AzureServiceBusProvider.enqueue not yet implemented — see Part 4.");
  }

  subscribe<T>(_queueName: string, _handler: (message: QueueMessage<T>) => Promise<void>): void {
    this.assertConfigured();
    throw new Error("AzureServiceBusProvider.subscribe not yet implemented — see Part 4.");
  }

  async ack(_queueName: string, _messageId: string): Promise<void> {
    this.assertConfigured();
    throw new Error("AzureServiceBusProvider.ack not yet implemented — see Part 4.");
  }

  async nack(_queueName: string, _messageId: string): Promise<void> {
    this.assertConfigured();
    throw new Error("AzureServiceBusProvider.nack not yet implemented — see Part 4.");
  }
}
