import { fakeAppConfigService } from "../../config/test-config.helper";
import { AzureFoundryProvider } from "./azure-foundry.provider";

// Real Azure OpenAI needs a live Foundry deployment — everything below mocks
// the `openai` package's AzureOpenAI client directly (constructed inside the
// provider itself, so patching the module export is what actually takes
// effect for `new AzureOpenAI(...)`).
const createCalls: unknown[] = [];
let nextResponse: {
  choices: { message: { content: string | null } }[];
  usage?: { total_tokens: number };
} = {
  choices: [{ message: { content: '{"category":"EXAM"}' } }],
  usage: { total_tokens: 42 },
};

jest.mock("openai", () => ({
  AzureOpenAI: jest.fn().mockImplementation((options: unknown) => {
    constructorCalls.push(options);
    return {
      chat: {
        completions: {
          create: jest.fn(async (request: unknown) => {
            createCalls.push(request);
            return nextResponse;
          }),
        },
      },
    };
  }),
}));

const constructorCalls: unknown[] = [];

describe("AzureFoundryProvider", () => {
  beforeEach(() => {
    createCalls.length = 0;
    constructorCalls.length = 0;
    nextResponse = {
      choices: [{ message: { content: '{"category":"EXAM"}' } }],
      usage: { total_tokens: 42 },
    };
  });

  function buildProvider(): AzureFoundryProvider {
    return new AzureFoundryProvider(
      fakeAppConfigService({
        AZURE_FOUNDRY_ENDPOINT: "https://fake-resource.openai.azure.com/",
        AZURE_FOUNDRY_API_KEY: "fake-key",
        AZURE_FOUNDRY_DEPLOYMENT: "fake-deployment",
        AZURE_FOUNDRY_API_VERSION: "2024-10-21",
      }),
    );
  }

  it("throws a readable error listing every missing env var", async () => {
    const provider = new AzureFoundryProvider(fakeAppConfigService({}));
    await expect(provider.classify({ promptVersion: "v1", input: {} })).rejects.toThrow(
      "AZURE_FOUNDRY_ENDPOINT, AZURE_FOUNDRY_API_KEY, AZURE_FOUNDRY_DEPLOYMENT",
    );
  });

  it("constructs the Azure client with endpoint/key/deployment/apiVersion from config", async () => {
    const provider = buildProvider();
    await provider.classify({ promptVersion: "v1", input: { text: "hello" } });

    expect(constructorCalls).toEqual([
      {
        endpoint: "https://fake-resource.openai.azure.com/",
        apiKey: "fake-key",
        deployment: "fake-deployment",
        apiVersion: "2024-10-21",
      },
    ]);
  });

  it("requests JSON mode and forwards the input as the user message", async () => {
    const provider = buildProvider();
    await provider.classify({ promptVersion: "v1", input: { text: "hello" } });

    expect(createCalls).toHaveLength(1);
    const request = createCalls[0] as { model: string; response_format: unknown; messages: { role: string; content: string }[] };
    expect(request.model).toBe("fake-deployment");
    expect(request.response_format).toEqual({ type: "json_object" });
    expect(request.messages[1]).toEqual({ role: "user", content: JSON.stringify({ text: "hello" }) });
  });

  it("parses the JSON response and returns model/promptVersion/rawTokensUsed", async () => {
    const provider = buildProvider();
    const result = await provider.classify<{ category: string }>({ promptVersion: "v2", input: {} });

    expect(result).toEqual({
      data: { category: "EXAM" },
      model: "fake-deployment",
      promptVersion: "v2",
      schemaVersion: "v2",
      rawTokensUsed: 42,
    });
  });

  it("throws a readable error when the response has no content", async () => {
    nextResponse = { choices: [{ message: { content: null } }] };
    const provider = buildProvider();
    await expect(provider.classify({ promptVersion: "v1", input: {} })).rejects.toThrow("empty response");
  });
});
