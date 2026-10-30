import { fakeAppConfigService } from "../../config/test-config.helper";
import { AzureBlobStorageProvider } from "./azure-blob-storage.provider";

// Real @azure/storage-blob needs a live storage account — everything below
// is a hand-rolled fake standing in for BlobServiceClient/ContainerClient/
// BlockBlobClient, mirroring the exact methods the provider actually calls.
const uploadCalls: unknown[] = [];
const sasUrlCalls: unknown[] = [];
const copyFromUrlCalls: { destKey: string; sourceUrl: string }[] = [];
const deleteCalls: string[] = [];
let existsResult = true;
let downloadBuffer = Buffer.from("file contents");
let credentialPresent = true;

function fakeBlockBlobClient(key: string) {
  return {
    url: `https://fakeaccount.blob.core.windows.net/fakecontainer/${key}`,
    credential: credentialPresent ? { accountName: "fakeaccount" } : undefined,
    generateSasUrl: jest.fn(async (options: unknown) => {
      sasUrlCalls.push(options);
      return `https://fakeaccount.blob.core.windows.net/fakecontainer/${key}?sas=fake`;
    }),
    uploadData: jest.fn(async (body: unknown, options: unknown) => {
      uploadCalls.push({ key, body, options });
      return { etag: '"fake-etag"' };
    }),
    beginCopyFromURL: jest.fn(async (sourceUrl: string) => {
      copyFromUrlCalls.push({ destKey: key, sourceUrl });
      return { pollUntilDone: jest.fn(async () => undefined) };
    }),
    deleteIfExists: jest.fn(async () => {
      deleteCalls.push(key);
    }),
    exists: jest.fn(async () => existsResult),
    downloadToBuffer: jest.fn(async () => downloadBuffer),
  };
}

jest.mock("@azure/storage-blob", () => ({
  BlobServiceClient: {
    fromConnectionString: jest.fn().mockImplementation(() => ({
      getContainerClient: () => ({
        getBlockBlobClient: (key: string) => fakeBlockBlobClient(key),
      }),
    })),
  },
  BlobSASPermissions: {
    parse: jest.fn((permissions: string) => ({ permissions })),
  },
}));

describe("AzureBlobStorageProvider", () => {
  beforeEach(() => {
    uploadCalls.length = 0;
    sasUrlCalls.length = 0;
    copyFromUrlCalls.length = 0;
    deleteCalls.length = 0;
    existsResult = true;
    downloadBuffer = Buffer.from("file contents");
    credentialPresent = true;
  });

  function buildProvider(): AzureBlobStorageProvider {
    return new AzureBlobStorageProvider(
      fakeAppConfigService({
        AZURE_STORAGE_CONNECTION_STRING: "DefaultEndpointsProtocol=https;AccountName=fake;AccountKey=fake",
        AZURE_STORAGE_CONTAINER_NAME: "fakecontainer",
      }),
    );
  }

  it("throws a readable error listing every missing env var", async () => {
    const provider = new AzureBlobStorageProvider(fakeAppConfigService({}));
    await expect(provider.upload({ key: "k", body: Buffer.from(""), contentType: "text/plain" })).rejects.toThrow(
      "AZURE_STORAGE_CONNECTION_STRING, AZURE_STORAGE_CONTAINER_NAME",
    );
  });

  it("uploads with the given content type and metadata, returning key + etag", async () => {
    const provider = buildProvider();
    const result = await provider.upload({
      key: "quarantine/acc-1/doc-1.pdf",
      body: Buffer.from("pdf bytes"),
      contentType: "application/pdf",
      metadata: { accountId: "acc-1" },
    });

    expect(result).toEqual({ key: "quarantine/acc-1/doc-1.pdf", etag: '"fake-etag"' });
    expect(uploadCalls).toHaveLength(1);
    expect(uploadCalls[0]).toMatchObject({
      key: "quarantine/acc-1/doc-1.pdf",
      options: { blobHTTPHeaders: { blobContentType: "application/pdf" }, metadata: { accountId: "acc-1" } },
    });
  });

  it("generates a read-permission SAS URL for a GET operation", async () => {
    const provider = buildProvider();
    const url = await provider.getSignedUrl({ key: "canonical/doc-1.pdf", expiresInSeconds: 300, operation: "GET" });

    expect(url).toContain("sas=fake");
    expect(sasUrlCalls).toHaveLength(1);
    expect(sasUrlCalls[0]).toMatchObject({ permissions: { permissions: "r" } });
  });

  it("generates a write-permission SAS URL for a PUT operation", async () => {
    const provider = buildProvider();
    await provider.getSignedUrl({ key: "canonical/doc-1.pdf", expiresInSeconds: 300, operation: "PUT" });

    expect(sasUrlCalls[0]).toMatchObject({ permissions: { permissions: "w" } });
  });

  it("throws if the blob client has no credential (SAS requires account-key auth)", async () => {
    credentialPresent = false;
    const provider = buildProvider();
    await expect(provider.getSignedUrl({ key: "k", expiresInSeconds: 60, operation: "GET" })).rejects.toThrow(
      "requires an account-key connection string",
    );
  });

  it("copies server-side and waits for the copy to complete before resolving", async () => {
    const provider = buildProvider();
    await provider.copy("quarantine/acc-1/doc-1.pdf", "canonical/acc-1/doc-1.pdf");

    expect(copyFromUrlCalls).toHaveLength(1);
    expect(copyFromUrlCalls[0].destKey).toBe("canonical/acc-1/doc-1.pdf");
    expect(copyFromUrlCalls[0].sourceUrl).toContain("quarantine/acc-1/doc-1.pdf");
  });

  it("deletes (idempotently) by key", async () => {
    const provider = buildProvider();
    await provider.delete("canonical/acc-1/doc-1.pdf");
    expect(deleteCalls).toEqual(["canonical/acc-1/doc-1.pdf"]);
  });

  it("reports existence", async () => {
    existsResult = false;
    const provider = buildProvider();
    await expect(provider.exists("nope")).resolves.toBe(false);
  });

  it("downloads the object as a Buffer", async () => {
    downloadBuffer = Buffer.from("real bytes");
    const provider = buildProvider();
    await expect(provider.getObject("canonical/acc-1/doc-1.pdf")).resolves.toEqual(Buffer.from("real bytes"));
  });
});
