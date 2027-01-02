import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { NotificationsService } from "./notifications.service";
import { RegisterDeviceTokenDto } from "./dto/register-device-token.dto";

@ApiTags("notifications")
@ApiBearerAuth()
@Controller({ path: "notifications", version: "1" })
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /// Part 26 — the mobile app calls this once it has an Expo/FCM/APNs push
  /// token, so reminder delivery has somewhere to send to.
  @Post("device-token")
  @HttpCode(HttpStatus.NO_CONTENT)
  registerDeviceToken(@CurrentAccount() account: AccountContext, @Body() dto: RegisterDeviceTokenDto): Promise<void> {
    return this.notificationsService.registerDeviceToken(account.id, dto.token, dto.platform);
  }

  /// Manual trigger for this account's own reminders, mirroring the
  /// existing weekly-summary send-now endpoint below — lets a parent (or a
  /// test) see reminder delivery without waiting for REMINDER_SCAN_CRON.
  @Post("reminders/run-now")
  @HttpCode(HttpStatus.OK)
  runRemindersNow(@CurrentAccount() account: AccountContext) {
    return this.notificationsService.sendRemindersForFamily(account.familyId);
  }

  @Post("weekly-summary/send-now")
  @HttpCode(HttpStatus.ACCEPTED)
  sendWeeklySummaryNow(@CurrentAccount() account: AccountContext) {
    return this.notificationsService.sendWeeklySummary(account.id);
  }
}
