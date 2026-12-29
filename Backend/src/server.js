require("dotenv").config();

const express = require("express");
const cors = require("cors");
const pool = require("./configs/db");
const { connectRedis, closeRedis, isRedisConfigured } = require("./configs/redis");
const { runSchemaMigrations } = require("./services/db/migrationRunner");

// Unit 4, 7, 9 & 10 AI Infrastructure
const { LeaseFencingEngine } = require("./services/ai/LeaseFencingEngine");
const { AdmissionController } = require("./services/ai/AdmissionController");
const { DurableDispatchCommitService } = require("./services/ai/DurableDispatchCommitService");
const { SettlementCoordinator } = require("./services/ai/SettlementCoordinator");
const { StreamTeardownManager } = require("./services/ai/StreamTeardownManager");
const { runStartupRecovery } = require("./services/ai/CrashRecoveryService");
const { ApplicationLifecycleCoordinator } = require("./services/ai/lifecycle/ApplicationLifecycleCoordinator");

// Controller & Orchestration dependencies for Career Strategist
const verifyToken = require("./middleware/auth.middleware");
const { careerAssessmentLimiter } = require("./middleware/rateLimiter");
const { createCareerStrategistController } = require("./controller/careerStrategist.controller");
const { CareerStrategistService } = require("./services/ai/CareerStrategistService");
const { GroqProviderAdapter } = require("./services/ai/providers/groq/GroqProviderAdapter");
const { CareerContextBuilder } = require("./services/ai/context/CareerContextBuilder");
const { CareerChatService } = require("./services/ai/CareerChatService");
const { createCareerChatController } = require("./controller/careerChat.controller");
const { createCareerChatRouter } = require("./routes/careerChat.routes");
const { createTrustedPermissionResolver } = require("./models/files/ai/aiContextConsent.model");
const { createCareerContextConsentController } = require("./controller/careerContextConsent.controller");
const { createCareerContextConsentRouter } = require("./routes/careerContextConsent.routes");
const { CareerStrategyWorkflowService } = require("./services/ai/CareerStrategyWorkflowService");
const { createCareerStrategyController } = require("./controller/careerStrategy.controller");
const { createCareerWorkflowRouter, createCareerGoalsRouter } = require("./routes/careerStrategy.routes");

const app = express();

// Trust single reverse proxy (Render) in production so rate limiters resolve real client IPs
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// Core middleware
app.use(cors());
app.use(express.json());

// ----------------------------------------------------------------------------
// 1. Singleton Lifecycle Infrastructure Construction
// ----------------------------------------------------------------------------
const instanceId = process.env.INSTANCE_ID || `inst-${process.pid}-${Date.now().toString(36)}`;

const leaseFencingEngine = new LeaseFencingEngine({
  instanceId,
  pool,
  leaseTtlSeconds: 45,
  cadenceSeconds: 10
});

const settlementCoordinator = new SettlementCoordinator({ pool });

const streamTeardownManager = new StreamTeardownManager({
  teardownBudgetMs: 5000,
  streamDeadlineMs: 45000
});

const lifecycleCoordinator = new ApplicationLifecycleCoordinator({
  pool,
  leaseFencingEngine,
  streamTeardownManager,
  instanceId
});

// Wrap StreamTeardownManager to intercept and track every active stream session synchronously
const wrappedStreamManager = lifecycleCoordinator.wrapStreamTeardownManager(streamTeardownManager);

// ----------------------------------------------------------------------------
// 2. Health & Diagnostic Endpoints (Mounted before auth & rate-limiters)
// ----------------------------------------------------------------------------
app.get("/health/live", (req, res) => lifecycleCoordinator.handleLiveness(req, res));
app.get("/health/ready", (req, res) => lifecycleCoordinator.handleReadiness(req, res));

app.get("/api/hello", (req, res) => {
  res.json({ message: "Connection Successfull!!!" });
});

// ----------------------------------------------------------------------------
// 3. In-Flight Request Tracking Middleware
// ----------------------------------------------------------------------------
app.use((req, res, next) => {
  if (lifecycleCoordinator.isShuttingDown) {
    return res.status(503).json({
      message: "Server is shutting down. New requests are rejected.",
      error: {
        code: "SERVER_SHUTTING_DOWN",
        message: "Server is draining. New requests rejected."
      }
    });
  }
  lifecycleCoordinator.trackRequest(req, res);
  next();
});

// ----------------------------------------------------------------------------
// 4. Application Routes
// ----------------------------------------------------------------------------
const authRoutes = require("./routes/auth.routes");
const jobsRoutes = require("./routes/jobs.routes");
const listingsRoutes = require("./routes/listings.routes");
const settingsRoutes = require("./routes/settings.routes");
const resumeRoutes = require("./routes/resume.routes");
const profileRoutes = require("./routes/profile.routes");
const insightsRoutes = require("./routes/insights.routes");

