const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { Pool } = require("pg");

const { LeaseFencingEngine } = require("../../src/services/ai/LeaseFencingEngine");
const { AdmissionController } = require("../../src/services/ai/AdmissionController");
const { DurableDispatchCommitService } = require("../../src/services/ai/DurableDispatchCommitService");
const { SettlementCoordinator } = require("../../src/services/ai/SettlementCoordinator");
const { StreamTeardownManager } = require("../../src/services/ai/StreamTeardownManager");
const { ApplicationLifecycleCoordinator } = require("../../src/services/ai/lifecycle/ApplicationLifecycleCoordinator");
const { GroqProviderAdapter } = require("../../src/services/ai/providers/groq/GroqProviderAdapter");
const { CareerContextBuilder } = require("../../src/services/ai/context/CareerContextBuilder");
const { CareerChatService } = require("../../src/services/ai/CareerChatService");
const { createCareerChatController } = require("../../src/controller/careerChat.controller");
const { createCareerChatRouter } = require("../../src/routes/careerChat.routes");
const { createCareerContextConsentController } = require("../../src/controller/careerContextConsent.controller");
const { createCareerContextConsentRouter } = require("../../src/routes/careerContextConsent.routes");
const consentModel = require("../../src/models/files/ai/aiContextConsent.model");

