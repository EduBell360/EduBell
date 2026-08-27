import { fakeAppConfigService } from "../config/test-config.helper";
import { AdminRoleDirectoryService } from "./admin-role-directory.service";

describe("AdminRoleDirectoryService", () => {
  describe("getRoleLabel", () => {
    it("returns the explicitly mapped role for an allow-listed email", () => {
      const service = new AdminRoleDirectoryService(
        fakeAppConfigService({
          ADMIN_ALLOWED_EMAILS: "support@example.com,founder@example.com",
          ADMIN_ROLE_LABELS: "support@example.com:Support,founder@example.com:Founder",
        } as never),
      );

      expect(service.getRoleLabel("support@example.com")).toBe("Support");
      expect(service.getRoleLabel("founder@example.com")).toBe("Founder");
    });

    it("matches case-insensitively", () => {
      const service = new AdminRoleDirectoryService(
        fakeAppConfigService({
          ADMIN_ROLE_LABELS: "Support@Example.com:Support",
        } as never),
      );

      expect(service.getRoleLabel("support@example.com")).toBe("Support");
    });

    it("falls back to 'Admin' for an allow-listed email with no explicit mapping", () => {
      const service = new AdminRoleDirectoryService(
        fakeAppConfigService({
          ADMIN_ALLOWED_EMAILS: "plain@example.com",
          ADMIN_ROLE_LABELS: "other@example.com:Founder",
        } as never),
      );

      expect(service.getRoleLabel("plain@example.com")).toBe("Admin");
    });

    it("falls back to 'Admin' when ADMIN_ROLE_LABELS is unset entirely", () => {
      const service = new AdminRoleDirectoryService(fakeAppConfigService({} as never));

      expect(service.getRoleLabel("anyone@example.com")).toBe("Admin");
    });

    it("handles malformed entries (missing colon) gracefully, without throwing", () => {
      const service = new AdminRoleDirectoryService(
        fakeAppConfigService({
          ADMIN_ROLE_LABELS: "no-colon-here,valid@example.com:Founder,:MissingEmail,noemail:",
        } as never),
      );

      expect(() => service.getRoleLabel("no-colon-here")).not.toThrow();
      expect(service.getRoleLabel("valid@example.com")).toBe("Founder");
      // Malformed entries never produce a mapping — always falls back.
      expect(service.getRoleLabel("no-colon-here")).toBe("Admin");
      expect(service.getRoleLabel("missingemail")).toBe("Admin");
      expect(service.getRoleLabel("noemail")).toBe("Admin");
    });
  });

  describe("listAdmins", () => {
    it("returns exactly one entry per allow-listed email, cross-referencing role labels", () => {
      const service = new AdminRoleDirectoryService(
        fakeAppConfigService({
          ADMIN_ALLOWED_EMAILS: "support@example.com, founder@example.com, plain@example.com",
          ADMIN_ROLE_LABELS: "support@example.com:Support,founder@example.com:Founder",
        } as never),
      );

      const admins = service.listAdmins();

      expect(admins).toHaveLength(3);
      expect(admins).toEqual(
        expect.arrayContaining([
          { email: "support@example.com", role: "Support" },
          { email: "founder@example.com", role: "Founder" },
          { email: "plain@example.com", role: "Admin" },
        ]),
      );
    });

    it("ignores a role-label entry whose email is not on the allowlist", () => {
      const service = new AdminRoleDirectoryService(
        fakeAppConfigService({
          ADMIN_ALLOWED_EMAILS: "plain@example.com",
          ADMIN_ROLE_LABELS: "not-allow-listed@example.com:Founder",
        } as never),
      );

      const admins = service.listAdmins();

      expect(admins).toEqual([{ email: "plain@example.com", role: "Admin" }]);
    });

    it("returns an empty list when the allowlist is unset", () => {
      const service = new AdminRoleDirectoryService(fakeAppConfigService({} as never));

      expect(service.listAdmins()).toEqual([]);
    });
  });
});
