const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { Pool } = require("pg");

const { CareerContextBuilder } = require("../../src/services/ai/context/CareerContextBuilder");
const {
  CareerStrategyWorkflowService,
  INTERVIEW_STAGES
} = require("../../src/services/ai/CareerStrategyWorkflowService");
const { createCareerStrategyController } = require("../../src/controller/careerStrategy.controller");
const {
  createCareerWorkflowRouter,
  createCareerGoalsRouter
} = require("../../src/routes/careerStrategy.routes");
const goalModel = require("../../src/models/files/ai/aiCareerGoal.model");
const consentModel = require("../../src/models/files/ai/aiContextConsent.model");
const conversationModel = require("../../src/models/files/ai/aiConversation.model");

describe("Phase 1.12-U5 — Career Strategy Workflows & Goals Persistence Suite", () => {
  let adminPool;
  let testPool;
  let testDbName;
  let userAId;
  let userBId;
  let sparseUserId;
  let baseUrl;
  let httpServer;

  const usersSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/user.sql"), "utf8");
  const jobsSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/jobs.sql"), "utf8");
  const listingsSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/job_listing.sql"), "utf8");
  const addToTrackerSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/add_to_tracker.sql"), "utf8");
  const profileSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/profile.sql"), "utf8");
  const resumeSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/resume.sql"), "utf8");
  const statusHistorySql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/status_history.sql"), "utf8");
  const conversationsSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_conversations.sql"), "utf8");
  const consentSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_context_consent.sql"), "utf8");
  const goalsSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_career_goals.sql"), "utf8");
  const goalsRollbackSql = fs.readFileSync(path.join(__dirname, "../../src/models/schema/ai_career_goals_rollback.sql"), "utf8");

  function headers(token = "token-a") {
    return { authorization: `Bearer ${token}`, "content-type": "application/json" };
  }

  before(async () => {
    const defaultUrl = process.env.DATABASE_URL;
    assert.ok(defaultUrl, "DATABASE_URL must be configured in Backend/.env");

    const parsed = new URL(defaultUrl);
    const baseConnStr = `${parsed.protocol}//${parsed.username}:${parsed.password}@${parsed.host}/postgres`;
    adminPool = new Pool({ connectionString: baseConnStr });

    testDbName = `evolexa_u5_strategy_test_${Date.now()}`;
    await adminPool.query(`CREATE DATABASE ${testDbName};`);

    const testConnStr = `${parsed.protocol}//${parsed.username}:${parsed.password}@${parsed.host}/${testDbName}`;
    testPool = new Pool({ connectionString: testConnStr });

    const cleanedUsersSql = usersSql.replace(/CREATE\s+DATABASE\s+[^;]+;/i, "");
    await testPool.query(cleanedUsersSql);
    await testPool.query(jobsSql);
    await testPool.query(listingsSql);
    await testPool.query(addToTrackerSql);
    await testPool.query(profileSql);
    await testPool.query(resumeSql);
    await testPool.query(statusHistorySql);
    await testPool.query(conversationsSql);
    await testPool.query(consentSql);
    await testPool.query(goalsSql);

    userAId = crypto.randomUUID();
    userBId = crypto.randomUUID();
    sparseUserId = crypto.randomUUID();

    await testPool.query(
      `INSERT INTO users (id, first_name, last_name, email, user_name, password_hash)
       VALUES
         ($1, 'Alice', 'Dev', 'alice.u5@example.com', 'alice_u5', 'hash_a'),
         ($2, 'Bob', 'Dev', 'bob.u5@example.com', 'bob_u5', 'hash_b'),
         ($3, 'Cara', 'New', 'cara.u5@example.com', 'cara_u5', 'hash_c');`,
      [userAId, userBId, sparseUserId]
    );

    await testPool.query(
      `INSERT INTO user_profiles (user_id, headline, bio, skills, experience)
       VALUES ($1, 'Backend Engineer', 'Built APIs.', $2::jsonb, $3::jsonb);`,
      [
        userAId,
        JSON.stringify(["Node.js", "PostgreSQL"]),
        JSON.stringify([
          { role: "Backend Engineer", company: "DataCore", startDate: "2022-01-01", endDate: "2025-01-01", description: "Maintained APIs." }
        ])
      ]
    );

    const listingRes = await testPool.query(
      `INSERT INTO job_listings (title, company, location, job_type, work_mode, experience_level, posted_date, requirements, link)
       VALUES ('Senior Backend Engineer', 'ScaleGrid', 'Remote', 'fulltime', 'remote', 'senior', CURRENT_DATE, ARRAY['Node.js', 'PostgreSQL', 'Kubernetes'], 'https://example.com/sg')
       RETURNING id;`
    );
    await testPool.query(
      `INSERT INTO jobs (user_id, company, role, status, job_type, work_mode, source_listing_id, notes)
       VALUES ($1, 'ScaleGrid', 'Senior Backend Engineer', 'saved', 'fulltime', 'remote', $2, 'SECRET_NOTE_U5');`,
      [userAId, listingRes.rows[0].id]
    );

    const boundGoalModel = {
      listGoalsByUserId: (uid, opts) => goalModel.listGoalsByUserId(uid, opts, testPool),
      getGoalById: (uid, gid) => goalModel.getGoalById(uid, gid, testPool),
      createGoal: (uid, input) => goalModel.createGoal(uid, input, testPool),
      updateGoal: (uid, gid, patch) => goalModel.updateGoal(uid, gid, patch, testPool),
      deleteGoal: (uid, gid) => goalModel.deleteGoal(uid, gid, testPool),
      addMilestone: (uid, gid, input) => goalModel.addMilestone(uid, gid, input, testPool),
      updateMilestone: (uid, gid, mid, patch) => goalModel.updateMilestone(uid, gid, mid, patch, testPool),
      deleteMilestone: (uid, gid, mid) => goalModel.deleteMilestone(uid, gid, mid, testPool)
    };

    const careerContextBuilder = new CareerContextBuilder({ pool: testPool });
    const workflowService = new CareerStrategyWorkflowService({
      pool: testPool,
      careerContextBuilder,
      consentModel,
      goalModel: boundGoalModel
    });

    const controller = createCareerStrategyController({
      workflowService,
      goalModel: boundGoalModel
    });

    const authStub = (req, res, next) => {
      const auth = req.headers.authorization;
      if (auth === "Bearer token-a") req.user = { userId: userAId };
      else if (auth === "Bearer token-b") req.user = { userId: userBId };
      else if (auth === "Bearer token-sparse") req.user = { userId: sparseUserId };
      else return res.status(401).json({ message: "Unauthorized" });
      return next();
    };

    const app = express();
    app.use(express.json());
    app.use("/api/career-strategist/workflows", createCareerWorkflowRouter({ controller, authMiddleware: authStub }));
    app.use("/api/career-strategist/goals", createCareerGoalsRouter({ controller, authMiddleware: authStub }));

    httpServer = http.createServer(app);
    await new Promise((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    if (testPool) await testPool.end();
    if (adminPool && testDbName) {
      await adminPool.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid();",
        [testDbName]
      );
      await adminPool.query(`DROP DATABASE IF EXISTS ${testDbName};`);
      await adminPool.end();
    }
  });

  test("1. Schema rollback preserves unrelated tables, reapplication succeeds, and composite FK blocks cross-user milestones", async () => {
    await testPool.query(goalsRollbackSql);
    const tablesAfterDrop = await testPool.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('users', 'ai_conversations', 'ai_career_goals', 'ai_career_goal_milestones') ORDER BY table_name;`
    );
    assert.deepEqual(tablesAfterDrop.rows.map((r) => r.table_name), ["ai_conversations", "users"]);

    await testPool.query(goalsSql);
    const goal = await goalModel.createGoal(
      userAId,
      { confirmed: true, title: "FK integrity check", workflowType: "custom" },
      testPool
    );

    // Attempt attaching milestone carrying User B's id onto User A's goal -> rejected by composite FK
    await assert.rejects(
      () =>
        testPool.query(
          `INSERT INTO ai_career_goal_milestones (goal_id, user_id, title) VALUES ($1::uuid, $2::uuid, 'Injected');`,
          [goal.id, userBId]
        ),
      (err) => err.code === "23503"
    );

    // CHECK constraint enforces completed_at atomicity
    await assert.rejects(
      () =>
        testPool.query(
          `INSERT INTO ai_career_goal_milestones (goal_id, user_id, title, status, completed_at) VALUES ($1::uuid, $2::uuid, 'Bad', 'completed', NULL);`,
          [goal.id, userAId]
        ),
      (err) => err.code === "23514"
    );

    await goalModel.deleteGoal(userAId, goal.id, testPool);
  });

  test("2. Goal creation requires explicit confirmation (confirmed: true) and rejects unauthenticated/spoofed requests", async () => {
    const unauth = await fetch(`${baseUrl}/api/career-strategist/goals`);
    assert.equal(unauth.status, 401);

    // Unconfirmed goal MUST be rejected
    const unconfirmed = await fetch(`${baseUrl}/api/career-strategist/goals`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({ title: "Auto-suggested goal", workflowType: "transition_plan" })
    });
    assert.equal(unconfirmed.status, 400);
    const errBody = await unconfirmed.json();
    assert.equal(errBody.error.code, "AI_GOAL_CONFIRMATION_REQUIRED");

    // Client userId override rejected
    const spoofed = await fetch(`${baseUrl}/api/career-strategist/goals`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({ userId: userBId, confirmed: true, title: "Spoofed" })
    });
    assert.equal(spoofed.status, 400);
    assert.equal((await spoofed.json()).error.code, "AI_STRATEGY_OVERRIDE_FORBIDDEN");
  });

  test("3. Concurrent goals, milestone lifecycle, progress tracking, cross-user isolation, and ON DELETE SET NULL conversation link", async () => {
    const convA = await conversationModel.createConversation({ userId: userAId, title: "Goal thread" }, testPool);

    // User A creates two concurrent confirmed goals
    const g1Res = await fetch(`${baseUrl}/api/career-strategist/goals`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({
        confirmed: true,
        conversationId: convA.id,
        workflowType: "interview_prep",
        title: "ScaleGrid Interview Prep",
        targetRole: "Senior Backend Engineer",
        targetDate: "2027-01-31",
        milestones: [
          { title: "Role and company understanding" },
          { title: "Technical preparation" }
        ]
      })
    });
    assert.equal(g1Res.status, 201);
    const { goal: g1 } = await g1Res.json();
    assert.equal(g1.milestones.length, 2);
    assert.equal(g1.progress.completionPercent, 0);

    const g2Res = await fetch(`${baseUrl}/api/career-strategist/goals`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({
        confirmed: true,
        workflowType: "skill_roadmap",
        title: "Learn Kubernetes Basics"
      })
    });
    assert.equal(g2Res.status, 201);

    // User B cannot access, mutate, delete, or attach milestones to User A's goal
    assert.equal((await fetch(`${baseUrl}/api/career-strategist/goals/${g1.id}`, { headers: headers("token-b") })).status, 404);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/career-strategist/goals/${g1.id}`, {
          method: "PATCH",
          headers: headers("token-b"),
          body: JSON.stringify({ status: "archived" })
        })
      ).status,
      404
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/career-strategist/goals/${g1.id}/milestones`, {
          method: "POST",
          headers: headers("token-b"),
          body: JSON.stringify({ title: "Unauthorized milestone" })
        })
      ).status,
      404
    );
    // User B cannot link User A's conversation
    assert.equal(
      (
        await fetch(`${baseUrl}/api/career-strategist/goals`, {
          method: "POST",
          headers: headers("token-b"),
          body: JSON.stringify({ confirmed: true, conversationId: convA.id, title: "Cross-user link" })
        })
      ).status,
      404
    );

    // Complete first milestone -> 50% progress + completedAt populated
    const m1 = g1.milestones[0];
    const updRes = await fetch(`${baseUrl}/api/career-strategist/goals/${g1.id}/milestones/${m1.id}`, {
      method: "PATCH",
      headers: headers("token-a"),
      body: JSON.stringify({ status: "completed" })
    });
    assert.equal(updRes.status, 200);
    const { goal: afterComplete } = await updRes.json();
    assert.equal(afterComplete.progress.completedMilestones, 1);
    assert.equal(afterComplete.progress.completionPercent, 50);
    assert.ok(afterComplete.milestones[0].completedAt);

    // Add third milestone under row lock
    const addMsRes = await fetch(`${baseUrl}/api/career-strategist/goals/${g1.id}/milestones`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({ title: "Mock interview practice", status: "in_progress" })
    });
    assert.equal(addMsRes.status, 201);
    const { goal: afterAdd } = await addMsRes.json();
    assert.equal(afterAdd.milestones.length, 3);
    assert.equal(afterAdd.milestones[2].sortOrder, 3);

    // Deleting referenced conversation keeps goal intact with conversationId = null
    await conversationModel.deleteConversation(userAId, convA.id, testPool);
    const afterConvDel = await goalModel.getGoalById(userAId, g1.id, testPool);
    assert.ok(afterConvDel);
    assert.equal(afterConvDel.conversationId, null);
  });

  test("4. Strategy workflows enforce consent, distinguish undocumented vs disabled skills, include 6 interview stages, and never auto-persist goals", async () => {
    const wfListRes = await fetch(`${baseUrl}/api/career-strategist/workflows`, { headers: headers("token-a") });
    assert.equal(wfListRes.status, 200);
    const wfList = (await wfListRes.json()).workflows;
    assert.equal(wfList.length, 4);

    // Default-deny User A prepares transition_plan -> zero private leaks, draft unconfirmed
    const goalsBefore = (await goalModel.listGoalsByUserId(userAId, {}, testPool)).goals.length;
    const deniedPrepRes = await fetch(`${baseUrl}/api/career-strategist/workflows/prepare`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({ workflowType: "transition_plan", inputs: { targetRole: "Staff Engineer" } })
    });
    assert.equal(deniedPrepRes.status, 200);
    const deniedPrep = await deniedPrepRes.json();
    assert.equal(deniedPrep.suggestedGoalDraft.confirmed, false);
    assert.ok(deniedPrep.prompt.length <= 4000);
    assert.ok(deniedPrep.evidenceSummary.missingConsentCategories.includes("skills"));
    assert.equal(deniedPrep.evidenceSummary.topOpportunities.length, 0);
    assert.equal(deniedPrep.prompt.includes("SECRET_NOTE_U5"), false);
    assert.equal((await goalModel.listGoalsByUserId(userAId, {}, testPool)).goals.length, goalsBefore);

    // Grant User A consent -> interview_prep includes exact 6 stages & application_strategy pulls deterministic match score
    await consentModel.updateConsentByUserId(
      userAId,
      { career_profile: true, skills: true, experience: true, saved_jobs: true, job_matching: true, career_insights: true },
      testPool
    );

    const interviewPrepRes = await fetch(`${baseUrl}/api/career-strategist/workflows/prepare`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({ workflowType: "interview_prep", inputs: { targetRole: "Senior Backend Engineer", company: "ScaleGrid" } })
    });
    const interviewPrep = await interviewPrepRes.json();
    for (const stage of INTERVIEW_STAGES) {
      assert.ok(interviewPrep.prompt.includes(stage), `Missing interview stage: ${stage}`);
    }
    assert.equal(interviewPrep.suggestedGoalDraft.milestones.length, 6);

    const skillRoadmapRes = await fetch(`${baseUrl}/api/career-strategist/workflows/prepare`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({ workflowType: "skill_roadmap" })
    });
    const skillRoadmap = await skillRoadmapRes.json();
    assert.ok(skillRoadmap.evidenceSummary.priorityMissingSkills.includes("kubernetes"));
    assert.ok(skillRoadmap.prompt.includes("Confirmed active career goals"));

    const appStratRes = await fetch(`${baseUrl}/api/career-strategist/workflows/prepare`, {
      method: "POST",
      headers: headers("token-a"),
      body: JSON.stringify({ workflowType: "application_strategy" })
    });
    const appStrat = await appStratRes.json();
    assert.equal(appStrat.evidenceSummary.topOpportunities[0].company, "ScaleGrid");
    assert.equal(typeof appStrat.evidenceSummary.topOpportunities[0].score, "number");
    assert.equal(appStrat.prompt.includes("SECRET_NOTE_U5"), false);

    // Sparse user WITH skills consent granted sees "undocumented" note rather than "disabled"
    await consentModel.updateConsentByUserId(sparseUserId, { skills: true }, testPool);
    const sparseRes = await fetch(`${baseUrl}/api/career-strategist/workflows/prepare`, {
      method: "POST",
      headers: headers("token-sparse"),
      body: JSON.stringify({ workflowType: "skill_roadmap" })
    });
    const sparsePrep = await sparseRes.json();
    assert.equal(sparsePrep.evidenceSummary.missingConsentCategories.includes("skills"), false);
    assert.ok(
      sparsePrep.evidenceSummary.incompleteDataNotes.some((n) => n.toLowerCase().includes("undocumented"))
    );

    // Client permission override in prepare payload rejected
    const badPrep = await fetch(`${baseUrl}/api/career-strategist/workflows/prepare`, {
      method: "POST",
      headers: headers("token-sparse"),
      body: JSON.stringify({ workflowType: "skill_roadmap", permissions: { saved_jobs: true } })
    });
    assert.equal(badPrep.status, 400);
  });
});
