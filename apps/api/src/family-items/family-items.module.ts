import { Module } from "@nestjs/common";
import { UploadsModule } from "../uploads/uploads.module";
import { FamilyItemsController } from "./family-items.controller";
import { FamilyItemsService } from "./family-items.service";
import { ReviewQuestionsService } from "./review-questions.service";

@Module({
  imports: [UploadsModule],
  controllers: [FamilyItemsController],
  providers: [FamilyItemsService, ReviewQuestionsService],
  exports: [FamilyItemsService, ReviewQuestionsService],
})
export class FamilyItemsModule {}
