import { FakePrismaService } from "../../database/test-prisma.helper";
import { AdminAiQualityService } from "./admin-ai-quality.service";

function buildService() {
  const prisma = new FakePrismaService();
  const service = new AdminAiQualityService(prisma as never);
  return { service, prisma };
}

async function seedJob(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.documentProcessingJob.create({
    data: {
      documentId: "doc-1",
      stage: "OCR",
      attemptCount: 1,
      status: "COMPLETED",
      errorMessage: null,
      ocrConfidence: null,
      aiModel: null,
      aiPromptVersion: null,
      aiSchemaVersion: null,
      startedAt: new Date(),
      completedAt: new Date(),
      ...overrides,
    } as never,
  });
}

async function seedEvent(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.event.create({
    data: {
      childId: "child-1",
      title: "Maths Exam",
      eventType: "EXAM",
      startDateTime: null,
      endDateTime: null,
      deadline: null,
      description: null,
      location: null,
      sourceDocumentId: null,
      sourcePageNumber: null,
      extractionConfidence: null,
      confidenceOutcome: null,
      confidenceReasons: [],
      createdBy: "SYSTEM",
      inputSource: "DOCUMENT_UPLOAD",
      origin: "UNKNOWN",
      processingMethod: "HYBRID",
      updatedBy: "SYSTEM",
      status: "ACTIVE",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

describe("AdminAiQualityService", () => {
  describe("getFunnel", () => {
    it("counts completed/failed/skipped per stage, zero-filling stages with no rows, in a fixed stage order", async () => {
      const { service, prisma } = buildService();
      await seedJob(prisma, { stage: "SCAN", status: "COMPLETED" });
      await seedJob(prisma, { stage: "SCAN", status: "COMPLETED" });
      await seedJob(prisma, { stage: "SCAN", status: "FAILED" });
      await seedJob(prisma, { stage: "OCR", status: "COMPLETED" });
      await seedJob(prisma, { stage: "CHILD_MATCH", status: "SKIPPED" });
      // no AI_EXTRACT/BUSINESS_RULES rows seeded at all

      const funnel = await service.getFunnel({});

      expect(funnel.stages.map((s) => s.stage)).toEqual(["SCAN", "OCR", "AI_EXTRACT", "CHILD_MATCH", "BUSINESS_RULES"]);

      const scan = funnel.stages.find((s) => s.stage === "SCAN")!;
      expect(scan).toEqual({ stage: "SCAN", completed: 2, failed: 1, skipped: 0, total: 3 });

      const childMatch = funnel.stages.find((s) => s.stage === "CHILD_MATCH")!;
      expect(childMatch).toEqual({ stage: "CHILD_MATCH", completed: 0, failed: 0, skipped: 1, total: 1 });

      const aiExtract = funnel.stages.find((s) => s.stage === "AI_EXTRACT")!;
      expect(aiExtract).toEqual({ stage: "AI_EXTRACT", completed: 0, failed: 0, skipped: 0, total: 0 });
    });

    it("restricts to the given date window when from/to are supplied", async () => {
      const { service, prisma } = buildService();
      await seedJob(prisma, { stage: "SCAN", status: "COMPLETED", createdAt: new Date("2026-01-01T00:00:00.000Z") });
      await seedJob(prisma, { stage: "SCAN", status: "COMPLETED", createdAt: new Date("2026-06-01T00:00:00.000Z") });

      const funnel = await service.getFunnel({ from: "2026-05-01T00:00:00.000Z", to: "2026-07-01T00:00:00.000Z" });

      expect(funnel.stages.find((s) => s.stage === "SCAN")!.completed).toBe(1);
    });
  });

  describe("getFailureRates", () => {
    it("computes failed/total per stage, 0 when a stage has no rows at all", async () => {
      const { service, prisma } = buildService();
      await seedJob(prisma, { stage: "OCR", status: "COMPLETED" });
      await seedJob(prisma, { stage: "OCR", status: "COMPLETED" });
      await seedJob(prisma, { stage: "OCR", status: "FAILED" });

      const result = await service.getFailureRates({});

      const ocr = result.stages.find((s) => s.stage === "OCR")!;
      expect(ocr.failed).toBe(1);
      expect(ocr.total).toBe(3);
      expect(ocr.failureRate).toBeCloseTo(1 / 3);

      const businessRules = result.stages.find((s) => s.stage === "BUSINESS_RULES")!;
      expect(businessRules).toEqual({ stage: "BUSINESS_RULES", failed: 0, total: 0, failureRate: 0 });
    });
  });

  describe("getConfidenceDistribution", () => {
    it("buckets by [min,max) except the last bucket, which is [min,max] inclusive, and ignores null confidence", async () => {
      const { service, prisma } = buildService();
      await seedEvent(prisma, { extractionConfidence: 0 }); // bucket 1 lower edge
      await seedEvent(prisma, { extractionConfidence: 0.49 }); // bucket 1
      await seedEvent(prisma, { extractionConfidence: 0.5 }); // exactly on boundary -> bucket 2 (lower bound wins)
      await seedEvent(prisma, { extractionConfidence: 0.69 }); // bucket 2
      await seedEvent(prisma, { extractionConfidence: 0.7 }); // boundary -> bucket 3
      await seedEvent(prisma, { extractionConfidence: 0.89 }); // bucket 3
      await seedEvent(prisma, { extractionConfidence: 0.9 }); // boundary -> bucket 4
      await seedEvent(prisma, { extractionConfidence: 1.0 }); // upper edge, inclusive on the last bucket
      await seedEvent(prisma, { extractionConfidence: null }); // excluded entirely

      const result = await service.getConfidenceDistribution({});

      expect(result.totalEvents).toBe(8); // the null-confidence event is excluded
      const byLabel = Object.fromEntries(result.buckets.map((b) => [b.label, b.count]));
      expect(byLabel["0.0–0.5"]).toBe(2);
      expect(byLabel["0.5–0.7"]).toBe(2);
      expect(byLabel["0.7–0.9"]).toBe(2);
      expect(byLabel["0.9–1.0"]).toBe(2);
    });

    it("returns all-zero buckets and totalEvents 0 when no event has a confidence score", async () => {
      const { service, prisma } = buildService();
      await seedEvent(prisma, { extractionConfidence: null });

      const result = await service.getConfidenceDistribution({});

      expect(result.totalEvents).toBe(0);
      expect(result.buckets.every((b) => b.count === 0)).toBe(true);
    });
  });

  describe("getParentCorrectionRate", () => {
    it("computes numerator/denominator/rate over SYSTEM-created events, PARENT-updated as the numerator", async () => {
      const { service, prisma } = buildService();
      await seedEvent(prisma, { createdBy: "SYSTEM", updatedBy: "PARENT" }); // corrected
      await seedEvent(prisma, { createdBy: "SYSTEM", updatedBy: "SYSTEM" }); // not corrected
      await seedEvent(prisma, { createdBy: "SYSTEM", updatedBy: "SYSTEM" }); // not corrected
      await seedEvent(prisma, { createdBy: "PARENT", updatedBy: "PARENT" }); // irrelevant: not AI-created

      const result = await service.getParentCorrectionRate({});

      expect(result.denominator).toBe(3);
      expect(result.numerator).toBe(1);
      expect(result.rate).toBeCloseTo(1 / 3);
    });

    it("returns rate 0 (never NaN/Infinity) when there are no SYSTEM-created events at all", async () => {
      const { service, prisma } = buildService();
      await seedEvent(prisma, { createdBy: "PARENT", updatedBy: "PARENT" });

      const result = await service.getParentCorrectionRate({});

      expect(result.denominator).toBe(0);
      expect(result.numerator).toBe(0);
      expect(result.rate).toBe(0);
    });

    it("builds examples only from PARENT/UPDATE history rows on SYSTEM-created events, excluding confidenceOutcome changes", async () => {
      const { service, prisma } = buildService();
      const systemEvent = await seedEvent(prisma, { title: "Amit's Exam", createdBy: "SYSTEM", updatedBy: "PARENT" });
      const parentEvent = await seedEvent(prisma, { title: "Manually added PTM", createdBy: "PARENT", updatedBy: "PARENT" });

      // A real correction: should appear.
      await prisma.eventChangeHistory.create({
        data: {
          eventId: systemEvent.id,
          changedBy: "PARENT",
          changeType: "UPDATE",
          fieldName: "title",
          oldValue: "Maths Exam",
          newValue: "Amit's Exam",
        } as never,
      });
      // A confidenceOutcome-only change: excluded even though it's PARENT/UPDATE.
      await prisma.eventChangeHistory.create({
        data: {
          eventId: systemEvent.id,
          changedBy: "PARENT",
          changeType: "UPDATE",
          fieldName: "confidenceOutcome",
          oldValue: "REVIEW_REQUIRED",
          newValue: "AUTO_ACCEPT",
        } as never,
      });
      // A SYSTEM-authored change on the same event: excluded (not parent-authored).
      await prisma.eventChangeHistory.create({
        data: {
          eventId: systemEvent.id,
          changedBy: "SYSTEM",
          changeType: "CREATE",
          fieldName: null,
          oldValue: null,
          newValue: null,
        } as never,
      });
      // A PARENT/UPDATE change, but on a parent-created event: excluded.
      await prisma.eventChangeHistory.create({
        data: {
          eventId: parentEvent.id,
          changedBy: "PARENT",
          changeType: "UPDATE",
          fieldName: "location",
          oldValue: "Room 1",
          newValue: "Room 2",
        } as never,
      });

      const result = await service.getParentCorrectionRate({});

      expect(result.examples).toHaveLength(1);
      expect(result.examples[0]).toMatchObject({
        eventId: systemEvent.id,
        eventTitle: "Amit's Exam",
        fieldName: "title",
        oldValue: "Maths Exam",
        newValue: "Amit's Exam",
      });
    });
  });
});
