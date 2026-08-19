import { Module } from "@nestjs/common";
import { ChildrenModule } from "../children/children.module";
import { DocumentsModule } from "../documents/documents.module";
import { AuditLogModule } from "../audit/audit-log.module";
import { ParentsController } from "./parents.controller";
import { ParentsService } from "./parents.service";

@Module({
  imports: [ChildrenModule, DocumentsModule, AuditLogModule],
  controllers: [ParentsController],
  providers: [ParentsService],
  exports: [ParentsService],
})
export class ParentsModule {}
