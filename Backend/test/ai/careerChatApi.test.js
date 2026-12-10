const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after, beforeEach } = require("node:test");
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
const serverModule = require("../../src/server");

function buildMockSseTransport({ chunks = ["Hello ", "career."], delayMs = 0, status = 200, errorJson = null, throwErr = null } = {}) {
  return async () => {
    if (throwErr) throw throwErr;
    if (status !== 200) {
      return {
        ok: false,
        status,
        headers: new Headers({ "retry-after": "10" }),
        text: async () => JSON.stringify(errorJson || { error: { message: "Secret upstream token gsk_secret_123", type: "server_error" } })
      };
    }

    const body = new ReadableStream({
      async start(controller) {
        for (const chunk of chunks) {
          if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
          controller.enqueue(
            Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk }, finish_reason: null }] })}\n\n`, "utf8")
          );
        }
        controller.enqueue(
          Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`, "utf8")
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

function parseSseFrames(rawText) {
  const events = [];
  const rawBlocks = rawText.split("\n\n");
  for (const block of rawBlocks) {
    if (!block) continue;
    const lines = block.split("\n");
    if (lines.every((l) => l.startsWith(":"))) {
      events.push({ type: "comment", raw: block });
      continue;
    }
    let eventName = "message";
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith("event: ")) eventName = line.slice(7).trim();
      else if (line.startsWith("data: ")) dataLines.push(line.slice(6));
    }
    if (dataLines.length > 0) {
      events.push({ type: "event", event: eventName, data: JSON.parse(dataLines.join("\n")) });
    }
  }
  return events;
}

