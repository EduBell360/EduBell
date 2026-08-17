import { fakeAppConfigService } from "../../config/test-config.helper";
import { CloudflareR2Provider } from "./cloudflare-r2.provider";

/// This class is inert until real R2 credentials exist (user decision: mock
/// everything for now). The contract under test isn't "it uploads to R2" —
/// it's "it fails loudly and specifically when misconfigured" rather than
/// silently doing nothing or throwing an opaque error deep inside the SDK.
/// The same assertConfigured() pattern is shared by AzureServiceBusProvider,
/// ConfigurableHttpOTPProvider, ConfigurableHttpWhatsAppProvider, and
/// FcmApnsPushProvider — this test stands in for all five.
describe("CloudflareR2Provider (real, credential-gated)", () => {
  it("throws a specific, actionable error when R2 env vars are missing", async () => {
    const provider = new CloudflareR2Provider(fakeAppConfigService({}));

    await expect(provider.upload({ key: "x", body: Buffer.from(""), contentType: "application/pdf" })).rejects.toThrow(
      /STORAGE_PROVIDER=r2.*missing env vars/s,
    );
  });

  it("passes the configuration check once all R2 env vars are present (fails later, on the real not-yet-implemented call)", async () => {
    const provider = new CloudflareR2Provider(
      fakeAppConfigService({
        R2_ACCOUNT_ID: "acct",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
        R2_BUCKET_NAME: "bucket",
        R2_ENDPOINT: "https://example.r2.dev",
      }),
    );

    await expect(provider.exists("x")).rejects.toThrow(/not yet implemented/);
  });
});
