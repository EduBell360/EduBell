import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fakeAppConfigService } from "../../config/test-config.helper";
import { LocalDiskStorageProvider } from "./local-disk-storage.provider";

describe("LocalDiskStorageProvider", () => {
  let root: string;
  let provider: LocalDiskStorageProvider;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "edubell-storage-"));
    // LOCAL_STORAGE_ROOT is absolute here, so path.resolve(cwd, root) === root
    // regardless of the process's actual working directory.
    provider = new LocalDiskStorageProvider(fakeAppConfigService({ LOCAL_STORAGE_ROOT: root }));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("writes an uploaded object under the configured root and makes it readable back", async () => {
    await provider.upload({ key: "quarantine/doc-1.pdf", body: Buffer.from("hello"), contentType: "application/pdf" });

    expect(await provider.exists("quarantine/doc-1.pdf")).toBe(true);
    const bytes = await provider.getObject("quarantine/doc-1.pdf");
    expect(bytes.toString()).toBe("hello");
  });

  it("reports non-existent keys as not existing rather than throwing", async () => {
    expect(await provider.exists("nowhere.pdf")).toBe(false);
  });

  it("copies an object between logical prefixes (quarantine -> processing)", async () => {
    await provider.upload({ key: "quarantine/doc-2.pdf", body: Buffer.from("scan me"), contentType: "application/pdf" });

    await provider.copy("quarantine/doc-2.pdf", "processing/doc-2.pdf");

    expect(await provider.exists("processing/doc-2.pdf")).toBe(true);
    expect((await provider.getObject("processing/doc-2.pdf")).toString()).toBe("scan me");
    // The source is untouched by copy — deletion of the original is a
    // separate, explicit step (spec §21's temp-artifact cleanup).
    expect(await provider.exists("quarantine/doc-2.pdf")).toBe(true);
  });

  it("deletes an object", async () => {
    await provider.upload({ key: "canonical/doc-3.pdf", body: Buffer.from("keep me"), contentType: "application/pdf" });
    await provider.delete("canonical/doc-3.pdf");
    expect(await provider.exists("canonical/doc-3.pdf")).toBe(false);
  });

  it("deleting a non-existent key does not throw", async () => {
    await expect(provider.delete("never-existed.pdf")).resolves.toBeUndefined();
  });

  it("never returns a plain public URL — signed URLs always carry a token and expiry, never a bare path", async () => {
    const url = await provider.getSignedUrl({ key: "canonical/doc-4.pdf", expiresInSeconds: 300, operation: "GET" });
    expect(url).toMatch(/^local-signed:\/\//);
    expect(url).toContain("token=");
    expect(url).toContain("expiresAt=");
  });
});