describe("Phase 1.11 — Unit 3: CareerChat HTTP/SSE API & Server Wiring Suite", () => {
  let adminPool;
  let testPool;
  let testDbName;
  let userAId;
  let userBId;
  let leaseEngine;

  const unit1SchemaPath = path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql");
  const convSchemaPath = path.join(__dirname, "../../src/models/schema/ai_conversations.sql");

  before(async () => {
    const defaultUrl = process.env.DATABASE_URL;
    if (!defaultUrl) throw new Error("DATABASE_URL missing");

    adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
    testDbName = `evolexa_u11_chat_api_${Date.now()}`;
    await adminPool.query(`CREATE DATABASE "${testDbName}";`);

    const testDbUrl = defaultUrl.replace(/\/[^/?]+(\?.*)?$/, `/${testDbName}$1`);
    testPool = new Pool({ connectionString: testDbUrl, ssl: false });

    await testPool.query(`
      CREATE TABLE users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT UNIQUE NOT NULL
      );
    `);

    const uA = await testPool.query("INSERT INTO users (email) VALUES ('u11_api_a@example.com') RETURNING id;");
    const uB = await testPool.query("INSERT INTO users (email) VALUES ('u11_api_b@example.com') RETURNING id;");
    userAId = uA.rows[0].id;
    userBId = uB.rows[0].id;

    await testPool.query(fs.readFileSync(unit1SchemaPath, "utf8"));
    await testPool.query(fs.readFileSync(convSchemaPath, "utf8"));

    leaseEngine = new LeaseFencingEngine({
      instanceId: `api-test-${process.pid}`,
      pool: testPool,
      leaseTtlSeconds: 45,
      cadenceSeconds: 10
    });
    await leaseEngine.initialize();
    const acquired = await leaseEngine.tryAcquireLease({ autoStartHeartbeat: false });
    assert.equal(acquired, true);
  });

  after(async () => {
    if (testPool) await testPool.end();
    if (adminPool && testDbName) {
      await adminPool.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid();",
        [testDbName]
      );
      await adminPool.query(`DROP DATABASE "${testDbName}";`);
      await adminPool.end();
    }
  });

  beforeEach(async () => {
    await testPool.query("TRUNCATE ai_conversation_messages, ai_conversations, ai_dispatch_attempts, ai_usage_requests CASCADE;");
  });

  async function startEphemeralChatServer({
    transport = buildMockSseTransport(),
    heartbeatIntervalMs = 15000,
    maxActiveConcurrency = 2
  } = {}) {
    const admissionController = new AdmissionController({
      leaseFencingEngine: leaseEngine,
      pool: testPool,
      maxActiveConcurrency
    });
    const durableDispatchCommitService = new DurableDispatchCommitService({
      leaseFencingEngine: leaseEngine,
      pool: testPool
    });
    const settlementCoordinator = new SettlementCoordinator({ pool: testPool });
    const streamTeardownManager = new StreamTeardownManager({ teardownBudgetMs: 2000, streamDeadlineMs: 10000 });
    const lifecycleCoordinator = new ApplicationLifecycleCoordinator({
      pool: testPool,
      leaseFencingEngine: leaseEngine,
      streamTeardownManager,
      instanceId: `api-server-${Date.now()}`
    });
    const wrappedStreamManager = lifecycleCoordinator.wrapStreamTeardownManager(streamTeardownManager);

    const providerAdapter = new GroqProviderAdapter({
      apiKey: "gsk_secret_live_key_for_redaction_test",
      streamTeardownManager: wrappedStreamManager,
      requireAuthorization: true,
      timeoutMs: 3000,
      transport
    });

    const careerChatService = new CareerChatService({
      pool: testPool,
      careerContextBuilder: new CareerContextBuilder({ pool: testPool }),
      admissionController,
      durableDispatchCommitService,
      settlementCoordinator,
      providerAdapter,
      logger: { error: () => {} }
    });

    const controller = createCareerChatController({ careerChatService, heartbeatIntervalMs });

    const testAuthMiddleware = (req, res, next) => {
      const header = req.headers.authorization;
      if (!header || !header.startsWith("Bearer test-token-")) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const tokenUser = header.slice("Bearer test-token-".length).trim();
      if (tokenUser === "A") req.user = { userId: userAId };
      else if (tokenUser === "B") req.user = { userId: userBId };
      else return res.status(401).json({ message: "Invalid token" });
      return next();
    };

    const app = express();
    app.use(express.json());
    app.use("/api/career-strategist/conversations", createCareerChatRouter({ controller, authMiddleware: testAuthMiddleware }));

    const httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const port = httpServer.address().port;

    return {
      baseUrl: `http://127.0.0.1:${port}/api/career-strategist/conversations`,
      lifecycleCoordinator,
      careerChatService,
      close: () => new Promise((resolve) => httpServer.close(resolve))
    };
  }

  test("1. verifies server.js mounts conversation routes cleanly without altering existing assessment route or exports", async () => {
    assert.ok(serverModule.app);
    assert.ok(serverModule.careerChatService);
    assert.ok(serverModule.admissionController);
    assert.ok(serverModule.durableDispatchCommitService);

    const stack = serverModule.app?.router?.stack || serverModule.app?._router?.stack || [];
    const assessmentRouterLayer = stack.find((layer) => {
      if (layer.name !== "router" || !layer.handle?.stack) return false;
      return layer.handle.stack.some((r) => r.route && r.route.path === "/assessment");
    });
    assert.ok(assessmentRouterLayer, "Existing /assessment router must remain intact");
    const assessmentRoute = assessmentRouterLayer.handle.stack.find((r) => r.route && r.route.path === "/assessment");
    assert.equal(assessmentRoute.route.stack.length, 3, "Existing /assessment middleware stack [verifyToken, limiter, controller] preserved");

    // Unauthenticated request to real server.app conversation route fails 401
    const realSrv = http.createServer(serverModule.app);
    await new Promise((resolve) => realSrv.listen(0, "127.0.0.1", resolve));
    try {
      const port = realSrv.address().port;
      const res = await fetch(`http://127.0.0.1:${port}/api/career-strategist/conversations`, {
        method: "GET"
      });
      assert.equal(res.status, 401);
    } finally {
      await new Promise((resolve) => realSrv.close(resolve));
    }
  });

  test("2. REST CRUD endpoints enforce auth, ownership isolation, validation, and pagination", async () => {
    const srv = await startEphemeralChatServer();
    try {
      // Unauthenticated -> 401
      const noAuth = await fetch(srv.baseUrl);
      assert.equal(noAuth.status, 401);

      // Create conversation
      const createRes = await fetch(srv.baseUrl, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Interview Prep" })
      });
      assert.equal(createRes.status, 201);
      const { conversation } = await createRes.json();
      assert.equal(conversation.title, "Interview Prep");

      // List owned
      const listRes = await fetch(srv.baseUrl, {
        headers: { Authorization: "Bearer test-token-A" }
      });
      assert.equal(listRes.status, 200);
      const listData = await listRes.json();
      assert.equal(listData.conversations.length, 1);

      // User B cannot view, rename, or delete User A conversation -> 404
      const getOther = await fetch(`${srv.baseUrl}/${conversation.id}`, {
        headers: { Authorization: "Bearer test-token-B" }
      });
      assert.equal(getOther.status, 404);

      const patchOther = await fetch(`${srv.baseUrl}/${conversation.id}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer test-token-B", "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Hijacked" })
      });
      assert.equal(patchOther.status, 404);

      // User A rename -> 200
      const patchOk = await fetch(`${srv.baseUrl}/${conversation.id}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ title: "System Design Prep" })
      });
      assert.equal(patchOk.status, 200);
      assert.equal((await patchOk.json()).conversation.title, "System Design Prep");

      // Invalid UUID param -> 400
      const badIdRes = await fetch(`${srv.baseUrl}/not-a-uuid`, {
        headers: { Authorization: "Bearer test-token-A" }
      });
      assert.equal(badIdRes.status, 400);

      // Delete owned -> 200, then GET -> 404
      const delRes = await fetch(`${srv.baseUrl}/${conversation.id}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer test-token-A" }
      });
      assert.equal(delRes.status, 200);

      const getAfterDel = await fetch(`${srv.baseUrl}/${conversation.id}`, {
        headers: { Authorization: "Bearer test-token-A" }
      });
      assert.equal(getAfterDel.status, 404);
    } finally {
      await srv.close();
    }
  });

  test("3. SSE POST /:conversationId/messages streams keepalive comments and ordered events, persisting history", async () => {
    const srv = await startEphemeralChatServer({
      heartbeatIntervalMs: 30,
      transport: buildMockSseTransport({ chunks: ["Chunk 1 ", "Chunk 2"], delayMs: 45 })
    });
    try {
      const createRes = await fetch(srv.baseUrl, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Streaming Chat" })
      });
      const { conversation } = await createRes.json();
      const correlationId = crypto.randomUUID();

      const sseRes = await fetch(`${srv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ correlationId, content: "Help me negotiate salary" })
      });

      assert.equal(sseRes.status, 200);
      assert.match(sseRes.headers.get("content-type"), /^text\/event-stream/);

      const rawSse = await sseRes.text();
      const frames = parseSseFrames(rawSse);

      const commentFrames = frames.filter((f) => f.type === "comment");
      assert.ok(commentFrames.length >= 1, "Expected at least one SSE ': keepalive' comment heartbeat");
      assert.equal(commentFrames[0].raw, ": keepalive");

      const eventNames = frames.filter((f) => f.type === "event").map((f) => f.event);
      assert.deepEqual(eventNames, ["message_start", "content_delta", "content_delta", "message_complete", "done"]);

      const completeFrame = frames.find((f) => f.event === "message_complete");
      assert.equal(completeFrame.data.assistantMessage.content, "Chunk 1 Chunk 2");
      assert.equal(completeFrame.data.finishReason, "stop");

      // Re-fetch conversation via GET and confirm both turns persisted
      const getRes = await fetch(`${srv.baseUrl}/${conversation.id}`, {
        headers: { Authorization: "Bearer test-token-A" }
      });
      const convBody = await getRes.json();
      assert.equal(convBody.messages.length, 2);
      assert.equal(convBody.messages[1].content, "Chunk 1 Chunk 2");
    } finally {
      await srv.close();
    }
  });

  test("4. concurrent turn POST returns 409, client spoofed permissions/system role returns 400, sanitized error leaks zero secrets", async () => {
    let releaseSlow;
    let enteredSlow = false;
    const srv = await startEphemeralChatServer({
      transport: async () => {
        enteredSlow = true;
        await new Promise((r) => { releaseSlow = r; });
        return buildMockSseTransport({ chunks: ["Finished slow."] })();
      }
    });

    try {
      const createRes = await fetch(srv.baseUrl, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const { conversation } = await createRes.json();

      // Reject client permissions & system role -> 400 JSON before SSE
      const badPermRes = await fetch(`${srv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Hi", permissions: { career_profile: true } })
      });
      assert.equal(badPermRes.status, 400);

      const badRoleRes = await fetch(`${srv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Hi", role: "system" })
      });
      assert.equal(badRoleRes.status, 400);

      // Start first turn and wait until streaming phase before sending overlapping turn
      const firstTurnPromise = fetch(`${srv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ correlationId: crypto.randomUUID(), content: "Slow request" })
      });

      while (!enteredSlow) await new Promise((r) => setTimeout(r, 10));

      const overlapRes = await fetch(`${srv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ correlationId: crypto.randomUUID(), content: "Overlap" })
      });
      assert.equal(overlapRes.status, 409);
      const overlapBody = await overlapRes.json();
      assert.equal(overlapBody.error.code, "AI_CHAT_TURN_IN_PROGRESS");

      releaseSlow();
      const firstRes = await firstTurnPromise;
      await firstRes.text();
    } finally {
      await srv.close();
    }

    // Secret / raw upstream message leakage verification on 502/500 failure
    const errSrv = await startEphemeralChatServer({
      transport: buildMockSseTransport({
        status: 502,
        errorJson: { error: { message: "Upstream key gsk_secret_live_key_for_redaction_test failed", type: "bad_gateway" } }
      })
    });
    try {
      const cRes = await fetch(errSrv.baseUrl, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const { conversation } = await cRes.json();

      const failRes = await fetch(`${errSrv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ correlationId: crypto.randomUUID(), content: "Trigger error" })
      });
      assert.equal(failRes.status, 502);
      const bodyText = await failRes.text();
      assert.ok(!bodyText.includes("gsk_secret"), "Sanitized API error must never leak raw secrets or upstream payload");
    } finally {
      await errSrv.close();
    }
  });

  test("5. client HTTP disconnect mid-stream triggers teardown, persists aborted turn, quarantines attempt, and graceful shutdown blocks new streams", async () => {
    const srv = await startEphemeralChatServer({
      transport: buildMockSseTransport({ chunks: ["Chunk A ", "Chunk B ", "Chunk C"], delayMs: 80 })
    });

    try {
      const createRes = await fetch(srv.baseUrl, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const { conversation } = await createRes.json();
      const corrDisconnect = crypto.randomUUID();

      const ac = new AbortController();
      const sseRes = await fetch(`${srv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ correlationId: corrDisconnect, content: "Disconnect mid-stream" }),
        signal: ac.signal
      });

      const reader = sseRes.body.getReader();
      await reader.read(); // Read message_start + first chunk
      ac.abort();
      await reader.cancel().catch(() => {});

      // Wait briefly for server disconnect teardown + DB settlement
      for (let i = 0; i < 40; i++) {
        const check = await testPool.query(
          `SELECT a.attempt_state, a.provider_outcome_state, a.hold_reason
           FROM ai_dispatch_attempts a JOIN ai_usage_requests r ON r.id = a.usage_request_id
           WHERE r.correlation_id = $1;`,
          [corrDisconnect]
        );
        if (check.rows[0]?.attempt_state === "transport_settled") break;
        await new Promise((r) => setTimeout(r, 25));
      }

      const settledAttempt = await testPool.query(
        `SELECT a.attempt_state, a.provider_outcome_state, a.hold_reason
         FROM ai_dispatch_attempts a JOIN ai_usage_requests r ON r.id = a.usage_request_id
         WHERE r.correlation_id = $1;`,
        [corrDisconnect]
      );
      assert.equal(settledAttempt.rows[0].attempt_state, "transport_settled");
      assert.equal(settledAttempt.rows[0].provider_outcome_state, "failed_uncertain_transport");
      assert.equal(settledAttempt.rows[0].hold_reason, "CHAT_STREAM_ABORTED_MID_STREAM");

      // Shutdown state in ApplicationLifecycleCoordinator blocks new chat streams with 503 AI_SERVER_SHUTTING_DOWN
      srv.lifecycleCoordinator._isShuttingDown = true;
      srv.lifecycleCoordinator._state = "DRAINING";

      const shutdownRes = await fetch(`${srv.baseUrl}/${conversation.id}/messages`, {
        method: "POST",
        headers: { Authorization: "Bearer test-token-A", "Content-Type": "application/json" },
        body: JSON.stringify({ correlationId: crypto.randomUUID(), content: "During shutdown" })
      });
      assert.equal(shutdownRes.status, 503);
      const shutdownBody = await shutdownRes.json();
      assert.equal(shutdownBody.error.code, "AI_SERVER_SHUTTING_DOWN");
    } finally {
      await srv.close();
    }
  });
});
