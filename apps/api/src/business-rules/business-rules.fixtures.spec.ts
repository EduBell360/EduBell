import * as fs from "fs";
import * as path from "path";
import { FakePrismaService } from "../database/test-prisma.helper";
import { fakeAppConfigService } from "../config/test-config.helper";
import { EventHistoryService } from "../event-history/event-history.service";
import { BusinessRulesService } from "./business-rules.service";
import type { CandidateEventPayload, DocumentProcessCompletedPayload } from "./document-process-completed.payload";

/// AI/OCR contract tests over the shared fixture library (Part 24, spec
/// §58/§61) — the same 14 golden files apps/document-worker's
/// test_fixture_documents.py validates for AI-schema conformance are fed
/// here through the *other* half of the contract: BusinessRulesService,
/// exactly as if each fixture's `ai` block had arrived as a real
/// DOCUMENT_PROCESS_COMPLETED queue message. See
/// /fixtures/ai-documents/README.md for why this library lives outside
/// both app trees rather than being duplicated per-runtime.
const FIXTURES_DIR = path.join(__dirname, "..", "..", "..", "..", "fixtures", "ai-documents");

interface FixtureChild {
  firstName: string;
  lastName: string | null;
  grade: string | null;
}

interface Fixture {
  documentType: string;
  description: string;
  ocr: { text: string; confidence: number };
  ai: { isAcademicallyRelevant: boolean; events: CandidateEventPayload[] };
  children: FixtureChild[];
  expected: {
    documentStatus: "COMPLETED" | "REVIEW_REQUIRED" | "REJECTED" | "FAILED";
    eventsCreatedCount: number;
    eventOutcomes: string[];
    notes: string;
  };
}

interface ManifestEntry {
  id: number;
  documentType: string;
  file: string;
}

function loadManifest(): ManifestEntry[] {
  const raw = fs.readFileSync(path.join(FIXTURES_DIR, "manifest.json"), "utf-8");
  return JSON.parse(raw).fixtures;
}

function loadFixture(file: string): Fixture {
  const raw = fs.readFileSync(path.join(FIXTURES_DIR, file), "utf-8");
  return JSON.parse(raw);
}

const MANIFEST = loadManifest();
const ACCOUNT_ID = "aaaaaaaa-0000-0000-0000-000000000099";

function buildService() {
  const prisma = new FakePrismaService();
  const eventHistory = new EventHistoryService(prisma as never);
  const config = fakeAppConfigService({
    CONFIDENCE_AUTO_ACCEPT_MIN: 0.8,
    CONFIDENCE_REVIEW_MIN: 0.4,
    AI_PROMPT_SCHEMA_VERSION: "v1",
  } as never);
  const notifications = { notifyDocumentReadyForReview: jest.fn() };
  const service = new BusinessRulesService(prisma as never, eventHistory, config, notifications as never);
  return { service, prisma, notifications };
}

async function seedDocument(prisma: FakePrismaService) {
  return prisma.document.create({
    data: {
      accountId: ACCOUNT_ID,
      originalFilename: "fixture.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100n,
      contentHash: `hash-${Math.random()}`,
      storageKeyQuarantine: null,
      storageKeyProcessing: "processing/acc/doc.pdf",
      storageKeyCanonical: null,
      status: "PROCESSING",
      rejectionReason: null,
      pageCount: 1,
      deletedAt: null,
    } as never,
  });
}

async function seedChildren(prisma: FakePrismaService, children: FixtureChild[]) {
  const seeded = [];
  for (const child of children) {
    seeded.push(
      await prisma.child.create({
        data: {
          accountId: ACCOUNT_ID,
          firstName: child.firstName,
          lastName: child.lastName,
          dateOfBirth: null,
          grade: child.grade,
          schoolId: null,
          status: "ACTIVE",
          deletedAt: null,
        } as never,
      }),
    );
  }
  return seeded;
}

function toPayload(documentId: string, fixture: Fixture): DocumentProcessCompletedPayload {
  return {
    documentId,
    accountId: ACCOUNT_ID,
    status: "COMPLETED",
    ocrConfidence: fixture.ocr.confidence,
    isAcademicallyRelevant: fixture.ai.isAcademicallyRelevant,
    events: fixture.ai.events,
    aiModel: "fixture",
    aiPromptVersion: "v1",
  };
}

describe("BusinessRulesService against the shared AI/OCR fixture library", () => {
  it("covers exactly the 14 scenarios spec §58 requires", () => {
    expect(MANIFEST).toHaveLength(14);
  });

  it.each(MANIFEST.map((entry) => [entry.documentType, entry.file] as const))(
    "%s (%s) produces the expected document status and event outcomes",
    async (_documentType, file) => {
      const fixture = loadFixture(file);
      const { service, prisma } = buildService();
      const document = await seedDocument(prisma);
      await seedChildren(prisma, fixture.children);

      await service.handleProcessCompleted(toPayload(document.id, fixture));

      const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
      expect(updatedDoc!.status).toBe(fixture.expected.documentStatus);

      const createdEvents = prisma.event._all().filter((event) => event.sourceDocumentId === document.id);
      expect(createdEvents).toHaveLength(fixture.expected.eventsCreatedCount);
      expect(createdEvents.map((event) => event.confidenceOutcome)).toEqual(fixture.expected.eventOutcomes);
    },
  );
});
