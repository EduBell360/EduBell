import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { PreferencesService } from "./preferences.service";

@ApiTags("preferences")
@Controller({ path: "preferences", version: "1" })
export class PreferencesController {
  constructor(private readonly preferencesService: PreferencesService) {}

  @Get()
  getForAccount(@CurrentAccount() account: AccountContext) {
    return this.preferencesService.getForAccount(account.id);
  }

  @Patch()
  updateForAccount(@CurrentAccount() account: AccountContext, @Body() updates: Record<string, unknown>) {
    return this.preferencesService.updateForAccount(account.id, updates);
  }
}
