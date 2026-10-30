import { Injectable } from "@nestjs/common";
import { AzureOpenAI } from "openai";
import { AppConfigService } from "../../config/app-config.service";
import type { AIClassificationRequest, AIClassificationResult, AIProvider } from "./ai-provider.interface";

/// Real Azure AI Foundry implementation (Phase 5 of the Azure production
/// plan) — the Azure-native alternative to ClaudeProvider for this narrow
/// classify-in/JSON-out use case (ambiguous manual-entry categorization
/// only; the heavy OCR->AI document pipeline is a separate, Python-side
/// contract — see apps/document-worker/src/providers/ai/azure_foundry_provider.py).
///
/// Uses the official `openai` SDK's AzureOpenAI client (Microsoft's current
/// guidance over the older, now-superseded @azure/openai package) with JSON
/// mode (response_format: json_object) to force a structured response —
/// this interface has no fixed schema to forcibly bind a tool to the way
/// the Python side's EXTRACTION_TOOL_SCHEMA does, so JSON mode is the
/// equivalent guarantee for a generic classify<T>() contract. AI never
/// determines final DB state on its own (spec §27) — every caller still
/// runs its own validation on `data` after this returns.
@Injectable()
export class AzureFoundryProvider implements AIProvider {
  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    const required = ["AZURE_FOUNDRY_ENDPOINT", "AZURE_FOUNDRY_API_KEY", "AZURE_FOUNDRY_DEPLOYMENT"] as const;
    const missing = required.filter((key) => !this.config.get(key));
    if (missing.length > 0) {
      throw new Error(
        `AzureFoundryProvider selected (AI_PROVIDER=azure-foundry) but missing env vars: ${missing.join(", ")}. ` +
          "See .env.example.",
      );
    }
  }

  private getClient(): AzureOpenAI {
    this.assertConfigured();
    return new AzureOpenAI({
      endpoint: this.config.get("AZURE_FOUNDRY_ENDPOINT") as string,
      apiKey: this.config.get("AZURE_FOUNDRY_API_KEY") as string,
      deployment: this.config.get("AZURE_FOUNDRY_DEPLOYMENT") as string,
      apiVersion: this.config.get("AZURE_FOUNDRY_API_VERSION"),
    });
  }

  async classify<T>(request: AIClassificationRequest): Promise<AIClassificationResult<T>> {
    const client = this.getClient();
    const deployment = this.config.get("AZURE_FOUNDRY_DEPLOYMENT") as string;

    const response = await client.chat.completions.create({
      model: deployment,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            `You are classifying a single well-defined input for prompt version "${request.promptVersion}". ` +
            "Respond with a single JSON object only — no prose, no markdown fencing.",
        },
        { role: "user", content: JSON.stringify(request.input) },
      ],
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("AzureFoundryProvider.classify received an empty response.");
    }

    return {
      data: JSON.parse(content) as T,
      model: deployment,
      promptVersion: request.promptVersion,
      schemaVersion: request.promptVersion,
      rawTokensUsed: response.usage?.total_tokens,
    };
  }
}
