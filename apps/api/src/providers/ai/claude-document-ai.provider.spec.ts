import { fakeAppConfigService } from "../../config/test-config.helper";
import { ClaudeDocumentAiProvider } from "./claude-document-ai.provider";

const payload = {
  is_academic: false,
  language: "en",
  doc_type: "not_academic",
  audience_scope: "unknown",
  contains_child_name: false,
  transcript: "from text block",
  items: [],
  doc_confidence: 0.8,
  possibly_cut_off: false,
  needs_escalation_reason: null,
};

function providerReturning(content: unknown[]): ClaudeDocumentAiProvider {
  const provider = new ClaudeDocumentAiProvider(fakeAppConfigService({ CLAUDE_API_KEY: "test" }));
  const create = jest.fn().mockResolvedValue({ content, stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  (provider as unknown as { client: unknown }).client = { messages: { create } };
  return provider;
}

const request = { text: "Sports day on 5 Jan", context: { knownChildren: [] }, promptVersion: "v" } as never;

describe("ClaudeDocumentAiProvider", () => {
  it("reads the tool input from a fenced JSON text block when no tool_use block comes back", async () => {
    const result = await providerReturning([{ type: "text", text: "```json\n" + JSON.stringify(payload) + "\n```" }]).extract(request);
    expect(result.transcript).toBe("from text block");
    expect(result.doc_confidence).toBe(0.8);
  });

  it("falls back to the empty result when the text is not JSON", async () => {
    const result = await providerReturning([{ type: "text", text: "sorry" }]).extract(request);
    expect(result.needs_escalation_reason).toBe("no tool_use block in response");
  });

  // Sonnet 5.5 (the escalation model) answers a forced tool_choice with a 400.
  it("does not force the tool call", async () => {
    const provider = providerReturning([{ type: "tool_use", input: payload }]);
    await provider.extract(request);
    const { create } = (provider as unknown as { client: { messages: { create: jest.Mock } } }).client.messages;
    expect(create.mock.calls[0][0].tool_choice).toEqual({ type: "auto" });
  });
});