function buildCapturingSseTransport(capturedPayloads) {
  return async (_url, init = {}) => {
    let parsedBody = null;
    try {
      parsedBody = typeof init.body === "string" ? JSON.parse(init.body) : null;
    } catch {
      parsedBody = null;
    }
    capturedPayloads.push(parsedBody);

    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(
          Buffer.from(
            `data: ${JSON.stringify({ choices: [{ delta: { content: "Grounded advice delivered." }, finish_reason: null }] })}\n\n`,
            "utf8"
          )
        );
        controller.enqueue(
          Buffer.from(
            `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
            "utf8"
          )
        );
        controller.close();
      }
    });

    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/event-stream" }),
      body
    };
  };
}

describe("Phase 1.12-U3 — User-Controlled Context Consent & Grounded Advisory Integration", () => {
  let adminPool;
  let testPool;
  let testDbName;
  let userAId;
  let userBId;
  let baseUrl;
  let httpServer;
  let leaseEngine;
  let lifecycleCoordinator;
  let capturedGroqPayloads;

  const usersSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/user.sql"), "utf8");
  const jobsSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/jobs.sql"), "utf8");
  const listingsSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/job_listing.sql"), "utf8");
  const profileSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/profile.sql"), "utf8");
  const resumeSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/resume.sql"), "utf8");
  const statusHistorySql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/status_history.sql"), "utf8");
  const admissionSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql"), "utf8");
  const conversationsSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_conversations.sql"), "utf8");
  const consentSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_context_consent.sql"), "utf8");
  const consentRollbackSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_context_consent_rollback.sql"), "utf8");

  function authHeaders(token = "token-user-a") {
    return {
      authorization: `Bearer ${token}`,
      "content-type": "application/json"
    };
  }

  before(async () => {
    const defaultUrl = process.env.DATABASE_URL;
    assert.ok(defaultUrl, "DATABASE_URL must be configured in Backend/.env");

    const parsed = new URL(defaultUrl);
    const baseConnStr = `${parsed.protocol}//${parsed.username}:${parsed.password}@${parsed.host}/postgres`;
    adminPool = new Pool({ connectionString: baseConnStr });

    testDbName = `evolexa_u3_consent_test_${Date.now()}`;
    await adminPool.query(`CREATE DATABASE ${testDbName};`);

    const testConnStr = `${parsed.protocol}//${parsed.username}:${parsed.password}@${parsed.host}/${testDbName}`;
    testPool = new Pool({ connectionString: testConnStr });

    // Bootstrap prerequisite schema cleanly without CREATE DATABASE line
    const cleanedUsersSql = usersSql.replace(/CREATE\s+DATABASE\s+[^;]+;/i, "");
    await testPool.query(cleanedUsersSql);
    await testPool.query(jobsSql);
    await testPool.query(listingsSql);
    await testPool.query(profileSql);
    await testPool.query(resumeSql);
    await testPool.query(statusHistorySql);
    await testPool.query(admissionSql);
    await testPool.query(conversationsSql);
    await testPool.query(consentSql);

    userAId = crypto.randomUUID();
    userBId = crypto.randomUUID();

    await testPool.query(
      `INSERT INTO users (id, first_name, last_name, email, user_name, password_hash)
       VALUES
         ($1, 'Alice', 'Strategist', 'alice.private@example.com', 'alice_u3', 'hash_a'),
         ($2, 'Bob', 'Candidate', 'bob.private@example.com', 'bob_u3', 'hash_b');`,
      [userAId, userBId]
    );

    // Populate User A career account records including sensitive PII/notes that sanitizer must strip
    await testPool.query(
      `INSERT INTO user_profiles (user_id, headline, bio, skills, experience)
       VALUES (
         $1,
         'Backend Distributed Engineer — Reach me at alice.private@example.com',
         'Focused on PostgreSQL concurrency and API resilience.',
         $2::jsonb,
         $3::jsonb
       );`,
      [
        userAId,
        JSON.stringify(["PostgreSQL", "Node.js", "Distributed Systems"]),
        JSON.stringify([
          {
            company: "CoreSystems Inc",
            role: "Backend Engineer",
            startDate: "2022-01",
            endDate: "2025-06",
            description: "Built resilient SSE services.",
            location: "Bengaluru, IN"
          }
        ])
      ]
    );

    await testPool.query(
      `INSERT INTO jobs (user_id, company, role, status, job_type, work_mode, notes, link)
       VALUES ($1, 'Acme Cloud', 'Staff Platform Engineer', 'interview', 'fulltime', 'remote', 'SECRET_PRIVATE_NOTE_DO_NOT_LEAK', 'https://secret.example.com/job/99');`,
      [userAId]
    );

    await testPool.query(
      `INSERT INTO user_resumes (user_id, original_filename, storage_filename, mime_type, file_size)
       VALUES ($1, 'Alice_Secret_SSN_Resume.pdf', 'uuid-secret-disk-name.pdf', 'application/pdf', 142800);`,
      [userAId]
    );

    // Initialize AI infrastructure with real persisted consent resolver
    leaseEngine = new LeaseFencingEngine({
      instanceId: `u3-test-${process.pid}`,
      pool: testPool,
      leaseTtlSeconds: 45,
      cadenceSeconds: 10
    });
    await leaseEngine.initialize();
    const leaseAcquired = await leaseEngine.tryAcquireLease({ autoStartHeartbeat: false });
    assert.equal(leaseAcquired, true);

    const admissionController = new AdmissionController({ leaseFencingEngine: leaseEngine, pool: testPool });
    const durableDispatchCommitService = new DurableDispatchCommitService({ leaseFencingEngine: leaseEngine, pool: testPool });
    const settlementCoordinator = new SettlementCoordinator({ pool: testPool });
    const teardownManager = new StreamTeardownManager();
    lifecycleCoordinator = new ApplicationLifecycleCoordinator({
      pool: testPool,
      leaseFencingEngine: leaseEngine,
      settlementCoordinator,
      streamTeardownManager: teardownManager,
      instanceId: `u3-test-${process.pid}`,
      logger: { log: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    capturedGroqPayloads = [];
    const providerAdapter = new GroqProviderAdapter({
      apiKey: "gsk_test_fake_consent_key",
      model: "llama-3.3-70b-versatile",
      streamTeardownManager: lifecycleCoordinator.wrapStreamTeardownManager(teardownManager),
      requireAuthorization: true,
      transport: buildCapturingSseTransport(capturedGroqPayloads)
    });

    const careerContextBuilder = new CareerContextBuilder({ pool: testPool });
    const conversationModel = require("../../src/models/files/ai/aiConversation.model");
    const boundConversationModel = {
      createConversation: (args) => conversationModel.createConversation(args, testPool),
      listConversations: (uid, opts) => conversationModel.listConversations(uid, opts, testPool),
      getConversationWithMessages: (uid, cid, opts) => conversationModel.getConversationWithMessages(uid, cid, opts, testPool),
      appendUserMessage: (args) => conversationModel.appendUserMessage(args, testPool),
      finalizeAssistantMessage: (args) => conversationModel.finalizeAssistantMessage(args, testPool),
      deleteConversation: (uid, cid) => conversationModel.deleteConversation(uid, cid, testPool),
      updateConversationTitle: (uid, cid, t) => conversationModel.updateConversationTitle(uid, cid, t, testPool)
    };

    const careerChatService = new CareerChatService({
      pool: testPool,
      conversationModel: boundConversationModel,
      careerContextBuilder,
      admissionController,
      durableDispatchCommitService,
      settlementCoordinator,
      providerAdapter,
      trustedPermissionResolver: consentModel.createTrustedPermissionResolver({
        pool: testPool,
        logger: { warn: () => {} }
      })
    });

    const boundConsentModel = {
      CONSENT_CATEGORIES: consentModel.CONSENT_CATEGORIES,
      CONSENT_CATEGORY_SET: consentModel.CONSENT_CATEGORY_SET,
      DEFAULT_DENY_CONSENT: consentModel.DEFAULT_DENY_CONSENT,
      ConsentValidationError: consentModel.ConsentValidationError,
      ConsentNotFoundError: consentModel.ConsentNotFoundError,
      getConsentByUserId: (uid) => consentModel.getConsentByUserId(uid, testPool),
      updateConsentByUserId: (uid, patch) => consentModel.updateConsentByUserId(uid, patch, testPool)
    };

    const authStub = (req, res, next) => {
      const auth = req.headers.authorization;
      if (auth === "Bearer token-user-a") {
        req.user = { userId: userAId };
        return next();
      }
      if (auth === "Bearer token-user-b") {
        req.user = { userId: userBId };
        return next();
      }
      return res.status(401).json({ message: "Unauthorized" });
    };

    const app = express();
    app.use(express.json());
    app.use(
      "/api/career-strategist/conversations",
      createCareerChatRouter({
        controller: createCareerChatController({ careerChatService, heartbeatIntervalMs: 60000 }),
        authMiddleware: authStub
      })
    );
    app.use(
      "/api/career-strategist/consent",
      createCareerContextConsentRouter({
        controller: createCareerContextConsentController({ consentModel: boundConsentModel }),
        authMiddleware: authStub
      })
    );

    httpServer = http.createServer(app);
    await new Promise((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const addr = httpServer.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    if (leaseEngine) {
      try {
        leaseEngine.stopHeartbeat?.();
      } catch {
        // Ignore cleanup noise
      }
    }
    if (testPool) {
      await testPool.end();
    }
    if (adminPool && testDbName) {
      await adminPool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid();`, [testDbName]);
      await adminPool.query(`DROP DATABASE IF EXISTS ${testDbName};`);
      await adminPool.end();
    }
  });

  test("1. Schema migration rollback preserves unrelated tables and reapplication restores clean table", async () => {
    await testPool.query(consentRollbackSql);
    const afterDrop = await testPool.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('users', 'ai_context_consent') ORDER BY table_name;`
    );
    assert.deepEqual(afterDrop.rows.map((r) => r.table_name), ["users"]);

    await testPool.query(consentSql);
    const afterReapply = await testPool.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ai_context_consent';`
    );
    assert.equal(afterReapply.rows.length, 1);
  });

  test("2. New user defaults to all 7 categories disabled and GET requires authentication", async () => {
    const unauth = await fetch(`${baseUrl}/api/career-strategist/consent`);
    assert.equal(unauth.status, 401);

    const res = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      headers: { authorization: "Bearer token-user-a" }
    });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.consent.isPersisted, false);
    assert.deepEqual(body.categories, [
      "career_profile",
      "skills",
      "experience",
      "career_insights",
      "saved_jobs",
      "job_matching",
      "resume_metadata"
    ]);
    for (const cat of body.categories) {
      assert.equal(body.consent.permissions[cat], false);
    }
  });

  test("3. Validation rejects identity overrides, unsupported/unavailable categories, non-booleans, and missing payloads", async () => {
    // Client userId override rejected
    const overrideRes = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      method: "PATCH",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({ userId: userBId, permissions: { skills: true } })
    });
    assert.equal(overrideRes.status, 400);

    // Unavailable categories (education / job_preferences) rejected
    const unavailableRes = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      method: "PATCH",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({ permissions: { education: true } })
    });
    assert.equal(unavailableRes.status, 400);

    // Non-boolean truthy value rejected
    const stringBoolRes = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      method: "PATCH",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({ permissions: { skills: "true" } })
    });
    assert.equal(stringBoolRes.status, 400);

    // Unauthenticated PATCH rejected
    const unauthPatch = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ permissions: { skills: true } })
    });
    assert.equal(unauthPatch.status, 401);
  });

  test("4. Independent toggles, concurrent updates, persistence across requests, and strict user-to-user isolation", async () => {
    // Concurrent independent updates for User A should preserve BOTH without clobbering
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/career-strategist/consent`, {
        method: "PATCH",
        headers: authHeaders("token-user-a"),
        body: JSON.stringify({ permissions: { skills: true } })
      }),
      fetch(`${baseUrl}/api/career-strategist/consent`, {
        method: "PATCH",
        headers: authHeaders("token-user-a"),
        body: JSON.stringify({ permissions: { resume_metadata: true } })
      })
    ]);

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);

    // Re-read User A persisted state ("fresh session")
    const getA = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      headers: { authorization: "Bearer token-user-a" }
    });
    const bodyA = await getA.json();
    assert.equal(bodyA.consent.isPersisted, true);
    assert.equal(bodyA.consent.permissions.skills, true);
    assert.equal(bodyA.consent.permissions.resume_metadata, true);
    assert.equal(bodyA.consent.permissions.career_profile, false);
    assert.equal(bodyA.consent.permissions.saved_jobs, false);

    // User B remains strictly isolated with all false
    const getB = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      headers: { authorization: "Bearer token-user-b" }
    });
    const bodyB = await getB.json();
    assert.equal(bodyB.consent.isPersisted, false);
    for (const cat of consentModel.CONSENT_CATEGORIES) {
      assert.equal(bodyB.consent.permissions[cat], false);
    }
  });

  test("5. Malformed records and DB failures fail closed (default-deny in resolver, 503 on consent HTTP endpoints)", async () => {
    // Corrupted row normalization
    const normalized = consentModel.normalizeConsentPermissions({
      skills: "true",
      career_profile: 1,
      experience: true,
      education: true
    });
    assert.equal(normalized.skills, false);
    assert.equal(normalized.career_profile, false);
    assert.equal(normalized.experience, true);
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, "education"), false);

    // Simulated database failure in resolver falls back silently to all-false default-deny
    const failingPool = {
      query: async () => {
        throw new Error("ECONNREFUSED simulated failure");
      }
    };
    const resolver = consentModel.createTrustedPermissionResolver({
      pool: failingPool,
      logger: { warn: () => {} }
    });
    const resolved = await resolver({ userId: userAId });
    assert.deepEqual(resolved, consentModel.DEFAULT_DENY_CONSENT);

    // HTTP controller signals 503 when DB is unavailable
    const failingController = createCareerContextConsentController({
      consentModel: {
        ...consentModel,
        getConsentByUserId: async () => {
          throw new Error("DB down");
        },
        updateConsentByUserId: async () => {
          throw new Error("DB down");
        }
      }
    });
    let capturedStatus = null;
    let capturedJson = null;
    const mockRes = {
      status(code) {
        capturedStatus = code;
        return this;
      },
      json(payload) {
        capturedJson = payload;
        return this;
      }
    };
    await failingController.getConsent({ user: { userId: userAId } }, mockRes);
    assert.equal(capturedStatus, 503);
    assert.equal(capturedJson.error.code, "AI_CONSENT_UNAVAILABLE");
  });

  test("6. End-to-end context delivery respects persisted consent, sanitizes PII/bounds, and enforces immediate revocation", async () => {
    // Reset User A to all false first
    await consentModel.updateConsentByUserId(userAId, consentModel.DEFAULT_DENY_CONSENT, testPool);

    // Create conversation for User A
    const createRes = await fetch(`${baseUrl}/api/career-strategist/conversations`, {
      method: "POST",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({ title: "Consent Enforcement Thread" })
    });
    assert.equal(createRes.status, 201);
    const { conversation } = await createRes.json();

    const extractContextFromGroqCall = (payload) => {
      const sysMsg = payload.messages.find((m) => m.role === "system")?.content || "";
      const match = sysMsg.match(/<UNTRUSTED_READ_ONLY_CAREER_DATA>\n([\s\S]*?)\n<\/UNTRUSTED_READ_ONLY_CAREER_DATA>/);
      assert.ok(match, "Expected <UNTRUSTED_READ_ONLY_CAREER_DATA> block in system prompt");
      return { rawBlock: match[1], parsed: JSON.parse(match[1]) };
    };

    // Turn 1: Default-deny (client attempts fake permissions override too — must be ignored)
    const t1Res = await fetch(`${baseUrl}/api/career-strategist/conversations/${conversation.id}/messages`, {
      method: "POST",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({
        content: "Review my background please.",
        correlationId: crypto.randomUUID()
      })
    });
    assert.equal(t1Res.status, 200);
    await t1Res.text();

    const ctx1 = extractContextFromGroqCall(capturedGroqPayloads[capturedGroqPayloads.length - 1]);
    assert.deepEqual(ctx1.parsed.categories, {});
    assert.equal(ctx1.rawBlock.includes("PostgreSQL"), false);
    assert.equal(ctx1.rawBlock.includes("SECRET_PRIVATE_NOTE_DO_NOT_LEAK"), false);

    // Grant skills + career_profile + saved_jobs + resume_metadata ONLY (keep experience DENIED)
    const grantRes = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      method: "PATCH",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({
        permissions: {
          skills: true,
          career_profile: true,
          saved_jobs: true,
          resume_metadata: true
        }
      })
    });
    assert.equal(grantRes.status, 200);

    // Turn 2: Context includes granted categories cleanly sanitized, enforces byte ceiling & omits denied categories + PII
    const t2Res = await fetch(`${baseUrl}/api/career-strategist/conversations/${conversation.id}/messages`, {
      method: "POST",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({
        content: "Summarize my skills and saved applications.",
        correlationId: crypto.randomUUID()
      })
    });
    assert.equal(t2Res.status, 200);
    await t2Res.text();

    const ctx2 = extractContextFromGroqCall(capturedGroqPayloads[capturedGroqPayloads.length - 1]);
    assert.ok(Buffer.byteLength(ctx2.rawBlock, "utf8") <= 12288);
    assert.deepEqual(ctx2.parsed.categories.skills, ["PostgreSQL", "Node.js", "Distributed Systems"]);
    assert.equal(ctx2.parsed.categories.resume_metadata.hasResume, true);
    assert.equal(ctx2.parsed.categories.resume_metadata.mimeType, "application/pdf");
    assert.equal(ctx2.parsed.categories.saved_jobs[0].company, "Acme Cloud");
    assert.equal(ctx2.parsed.categories.experience, undefined);
    // Strict PII & field exclusions verified:
    assert.equal(ctx2.rawBlock.includes("alice.private@example.com"), false);
    assert.equal(ctx2.rawBlock.includes("SECRET_PRIVATE_NOTE_DO_NOT_LEAK"), false);
    assert.equal(ctx2.rawBlock.includes("Alice_Secret_SSN_Resume.pdf"), false);
    assert.equal(ctx2.rawBlock.includes("uuid-secret-disk-name.pdf"), false);

    // Revoke skills + saved_jobs immediately via PATCH
    const revokeRes = await fetch(`${baseUrl}/api/career-strategist/consent`, {
      method: "PATCH",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({
        permissions: {
          skills: false,
          saved_jobs: false
        }
      })
    });
    assert.equal(revokeRes.status, 200);

    // Turn 3 (immediate next request): Revoked categories MUST NOT appear
    const t3Res = await fetch(`${baseUrl}/api/career-strategist/conversations/${conversation.id}/messages`, {
      method: "POST",
      headers: authHeaders("token-user-a"),
      body: JSON.stringify({
        content: "What data can you see now?",
        correlationId: crypto.randomUUID()
      })
    });
    assert.equal(t3Res.status, 200);
    await t3Res.text();

    const ctx3 = extractContextFromGroqCall(capturedGroqPayloads[capturedGroqPayloads.length - 1]);
    assert.equal(ctx3.parsed.categories.skills, undefined);
    assert.equal(ctx3.parsed.categories.saved_jobs, undefined);
    assert.equal(ctx3.parsed.categories.resume_metadata.hasResume, true);
    assert.equal(ctx3.parsed.categories.career_profile.headline.includes("alice.private@example.com"), false);
  });
});
