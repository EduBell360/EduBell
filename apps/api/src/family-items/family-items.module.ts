import { Module } from "@nestjs/common";
import { FamilyItemsController } from "./family-items.controller";
import { FamilyItemsService } from "./family-items.service";
import { ReviewQuestionsService } from "./review-questions.service";

@Module({
  controllers: [FamilyItemsController],
  providers: [FamilyItemsService, ReviewQuestionsService],
  exports: [FamilyItemsService, ReviewQuestionsService],
})
export class FamilyItemsModule {}
