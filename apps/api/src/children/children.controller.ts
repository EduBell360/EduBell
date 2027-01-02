import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { ChildrenService } from "./children.service";
import { CreateChildDto } from "./dto/create-child.dto";
import { UpdateChildDto } from "./dto/update-child.dto";
import { ChildResponseDto } from "./dto/child-response.dto";

@ApiTags("children")
@ApiBearerAuth()
@Controller({ path: "children", version: "1" })
export class ChildrenController {
  constructor(private readonly childrenService: ChildrenService) {}

  @Get()
  @ApiOkResponse({ type: ChildResponseDto, isArray: true })
  findAll(@CurrentAccount() account: AccountContext): Promise<ChildResponseDto[]> {
    return this.childrenService.findAllForAccount(account.familyId);
  }

  @Post()
  @ApiOkResponse({ type: ChildResponseDto })
  create(@CurrentAccount() account: AccountContext, @Body() dto: CreateChildDto): Promise<ChildResponseDto> {
    return this.childrenService.create(account.familyId, dto);
  }

  @Patch(":id")
  @ApiOkResponse({ type: ChildResponseDto })
  update(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: UpdateChildDto,
  ): Promise<ChildResponseDto> {
    return this.childrenService.update(account.familyId, id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<void> {
    return this.childrenService.remove(account.familyId, id);
  }
}
