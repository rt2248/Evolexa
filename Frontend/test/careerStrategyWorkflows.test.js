import { describe, it, beforeEach, afterEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transform } from "sucrase";

import {
  STRATEGY_WORKFLOW_CATALOG,
  createCareerGoal,
  prepareStrategyWorkflow,
} from "../src/services/careerStrategyService.js";
import { useCareerStrategy } from "../src/hooks/useCareerStrategy.js";
import { isGoalOverdue, summarizeCareerOverview } from "../src/utils/careerOverview.js";

function createHookRunner(hookFn) {
  let hookStates = [];
  let hookIndex = 0;
  let effects = [];
  let cleanups = [];
  let isMounted = true;
  let currentResult = null;

  const dispatcher = {
    useState(initialValue) {
      const idx = hookIndex++;
      if (hookStates[idx] === undefined) {
        hookStates[idx] = typeof initialValue === "function" ? initialValue() : initialValue;
      }
      const setState = (newValue) => {
        hookStates[idx] = typeof newValue === "function" ? newValue(hookStates[idx]) : newValue;
        if (isMounted) rerender();
      };
      return [hookStates[idx], setState];
    },
    useRef(initialValue) {
      const idx = hookIndex++;
      if (hookStates[idx] === undefined) {
        hookStates[idx] = { current: initialValue };
      }
      return hookStates[idx];
    },
    useCallback(cb) {
      return cb;
    },
    useEffect(eff) {
      effects.push(eff);
    },
  };

  function rerender() {
    hookIndex = 0;
    const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prev = internals.H;
    internals.H = dispatcher;
    try {
      currentResult = hookFn();
    } finally {
      internals.H = prev;
    }
  }

  rerender();
  for (const eff of effects) {
    const cln = eff();
    if (typeof cln === "function") cleanups.push(cln);
  }
  effects = [];

  return {
    get current() {
      return currentResult;
    },
    unmount() {
      isMounted = false;
      for (const cln of cleanups) cln();
      cleanups = [];
    },
  };
}

async function compileJsxForTest(relativePath, substitutions = []) {
  const fullPath = path.resolve(import.meta.dirname, "..", relativePath);
  let code = fs.readFileSync(fullPath, "utf-8");

  for (const [pattern, replacement] of substitutions) {
    code = code.replace(pattern, replacement);
  }

  const transformed = transform(code, {
    transforms: ["jsx"],
    jsxRuntime: "classic",
    production: true,
  }).code;

  const compiledDir = path.resolve(import.meta.dirname, ".compiled-strategy");
  if (!fs.existsSync(compiledDir)) fs.mkdirSync(compiledDir, { recursive: true });

  const outFile = path.resolve(compiledDir, path.basename(relativePath, ".jsx") + ".mjs");
  fs.writeFileSync(outFile, transformed, "utf-8");

  const fileUrl = new URL("file:///" + outFile.replace(/\\/g, "/"));
  const mod = await import(fileUrl.href + "?t=" + Date.now());
  return mod.default;
}

