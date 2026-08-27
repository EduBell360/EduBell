import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AdminAiQualityService } from "./admin-ai-quality.service";
import {
  AiQualityConfidenceDistributionDto,
  AiQualityCorrectionRateDto,
  AiQualityFailureRateDto,
  AiQualityFunnelDto,
  AiQualityQueryDto,
} from "./dto/ai-quality.dto";

/// AI Quality (Phase 3, Module 5). Every route resolves its own AdminGuard
/// explicitly (never inherited) per the plan's module layout convention.
/// Entirely read-only, aggregate-only data — no route here is audited
/// (matches Events' and Documents'-list-routes' own "routine browsing"
/// carve-out; nothing here is a sensitive per-account read the way
/// Documents' signed-URL route is).
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/ai-quality", version: "1" })
export class AdminAiQualityController {
  constructor(private readonly adminAiQualityService: AdminAiQualityService) {}

  @Get("funnel")
  @ApiOkResponse({ type: AiQualityFunnelDto })
  getFunnel(@Query() query: AiQualityQueryDto): Promise<AiQualityFunnelDto> {
    return this.adminAiQualityService.getFunnel(query);
  }

  @Get("confidence-distribution")
  @ApiOkResponse({ type: AiQualityConfidenceDistributionDto })
  getConfidenceDistribution(@Query() query: AiQualityQueryDto): Promise<AiQualityConfidenceDistributionDto> {
    return this.adminAiQualityService.getConfidenceDistribution(query);
  }

  @Get("parent-correction-rate")
  @ApiOkResponse({ type: AiQualityCorrectionRateDto })
  getParentCorrectionRate(@Query() query: AiQualityQueryDto): Promise<AiQualityCorrectionRateDto> {
    return this.adminAiQualityService.getParentCorrectionRate(query);
  }

  @Get("failure-rates")
  @ApiOkResponse({ type: AiQualityFailureRateDto })
  getFailureRates(@Query() query: AiQualityQueryDto): Promise<AiQualityFailureRateDto> {
    return this.adminAiQualityService.getFailureRates(query);
  }
}
