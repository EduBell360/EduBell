import { NullAIProvider } from "./null-ai.provider";

describe("NullAIProvider", () => {
  it("returns a fixture-shaped result without calling any real AI vendor", async () => {
    const provider = new NullAIProvider();

    const result = await provider.classify({ promptVersion: "v1", input: { text: "some OCR output" } });

    expect(result.model).toBe("null");
    expect(result.promptVersion).toBe("v1");
    expect(result.schemaVersion).toBeTruthy();
    expect(result.data).toEqual({});
  });
});
