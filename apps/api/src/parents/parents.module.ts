import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ChildrenModule } from "../children/children.module";
import { UploadsModule } from "../uploads/uploads.module";
import { AuditLogModule } from "../audit/audit-log.module";
import { ParentsController } from "./parents.controller";
import { ParentsService } from "./parents.service";

@Module({
  imports: [AuthModule, ChildrenModule, UploadsModule, AuditLogModule],
  controllers: [ParentsController],
  providers: [ParentsService],
  exports: [ParentsService],
})
export class ParentsModule {}
