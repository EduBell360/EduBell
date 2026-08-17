import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { ParentsService } from "./parents.service";
import { UpdateParentDto } from "./dto/update-parent.dto";

@ApiTags("parents")
@Controller({ path: "parents", version: "1" })
export class ParentsController {
  constructor(private readonly parentsService: ParentsService) {}

  @Get("me")
  getSelf(@CurrentAccount() account: AccountContext) {
    return this.parentsService.getSelf(account.id);
  }

  @Patch("me")
  updateSelf(@CurrentAccount() account: AccountContext, @Body() dto: UpdateParentDto) {
    return this.parentsService.updateSelf(account.id, dto);
  }
}
