import { describe, it, beforeEach, afterEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transform } from "sucrase";

import {
  CONSENT_CATEGORY_METADATA,
  SUPPORTED_CONSENT_KEYS,
  DEFAULT_DENY_PERMISSIONS,
  getContextConsent,
  updateContextConsent,
} from "../src/services/careerContextConsentService.js";
import { useCareerContextConsent } from "../src/hooks/useCareerContextConsent.js";
import { formatContextGroundingCaption } from "../src/utils/chatFormatting.js";
import { useCareerChat } from "../src/hooks/useCareerChat.js";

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

  const compiledDir = path.resolve(import.meta.dirname, ".compiled-consent");
  if (!fs.existsSync(compiledDir)) fs.mkdirSync(compiledDir, { recursive: true });

  const outFile = path.resolve(compiledDir, path.basename(relativePath, ".jsx") + ".mjs");
  fs.writeFileSync(outFile, transformed, "utf-8");

  const fileUrl = new URL("file:///" + outFile.replace(/\\/g, "/"));
  const mod = await import(fileUrl.href + "?t=" + Date.now());
  return mod.default;
}

describe("Phase 1.12-U3 — Frontend Context Consent Service, Hook & Transparency UI", () => {
  let originalFetch;
  let originalLocalStorage;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalLocalStorage = globalThis.localStorage;

    const store = new Map([["token", "valid-test-jwt"]]);
    globalThis.localStorage = {
      get length() {
        return store.size;
      },
      key(i) {
        return Array.from(store.keys())[i] ?? null;
      },
      getItem(k) {
        return store.has(k) ? store.get(k) : null;
      },
      setItem(k, v) {
        store.set(k, String(v));
      },
      removeItem(k) {
        store.delete(k);
      },
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalLocalStorage;
  });

  after(() => {
    const compiledDir = path.resolve(import.meta.dirname, ".compiled-consent");
    if (fs.existsSync(compiledDir)) {
      fs.rmSync(compiledDir, { recursive: true, force: true });
    }
  });

  it("1. Exposes exactly 7 supported categories, validates client inputs, and clears session on 401", async () => {
    assert.deepEqual(SUPPORTED_CONSENT_KEYS, [
      "career_profile",
      "skills",
      "experience",
      "career_insights",
      "saved_jobs",
      "job_matching",
      "resume_metadata",
    ]);

    await assert.rejects(
      () => updateContextConsent({ permissions: { education: true } }),
      (err) => err.status === 400
    );

    await assert.rejects(
      () => updateContextConsent({ permissions: { skills: "yes" } }),
      (err) => err.status === 400
    );

    let unauthorizedCalled = false;
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: async () => ({ error: { code: "UNAUTHORIZED", message: "Expired" } }),
    });

    await assert.rejects(
      () => getContextConsent({ onUnauthorized: () => { unauthorizedCalled = true; } }),
      (err) => err.status === 401
    );
    assert.equal(unauthorizedCalled, true);
    assert.equal(globalThis.localStorage.getItem("token"), null);
  });

  it("2. Hook synchronizes persisted consent toggles and revokeAll immediately without page reload", async () => {
    let serverPermissions = { ...DEFAULT_DENY_PERMISSIONS };
    let serverPersisted = false;

    globalThis.fetch = async (url, opts = {}) => {
      assert.ok(url.endsWith("/api/career-strategist/consent"));
      if (opts.method === "GET") {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            consent: {
              permissions: { ...serverPermissions },
              isPersisted: serverPersisted,
              updatedAt: serverPersisted ? "2026-12-17T15:00:00.000Z" : null,
            },
          }),
        };
      }

      if (opts.method === "PATCH") {
        const body = JSON.parse(opts.body);
        serverPermissions = { ...serverPermissions, ...body.permissions };
        serverPersisted = true;
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            consent: {
              permissions: { ...serverPermissions },
              isPersisted: true,
              updatedAt: "2026-12-17T15:01:00.000Z",
            },
          }),
        };
      }

      throw new Error("Unexpected method");
    };

    const hook = createHookRunner(() => useCareerContextConsent());
    await hook.current.loadConsent();

    assert.equal(hook.current.isVerified, true);
    assert.equal(hook.current.enabledCount, 0);

    // Enable skills independently
    await hook.current.toggleCategory("skills", true);
    assert.equal(hook.current.permissions.skills, true);
    assert.equal(hook.current.permissions.career_profile, false);
    assert.equal(hook.current.enabledCount, 1);
    assert.equal(hook.current.enabledCategories[0].label, "Recorded Skills");

    // Enable resume_metadata independently
    await hook.current.toggleCategory("resume_metadata", true);
    assert.equal(hook.current.enabledCount, 2);

    // Revoke all
    await hook.current.revokeAll();
    assert.equal(hook.current.enabledCount, 0);
    assert.deepEqual(hook.current.permissions, DEFAULT_DENY_PERMISSIONS);
  });

  it("3. Hook refuses to claim personalized access when GET fails or PATCH fails", async () => {
    let failGet = true;
    globalThis.fetch = async (url, opts = {}) => {
      if (opts.method === "GET" && failGet) {
        return {
          ok: false,
          status: 503,
          headers: new Headers(),
          json: async () => ({ error: { code: "AI_CONSENT_UNAVAILABLE", message: "DB unavailable" } }),
        };
      }
      if (opts.method === "GET") {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            consent: { permissions: { ...DEFAULT_DENY_PERMISSIONS }, isPersisted: false, updatedAt: null },
          }),
        };
      }
      return {
        ok: false,
        status: 503,
        headers: new Headers(),
        json: async () => ({ error: { code: "AI_CONSENT_UNAVAILABLE", message: "Save failed" } }),
      };
    };

    const hook = createHookRunner(() => useCareerContextConsent());
    await hook.current.loadConsent();

    assert.equal(hook.current.isVerified, false);
    assert.equal(hook.current.enabledCount, 0);
    assert.equal(hook.current.loadError?.message, "DB unavailable");

    failGet = false;
    await hook.current.loadConsent();
    assert.equal(hook.current.isVerified, true);

    await hook.current.toggleCategory("skills", true);
    assert.equal(hook.current.permissions.skills, false);
    assert.equal(hook.current.saveError?.message, "Save failed");
  });

  it("4. Renders ContextConsentModal and CareerChatWorkspace transparency states cleanly without emojis", async () => {
    const sharedButtonStub = `const Button = ({ children, isLoading, ...props }) => React.createElement("button", props, children);`;
    const cnStub = `const cn = (...parts) => parts.filter(Boolean).join(" ");`;
    const modalStub = `
      const Modal = ({ isOpen, children }) => (isOpen ? React.createElement("div", { "data-testid": "modal" }, children) : null);
      const ModalHeader = ({ children }) => React.createElement("div", null, children);
      const ModalTitle = ({ children }) => React.createElement("h2", null, children);
      const ModalContent = ({ children }) => React.createElement("div", null, children);
      const ModalFooter = ({ children }) => React.createElement("div", null, children);
    `;

    const ContextConsentModal = await compileJsxForTest("src/components/career_strategist/ContextConsentModal.jsx", [
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, sharedButtonStub],
      [/import\s*\{[\s\S]*?\}\s*from\s*["']\.\.\/shared\/Modal["'];?/g, modalStub],
      [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, cnStub],
    ]);

    const modalHtml = renderToStaticMarkup(
      React.createElement(ContextConsentModal, {
        isOpen: true,
        onClose: () => {},
        categories: CONSENT_CATEGORY_METADATA,
        permissions: { ...DEFAULT_DENY_PERMISSIONS, skills: true },
        enabledCount: 1,
      })
    );

    assert.match(modalHtml, /Career Data Access/);
    for (const cat of CONSENT_CATEGORY_METADATA) {
      const escapedLabel = cat.label.replace(/&/g, "&amp;");
      assert.match(modalHtml, new RegExp(escapedLabel));
    }
    assert.match(modalHtml, /Revoke All/);
    assert.match(modalHtml, /aria-checked="true"/);
    assert.match(modalHtml, /aria-checked="false"/);

    // Compile CareerChatWorkspace cleanly to test dynamic transparency bar rendering
    const makeWorkspace = async (consentStateStub) =>
      compileJsxForTest("src/components/career_strategist/CareerChatWorkspace.jsx", [
        [/import\s*\{\s*createPortal\s*\}\s*from\s*["']react-dom["'];?/g, "const createPortal = (node) => node;"],
        [
          /import\s+useCareerChat,\s*\{\s*ACTIVE_TURN_PHASES\s*\}\s*from\s*["']\.\.\/\.\.\/hooks\/useCareerChat["'];?/g,
          `
            const ACTIVE_TURN_PHASES = { SUBMITTING: "submitting", STREAMING: "streaming", RECONCILING: "reconciling", INTERRUPTED: "interrupted", FAILED: "failed" };
            const useCareerChat = () => ({
              conversations: [], listHasMore: false, isLoadingList: false, isLoadingMoreList: false,
              listError: null, mutatingIds: {}, isCreatingConversation: false, activeConversationId: null,
              activeConversation: null, messages: [], hasMoreOlderMessages: false, isLoadingMessages: false,
              isLoadingOlderMessages: false, messagesError: null, draft: "", activeTurn: null, liveAnnouncement: "",
              loadConversations: async () => null, loadMessages: async () => null, selectConversation: () => {},
              createConversation: () => {}, renameConversation: () => {}, deleteConversation: () => {},
              setDraft: () => {}, sendMessage: () => {}, stopActiveTurn: () => {},
              replayInterruptedTurn: () => {}, checkTurnStatus: () => {}, abandonInterruptedTurn: () => {},
            });
          `,
        ],
        [
          /import\s+useCareerContextConsent\s+from\s*["']\.\.\/\.\.\/hooks\/useCareerContextConsent["'];?/g,
          `const useCareerContextConsent = () => (${consentStateStub});`,
        ],
        [
          /import\s+useCareerStrategy\s+from\s*["']\.\.\/\.\.\/hooks\/useCareerStrategy["'];?/g,
          `const useCareerStrategy = () => ({
            workflows: [], goals: [], activeGoalsCount: 0, isLoadingGoals: false,
            isPreparingWorkflow: false, isSavingGoal: false, mutatingGoalIds: {}, error: null,
            loadGoals: async () => null, prepareWorkflow: async () => null,
            confirmAndSaveGoal: async () => null, updateGoal: async () => null,
            removeGoal: async () => null, addMilestone: async () => null,
            updateMilestone: async () => null, removeMilestone: async () => null, clearError: () => {},
          });`,
        ],
        [/import\s+ConversationSidebar\s+from\s*["']\.\/ConversationSidebar["'];?/g, 'const ConversationSidebar = () => null;'],
        [/import\s+ChatMessageThread\s+from\s*["']\.\/ChatMessageThread["'];?/g, 'const ChatMessageThread = () => null;'],
        [/import\s+ChatComposer\s+from\s*["']\.\/ChatComposer["'];?/g, 'const ChatComposer = () => null;'],
        [/import\s+ContextConsentModal\s+from\s*["']\.\/ContextConsentModal["'];?/g, 'const ContextConsentModal = () => null;'],
        [/import\s+StrategyWorkflowModal\s+from\s*["']\.\/StrategyWorkflowModal["'];?/g, 'const StrategyWorkflowModal = () => null;'],
        [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, cnStub],
      ]);

    const WorkspacePersonalized = await makeWorkspace(`{
      permissions: { skills: true, career_insights: true },
      categories: [],
      enabledCategories: [{ key: "skills", label: "Recorded Skills" }, { key: "career_insights", label: "Career Insights" }],
      enabledCount: 2,
      isVerified: true,
      updatedAt: null,
      isLoading: false,
      savingCategories: {},
      isRevokingAll: false,
      loadError: null,
      saveError: null,
      loadConsent: async () => null,
      toggleCategory: async () => null,
      revokeAll: async () => null,
      clearSaveError: () => {},
    }`);

    const personalizedHtml = renderToStaticMarkup(React.createElement(WorkspacePersonalized));
    assert.match(personalizedHtml, /Personalized Advisory Mode — Authorized when available: Recorded Skills, Career Insights/);
    assert.match(personalizedHtml, /Disabled categories are not available to the assistant/);
    assert.match(personalizedHtml, /Data Access/);
    assert.match(personalizedHtml, /Overview/);
    assert.match(personalizedHtml, /Workflows/);
    assert.match(personalizedHtml, /Goals/);

    const WorkspaceGeneral = await makeWorkspace(`{
      permissions: {},
      categories: [],
      enabledCategories: [],
      enabledCount: 0,
      isVerified: true,
      updatedAt: null,
      isLoading: false,
      savingCategories: {},
      isRevokingAll: false,
      loadError: null,
      saveError: null,
      loadConsent: async () => null,
      toggleCategory: async () => null,
      revokeAll: async () => null,
      clearSaveError: () => {},
    }`);

    const generalHtml = renderToStaticMarkup(React.createElement(WorkspaceGeneral));
    assert.match(generalHtml, /General Advisory Mode — Evolexa account data is not currently shared/);

    // Verify zero emojis across all U3 frontend source files
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const file of [
      "src/services/careerContextConsentService.js",
      "src/hooks/useCareerContextConsent.js",
      "src/components/career_strategist/ContextConsentModal.jsx",
      "src/components/career_strategist/CareerChatWorkspace.jsx",
    ]) {
      const content = fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf-8");
      assert.equal(emojiRegex.test(content), false, `Zero emojis permitted in ${file}`);
    }
  });

  it("5. U4 per-turn contextGrounding distinguishes grounded, incomplete, unavailable, and general advisory without false attribution", async () => {
    assert.equal(formatContextGroundingCaption(null), null);
    assert.equal(
      formatContextGroundingCaption({ mode: "general", usedCategories: [], emptyCategories: [], degradedCategories: [] }),
      "General advisory · No Evolexa account context attached"
    );
    assert.equal(
      formatContextGroundingCaption({
        mode: "grounded_incomplete",
        usedCategories: ["skills", "job_matching"],
        emptyCategories: ["saved_jobs"],
        degradedCategories: [],
      }),
      "Grounded in: Recorded Skills, Job Matching & Fit · No records yet: Saved & Tracked Jobs"
    );
    assert.equal(
      formatContextGroundingCaption({
        mode: "degraded",
        usedCategories: [],
        emptyCategories: [],
        degradedCategories: ["career_insights"],
      }),
      "General advisory · Authorized data temporarily unavailable (Career Insights)"
    );

    const convId = "11111111-1111-4111-8111-111111111111";
    const encoder = new TextEncoder();
    const groundingPayload = {
      mode: "grounded_incomplete",
      usedCategories: ["skills", "job_matching"],
      emptyCategories: ["saved_jobs"],
      degradedCategories: [],
      deniedCategories: ["career_profile", "experience", "career_insights", "resume_metadata"],
    };

    globalThis.fetch = async (url, opts = {}) => {
      if (url.endsWith("/messages") && opts.method === "POST") {
        const body = JSON.parse(opts.body);
        const frames = [
          `event: message_start\ndata: ${JSON.stringify({ conversationId: convId, correlationId: body.correlationId, userMessageId: "u-u4-1", contextGrounding: groundingPayload })}\n\n`,
          `event: content_delta\ndata: ${JSON.stringify({ conversationId: convId, correlationId: body.correlationId, chunkIndex: 0, textDelta: "Matched PostgreSQL " })}\n\n`,
          `event: message_complete\ndata: ${JSON.stringify({
            conversationId: convId,
            correlationId: body.correlationId,
            assistantMessage: { id: "a-u4-1", role: "assistant", turnSequence: 2, correlationId: body.correlationId, status: "completed", content: "Matched PostgreSQL " },
            finishReason: "stop",
            contextGrounding: groundingPayload,
          })}\n\n`,
        ];
        let idx = 0;
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/event-stream" }),
          body: {
            getReader() {
              return {
                async read() {
                  if (idx < frames.length) return { value: encoder.encode(frames[idx++]), done: false };
                  return { value: undefined, done: true };
                },
                async cancel() {},
                releaseLock() {},
              };
            },
          },
        };
      }
      return {
        ok: true,
        status: 201,
        headers: new Headers(),
        json: async () => ({ conversation: { id: convId, title: "Job Gap Thread" } }),
      };
    };

    const hook = createHookRunner(() => useCareerChat());
    await hook.current.createConversation("Job Gap Thread");
    hook.current.setDraft(convId, "Which skills should I improve?");
    await hook.current.sendMessage();

    const assistantMsg = hook.current.messages.find((m) => m.role === "assistant");
    assert.deepEqual(assistantMsg.contextGrounding, groundingPayload);

    const ChatMessageThread = await compileJsxForTest("src/components/career_strategist/ChatMessageThread.jsx", [
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, `const Button = ({ children, isLoading, ...props }) => React.createElement("button", props, children);`],
      [/import\s*\{\s*ACTIVE_TURN_PHASES\s*\}\s*from\s*["'][^"']+["'];?/g, `const ACTIVE_TURN_PHASES = { SUBMITTING: "submitting", STREAMING: "streaming", RECONCILING: "reconciling", INTERRUPTED: "interrupted", FAILED: "failed" };`],
      [
        /import\s*\{[\s\S]*?parseMarkdownBlocks[\s\S]*?\}\s*from\s*["'][^"']*chatFormatting["'];?/g,
        'import { parseMarkdownBlocks, formatContextGroundingCaption } from "../../src/utils/chatFormatting.js";',
      ],
      [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, `const cn = (...p) => p.filter(Boolean).join(" ");`],
    ]);

    const threadHtml = renderToStaticMarkup(
      React.createElement(ChatMessageThread, {
        activeConversation: { id: convId, title: "Job Gap Thread" },
        messages: hook.current.messages,
      })
    );
    assert.match(threadHtml, /Grounded in: Recorded Skills, Job Matching &amp; Fit · No records yet: Saved &amp; Tracked Jobs/);
  });
});
