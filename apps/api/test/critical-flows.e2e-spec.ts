import { createHash } from "node:crypto";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { PrismaService } from "../src/database/prisma.service";
import { createTestApp, putViaSignedUrl, uniqueEmail, uniquePhoneNumber, type TestApp } from "./utils/test-app";
import { registerAndLogin, verifyAlreadyRequestedOtp } from "./utils/auth-helpers";
import { waitFor } from "./utils/wait-for";
import { buildExtractionItem, buildExtractionResponse, buildUnrecognizedFileBuffer, buildValidPdfBuffer, buildValidPngBuffer, futureDateString } from "./utils/fixtures";

/// Real HTTP round trips against a real (docker-compose) Postgres — see
/// test/utils/test-app.ts's doc comment for why this exists alongside the
/// FakePrismaService-backed unit tests. One coherent parent journey through
/// the Document Engine rewrite's own surface (brief §5's upload -> extract
/// -> review pipeline replaces the old Document/Event flow outright, brief
/// §2/§17) rather than 19 fully isolated tests each paying its own
/// app-bootstrap/account-setup cost.
///
/// DOCUMENT_AI_PROVIDER is overridden (see test-app.ts's queueAiExtraction)
/// with a FIFO queue of canned responses, so every extraction outcome here
/// is deterministic and never calls a real Claude API — malware scanning
/// (ClamAV) and Postgres are the only real external dependencies, per
/// jest-e2e-setup.ts.
describe("Critical end-to-end flows (Document Engine)", () => {
  let testApp: TestApp;
  let app: INestApplication;

  beforeAll(async () => {
    testApp = await createTestApp();
    app = testApp.app;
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

  // ── Unauthorized access ───────────────────────────────────────────────
  const strangerEmail = uniqueEmail("stranger");
  let strangerToken: string;

  describe("Unauthorized access", () => {
    it("rejects a protected route with no bearer token at all", async () => {
      await request(app.getHttpServer()).get("/api/v1/parents/me").expect(401);
    });

    it("rejects a protected route with a garbage bearer token", async () => {
      await request(app.getHttpServer()).get("/api/v1/parents/me").set("Authorization", "Bearer not-a-real-token").expect(401);
    });

    it("never leaks another account's child by id — 404, not 403 (Business Rule 14)", async () => {
      const strangerPhone = uniquePhoneNumber();
      strangerToken = (await registerAndLogin(app, testApp.otpCodes, strangerPhone, strangerEmail)).accessToken;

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
        .send({ firstName: "Amit", grade: "5" })
        .expect(201);
      amitId = res.body.id;
      expect(res.body.firstName).toBe("Amit");
      expect(res.body.status).toBe("ACTIVE");
    });

    it("creates a second child on the same account", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/children")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ firstName: "Priya", grade: "6" })
        .expect(201);
      priyaId = res.body.id;
    });

    it("lists both children back for the account", async () => {
      const res = await request(app.getHttpServer()).get("/api/v1/children").set("Authorization", `Bearer ${parentToken}`).expect(200);
      expect(res.body.map((c: { firstName: string }) => c.firstName).sort()).toEqual(["Amit", "Priya"]);
    });
  });

  describe("Two parents, one family", () => {
    it("a parent who joined sees and edits the family's children, but keeps their own profile and settings", async () => {
      const email = strangerEmail;
      const as = (token: string) => ({
        get: (path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).expect(200),
        patch: (path: string, body: object) => request(app.getHttpServer()).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
        post: (path: string, body: object) => request(app.getHttpServer()).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
      });
      const [owner, spouse] = [as(parentToken), as(strangerToken)];
      expect((await spouse.get("/children")).body).toMatchObject([{ firstName: "NotYours" }]);

      const prisma = app.get(PrismaService);
      const ownerId = (await owner.get("/parents/me")).body.id as string;
      await prisma.account.update({ where: { email }, data: { familyId: ownerId } });

      expect((await spouse.get("/children")).body.map((c: { id: string }) => c.id).sort()).toEqual([amitId, priyaId].sort());
      await spouse.patch(`/children/${amitId}`, { grade: "5" }).expect(200);
      const item = await spouse.post("/family-items", { itemType: "event", title: "Added by the spouse" }).expect(201);
      await owner.get(`/family-items/${item.body.id}`);

      await spouse.patch("/preferences", { pushEnabled: false }).expect(200);
      expect((await owner.get("/preferences")).body.pushEnabled).toBe(true);
      expect((await spouse.get("/parents/me")).body.email).toBe(email);

      await spouse.patch("/parents/me", { relation: "GRANDMOTHER" }).expect(200);
      expect((await spouse.get("/parents/me")).body.relation).toBe("GRANDMOTHER");
      expect((await owner.get("/parents/me")).body.relation).toBeNull();
      await spouse.patch("/parents/me", { relation: "ROBOT" }).expect(400);

      // A new email takes the code sent to it.
      const newEmail = uniqueEmail("spouse-new");
      await spouse.patch("/parents/me", { email: newEmail }).expect(400);
      await spouse.post("/parents/me/email", { email: newEmail }).expect(202);
      await spouse.post("/parents/me/email/confirm", { email: newEmail, code: testApp.otpCodes.get(newEmail) }).expect(200);
      expect((await spouse.get("/parents/me")).body.email).toBe(newEmail);

      await owner.get("/parents/me").expect((res) => expect(res.body.email).toBe(parentEmail));
      await request(app.getHttpServer()).delete(`/api/v1/family-items/${item.body.id}`).set("Authorization", `Bearer ${strangerToken}`).expect(204);
    });

    it("inviting, joining, removing and leaving", async () => {
      const call = (token: string) => (method: "get" | "post" | "delete", path: string, body?: object) =>
        request(app.getHttpServer())[method](`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body);
      const [owner, spouse] = [call(parentToken), call(strangerToken)];
      const prisma = app.get(PrismaService);
      const { email, id: spouseId } = (await spouse("get", "/parents/me")).body as { email: string; id: string };
      const invite = async () => {
        const res = await owner("post", "/family/invites", { email: email.toUpperCase() }).expect(201);
        return res.body.invites[0].id as string;
      };

      await owner("post", "/family/leave").expect(400);
      await spouse("post", "/family/invites", { email: uniqueEmail("friend") }).expect(403);
      await spouse("post", "/family/leave").expect(204);
      const own = (await spouse("get", "/children")).body as { id: string; firstName: string }[];
      expect(own).toMatchObject([{ firstName: "NotYours" }]);

      // An account with children of its own can't join before seeing what will be merged.
      let id = await invite();
      expect((await spouse("get", "/family/invitations")).body).toMatchObject([{ id, needsCode: false, needsMerge: true, blockedReason: null }]);
      await spouse("post", `/family/invitations/${id}/accept`, {}).expect(409);
      await spouse("delete", `/children/${own[0].id}`).expect(204);

      // Only the invited email can see or use an invite.
      expect((await owner("get", "/family/invitations")).body).toEqual([]);
      await owner("post", `/family/invitations/${id}/accept`, {}).expect(404);

      // An email that was never proved needs the code sent to it.
      await prisma.account.update({ where: { id: spouseId }, data: { emailVerifiedAt: null } });
      await spouse("post", `/family/invitations/${id}/accept`, {}).expect(403);
      await spouse("get", `/family/invitations/${id}/merge-summary`).expect(403);
      await spouse("post", `/family/invitations/${id}/code`).expect(202);
      await spouse("post", `/family/invitations/${id}/verify`, { code: "000000" }).expect(400);
      await spouse("post", `/family/invitations/${id}/verify`, { code: testApp.otpCodes.get(email) }).expect(204);
      const joined = await spouse("post", `/family/invitations/${id}/accept`, {}).expect(200);
      expect(joined.body).toMatchObject({ adults: [{ isOwner: true, isYou: false }, { isOwner: false, isYou: true }], invites: [] });
      expect((await spouse("get", "/children")).body).toHaveLength(2);
      await spouse("post", `/family/invitations/${id}/accept`, {}).expect(404);

      // Removed: access ends with the next request.
      await spouse("delete", `/family/adults/${spouseId}`).expect(403);
      await owner("delete", `/family/adults/${spouseId}`).expect(204);
      expect((await spouse("get", "/children")).body).toEqual([]);
      await spouse("get", `/children/${amitId}`).expect(404);

      // Cancelled, replaced and expired invites don't work.
      id = await invite();
      await owner("delete", `/family/invites/${id}`).expect(204);
      await spouse("post", `/family/invitations/${id}/accept`, {}).expect(404);
      const replaced = await invite();
      id = await invite();
      await spouse("post", `/family/invitations/${replaced}/accept`, {}).expect(404);
      await prisma.familyInvite.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await spouse("post", `/family/invitations/${id}/accept`, {}).expect(404);

      await spouse("post", `/family/invitations/${await invite()}/accept`, {}).expect(200);
    });
  });

  // ── 4-6: Upload intake (brief §5 stages 1-3) ─────────────────────────
  describe("Upload intake (#4-6)", () => {
    it("requests an upload URL, PUTs the file directly to storage, and confirms it into PROCESSING", async () => {
      const pdf = await buildValidPdfBuffer();
      const contentHash = createHash("sha256").update(pdf).digest("hex");

      const requested = await request(app.getHttpServer())
        .post("/api/v1/uploads/request")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ contentHash, originalFilename: "circular.pdf", mimeType: "application/pdf", sizeBytes: pdf.length })
        .expect(201);
      expect(requested.body.alreadyUploaded).toBe(false);

      await putViaSignedUrl(app, requested.body.uploadUrl, pdf, "application/pdf");

      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/uploads/${requested.body.uploadId}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.status).toBe("PROCESSING");
    });

    it("accepts a valid screenshot (PNG) upload the same way", async () => {
      const png = buildValidPngBuffer();
      const contentHash = createHash("sha256").update(png).digest("hex");

      const requested = await request(app.getHttpServer())
        .post("/api/v1/uploads/request")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ contentHash, originalFilename: "screenshot.png", mimeType: "image/png", sizeBytes: png.length })
        .expect(201);
      await putViaSignedUrl(app, requested.body.uploadUrl, png, "image/png");

      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/uploads/${requested.body.uploadId}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.status).toBe("PROCESSING");
    });

    it("rejects a file whose content doesn't match its declared type — confirmUpload marks it REJECTED, never COMPLETED", async () => {
      const fake = buildUnrecognizedFileBuffer();
      const contentHash = createHash("sha256").update(fake).digest("hex");

      const requested = await request(app.getHttpServer())
        .post("/api/v1/uploads/request")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ contentHash, originalFilename: "fake.pdf", mimeType: "application/pdf", sizeBytes: fake.length })
        .expect(201);
      await putViaSignedUrl(app, requested.body.uploadUrl, fake, "application/pdf");

      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/uploads/${requested.body.uploadId}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.status).toBe("REJECTED");
      expect(confirmed.body.rejectionReason).toBeTruthy();
    });
  });

  // ── 7-9: Extraction pipeline, multiple items matched to different children ─
  let multiItemUploadId: string;

  describe("Extraction pipeline (#7-9)", () => {
    it("extracts multiple candidate items, each matched to a different child by grade, and reaches REVIEW_REQUIRED", async () => {
      const pdf = await buildValidPdfBuffer();
      const contentHash = createHash("sha256").update(pdf).digest("hex");

      const requested = await request(app.getHttpServer())
        .post("/api/v1/uploads/request")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ contentHash, originalFilename: "multi-circular.pdf", mimeType: "application/pdf", sizeBytes: pdf.length })
        .expect(201);
      multiItemUploadId = requested.body.uploadId;
      await putViaSignedUrl(app, requested.body.uploadUrl, pdf, "application/pdf");

      testApp.queueAiExtraction(
        buildExtractionResponse({
          items: [
            buildExtractionItem({
              title: "Amit's Maths Exam",
              audience: { school_section_label: null, grades: ["5"], sections: [] },
              date_start: futureDateString(20),
              time: "09:00",
            }),
            buildExtractionItem({
              title: "Priya's Science Exam",
              audience: { school_section_label: null, grades: ["6"], sections: [] },
              date_start: futureDateString(21),
              time: "09:00",
            }),
          ],
        }),
      );

      await request(app.getHttpServer())
        .post(`/api/v1/uploads/${multiItemUploadId}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);

      const upload = await waitFor(async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/uploads/${multiItemUploadId}`).set("Authorization", `Bearer ${parentToken}`);
        return res.body.status === "REVIEW_REQUIRED" ? res.body : undefined;
      });
      expect(upload.status).toBe("REVIEW_REQUIRED");

      const items = await request(app.getHttpServer())
        .get(`/api/v1/family-items?uploadId=${multiItemUploadId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(items.body).toHaveLength(2);
      const byTitle = Object.fromEntries(items.body.map((i: { title: string; childId: string; reviewStatus: string }) => [i.title, i]));
      expect(byTitle["Amit's Maths Exam"].childId).toBe(amitId);
      expect(byTitle["Priya's Science Exam"].childId).toBe(priyaId);
      expect(byTitle["Amit's Maths Exam"].reviewStatus).toBe("PENDING_REVIEW");
    });
  });

  // ── Paste text: AI extraction from pasted text instead of a file upload ─
  describe("Paste text", () => {
    it("rejects text shorter than the minimum length", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/uploads/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "short" })
        .expect(400);
    });

    it("creates an upload straight at PROCESSING, skipping the scan stage, and extracts a matched item", async () => {
      testApp.queueAiExtraction(
        buildExtractionResponse({
          items: [
            buildExtractionItem({
              title: "Amit's Maths Exam (pasted)",
              audience: { school_section_label: null, grades: ["5"], sections: [] },
              date_start: futureDateString(10),
              time: "08:00",
            }),
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .post("/api/v1/uploads/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "Amit has a Maths Exam on 12th March, report by 8am." })
        .expect(201);
      expect(res.body.status).toBe("PROCESSING");
      const uploadId = res.body.uploadId ?? res.body.id;

      const upload = await waitFor(async () => {
        const got = await request(app.getHttpServer()).get(`/api/v1/uploads/${uploadId}`).set("Authorization", `Bearer ${parentToken}`);
        return got.body.status === "REVIEW_REQUIRED" ? got.body : undefined;
      });
      expect(upload.status).toBe("REVIEW_REQUIRED");

      const items = await request(app.getHttpServer())
        .get(`/api/v1/family-items?uploadId=${uploadId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(items.body).toHaveLength(1);
      expect(items.body[0].childId).toBe(amitId);
    });

    it("D18: an item with a genuinely empty audience is whole-family (childId null) and confirmable directly, no review question raised", async () => {
      testApp.queueAiExtraction(
        buildExtractionResponse({
          items: [
            buildExtractionItem({
              title: "Grandparents' Day Celebration",
              item_type: "event",
              audience: { school_section_label: null, grades: [], sections: [] },
              date_start: futureDateString(15),
              time: "09:30",
            }),
          ],
        }),
      );

      const upload = await request(app.getHttpServer())
        .post("/api/v1/uploads/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "Grandparents' Day Celebration on 13th September, 9:30 to 11:00 AM. Kindly RSVP." })
        .expect(201);
      const uploadId = upload.body.uploadId ?? upload.body.id;

      await waitFor(async () => {
        const got = await request(app.getHttpServer()).get(`/api/v1/uploads/${uploadId}`).set("Authorization", `Bearer ${parentToken}`);
        return got.body.status === "REVIEW_REQUIRED" ? got.body : undefined;
      });

      const items = await request(app.getHttpServer())
        .get(`/api/v1/family-items?uploadId=${uploadId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      expect(items.body).toHaveLength(1);
      const [item] = items.body;
      expect(item.childId).toBeNull();
      expect(item.hasOpenQuestions).toBe(false);

      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/family-items/${item.id}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.reviewStatus).toBe("CONFIRMED");
      expect(confirmed.body.childId).toBeNull();
    });

    it("the child picked at upload gets whole-school items, and assign-child sets and unblocks several at once", async () => {
      const auth = { Authorization: `Bearer ${parentToken}` };
      testApp.queueAiExtraction(
        buildExtractionResponse({
          items: [
            buildExtractionItem({ title: "Founders Day", audience: { school_section_label: null, grades: [], sections: [] }, date_start: futureDateString(31) }),
            buildExtractionItem({ title: "Class Eleven Trek", audience: { school_section_label: null, grades: ["11"], sections: [] }, date_start: futureDateString(32) }),
          ],
        }),
      );
      const upload = await request(app.getHttpServer())
        .post("/api/v1/uploads/text")
        .set(auth)
        .send({ text: "Founders Day holiday, and the Class Eleven trek the day after.", childIdHint: amitId })
        .expect(201);
      const uploadId = upload.body.uploadId ?? upload.body.id;
      await waitFor(async () => {
        const got = await request(app.getHttpServer()).get(`/api/v1/uploads/${uploadId}`).set(auth);
        return got.body.status === "REVIEW_REQUIRED" ? got.body : undefined;
      });

      const items = (await request(app.getHttpServer()).get(`/api/v1/family-items?uploadId=${uploadId}`).set(auth).expect(200)).body;
      const wholeSchool = items.find((i: { title: string }) => i.title === "Founders Day");
      const otherGrade = items.find((i: { title: string }) => i.title === "Class Eleven Trek");
      expect(wholeSchool).toMatchObject({ childId: amitId, hasOpenQuestions: false });
      expect(otherGrade).toMatchObject({ childId: null, hasOpenQuestions: true });

      const assigned = await request(app.getHttpServer())
        .post("/api/v1/family-items/assign-child")
        .set(auth)
        .send({ itemIds: [wholeSchool.id, otherGrade.id], childId: amitId })
        .expect(201);
      expect(assigned.body).toHaveLength(2);
      expect(assigned.body[1]).toMatchObject({ childId: amitId, hasOpenQuestions: false });
      await request(app.getHttpServer()).post(`/api/v1/family-items/${otherGrade.id}/confirm`).set(auth).expect(201);
    });

    it("a document whose events were all deleted is read again when re-sent, and a deleted document leaves the Inbox", async () => {
      const auth = { Authorization: `Bearer ${parentToken}` };
      const server = app.getHttpServer();
      const answer = () => testApp.queueAiExtraction(buildExtractionResponse({ items: [buildExtractionItem({ title: "Kite Festival", date_start: futureDateString(41) })] }));
      const send = async (): Promise<string> => {
        const sent = await request(server).post("/api/v1/uploads/text").set(auth).send({ text: "Kite Festival on the school ground.", childIdHint: amitId }).expect(201);
        await waitFor(async () => {
          const got = await request(server).get(`/api/v1/uploads/${sent.body.id}`).set(auth);
          return got.body.status === "REVIEW_REQUIRED" ? got.body : undefined;
        });
        return sent.body.id;
      };
      const itemsOf = async (id: string) => (await request(server).get(`/api/v1/family-items?uploadId=${id}`).set(auth).expect(200)).body;

      answer();
      const first = await send();
      const [approved] = await itemsOf(first);
      await request(server).post("/api/v1/family-items/review").set(auth).send({ itemIds: [approved.id], decision: "approve" }).expect(201);

      await request(server).delete(`/api/v1/family-items/${approved.id}`).set(auth);
      answer();
      const second = await send();
      expect(second).not.toBe(first);
      expect(await itemsOf(second)).toHaveLength(1);

      await request(server).delete(`/api/v1/uploads/${second}`).set(auth).expect(204);
      const inbox = (await request(server).get("/api/v1/uploads").set(auth).expect(200)).body.map((u: { id: string }) => u.id);
      expect(inbox).not.toContain(first);
      expect(inbox).not.toContain(second);
      expect(await itemsOf(second)).toHaveLength(0);
      answer();
      const third = await send();
      expect([first, second]).not.toContain(third);
    });

    it("an item whose audience doesn't resolve to any child is ambiguous (childId null) and blocks confirm until a CHILD review question is answered", async () => {
      testApp.queueAiExtraction(
        buildExtractionResponse({
          items: [
            buildExtractionItem({
              title: "Grade 9 Orientation",
              audience: { school_section_label: null, grades: ["9"], sections: [] },
              date_start: futureDateString(16),
            }),
          ],
        }),
      );

      const upload = await request(app.getHttpServer())
        .post("/api/v1/uploads/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "Grade 9 Orientation on 20th September at the auditorium." })
        .expect(201);
      const uploadId = upload.body.uploadId ?? upload.body.id;

      await waitFor(async () => {
        const got = await request(app.getHttpServer()).get(`/api/v1/uploads/${uploadId}`).set("Authorization", `Bearer ${parentToken}`);
        return got.body.status === "REVIEW_REQUIRED" ? got.body : undefined;
      });

      const items = await request(app.getHttpServer())
        .get(`/api/v1/family-items?uploadId=${uploadId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      const [item] = items.body;
      expect(item.childId).toBeNull();
      expect(item.hasOpenQuestions).toBe(true);

      // Blocked: confirming with an open question is rejected.
      await request(app.getHttpServer())
        .post(`/api/v1/family-items/${item.id}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(400);

      const questions = await request(app.getHttpServer())
        .get("/api/v1/review-questions")
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      const question = questions.body.find((q: { familyItemId: string }) => q.familyItemId === item.id);
      expect(question.questionType).toBe("CHILD");

      await request(app.getHttpServer())
        .patch(`/api/v1/review-questions/${question.id}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ childId: amitId })
        .expect(200);

      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/family-items/${item.id}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.childId).toBe(amitId);
      expect(confirmed.body.reviewStatus).toBe("CONFIRMED");
    });
  });

  // ── 10-11: Review, edit a family item ────────────────────────────────
  let reviewItemId: string;

  describe("Review & edit family items (#10-11)", () => {
    it("confirms a pending item, flipping it to CONFIRMED", async () => {
      const items = await request(app.getHttpServer())
        .get(`/api/v1/family-items?uploadId=${multiItemUploadId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      reviewItemId = items.body.find((i: { title: string }) => i.title === "Amit's Maths Exam").id;

      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/family-items/${reviewItemId}/confirm`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(201);
      expect(confirmed.body.reviewStatus).toBe("CONFIRMED");
    });

    it("edits an item's title, persisting the correction", async () => {
      const updated = await request(app.getHttpServer())
        .patch(`/api/v1/family-items/${reviewItemId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ title: "Term 2 Maths Exam (confirmed)" })
        .expect(200);
      expect(updated.body.title).toBe("Term 2 Maths Exam (confirmed)");
    });
  });

  // ── 12-13: Reject & merge family items ───────────────────────────────
  describe("Reject & merge family items (#12-13)", () => {
    it("rejects an item with a reason, recording it on the item", async () => {
      const items = await request(app.getHttpServer())
        .get(`/api/v1/family-items?uploadId=${multiItemUploadId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      const target = items.body.find((i: { title: string }) => i.title === "Priya's Science Exam");

      const rejected = await request(app.getHttpServer())
        .post(`/api/v1/family-items/${target.id}/reject`)
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ reason: "Duplicate of a reminder I already have" })
        .expect(201);
      expect(rejected.body.reviewStatus).toBe("REJECTED");
      expect(rejected.body.rejectionReason).toBe("Duplicate of a reminder I already have");
    });

    it("merges one item into another (brief §8/§23) — never a silent automatic merge", async () => {
      testApp.queueAiExtraction(
        buildExtractionResponse({
          items: [buildExtractionItem({ title: "Sports Day (duplicate copy)", audience: { school_section_label: null, grades: ["5"], sections: [] } })],
        }),
      );
      const upload = await request(app.getHttpServer())
        .post("/api/v1/uploads/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "Sports Day reminder for Grade 5 students, bring sports shoes." })
        .expect(201);
      const uploadId = upload.body.uploadId ?? upload.body.id;
      await waitFor(async () => {
        const got = await request(app.getHttpServer()).get(`/api/v1/uploads/${uploadId}`).set("Authorization", `Bearer ${parentToken}`);
        return got.body.status === "REVIEW_REQUIRED" ? got.body : undefined;
      });
      const duplicateItems = await request(app.getHttpServer())
        .get(`/api/v1/family-items?uploadId=${uploadId}`)
        .set("Authorization", `Bearer ${parentToken}`)
        .expect(200);
      const duplicateId = duplicateItems.body[0].id;

      const merged = await request(app.getHttpServer())
        .post(`/api/v1/family-items/${duplicateId}/merge`)
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ mergeIntoId: reviewItemId })
        .expect(201);
      expect(merged.body.mergedIntoId).toBe(reviewItemId);
      expect(merged.body.reviewStatus).toBe("REJECTED");
    });
  });

  // ── Manual entry, hard delete, retry (additive, EduBell-Mobile parity) ─
  describe("Manual family item creation", () => {
    it("creates a confirmed item directly, with no Upload behind it", async () => {
      const created = await request(app.getHttpServer())
        .post("/api/v1/family-items")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ childId: amitId, itemType: "event", category: "SPORTS", title: "Inter-house Football Match", dateStart: futureDateString(10), location: "School Ground" })
        .expect(201);
      expect(created.body.uploadId).toBeNull();
      expect(created.body.reviewStatus).toBe("CONFIRMED");
      expect(created.body.category).toBe("SPORTS");
      expect(created.body.location).toBe("School Ground");
    });
  });

  describe("Hard delete a family item", () => {
    it("deletes an item; it no longer appears in any list or lookup", async () => {
      const created = await request(app.getHttpServer())
        .post("/api/v1/family-items")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ childId: amitId, itemType: "deadline", title: "Library Book Return" })
        .expect(201);

      await request(app.getHttpServer()).delete(`/api/v1/family-items/${created.body.id}`).set("Authorization", `Bearer ${parentToken}`).expect(204);

      await request(app.getHttpServer()).get(`/api/v1/family-items/${created.body.id}`).set("Authorization", `Bearer ${parentToken}`).expect(404);
    });
  });

  describe("Retry a failed upload", () => {
    it("re-enqueues a FAILED upload for processing without a new file", async () => {
      // No queueAiExtraction() call — the test AI provider throws, driving
      // this upload to FAILED, exactly like a real transient extraction
      // failure (see UploadExtractionListener's catch block).
      const upload = await request(app.getHttpServer())
        .post("/api/v1/uploads/text")
        .set("Authorization", `Bearer ${parentToken}`)
        .send({ text: "A circular with no canned AI response queued for it yet." })
        .expect(201);
      const uploadId = upload.body.uploadId ?? upload.body.id;
      await waitFor(async () => {
        const got = await request(app.getHttpServer()).get(`/api/v1/uploads/${uploadId}`).set("Authorization", `Bearer ${parentToken}`);
        return got.body.status === "FAILED" ? got.body : undefined;
      });

      testApp.queueAiExtraction(buildExtractionResponse({ items: [buildExtractionItem({ title: "Retried Item" })] }));
      const retried = await request(app.getHttpServer()).post(`/api/v1/uploads/${uploadId}/retry`).set("Authorization", `Bearer ${parentToken}`).expect(201);
      expect(retried.body.status).toBe("PROCESSING");

      await waitFor(async () => {
        const got = await request(app.getHttpServer()).get(`/api/v1/uploads/${uploadId}`).set("Authorization", `Bearer ${parentToken}`);
        return got.body.status === "REVIEW_REQUIRED" ? got.body : undefined;
      });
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
      // Matches ADMIN_ALLOWED_EMAILS set in jest-e2e-setup.ts — a fixed
      // literal (AdminGuard's allowlist is just a flat env var, not
      // pattern-matched), so unlike every other identifier in this file it
      // can't be made unique per run. Clear out a same-email account left
      // over from a prior run against this same persistent dev Postgres
      // before registering, so repeat `test:e2e` runs don't collide on
      // Account's unique email constraint.
      await app.get(PrismaService).account.deleteMany({ where: { email: "e2e-admin@example.com" } });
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

  describe("Merging two accounts", () => {
    it("shows what will be merged, then combines the same children, documents and events and moves the rest", async () => {
      const call = (token: string) => (method: "get" | "post" | "patch", path: string, body?: object) =>
        request(app.getHttpServer())[method](`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body);
      const [owner, spouse] = [call(parentToken), call(strangerToken)];
      const prisma = app.get(PrismaService);
      const [ownerId, { id: spouseId, email }] = [(await owner("get", "/parents/me")).body.id as string, (await spouse("get", "/parents/me")).body as { id: string; email: string }];
      const add = async (who: typeof owner, path: string, body: object) => (await who("post", path, body).expect(201)).body.id as string;
      const list = async (who: typeof owner, path: string) => (await who("get", path).expect(200)).body as { id: string; childId: string | null }[];

      await spouse("post", "/family/leave").expect(204);
      await owner("patch", `/children/${amitId}`, { dateOfBirth: "2016-03-04" }).expect(200);
      const sportsDay = { itemType: "event", title: "House sports day", dateStart: "2027-11-05" };
      const ownerSports = await add(owner, "/family-items", { ...sportsDay, childId: amitId });

      const amitAgain = await add(spouse, "/children", { firstName: "amit", lastName: "Rao", dateOfBirth: "2016-03-04" });
      const zoya = await add(spouse, "/children", { firstName: "Zoya", dateOfBirth: "2019-01-01" });
      const spouseSports = await add(spouse, "/family-items", { ...sportsDay, title: "house Sports Day", childId: amitAgain, time: "09:30" });
      const amitOnly = await add(spouse, "/family-items", { itemType: "event", title: "Dentist", dateStart: "2027-11-06", childId: amitAgain });
      const zoyaSports = await add(spouse, "/family-items", { ...sportsDay, childId: zoya });

      // Both have the same document, and the spouse's copy gave one more event.
      const shared = (await prisma.upload.findFirst({ where: { accountId: ownerId, deletedAt: null, status: "REVIEW_REQUIRED" } }))!;
      const copy = await prisma.upload.create({ data: { ...shared, id: undefined, accountId: spouseId, status: "PROCESSING", updatedAt: undefined } });
      await prisma.familyItem.update({ where: { id: zoyaSports }, data: { uploadId: copy.id } });

      const [ownerItems, ownerUploads] = [await list(owner, "/family-items"), await list(owner, "/uploads")];
      const invite = (await owner("post", "/family/invites", { email }).expect(201)).body.invites[0].id as string;
      const accept = (mergeSameChildIds?: string[]) => spouse("post", `/family/invitations/${invite}/accept`, { mergeSameChildIds });

      const summary = (await spouse("get", `/family/invitations/${invite}/merge-summary`).expect(200)).body;
      expect(summary).toMatchObject({
        yours: { children: ["amit Rao", "Zoya"], events: 3, documents: 1 },
        theirs: { documents: ownerUploads.length },
        sameChildren: [{ id: amitAgain, name: "amit Rao" }],
        readingDocuments: true,
      });

      // Nothing moves while a document is being read, unseen, or for a child that isn't a match.
      await accept([amitAgain]).expect(409);
      await prisma.upload.update({ where: { id: copy.id }, data: { status: "REVIEW_REQUIRED" } });
      await accept().expect(409);
      await accept([zoya]).expect(409);
      expect(await list(spouse, "/family-items")).toHaveLength(3);
      expect(await list(owner, "/family-items")).toHaveLength(ownerItems.length);

      await accept([amitAgain]).expect(200);

      expect((await list(owner, "/children")).map((c) => c.id).sort()).toEqual([amitId, priyaId, zoya].sort());
      expect((await owner("get", "/children")).body.find((c: { id: string }) => c.id === amitId)).toMatchObject({ firstName: "Amit", lastName: "Rao" });
      const items = await list(owner, "/family-items");
      expect(items.map((i) => i.id).sort()).toEqual([...ownerItems.map((i) => i.id), amitOnly, zoyaSports].sort());
      expect(items.find((i) => i.id === ownerSports)).toMatchObject({ childId: amitId, time: "09:30" });
      expect(items.find((i) => i.id === amitOnly)).toMatchObject({ childId: amitId });
      expect(items.find((i) => i.id === zoyaSports)).toMatchObject({ childId: zoya, uploadId: shared.id });
      expect((await list(owner, "/uploads")).map((u) => u.id).sort()).toEqual(ownerUploads.map((u) => u.id).sort());
      expect(await list(spouse, "/family-items")).toHaveLength(items.length);

      const record = await prisma.auditLog.findFirst({ where: { action: "FAMILY_MERGED", actorId: spouseId } });
      expect(record?.metadata).toMatchObject({ combinedChildren: [{ from: amitAgain, to: amitId }], combinedItems: [{ from: spouseSports, to: ownerSports }], combinedUploads: [{ from: copy.id, to: shared.id }] });
    });
  });

  describe("Deleting the account a family is kept in", () => {
    it("hands the children, events and documents to the other adult", async () => {
      const as = (token: string) => (path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`);
      const spouse = as(strangerToken);
      const before = await Promise.all(["/children", "/family-items", "/uploads"].map(async (path) => (await spouse(path).expect(200)).body as { id: string }[]));
      expect(before.every((list) => list.length > 0)).toBe(true);

      // A document the spouse once deleted must not block the same one moving in.
      const prisma = app.get(PrismaService);
      const spouseId = (await spouse("/parents/me")).body.id as string;
      const upload = (await prisma.upload.findFirst({ where: { id: before[2][0].id } }))!;
      await prisma.upload.create({ data: { ...upload, id: undefined, accountId: spouseId, deletedAt: new Date() } });

      await request(app.getHttpServer()).delete("/api/v1/parents/me").set("Authorization", `Bearer ${parentToken}`).expect(204);

      await as(parentToken)("/children").expect(401);
      const after = await Promise.all(["/children", "/family-items", "/uploads"].map(async (path) => (await spouse(path).expect(200)).body as { id: string }[]));
      const ids = (lists: { id: string }[][]) => lists.map((list) => list.map((row) => row.id).sort());
      expect(ids(after)).toEqual(ids(before));
      expect((await spouse("/family")).body.adults).toMatchObject([{ isYou: true, isOwner: true }]);
    });
  });
});
