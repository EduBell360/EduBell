import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { PreferencesService } from "./preferences.service";
import { PreferencesResponseDto } from "./dto/preferences-response.dto";
import { UpdatePreferencesDto } from "./dto/update-preferences.dto";

@ApiTags("preferences")
@ApiBearerAuth()
@Controller({ path: "preferences", version: "1" })
export class PreferencesController {
  constructor(private readonly preferencesService: PreferencesService) {}

  @Get()
  @ApiOkResponse({ type: PreferencesResponseDto })
  getForAccount(@CurrentAccount() account: AccountContext): Promise<PreferencesResponseDto> {
    return this.preferencesService.getForAccount(account.id);
  }

  @Patch()
  @ApiOkResponse({ type: PreferencesResponseDto })
  updateForAccount(@CurrentAccount() account: AccountContext, @Body() dto: UpdatePreferencesDto): Promise<PreferencesResponseDto> {
    return this.preferencesService.updateForAccount(account.id, dto);
  }
}
