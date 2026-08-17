import { Controller, Get, Param } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { DocumentsService } from "./documents.service";

/// File-upload endpoint (multipart handling via multer) is added in Part 15
/// alongside the real validation pipeline — deliberately not stubbed here to
/// avoid wiring an interceptor that does nothing yet.
@ApiTags("documents")
@Controller({ path: "documents", version: "1" })
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  findAll(@CurrentAccount() account: AccountContext) {
    return this.documentsService.findAllForAccount(account.id);
  }

  @Get(":id")
  findOne(@CurrentAccount() account: AccountContext, @Param("id") id: string) {
    return this.documentsService.findOneForAccount(account.id, id);
  }
}
