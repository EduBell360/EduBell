import { Injectable, Logger } from "@nestjs/common";
import type { AIClassificationRequest, AIClassificationResult, AIProvider } from "./ai-provider.interface";

/// Test/offline AIProvider — returns a deterministic fixture-shaped response
/// instead of calling Claude. Used in unit/CI tests (spec §58: AI contract
/// tests must not require live network access) and as an explicit AI_PROVIDER=null
/// opt-out if a Claude key isn't available yet.
@Injectable()
export class NullAIProvider implements AIProvider {
  private readonly logger = new Logger(NullAIProvider.name);

  async classify<T>(request: AIClassificationRequest): Promise<AIClassificationResult<T>> {
    this.logger.warn(
      `NullAIProvider.classify called (promptVersion=${request.promptVersion}) — returning empty stub result.`,
    );
    return {
      data: {} as T,
      model: "null",
      promptVersion: request.promptVersion,
      schemaVersion: "v0",
    };
  }
}
