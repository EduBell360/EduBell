import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { ChildrenService } from "./children.service";
import { CreateChildDto } from "./dto/create-child.dto";
import { UpdateChildDto } from "./dto/update-child.dto";

@ApiTags("children")
@Controller({ path: "children", version: "1" })
export class ChildrenController {
  constructor(private readonly childrenService: ChildrenService) {}

  @Get()
  findAll(@CurrentAccount() account: AccountContext) {
    return this.childrenService.findAllForAccount(account.id);
  }

  @Post()
  create(@CurrentAccount() account: AccountContext, @Body() dto: CreateChildDto) {
    return this.childrenService.create(account.id, dto);
  }

  @Patch(":id")
  update(@CurrentAccount() account: AccountContext, @Param("id") id: string, @Body() dto: UpdateChildDto) {
    return this.childrenService.update(account.id, id, dto);
  }

  @Delete(":id")
  remove(@CurrentAccount() account: AccountContext, @Param("id") id: string) {
    return this.childrenService.remove(account.id, id);
  }
}