app.use("/api/auth", authRoutes);
app.use("/api/jobs", jobsRoutes);
app.use("/api/listings", listingsRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/resume", resumeRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/insights", insightsRoutes);

// Composed Career Strategist Assessment Pipeline with wrapped StreamTeardownManager
const groqProviderAdapter = new GroqProviderAdapter({
  streamTeardownManager: wrappedStreamManager
});
const careerStrategistService = new CareerStrategistService({
  provider: groqProviderAdapter
});
const careerStrategistController = createCareerStrategistController({
  careerStrategistService
});

const careerStrategistRouter = express.Router();
careerStrategistRouter.post("/assessment", verifyToken, careerAssessmentLimiter, careerStrategistController.generateAssessment);
careerStrategistRouter.post("/", verifyToken, careerAssessmentLimiter, careerStrategistController.generateAssessment);

app.use("/api/career-strategist", careerStrategistRouter);

// Composed Career Strategist Chatbot Conversation Pipeline (Phase 1.11-U3)
const admissionController = new AdmissionController({
  leaseFencingEngine,
  pool
});
const durableDispatchCommitService = new DurableDispatchCommitService({
  leaseFencingEngine,
  pool
});
const careerContextBuilder = new CareerContextBuilder({
  pool
});
const chatGroqProviderAdapter = new GroqProviderAdapter({
  streamTeardownManager: wrappedStreamManager,
  requireAuthorization: true
});
const careerChatService = new CareerChatService({
  pool,
  careerContextBuilder,
  admissionController,
  durableDispatchCommitService,
  settlementCoordinator,
  providerAdapter: chatGroqProviderAdapter,
  trustedPermissionResolver: createTrustedPermissionResolver({ pool })
});
const careerChatController = createCareerChatController({
  careerChatService
});
const careerChatRouter = createCareerChatRouter({
  controller: careerChatController
});
const careerContextConsentController = createCareerContextConsentController();
const careerContextConsentRouter = createCareerContextConsentRouter({
  controller: careerContextConsentController
});
const careerStrategyWorkflowService = new CareerStrategyWorkflowService({
  pool,
  careerContextBuilder
});
const careerStrategyController = createCareerStrategyController({
  workflowService: careerStrategyWorkflowService
});
const careerWorkflowRouter = createCareerWorkflowRouter({
  controller: careerStrategyController
});
const careerGoalsRouter = createCareerGoalsRouter({
  controller: careerStrategyController
});

app.use("/api/career-strategist/conversations", careerChatRouter);
app.use("/api/career-strategist/consent", careerContextConsentRouter);
app.use("/api/career-strategist/workflows", careerWorkflowRouter);
app.use("/api/career-strategist/goals", careerGoalsRouter);

// ----------------------------------------------------------------------------
// 5. Deterministic Asynchronous Bootstrap
// ----------------------------------------------------------------------------
/**
 * Starts the application server with ordered dependency verification,
 * startup crash recovery, lease fencing, and HTTP listener binding.
 *
 * @param {Object} [options] - Test injection overrides.
 * @returns {Promise<import('http').Server>} Running HTTP server instance.
 */
