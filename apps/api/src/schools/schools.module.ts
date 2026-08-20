import { Module } from "@nestjs/common";
import { AdminGuard } from "../admin/guards/admin.guard";
import { SchoolsController } from "./schools.controller";
import { SchoolsService } from "./schools.service";

@Module({
  controllers: [SchoolsController],
  providers: [SchoolsService, AdminGuard],
  exports: [SchoolsService],
})
export class SchoolsModule {}
