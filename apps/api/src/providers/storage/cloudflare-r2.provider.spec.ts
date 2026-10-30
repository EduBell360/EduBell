import { fakeAppConfigService } from "../../config/test-config.helper";
import { CloudflareR2Provider } from "./cloudflare-r2.provider";

// Real @aws-sdk/client-s3 needs a live R2 bucket — everything below is a
// hand-rolled fake standing in for S3Client.send(), keyed by command
// constructor name (mirroring azure-blob-storage.provider.spec.ts's exact
// approach for its own SDK).
const sentCommands: { name: string; input: unknown }[] = [];
let headObjectResult: "found" | "not-found" | "generic-error" = "found";
let getObjectBytes = new TextEncoder().encode("file contents");

jest.mock("@aws-sdk/client-s3", () => {
  class NotFound extends Error {
    name = "NotFound";
  }
  return {
    S3Client: jest.fn().mockImplementation(() => ({
      send: jest.fn(async (command: { constructor: { name: string }; input: unknown }) => {
        const name = command.constructor.name;
        sentCommands.push({ name, input: command.input });
        if (name === "HeadObjectCommand") {
          if (headObjectResult === "not-found") throw new NotFound("not found");
          if (headObjectResult === "generic-error") throw new Error("network blip");
        }
        if (name === "PutObjectCommand") return { ETag: '"fake-etag"' };
        if (name === "GetObjectCommand") {
          return { Body: { transformToByteArray: async () => getObjectBytes } };
        }
        return {};
      }),
    })),
    PutObjectCommand: class PutObjectCommand {
      constructor(public input: unknown) {}
    },
    GetObjectCommand: class GetObjectCommand {
      constructor(public input: unknown) {}
    },
    CopyObjectCommand: class CopyObjectCommand {
      constructor(public input: unknown) {}
    },
    DeleteObjectCommand: class DeleteObjectCommand {
      constructor(public input: unknown) {}
    },
    HeadObjectCommand: class HeadObjectCommand {
      constructor(public input: unknown) {}
    },
    NotFound,
  };
});

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn(async (_client: unknown, command: { constructor: { name: string }; input: { Key: string } }, options: { expiresIn: number }) => {
    sentCommands.push({ name: `presign:${command.constructor.name}`, input: { ...command.input, expiresIn: options.expiresIn } });
    return `https://fake.r2.dev/${command.input.Key}?presigned=true`;
  }),
}));

describe("CloudflareR2Provider (real, credential-gated)", () => {
  beforeEach(() => {
    sentCommands.length = 0;
    headObjectResult = "found";
    getObjectBytes = new TextEncoder().encode("file contents");
  });

  function buildProvider(): CloudflareR2Provider {
    return new CloudflareR2Provider(
      fakeAppConfigService({
        R2_ACCOUNT_ID: "acct",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
        R2_BUCKET_NAME: "fakebucket",
        R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
      }),
    );
  }

  it("throws a readable error listing every missing env var", async () => {
    const provider = new CloudflareR2Provider(fakeAppConfigService({}));
    await expect(provider.upload({ key: "k", body: Buffer.from(""), contentType: "text/plain" })).rejects.toThrow(
      /R2_ACCOUNT_ID.*R2_ACCESS_KEY_ID.*R2_SECRET_ACCESS_KEY.*R2_BUCKET_NAME.*R2_ENDPOINT/s,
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
    expect(sentCommands).toEqual([
      {
        name: "PutObjectCommand",
        input: {
          Bucket: "fakebucket",
          Key: "quarantine/acc-1/doc-1.pdf",
          Body: Buffer.from("pdf bytes"),
          ContentType: "application/pdf",
          Metadata: { accountId: "acc-1" },
        },
      },
    ]);
  });

  it("generates a presigned GET URL for a GET operation", async () => {
    const provider = buildProvider();
    const url = await provider.getSignedUrl({ key: "canonical/doc-1.pdf", expiresInSeconds: 300, operation: "GET" });

    expect(url).toBe("https://fake.r2.dev/canonical/doc-1.pdf?presigned=true");
    expect(sentCommands[0]).toMatchObject({
      name: "presign:GetObjectCommand",
      input: { Bucket: "fakebucket", Key: "canonical/doc-1.pdf", expiresIn: 300 },
    });
  });

  it("generates a presigned PUT URL for a PUT operation", async () => {
    const provider = buildProvider();
    await provider.getSignedUrl({ key: "canonical/doc-1.pdf", expiresInSeconds: 60, operation: "PUT" });

    expect(sentCommands[0]).toMatchObject({ name: "presign:PutObjectCommand", input: { expiresIn: 60 } });
  });

  it("copies server-side, percent-encoding the source key", async () => {
    const provider = buildProvider();
    await provider.copy("quarantine/acc 1/doc+1.pdf", "canonical/acc-1/doc-1.pdf");

    expect(sentCommands[0]).toEqual({
      name: "CopyObjectCommand",
      input: {
        Bucket: "fakebucket",
        CopySource: "fakebucket/quarantine%2Facc%201%2Fdoc%2B1.pdf",
        Key: "canonical/acc-1/doc-1.pdf",
      },
    });
  });

  it("deletes by key", async () => {
    const provider = buildProvider();
    await provider.delete("canonical/acc-1/doc-1.pdf");
    expect(sentCommands[0]).toEqual({
      name: "DeleteObjectCommand",
      input: { Bucket: "fakebucket", Key: "canonical/acc-1/doc-1.pdf" },
    });
  });

  it("reports existence true when HeadObject succeeds", async () => {
    const provider = buildProvider();
    await expect(provider.exists("canonical/acc-1/doc-1.pdf")).resolves.toBe(true);
  });

  it("reports existence false when HeadObject throws NotFound", async () => {
    headObjectResult = "not-found";
    const provider = buildProvider();
    await expect(provider.exists("nope")).resolves.toBe(false);
  });

  it("re-throws a non-NotFound error from HeadObject", async () => {
    headObjectResult = "generic-error";
    const provider = buildProvider();
    await expect(provider.exists("k")).rejects.toThrow("network blip");
  });

  it("downloads the object as a Buffer", async () => {
    getObjectBytes = new TextEncoder().encode("real bytes");
    const provider = buildProvider();
    await expect(provider.getObject("canonical/acc-1/doc-1.pdf")).resolves.toEqual(Buffer.from("real bytes"));
  });
});
