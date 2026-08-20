import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { ConsentService } from "./consent.service";
import { GrantConsentDto } from "./dto/grant-consent.dto";
import { WithdrawConsentDto } from "./dto/withdraw-consent.dto";
import { ConsentRecordResponseDto } from "./dto/consent-record-response.dto";

@ApiTags("consent")
@ApiBearerAuth()
@Controller({ path: "consent", version: "1" })
export class ConsentController {
  constructor(private readonly consentService: ConsentService) {}

  @Get()
  @ApiOkResponse({ type: ConsentRecordResponseDto, isArray: true })
  list(@CurrentAccount() account: AccountContext): Promise<ConsentRecordResponseDto[]> {
    return this.consentService.listForAccount(account.id);
  }

  @Post("grant")
  @ApiOkResponse({ type: ConsentRecordResponseDto })
  grant(@CurrentAccount() account: AccountContext, @Body() dto: GrantConsentDto): Promise<ConsentRecordResponseDto> {
    return this.consentService.grant(account.id, dto);
  }

  @Post("withdraw")
  @ApiOkResponse({ type: ConsentRecordResponseDto })
  withdraw(@CurrentAccount() account: AccountContext, @Body() dto: WithdrawConsentDto): Promise<ConsentRecordResponseDto> {
    return this.consentService.withdraw(account.id, dto);
  }
}
