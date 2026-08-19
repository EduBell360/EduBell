import { Injectable } from "@nestjs/common";
import { NotificationChannel } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import type { PreferencesResponseDto } from "./dto/preferences-response.dto";
import type { UpdatePreferencesDto } from "./dto/update-preferences.dto";

interface PreferenceRow {
  id: string;
  enabled: boolean;
  weeklySummaryOptIn: boolean;
}

/// One row per (accountId, channel, eventType=null) — see
/// PreferencesResponseDto's doc comment on why eventType is always null for
/// now. Rows are auto-provisioned with dev-safe defaults (both channels on)
/// the first time an account's preferences are read, so callers never have
/// to special-case "nothing saved yet".
@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getForAccount(accountId: string): Promise<PreferencesResponseDto> {
    const push = await this.ensureRow(accountId, NotificationChannel.PUSH);
    const whatsapp = await this.ensureRow(accountId, NotificationChannel.WHATSAPP);
    return { pushEnabled: push.enabled, whatsappWeeklySummaryOptIn: whatsapp.weeklySummaryOptIn };
  }

  async updateForAccount(accountId: string, dto: UpdatePreferencesDto): Promise<PreferencesResponseDto> {
    if (dto.pushEnabled !== undefined) {
      const push = await this.ensureRow(accountId, NotificationChannel.PUSH);
      await this.prisma.notificationPreference.update({ where: { id: push.id }, data: { enabled: dto.pushEnabled } });
    }
    if (dto.whatsappWeeklySummaryOptIn !== undefined) {
      const whatsapp = await this.ensureRow(accountId, NotificationChannel.WHATSAPP);
      await this.prisma.notificationPreference.update({
        where: { id: whatsapp.id },
        data: { weeklySummaryOptIn: dto.whatsappWeeklySummaryOptIn },
      });
    }
    return this.getForAccount(accountId);
  }

  private async ensureRow(accountId: string, channel: NotificationChannel): Promise<PreferenceRow> {
    const existing = await this.prisma.notificationPreference.findFirst({ where: { accountId, channel, eventType: null } });
    if (existing) return existing;
    return this.prisma.notificationPreference.create({
      data: { accountId, channel, eventType: null, enabled: true, frequency: null, weeklySummaryOptIn: true },
    });
  }
}
