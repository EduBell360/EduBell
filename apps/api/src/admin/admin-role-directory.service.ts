import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../config/app-config.service";

const DEFAULT_ROLE_LABEL = "Admin";

/// Cosmetic role labels only — NOT RBAC. Authorization stays AdminGuard's
/// flat ADMIN_ALLOWED_EMAILS allowlist; every allow-listed admin can still
/// call every endpoint. This service exists purely to label audit-log rows
/// (`metadata.role`) and show a cosmetic role badge in the admin UI. Reads
/// config via AppConfigService exactly the way AdminGuard does (see
/// guards/admin.guard.ts) rather than reaching for process.env directly.
@Injectable()
export class AdminRoleDirectoryService {
  constructor(private readonly config: AppConfigService) {}

  /// Parses ADMIN_ROLE_LABELS ("email1:Support,email2:Founder") and returns
  /// the mapped role for `email`, falling back to "Admin" for any
  /// allow-listed email with no explicit mapping (or a malformed entry —
  /// see parseRoleLabels below).
  getRoleLabel(email: string): string {
    const roleMap = this.parseRoleLabels();
    const normalized = email.trim().toLowerCase();
    return roleMap.get(normalized) ?? DEFAULT_ROLE_LABEL;
  }

  /// Cross-references the full ADMIN_ALLOWED_EMAILS allowlist with the role
  /// mapping so every admin appears exactly once, even if ADMIN_ROLE_LABELS
  /// is unset, empty, or mentions an email that isn't actually allow-listed
  /// (such an entry is silently ignored — the allowlist is the source of
  /// truth for "who is an admin", not the role-label map).
  listAdmins(): { email: string; role: string }[] {
    const allowlist = (this.config.get("ADMIN_ALLOWED_EMAILS") ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    return allowlist.map((email) => ({ email, role: this.getRoleLabel(email) }));
  }

  /// Defensive parsing: a malformed entry (missing colon, empty email/role)
  /// is skipped rather than throwing — a typo in an env var must never take
  /// down the admin console.
  private parseRoleLabels(): Map<string, string> {
    const raw = this.config.get("ADMIN_ROLE_LABELS") ?? "";
    const map = new Map<string, string>();

    for (const entry of raw.split(",")) {
      const trimmedEntry = entry.trim();
      if (!trimmedEntry) continue;

      const separatorIndex = trimmedEntry.indexOf(":");
      if (separatorIndex === -1) continue; // no colon — malformed, skip

      const email = trimmedEntry.slice(0, separatorIndex).trim().toLowerCase();
      const role = trimmedEntry.slice(separatorIndex + 1).trim();
      if (!email || !role) continue; // empty email or role — malformed, skip

      map.set(email, role);
    }

    return map;
  }
}
