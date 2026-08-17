import { fakeAppConfigService } from "../../config/test-config.helper";
import { ClaudeProvider } from "./claude.provider";

describe("ClaudeProvider (real, credential-gated)", () => {
  it("throws a specific error when CLAUDE_API_KEY is missing, before attempting any network call", async () => {
    const provider = new ClaudeProvider(fakeAppConfigService({}));

    await expect(provider.classify({ promptVersion: "v1", input: {} })).rejects.toThrow(/CLAUDE_API_KEY is not set/);
  });
});
