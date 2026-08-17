import { Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { NotificationsService } from "./notifications.service";

@ApiTags("notifications")
@Controller({ path: "notifications", version: "1" })
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post("weekly-summary/send-now")
  @HttpCode(HttpStatus.ACCEPTED)
  sendWeeklySummaryNow(@CurrentAccount() account: AccountContext) {
    return this.notificationsService.sendWeeklySummary(account.id);
  }
}
