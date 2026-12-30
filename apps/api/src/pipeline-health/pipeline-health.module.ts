import { Module } from "@nestjs/common";
import { PipelineHealthService } from "./pipeline-health.service";

@Module({
  providers: [PipelineHealthService],
})
export class PipelineHealthModule {}
