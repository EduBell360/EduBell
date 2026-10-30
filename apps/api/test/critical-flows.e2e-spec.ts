import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { ChangeType, ConfidenceOutcome, DocumentStatus, EventType } from "@edubell/shared-types";
import { createTestApp, uniqueEmail, uniquePhoneNumber, type TestApp } from "./utils/test-app";
import { registerAndLogin, verifyAlreadyRequestedOtp } from "./utils/auth-helpers";
import { waitFor } from "./utils/wait-for";
import { buildUnrecognizedFileBuffer, buildValidPdfBuffer, buildValidPngBuffer } from "./utils/fixtures";
import { QUEUE_NAMES, QUEUE_PROVIDER, type QueueProvider } from "../src/providers/queue/queue-provider.interface";

/// Real HTTP round trips against a real (docker-compose) Postgres — see
/// test/utils/test-app.ts's doc comment for why this exists alongside the
/// FakePrismaService-backed unit tests. One coherent parent journey, in the
/// same order spec §61 lists its 19 critical flows, rather than 19 fully
/// isolated tests each paying its own app-bootstrap/account-setup cost —
/// this mirrors how this repo's own live `curl` verification walkthroughs
/// (see README §37) have exercised every part throughout the build.
describe("Critical end-to-end flows (spec §61)", () => {
  let testApp: TestApp;
  let app: INestApplication;
  let queue: QueueProvider;

  beforeAll(async () => {
    testApp = await createTestApp();
    app = testApp.app;
    queue = app.get(QUEUE_PROVIDER);
  });

  afterAll(async () => {
    await testApp.close();
  });

  // ── 1-2: Registration & OTP ──────────────────────────────────────────
  const parentPhone = uniquePhoneNumber();
  const parentEmail = uniqueEmail("parent");
  let parentToken: string;

  describe("Registration & OTP (#1-2)", () => {
    it("requests an OTP for a brand-new phone+email pair", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/auth/otp/request")
        .send({ phoneNumber: parentPhone, email: parentEmail })
        .expect(202)
        .expect((res) => expect(res.body.status).toBe("OTP_SENT"));
    });

    it("rejects verification with a wrong code, without revealing why", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/auth/otp/verify")
        .send({ phoneNumber: parentPhone, email: parentEmail, code: "000000" })
        .expect(401)
        .expect((res) => expect(res.body.message).toMatch(/invalid or expired code/i));
    });

    it("registers a brand-new account on successful verification and issues a session", async () => {
      // Reuses the code captured by the "requests an OTP" test above rather
      // than requesting a fresh one — see verifyAlreadyRequestedOtp's doc
      // comment (this route's rate limit is deliberately tight, Part 30).
      const { accessToken } = await verifyAlreadyRequestedOtp(app, testApp.otpCodes, parentPhone, parentEmail);
      parentToken = accessToken;
      expect(typeof parentToken).toBe("string");

      const profile = await request(app.getHttpServer())
        .get("/api/v1/parents/me")
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(profile.body.phoneNumber).toBe(parentPhone);
      expect(profile.body.email).toBe(parentEmail);
    });
  });

  // ── 18: Unauthorized access ──────────────────────────────────────────
  describe("Unauthorized access (#18)", () => {
    it("rejects a protected route with no bearer token at all", async () => {
      await request(app.getHttpServer()).get("/api/v1/parents/me").expect(401);
    });

    it("rejects a protected route with a garbage bearer token", async () => {
      await request(app.getHttpServer()).get("/api/v1/parents/me").set("Authorization", "Bearer not-a-real-token").expect(401);
    });

    it("never leaks another account's child by id — 404, not 403 (Business Rule 14)", async () => {
      const strangerPhone = uniquePhoneNumber();
      const strangerEmail = uniqueEmail("stranger");
      const { accessToken: strangerToken } = await registerAndLogin(app, testApp.otpCodes, strangerPhone, strangerEmail);

      const child = await request(app.getHttpServer())
        .post("/api/v1/children")
        .set("Authorization", `Bearer ${strangerToken}`)
        .send({ firstName: "NotYours" })
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/api/v1/children/${child.body.id}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ firstName: "Hijacked" })
        .expect(404);
    });
  });

  // ── 3: Add child ──────────────────────────────────────────────────────
  let amitId: string;
  let priyaId: string;

  describe("Add child (#3)", () => {
    it("creates a child scoped to the caller's account", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/children")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ firstName: "Amit" })
        .expect(201);
      amitId = res.body.id;
      expect(res.body.firstName).toBe("Amit");
      expect(res.body.status).toBe("ACTIVE");
    });

    it("creates a second child on the same account", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/children")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ firstName: "Priya" })
        .expect(201);
      priyaId = res.body.id;
    });

    it("lists both children back for the account", async () => {
      const res = await request(app.getHttpServer()).get("/api/v1/children").set("Authorization", `Bearer ${parentToken}`).expect(200);
      expect(res.body.map((c: { firstName: string }) => c.firstName).sort()).toEqual(["Amit", "Priya"]);
    });
  });

  // ── 4-6: Document upload ─────────────────────────────────────────────
  let multiEventDocumentId: string;

  describe("Document upload (#4-6)", () => {
    it("accepts a valid PDF upload, quarantines it, and queues it for scanning", async () => {
      const pdf = await buildValidPdfBuffer();
      const res = await request(app.getHttpServer())
        .post("/api/v1/documents")
        .set("Authorization", `Bearer ${parentToken}`)
        .attach("file", pdf, { filename: "circular.pdf", contentType: "application/pdf" })
        .expect(201);
      multiEventDocumentId = res.body.id;
      expect(res.body.status).toBe(DocumentStatus.SCANNING);
    });

    it("accepts a valid screenshot (PNG) upload", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/documents")
        .set("Authorization", `Bearer ${parentToken}`)
        .attach("file", buildValidPngBuffer(), { filename: "screenshot.png", contentType: "image/png" })
        .expect(201);
      expect(res.body.status).toBe(DocumentStatus.SCANNING);
    });

    it("rejects a file whose content doesn't match any supported format, before it ever reaches storage", async () => {
      const before = await request(app.getHttpServer()).get("/api/v1/documents").set("Authorization", `Bearer ${parentToken}`).expect(200);

      await request(app.getHttpServer())
        .post("/api/v1/documents")
        .set("Authorization", `Bearer ${parentToken}`)
        .attach("file", buildUnrecognizedFileBuffer(), { filename: "fake.pdf", contentType: "application/pdf" })
        .expect(400);

      const after = await request(app.getHttpServer()).get("/api/v1/documents").set("Authorization", `Bearer ${parentToken}`).expect(200);
      expect(after.body).toHaveLength(before.body.length); // nothing persisted
    });
  });

  // ── 7-9: Process document, extract multiple events, match child ─────
  describe("Document processing pipeline (#7-9)", () => {
    it("moves a document through scan-completed to PROCESSING (simulating the worker's scan callback)", async () => {
      await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, {
        documentId: multiEventDocumentId,
        accountId: "irrelevant-to-this-listener",
        scanResult: "CLEAN",
        storageKeyProcessing: `processing/${multiEventDocumentId}.pdf`,
        mimeType: "application/pdf",
        pageCount: 1,
      });

      const document = await waitFor(async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/documents/${multiEventDocumentId}`).set("Authorization", `Bearer ${parentToken}`);
        return res.body.status === DocumentStatus.PROCESSING ? res.body : undefined;
      });
      expect(document.status).toBe(DocumentStatus.PROCESSING);
    });

    it("extracts multiple candidate events, each matched to a different named child, and completes the document", async () => {
      await queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_COMPLETED, {
        documentId: multiEventDocumentId,
        accountId: "irrelevant-to-this-listener",
        status: "COMPLETED",
        ocrConfidence: 0.95,
        isAcademicallyRelevant: true,
        events: [
          { title: "Amit's Maths Exam", eventType: "EXAM", date: "2026-11-10", startTime: "09:00", confidence: 0.92, childClues: "Amit" },
          { title: "Priya's Science Exam", eventType: "EXAM", date: "2026-11-11", startTime: "09:00", confidence: 0.9, childClues: "Priya" },
        ],
        aiModel: "test",
        aiPromptVersion: "v1",
      });

      // Every AI-extracted candidate now requires explicit parent review
      // before it's a real event, regardless of confidence — a document
      // never reaches COMPLETED on its own anymore, only REVIEW_REQUIRED.
      const document = await waitFor(async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/documents/${multiEventDocumentId}`).set("Authorization", `Bearer ${parentToken}`);
        return res.body.status === DocumentStatus.REVIEW_REQUIRED ? res.body : undefined;
      });
      expect(document.status).toBe(DocumentStatus.REVIEW_REQUIRED);

      const events = await request(app.getHttpServer())
        .get(`/api/v1/events?sourceDocumentId=${multiEventDocumentId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(events.body).toHaveLength(2);
      const byTitle = Object.fromEntries(events.body.map((e: { title: string; childId: string; status: string; confidenceOutcome: string }) => [e.title, e]));
      expect(byTitle["Amit's Maths Exam"].childId).toBe(amitId);
      expect(byTitle["Priya's Science Exam"].childId).toBe(priyaId);
      expect(byTitle["Amit's Maths Exam"].status).toBe("PENDING_REVIEW");
      expect(byTitle["Amit's Maths Exam"].confidenceOutcome).toBe(ConfidenceOutcome.AUTO_ACCEPT);
    });
  });

  // ── Paste text: AI extraction from pasted text instead of a file upload ─
  let pastedTextDocumentId: string;

  describe("Paste text", () => {
    it("rejects text shorter than the minimum length", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/documents/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "short" })
        .expect(400);
    });

    it("creates a document straight at PROCESSING, skipping the scan stage entirely", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/documents/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "Amit has a Maths Exam on 12th March, report by 8am." })
        .expect(201);
      pastedTextDocumentId = res.body.id;
      expect(res.body.status).toBe(DocumentStatus.PROCESSING);
    });

    it("extracts an event and tags it with inputSource PASTED_TEXT (not DOCUMENT_UPLOAD)", async () => {
      await queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_COMPLETED, {
        documentId: pastedTextDocumentId,
        accountId: "irrelevant-to-this-listener",
        status: "COMPLETED",
        ocrConfidence: 1.0,
        isAcademicallyRelevant: true,
        events: [{ title: "Amit's Maths Exam (pasted)", eventType: "EXAM", date: "2026-03-12", startTime: "08:00", confidence: 0.92, childClues: "Amit" }],
        aiModel: "test",
        aiPromptVersion: "v1",
      });

      const document = await waitFor(async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/documents/${pastedTextDocumentId}`).set("Authorization", `Bearer ${parentToken}`);
        return res.body.status === DocumentStatus.REVIEW_REQUIRED ? res.body : undefined;
      });
      expect(document.status).toBe(DocumentStatus.REVIEW_REQUIRED);

      const events = await request(app.getHttpServer())
        .get(`/api/v1/events?sourceDocumentId=${pastedTextDocumentId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(events.body).toHaveLength(1);
      expect(events.body[0].childId).toBe(amitId);
      expect(events.body[0].inputSource).toBe("PASTED_TEXT");
    });

    it("reprocess() re-enqueues DOCUMENT_PROCESS_REQUESTED for a text document instead of failing", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/documents/${pastedTextDocumentId}/reprocess`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(res.body.status).toBe(DocumentStatus.PROCESSING);
    });

    it("an event the child-matcher can't confidently assign is still created (childId: null) — not silently dropped — and can be assigned via Review Extracted Events", async () => {
      const upload = await request(app.getHttpServer())
        .post("/api/v1/documents/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "Grandparents' Day Celebration on 13th September, 9:30 to 11:00 AM. Kindly RSVP." })
        .expect(201);
      const documentId = upload.body.id;

      await queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_COMPLETED, {
        documentId,
        accountId: "irrelevant-to-this-listener",
        status: "COMPLETED",
        ocrConfidence: 1.0,
        isAcademicallyRelevant: true,
        events: [{ title: "Grandparents' Day Celebration", eventType: "SCHOOL_EVENT", date: "2026-09-13", startTime: "09:30", endTime: "11:00", confidence: 0.95 }],
        aiModel: "test",
        aiPromptVersion: "v1",
      });

      const document = await waitFor(async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/documents/${documentId}`).set("Authorization", `Bearer ${parentToken}`);
        return res.body.status === DocumentStatus.REVIEW_REQUIRED ? res.body : undefined;
      });
      expect(document.status).toBe(DocumentStatus.REVIEW_REQUIRED);

      const events = await request(app.getHttpServer())
        .get(`/api/v1/events?sourceDocumentId=${documentId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(events.body).toHaveLength(1);
      const [candidate] = events.body;
      expect(candidate.childId).toBeNull();
      expect(candidate.status).toBe("PENDING_REVIEW");

      await request(app.getHttpServer())
        .patch(`/api/v1/events/${candidate.id}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ childId: amitId })
        .expect(200);
      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/events/${candidate.id}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.childId).toBe(amitId);
      expect(confirmed.body.status).toBe("ACTIVE");
    });
  });

  // ── 10: Review event ──────────────────────────────────────────────────
  let reviewEventId: string;
  let reviewDocumentId: string;

  describe("Review event (#10)", () => {
    it("lands a low(er)-confidence candidate as REVIEW_REQUIRED rather than auto-creating it silently", async () => {
      const upload = await request(app.getHttpServer())
        .post("/api/v1/documents")
        .set("Authorization", `Bearer ${parentToken}`)
        .attach("file", await buildValidPdfBuffer(), { filename: "blurry-notice.pdf", contentType: "application/pdf" })
        .expect(201);
      reviewDocumentId = upload.body.id;

      await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, {
        documentId: reviewDocumentId,
        accountId: "irrelevant",
        scanResult: "CLEAN",
        storageKeyProcessing: `processing/${reviewDocumentId}.pdf`,
        mimeType: "application/pdf",
        pageCount: 1,
      });
      await waitFor(async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/documents/${reviewDocumentId}`).set("Authorization", `Bearer ${parentToken}`);
        return res.body.status === DocumentStatus.PROCESSING ? res.body : undefined;
      });

      await queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_COMPLETED, {
        documentId: reviewDocumentId,
        accountId: "irrelevant",
        status: "COMPLETED",
        ocrConfidence: 0.4,
        isAcademicallyRelevant: true,
        events: [{ title: "Possible PTM", eventType: "PTM", date: "2026-11-20", confidence: 0.4, childClues: "Amit" }],
        aiModel: "test",
        aiPromptVersion: "v1",
      });

      const document = await waitFor(async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/documents/${reviewDocumentId}`).set("Authorization", `Bearer ${parentToken}`);
        return res.body.status === DocumentStatus.REVIEW_REQUIRED ? res.body : undefined;
      });
      expect(document.status).toBe(DocumentStatus.REVIEW_REQUIRED);

      const events = await request(app.getHttpServer())
        .get(`/api/v1/events?sourceDocumentId=${reviewDocumentId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(events.body).toHaveLength(1);
      expect(events.body[0].confidenceOutcome).toBe(ConfidenceOutcome.REVIEW_REQUIRED);
      reviewEventId = events.body[0].id;
    });

    it("confirming the reviewed event flips it to ACTIVE and completes the document", async () => {
      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/events/${reviewEventId}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.status).toBe("ACTIVE");

      const document = await request(app.getHttpServer()).get(`/api/v1/documents/${reviewDocumentId}`).set("Authorization", `Bearer ${parentToken}`).expect(200);
      expect(document.body.status).toBe(DocumentStatus.COMPLETED);
    });
  });

  // ── 11-13: Edit, delete, event history ───────────────────────────────
  describe("Edit event, delete event, event history (#11-13)", () => {
    it("edits an event's title and records an UPDATE history row", async () => {
      const updated = await request(app.getHttpServer())
        .patch(`/api/v1/events/${reviewEventId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ title: "Term 2 PTM (confirmed)" })
        .expect(200);
      expect(updated.body.title).toBe("Term 2 PTM (confirmed)");

      const history = await request(app.getHttpServer())
        .get(`/api/v1/event-history?eventId=${reviewEventId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      const types = history.body.map((h: { changeType: string }) => h.changeType);
      expect(types).toContain(ChangeType.CREATE);
      expect(types).toContain(ChangeType.UPDATE);
    });

    it("deletes an event (soft delete) and records a DELETE history row", async () => {
      await request(app.getHttpServer()).delete(`/api/v1/events/${reviewEventId}`).set("Authorization", `Bearer ${parentToken}`).expect(204);

      const remaining = await request(app.getHttpServer()).get("/api/v1/events").set("Authorization", `Bearer ${parentToken}`).expect(200);
      expect(remaining.body.find((e: { id: string }) => e.id === reviewEventId)).toBeUndefined();

      const history = await request(app.getHttpServer())
        .get(`/api/v1/event-history?eventId=${reviewEventId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(history.body.map((h: { changeType: string }) => h.changeType)).toContain(ChangeType.DELETE);
      // Append-only (Business Rule 7): deleting the event never deletes its history.
      expect(history.body.length).toBeGreaterThanOrEqual(3);
    });
  });

  // ── 14-15: Manual event creation ─────────────────────────────────────
  describe("Manual event creation (#14-15)", () => {
    it("creates a manual event in an allowed category", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/events")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ childId: amitId, title: "Unit Test", eventType: EventType.EXAM, startDateTime: "2026-12-01T09:00:00.000Z" })
        .expect(201);
      expect(res.body.eventType).toBe(EventType.EXAM);
      expect(res.body.createdBy).toBe("PARENT");
    });

    it("rejects a manual event in an extraction-only category (Business Rule 9)", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/events")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ childId: amitId, title: "Should be rejected", eventType: EventType.HOMEWORK })
        .expect(400);
    });
  });

  // ── 16-17: Notification preferences, WhatsApp summary ────────────────
  describe("Notifications (#16-17)", () => {
    it("reads default notification preferences and updates them", async () => {
      const before = await request(app.getHttpServer()).get("/api/v1/preferences").set("Authorization", `Bearer ${parentToken}`).expect(200);
      expect(before.body).toHaveProperty("pushEnabled");

      const updated = await request(app.getHttpServer())
        .patch("/api/v1/preferences")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ whatsappWeeklySummaryOptIn: false })
        .expect(200);
      expect(updated.body.whatsappWeeklySummaryOptIn).toBe(false);
    });

    it("running the weekly summary on demand returns a well-formed sent/skip result", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/notifications/weekly-summary/send-now")
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(202);
      expect(typeof res.body.sent).toBe("boolean");
    });
  });

  // ── 19: Admin access ──────────────────────────────────────────────────
  describe("Admin access (#19)", () => {
    it("403s a non-admin session on admin routes", async () => {
      await request(app.getHttpServer()).get("/api/v1/admin/dashboard").set("Authorization", `Bearer ${parentToken}`).expect(403);
    });

    it("200s an allow-listed admin session, returning only de-identified counts", async () => {
      // Matches ADMIN_ALLOWED_EMAILS set in jest-e2e-setup.ts.
      const { accessToken: adminToken } = await registerAndLogin(app, testApp.otpCodes, uniquePhoneNumber(), "e2e-admin@example.com");

      const dashboard = await request(app.getHttpServer()).get("/api/v1/admin/dashboard").set("Authorization", `Bearer ${adminToken}`).expect(200);
      expect(dashboard.body.accounts.total).toBeGreaterThan(0);
      expect(JSON.stringify(dashboard.body)).not.toMatch(new RegExp(parentPhone.replace("+", "\\+")));

      await request(app.getHttpServer()).get("/api/v1/analytics/aggregate").set("Authorization", `Bearer ${adminToken}`).expect(200);

      // Part 30 authorization re-audit regression check: writing to the
      // shared schools reference table is admin-only, reading it isn't.
      await request(app.getHttpServer())
        .post("/api/v1/schools")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ name: "Should Be Rejected School" })
        .expect(403);
      await request(app.getHttpServer())
        .post("/api/v1/schools")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "Greenfield Public School" })
        .expect(201);
      await request(app.getHttpServer()).get("/api/v1/schools").set("Authorization", `Bearer ${parentToken}`).expect(200);
    });
  });
});
