import { Module } from "@nestjs/common";
import { AuditLogModule } from "../audit/audit-log.module";
import { AuthModule } from "../auth/auth.module";
import { ProvidersModule } from "../providers/providers.module";
import { FamilyController } from "./family.controller";
import { FamilyService } from "./family.service";

@Module({
  imports: [AuditLogModule, AuthModule, ProvidersModule],
  controllers: [FamilyController],
  providers: [FamilyService],
})
export class FamilyModule {}