async function startServer(options = {}) {
  const effectivePort = options.port || process.env.PORT || 5000;
  const effectivePool = options.pool || pool;
  const effectiveLeaseEngine = options.leaseFencingEngine || leaseFencingEngine;
  const effectiveCoordinator = options.lifecycleCoordinator || lifecycleCoordinator;
  const effectiveSettlementCoordinator = options.settlementCoordinator || settlementCoordinator;

  // Step 1: Database Reachability Check
  try {
    await effectivePool.query("SELECT 1;");
    console.log("[STARTUP] PostgreSQL database reachability confirmed.");
  } catch (dbErr) {
    console.error("[STARTUP_FATAL] Database connection verification failed:", dbErr.message);
    await effectiveCoordinator.abortStartup(dbErr, { stage: "DATABASE_CONNECTIVITY" });
    return null;
  }

  // Step 1.2: Optional Redis Connection (non-fatal — degrades gracefully to in-memory)
  if (isRedisConfigured()) {
    const redisClient = await connectRedis();
    if (redisClient) {
      console.log("[STARTUP] Redis connected for unified caching and rate limiting.");
    } else {
      console.warn("[STARTUP_WARN] Redis configured but unreachable; continuing with in-memory fallback.");
    }
  }

  // Step 1.5: Automatic Tracked Schema Migrations (enabled on CLI start unless AUTO_MIGRATE=false)
  if (options.autoMigrate === true || typeof options.runMigrationsFn === "function") {
    try {
      const migrateResult = await (options.runMigrationsFn || runSchemaMigrations)({
        pool: effectivePool
      });
      console.log(
        `[STARTUP] Schema migrations verified: ${migrateResult.applied.length} applied, ` +
        `${migrateResult.baselined.length} baselined, ${migrateResult.skipped.length} up to date.`
      );
    } catch (migErr) {
      console.error("[STARTUP_FATAL] Schema migration failed:", migErr.message);
      await effectiveCoordinator.abortStartup(migErr, { stage: "SCHEMA_MIGRATION" });
      return null;
    }
  }

  // Step 2: Unit 4 Lease Fencing Bootstrap (STANDBY)
  try {
    await effectiveLeaseEngine.initialize();
    console.log(`[STARTUP] Lease fencing engine initialized in ${effectiveLeaseEngine.state} state.`);
  } catch (leaseErr) {
    console.error("[STARTUP_FATAL] Lease fencing initialization failed:", leaseErr.message);
    await effectiveCoordinator.abortStartup(leaseErr, { stage: "LEASE_INITIALIZATION" });
    return null;
  }

  // Step 3: Unit 9 Startup Crash Recovery Execution
  try {
    const recoveryResult = await (options.runRecoveryFn || runStartupRecovery)({
      pool: effectivePool,
      coordinator: effectiveSettlementCoordinator,
      batchSize: 50
    });

    if (!recoveryResult || recoveryResult.failedAttempts > 0) {
      const failedCount = recoveryResult?.failedAttempts || "unknown";
      const recoveryErr = new Error(`Startup crash recovery encountered ${failedCount} unresolvable attempts.`);
      console.error("[STARTUP_FATAL] Incomplete crash recovery; aborting startup:", recoveryErr.message);
      await effectiveCoordinator.abortStartup(recoveryErr, { stage: "CRASH_RECOVERY_UNRESOLVED" });
      return null;
    }

    effectiveCoordinator.markRecoveryComplete();
    console.log(
      `[STARTUP] Crash recovery completed: ${recoveryResult.recoveredPrepared} prepared, ` +
      `${recoveryResult.recoveredDispatchedPending} dispatched_pending, ${recoveryResult.alreadySettled} already settled.`
    );
  } catch (recErr) {
    console.error("[STARTUP_FATAL] Startup crash recovery threw exception:", recErr.message);
    await effectiveCoordinator.abortStartup(recErr, { stage: "CRASH_RECOVERY_EXCEPTION" });
    return null;
  }

  // Step 4: Coordinator Lease Acquisition Attempt
  try {
    const acquired = await effectiveLeaseEngine.tryAcquireLease({ autoStartHeartbeat: true });
    if (acquired) {
      console.log(`[STARTUP] Instance acquired coordinator lease (epoch: ${effectiveLeaseEngine.currentEpoch}).`);
    } else {
      console.log(`[STARTUP] Coordinator lease is contested or held by another node. Operating in STANDBY mode.`);
    }
  } catch (acquireErr) {
    console.warn(`[STARTUP_WARN] Lease acquisition check encountered error: ${acquireErr.message}. Operating in STANDBY.`);
  }

  // Step 5: Start HTTP Listener & Transition to READY
  return new Promise((resolve) => {
    let server;
    try {
      server = app.listen(effectivePort, () => {
        console.log(`Server running on port:${effectivePort}`);
        effectiveCoordinator.attachServer(server);
        effectiveCoordinator.registerSignalHandlers();
        effectiveCoordinator.markReady();
        resolve(server);
      });

      server.on("error", async (listenErr) => {
        console.error("[STARTUP_FATAL] HTTP listener binding error:", listenErr.message);
        await effectiveCoordinator.abortStartup(listenErr, { stage: "HTTP_LISTENER_BIND" });
        resolve(null);
      });
    } catch (bindErr) {
      console.error("[STARTUP_FATAL] Failed to initiate app.listen:", bindErr.message);
      effectiveCoordinator.abortStartup(bindErr, { stage: "HTTP_LISTENER_BIND" }).then(() => resolve(null));
    }
  });
}

// Auto-start when executed directly from CLI
if (require.main === module) {
  startServer({ autoMigrate: process.env.AUTO_MIGRATE !== "false" }).catch((err) => {
    console.error("[FATAL] Unhandled server bootstrap error:", err);
    process.exit(1);
  });
}

module.exports = {
  app,
  startServer,
  lifecycleCoordinator,
  leaseFencingEngine,
  streamTeardownManager,
  settlementCoordinator,
  admissionController,
  durableDispatchCommitService,
  careerChatService,
  closeRedis
};
