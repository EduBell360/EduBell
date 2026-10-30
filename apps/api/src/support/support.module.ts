import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { SupportController } from "./support.controller";
import { SupportService } from "./support.service";

@Module({
  imports: [ProvidersModule],
  controllers: [SupportController],
  providers: [SupportService],
})
export class SupportModule {}