describe("Phase 1.12-U5 — Frontend Strategy Workflows & Goals UI Suite", () => {
  let originalFetch;
  let originalLocalStorage;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalLocalStorage = globalThis.localStorage;
    const store = new Map([["token", "valid-test-jwt"]]);
    globalThis.localStorage = {
      get length() { return store.size; },
      key(i) { return Array.from(store.keys())[i] ?? null; },
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { store.set(k, String(v)); },
      removeItem(k) { store.delete(k); },
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalLocalStorage;
  });

  after(() => {
    const compiledDir = path.resolve(import.meta.dirname, ".compiled-strategy");
    if (fs.existsSync(compiledDir)) {
      fs.rmSync(compiledDir, { recursive: true, force: true });
    }
  });

  it("1. Enforces confirmed: true before saving goals and validates workflow calls", async () => {
    await assert.rejects(
      () => createCareerGoal({ goal: { title: "Unconfirmed Goal" } }),
      (err) => err.code === "AI_GOAL_CONFIRMATION_REQUIRED" && err.status === 400
    );

    let capturedBody = null;
    globalThis.fetch = async (url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ prompt: "Prepared prompt", suggestedGoalDraft: { confirmed: false, title: "Draft" } }),
      };
    };

    const res = await prepareStrategyWorkflow({
      workflowType: "interview_prep",
      inputs: { targetRole: "Backend Engineer" },
    });
    assert.equal(capturedBody.workflowType, "interview_prep");
    assert.equal(res.suggestedGoalDraft.confirmed, false);
  });

  it("2. Hook loads goals, confirms goals, updates milestones, and deletes cleanly", async () => {
    let dbGoals = [];

    globalThis.fetch = async (url, opts = {}) => {
      if (url.endsWith("/workflows")) {
        return { ok: true, status: 200, headers: new Headers(), json: async () => ({ workflows: STRATEGY_WORKFLOW_CATALOG }) };
      }
      if (opts.method === "GET" && url.includes("/goals")) {
        return { ok: true, status: 200, headers: new Headers(), json: async () => ({ goals: dbGoals }) };
      }
      if (opts.method === "POST" && url.endsWith("/goals")) {
        const body = JSON.parse(opts.body);
        assert.equal(body.confirmed, true);
        const created = {
          id: "g-1",
          ...body,
          status: "active",
          milestones: [{ id: "m-1", title: "Step 1", status: "pending" }],
          progress: { totalMilestones: 1, completedMilestones: 0, completionPercent: 0 },
        };
        dbGoals = [created];
        return { ok: true, status: 201, headers: new Headers(), json: async () => ({ goal: created }) };
      }
      if (opts.method === "PATCH" && url.includes("/milestones/m-1")) {
        const updated = {
          ...dbGoals[0],
          milestones: [{ id: "m-1", title: "Step 1", status: "completed" }],
          progress: { totalMilestones: 1, completedMilestones: 1, completionPercent: 100 },
        };
        dbGoals = [updated];
        return { ok: true, status: 200, headers: new Headers(), json: async () => ({ goal: updated }) };
      }
      if (opts.method === "DELETE") {
        dbGoals = [];
        return { ok: true, status: 200, headers: new Headers(), json: async () => ({ deleted: true }) };
      }
      throw new Error(`Unexpected call: ${opts.method} ${url}`);
    };

    const hook = createHookRunner(() => useCareerStrategy());
    await hook.current.loadGoals();
    assert.equal(hook.current.goals.length, 0);

    await hook.current.confirmAndSaveGoal({ title: "Crack interviews", workflowType: "interview_prep" });
    assert.equal(hook.current.goals.length, 1);
    assert.equal(hook.current.activeGoalsCount, 1);

    await hook.current.updateMilestone("g-1", "m-1", { status: "completed" });
    assert.equal(hook.current.goals[0].progress.completionPercent, 100);

    await hook.current.removeGoal("g-1");
    assert.equal(hook.current.goals.length, 0);
  });

  it("3. Renders StrategyWorkflowModal workflows & goals tabs without emojis", async () => {
    const sharedButtonStub = `const Button = ({ children, isLoading, ...props }) => React.createElement("button", props, children);`;
    const tabsStub = `const Tabs = ({ items, value }) => React.createElement("div", { role: "tablist" }, items.map((t) => React.createElement("button", { key: t.value, "aria-selected": t.value === value }, t.label)));`;
    const modalStub = `
      const Modal = ({ isOpen, children }) => (isOpen ? React.createElement("div", null, children) : null);
      const ModalHeader = ({ children }) => React.createElement("div", null, children);
      const ModalTitle = ({ children }) => React.createElement("h2", null, children);
      const ModalContent = ({ children }) => React.createElement("div", null, children);
      const ModalFooter = ({ children }) => React.createElement("div", null, children);
    `;
    const svcStub = `
      const GOAL_STATUS_OPTIONS = ["active", "paused", "completed", "archived"];
      const MILESTONE_STATUS_OPTIONS = ["pending", "in_progress", "completed", "blocked"];
    `;

    const StrategyWorkflowModal = await compileJsxForTest("src/components/career_strategist/StrategyWorkflowModal.jsx", [
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, sharedButtonStub],
      [/import\s+Tabs\s+from\s+["'][^"']+["'];?/g, tabsStub],
      [/import\s*\{[\s\S]*?\}\s*from\s*["']\.\.\/shared\/Modal["'];?/g, modalStub],
      [/import\s*\{[\s\S]*?\}\s*from\s*["']\.\.\/\.\.\/services\/careerStrategyService["'];?/g, svcStub],
      [
        /import\s*\{[\s\S]*?\}\s*from\s*["']\.\.\/\.\.\/utils\/careerOverview["'];?/g,
        'import { isGoalOverdue, summarizeCareerOverview } from "../../src/utils/careerOverview.js";',
      ],
      [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, `const cn = (...p) => p.filter(Boolean).join(" ");`],
    ]);

    // U6 Overview aggregation helper tests
    const overviewData = summarizeCareerOverview(
      [
        {
          id: "g-overdue",
          title: "Finish System Design Prep",
          workflowType: "interview_prep",
          status: "active",
          targetDate: "2020-01-01",
          conversationId: "conv-1",
          milestones: [
            { id: "m-1", title: "Mock practice", status: "blocked" },
            { id: "m-2", title: "STAR review", status: "completed" },
          ],
        },
        {
          id: "g-done",
          title: "Profile Audit",
          workflowType: "custom",
          status: "completed",
          milestones: [{ id: "m-3", title: "Update skills", status: "completed" }],
        },
        {
          id: "g-arch",
          title: "Archived Old Plan",
          workflowType: "skill_roadmap",
          status: "archived",
          milestones: [{ id: "m-4", title: "Ignored milestone", status: "pending" }],
        },
      ],
      "2026-12-20"
    );
    assert.equal(overviewData.activeCount, 1);
    assert.equal(overviewData.completedCount, 1);
    assert.equal(overviewData.archivedCount, 1);
    assert.equal(overviewData.overdueGoals.length, 1);
    assert.equal(overviewData.totalMilestones, 3);
    assert.equal(overviewData.completedMilestones, 2);
    assert.equal(overviewData.overallPercent, 67);
    assert.equal(overviewData.nextMilestones[0].isOverdue, true);
    assert.equal(isGoalOverdue({ status: "completed", targetDate: "2020-01-01" }, "2026-12-20"), false);

    // Overview tab rendering check
    const overviewHtml = renderToStaticMarkup(
      React.createElement(StrategyWorkflowModal, {
        isOpen: true,
        initialTab: "overview",
        workflows: STRATEGY_WORKFLOW_CATALOG,
        goals: [
          {
            id: "g-1",
            title: "Target Staff Backend",
            workflowType: "interview_prep",
            status: "active",
            targetDate: "2020-01-01",
            conversationId: "conv-123",
            milestones: [{ id: "m-1", title: "Mock interview", status: "pending" }],
          },
        ],
        onOpenConversation: () => {},
      })
    );
    assert.match(overviewHtml, /Career Strategy Hub/);
    assert.match(overviewHtml, /Overall Milestone Progress/);
    assert.match(overviewHtml, /Next Up Milestones/);
    assert.match(overviewHtml, /Open Thread/);

    const wfHtml = renderToStaticMarkup(
      React.createElement(StrategyWorkflowModal, {
        isOpen: true,
        initialTab: "workflows",
        initialWorkflowId: "interview_prep",
        workflows: STRATEGY_WORKFLOW_CATALOG.map((w) =>
          w.id === "interview_prep"
            ? { ...w, stages: ["Role and company understanding", "Technical preparation", "Behavioral preparation", "Experience-based question preparation", "Mock interview practice", "Feedback and improvement"] }
            : w
        ),
        goals: [
          {
            id: "g-dup",
            title: "Existing Interview Plan",
            workflowType: "interview_prep",
            status: "active",
          },
        ],
        consentPermissions: {},
      })
    );
    assert.match(wfHtml, /Career Transition Planner/);
    assert.match(wfHtml, /Structured Interview Preparation/);
    assert.match(wfHtml, /Skill Development Roadmap/);
    assert.match(wfHtml, /Job Application Strategy/);
    assert.match(wfHtml, /6-Stage Preparation Structure/);
    assert.match(wfHtml, /Active plan already exists:/);
    assert.match(wfHtml, /View Existing Goal/);
    assert.match(wfHtml, /Start in Chat/);
    assert.match(wfHtml, /Preview &amp; Confirm Goal/);

    const goalsHtml = renderToStaticMarkup(
      React.createElement(StrategyWorkflowModal, {
        isOpen: true,
        initialTab: "goals",
        workflows: STRATEGY_WORKFLOW_CATALOG,
        goals: [
          {
            id: "g-1",
            title: "Target Staff Backend",
            workflowType: "transition_plan",
            targetRole: "Staff Backend Engineer",
            targetDate: "2020-01-01",
            conversationId: "conv-123",
            status: "active",
            progress: { totalMilestones: 2, completedMilestones: 1, completionPercent: 50 },
            milestones: [
              { id: "m-1", title: "Audit strengths", status: "completed" },
              { id: "m-2", title: "Practice system design", status: "in_progress" },
            ],
          },
        ],
        onOpenConversation: () => {},
      })
    );
    assert.match(goalsHtml, /Target Staff Backend/);
    assert.match(goalsHtml, /Overdue/);
    assert.match(goalsHtml, /Edit/);
    assert.match(goalsHtml, /Open Thread/);
    assert.match(goalsHtml, /1 \/ 2 milestones/);
    assert.match(goalsHtml, /50%/);
    assert.match(goalsHtml, /Discuss/);

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const file of [
      "src/utils/careerOverview.js",
      "src/services/careerStrategyService.js",
      "src/hooks/useCareerStrategy.js",
      "src/components/career_strategist/StrategyWorkflowModal.jsx",
      "src/components/career_strategist/CareerChatWorkspace.jsx",
      "src/components/career_strategist/ChatMessageThread.jsx",
    ]) {
      const content = fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf-8");
      assert.equal(emojiRegex.test(content), false, `Zero emojis permitted in ${file}`);
    }
  });
});
