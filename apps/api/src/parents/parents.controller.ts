import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { ParentsService } from "./parents.service";
import { UpdateParentDto } from "./dto/update-parent.dto";
import { ParentProfileDto } from "./dto/parent-profile.dto";

@ApiTags("parents")
@ApiBearerAuth()
@Controller({ path: "parents", version: "1" })
export class ParentsController {
  constructor(private readonly parentsService: ParentsService) {}

  @Get("me")
  @ApiOkResponse({ type: ParentProfileDto })
  getSelf(@CurrentAccount() account: AccountContext): Promise<ParentProfileDto> {
    return this.parentsService.getSelf(account.id);
  }

  @Patch("me")
  @ApiOkResponse({ type: ParentProfileDto })
  updateSelf(@CurrentAccount() account: AccountContext, @Body() dto: UpdateParentDto): Promise<ParentProfileDto> {
    return this.parentsService.updateSelf(account.id, dto);
  }
}
