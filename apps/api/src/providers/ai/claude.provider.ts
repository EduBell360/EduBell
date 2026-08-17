import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { AIClassificationRequest, AIClassificationResult, AIProvider } from "./ai-provider.interface";

/// Real Claude implementation (spec §26). The only class in the codebase
/// allowed to import the Anthropic SDK — every other module goes through
/// AIService → AIProvider (spec §26 layering). Code-complete once
/// CLAUDE_API_KEY is set; prompt templates and schema versioning are built
/// out fully in Part 4/20 alongside apps/document-worker's own ClaudeProvider.
@Injectable()
export class ClaudeProvider implements AIProvider {
  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    if (!this.config.get("CLAUDE_API_KEY")) {
      throw new Error("ClaudeProvider selected (AI_PROVIDER=claude) but CLAUDE_API_KEY is not set. See .env.example.");
    }
  }

  async classify<T>(_request: AIClassificationRequest): Promise<AIClassificationResult<T>> {
    this.assertConfigured();
    throw new Error("ClaudeProvider.classify not yet implemented — see Part 4.");
  }
}
