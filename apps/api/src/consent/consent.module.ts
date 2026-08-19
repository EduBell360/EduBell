import { Module } from "@nestjs/common";
import { AuditLogModule } from "../audit/audit-log.module";
import { ConsentController } from "./consent.controller";
import { ConsentService } from "./consent.service";

@Module({
  imports: [AuditLogModule],
  controllers: [ConsentController],
  providers: [ConsentService],
  exports: [ConsentService],
})
export class ConsentModule {}
