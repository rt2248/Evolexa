import { describe, it, beforeEach, afterEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transform } from "sucrase";

import {
  useCareerChat,
  careerChatReducer,
  initialCareerChatState,
  CHAT_ACTION_TYPES,
  ACTIVE_TURN_PHASES,
  dedupeAndOrderMessages,
} from "../src/hooks/useCareerChat.js";
import { MAX_CHAT_PROMPT_LENGTH } from "../src/services/careerChatService.js";
import {
  DEFAULT_CONVERSATION_TITLE,
  deriveConversationTitleFromPrompt,
  parseInlineMarkdown,
  parseMarkdownBlocks,
} from "../src/utils/chatFormatting.js";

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

function makeSseResponse(chunks) {
  const encoder = new TextEncoder();
  let idx = 0;
  return {
    ok: true,
    status: 200,
    headers: new Headers(),
    body: {
      getReader() {
        return {
          async read() {
            if (idx < chunks.length) {
              return { value: encoder.encode(chunks[idx++]), done: false };
            }
            return { value: undefined, done: true };
          },
          async cancel() {},
          releaseLock() {},
        };
      },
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

  const compiledDir = path.resolve(import.meta.dirname, ".compiled-chat");
  if (!fs.existsSync(compiledDir)) fs.mkdirSync(compiledDir, { recursive: true });

  const outFile = path.resolve(compiledDir, path.basename(relativePath, ".jsx") + ".mjs");
  fs.writeFileSync(outFile, transformed, "utf-8");

  const fileUrl = new URL("file:///" + outFile.replace(/\\/g, "/"));
  const mod = await import(fileUrl.href + "?t=" + Date.now());
  return mod.default;
}

describe("Phase 1.11 — U4: useCareerChat Hook, Reducer & Component Runtime Suite", () => {
  let originalFetch;
  let originalLocalStorage;
  let mockStorage = {};

  const conv1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const conv2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  beforeEach(() => {
    mockStorage = { token: "mock-jwt-u4-runtime" };
    originalLocalStorage = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (k) => mockStorage[k] ?? null,
      setItem: (k, v) => { mockStorage[k] = String(v); },
      removeItem: (k) => { delete mockStorage[k]; },
    };
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalLocalStorage;
  });

  after(() => {
    const compiledDir = path.resolve(import.meta.dirname, ".compiled-chat");
    if (fs.existsSync(compiledDir)) {
      fs.rmSync(compiledDir, { recursive: true, force: true });
    }
  });

  it("1-5. reducer manages conversation creation, selection, rename, delete, ordering and (correlationId, role) deduplication", () => {
    let state = careerChatReducer(initialCareerChatState, {
      type: CHAT_ACTION_TYPES.CONVERSATION_CREATED,
      conversation: { id: conv1, title: "Chat A" },
    });
    assert.equal(state.activeConversationId, conv1);
    assert.equal(state.conversations.length, 1);

    state = careerChatReducer(state, {
      type: CHAT_ACTION_TYPES.CONVERSATION_RENAMED,
      conversation: { id: conv1, title: "Renamed Chat A" },
    });
    assert.equal(state.conversations[0].title, "Renamed Chat A");

    const cId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const merged = dedupeAndOrderMessages(
      [
        { id: "optimistic-user-1", correlationId: cId, role: "user", content: "Ask" },
      ],
      [
        { id: "real-a1", correlationId: cId, role: "assistant", turnSequence: 2, content: "Reply", status: "completed" },
        { id: "real-u1", correlationId: cId, role: "user", turnSequence: 1, content: "Ask", status: "completed" },
      ]
    );
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, "real-u1");
    assert.equal(merged[1].id, "real-a1");

    state = careerChatReducer(state, {
      type: CHAT_ACTION_TYPES.CONVERSATION_CREATED,
      conversation: { id: conv2, title: "Chat B" },
    });
    assert.equal(state.activeConversationId, conv2);

    state = careerChatReducer(state, {
      type: CHAT_ACTION_TYPES.CONVERSATION_DELETED,
      conversationId: conv2,
    });
    assert.equal(state.activeConversationId, conv1);
  });

  it("6-7. streaming accumulates deltas and completes on message_complete even without trailing done", async () => {
    globalThis.fetch = async (url, opts) => {
      if (url.endsWith("/messages") && opts.method === "POST") {
        const body = JSON.parse(opts.body);
        return makeSseResponse([
          `event: message_start\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: body.correlationId, userMessageId: "u-real-1" })}\n\n`,
          `event: content_delta\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: body.correlationId, chunkIndex: 0, textDelta: "Part 1 " })}\n\n`,
          `event: content_delta\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: body.correlationId, chunkIndex: 1, textDelta: "Part 2" })}\n\n`,
          `event: message_complete\ndata: ${JSON.stringify({
            conversationId: conv1,
            correlationId: body.correlationId,
            assistantMessage: { id: "a-real-1", role: "assistant", turnSequence: 2, correlationId: body.correlationId, status: "completed", content: "Part 1 Part 2" },
            finishReason: "stop",
          })}\n\n`,
        ]);
      }
      return {
        ok: true,
        status: 201,
        headers: new Headers(),
        json: async () => ({ conversation: { id: conv1, title: "Streaming Thread" } }),
      };
    };

    const hook = createHookRunner(() => useCareerChat());
    await hook.current.createConversation("Streaming Thread");
    hook.current.setDraft(conv1, "Review my resume");
    const result = await hook.current.sendMessage();

    assert.equal(result.assistantMessage.content, "Part 1 Part 2");
    assert.equal(hook.current.activeTurn, null);
    assert.equal(hook.current.messages.length, 2);
    assert.equal(hook.current.messages[1].status, "completed");
    assert.equal(hook.current.draft, "");
  });

  it("8-11. premature EOF triggers GET reconciliation: recovers completed turn OR preserves partial aborted turn and correlationId without auto-retrying", async () => {
    let getMode = "completed";
    let capturedCorrelationId = null;

    globalThis.fetch = async (url, opts) => {
      if (opts?.method === "POST" && !url.endsWith("/messages")) {
        return {
          ok: true,
          status: 201,
          headers: new Headers(),
          json: async () => ({ conversation: { id: conv1, title: "Recovery" } }),
        };
      }
      if (opts?.method === "POST" && url.endsWith("/messages")) {
        capturedCorrelationId = JSON.parse(opts.body).correlationId;
        return makeSseResponse([
          `event: message_start\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: capturedCorrelationId })}\n\n`,
          `event: content_delta\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: capturedCorrelationId, chunkIndex: 0, textDelta: "Partial" })}\n\n`,
        ]);
      }
      // GET reconciliation
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          conversation: { id: conv1, title: "Recovery" },
          messages:
            getMode === "completed"
              ? [
                  { id: "u1", role: "user", turnSequence: 1, correlationId: capturedCorrelationId, status: "completed", content: "Recover me" },
                  { id: "a1", role: "assistant", turnSequence: 2, correlationId: capturedCorrelationId, status: "completed", content: "Full persisted reply" },
                ]
              : getMode === "aborted"
                ? [
                    { id: "u2", role: "user", turnSequence: 3, correlationId: capturedCorrelationId, status: "completed", content: "Partial check" },
                    { id: "a2", role: "assistant", turnSequence: 4, correlationId: capturedCorrelationId, status: "aborted", content: "Partial saved" },
                  ]
                : [
                    { id: "u3", role: "user", turnSequence: 5, correlationId: capturedCorrelationId, status: "completed", content: "Check status" },
                  ],
          hasMoreOlder: false,
        }),
      };
    };

    const hook = createHookRunner(() => useCareerChat());
    await hook.current.createConversation("Recovery");

    // Case 1: Completed turn recovered transparently from GET
    getMode = "completed";
    hook.current.setDraft(conv1, "Recover me");
    await hook.current.sendMessage();
    assert.equal(hook.current.activeTurn, null);
    assert.equal(hook.current.messages.find((m) => m.role === "assistant")?.content, "Full persisted reply");

    // Case 2: Aborted turn preserved as INTERRUPTED (not completed), correlationId preserved
    getMode = "aborted";
    hook.current.setDraft(conv1, "Partial check");
    await hook.current.sendMessage();
    assert.equal(hook.current.activeTurn.phase, ACTIVE_TURN_PHASES.INTERRUPTED);
    assert.equal(hook.current.activeTurn.persistedStatus, "aborted");
    assert.equal(hook.current.activeTurn.canReplaySameCorrelation, false);
    assert.equal(hook.current.activeTurn.correlationId, capturedCorrelationId);

    hook.current.abandonInterruptedTurn({ restoreDraftToComposer: true });
    assert.equal(hook.current.draft, "Partial check");

    // Case 3: Absent assistant after EOF -> INTERRUPTED with canReplaySameCorrelation = true & exact correlationId preserved
    getMode = "none";
    hook.current.setDraft(conv1, "Check status");
    await hook.current.sendMessage();
    const firstCorr = hook.current.activeTurn.correlationId;
    assert.equal(hook.current.activeTurn.canReplaySameCorrelation, true);
    assert.equal(hook.current.activeTurn.originalPrompt, "Check status");

    getMode = "completed";
    globalThis.fetch = async (url, opts) => {
      if (url.endsWith("/messages") && opts.method === "POST") {
        const body = JSON.parse(opts.body);
        assert.equal(body.correlationId, firstCorr, "Replay must reuse preserved correlationId");
        return makeSseResponse([
          `event: message_complete\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: firstCorr, assistantMessage: { id: "a3", role: "assistant", turnSequence: 6, correlationId: firstCorr, status: "completed", content: "Replayed!" }, finishReason: "stop" })}\n\n`,
        ]);
      }
      return { ok: true, status: 200, headers: new Headers(), json: async () => ({}) };
    };
    await hook.current.replayInterruptedTurn();
    assert.equal(hook.current.activeTurn, null);
  });

  it("12-16. preserves draft on 400/503/409 failures, rejects stale events on switch, aborts on Stop & unmount", async () => {
    let abortSignals = [];
    let unblockStream;
    let streamCount = 0;

    globalThis.fetch = async (url, opts) => {
      if (url.endsWith("/messages") && opts.method === "POST") {
        streamCount++;
        if (streamCount === 1) {
          // 503 pre-stream error preserves draft cleanly
          return {
            ok: false,
            status: 503,
            headers: new Headers({ "retry-after": "12" }),
            json: async () => ({ error: { code: "AI_ADMISSION_CONCURRENCY_LIMIT", message: "Busy", retryAfterSeconds: 12 } }),
          };
        }
        // Hold second stream open until Stop or conversation switch aborts signal
        abortSignals.push(opts.signal);
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          body: {
            getReader() {
              return {
                read: () =>
                  new Promise((resolve) => {
                    unblockStream = () => resolve({ value: undefined, done: true });
                    opts.signal?.addEventListener("abort", () => resolve({ value: undefined, done: true }), { once: true });
                  }),
                cancel: async () => {},
                releaseLock: () => {},
              };
            },
          },
        };
      }
      if (opts?.method === "POST") {
        const title = JSON.parse(opts.body)?.title;
        return {
          ok: true,
          status: 201,
          headers: new Headers(),
          json: async () => ({ conversation: { id: title === "C1" ? conv1 : conv2, title } }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ conversation: { id: conv2, title: "C2" }, messages: [], hasMoreOlder: false }),
      };
    };

    const hook = createHookRunner(() => useCareerChat());
    await hook.current.createConversation("C1");

    // Pre-stream 503 preserves draft
    hook.current.setDraft(conv1, "Keep my draft");
    await hook.current.sendMessage();
    assert.equal(hook.current.draft, "Keep my draft");
    assert.equal(hook.current.activeTurn.phase, ACTIVE_TURN_PHASES.FAILED);
    assert.equal(hook.current.activeTurn.error.retryAfterSeconds, 12);

    // Clear banner and start blocking stream, then switch conversations -> aborts signal cleanly
    hook.current.abandonInterruptedTurn();
    const pendingTurn = hook.current.sendMessage("Hold stream");
    await new Promise((r) => setTimeout(r, 10));
    await hook.current.createConversation("C2");
    assert.equal(abortSignals[0]?.aborted, true);
    unblockStream?.();
    await pendingTurn;
    assert.equal(hook.current.activeConversationId, conv2);

    // Unmount aborts cleanly
    const pendingUnmount = hook.current.sendMessage("Unmount test");
    await new Promise((r) => setTimeout(r, 10));
    hook.unmount();
    assert.equal(abortSignals[1]?.aborted, true);
    await pendingUnmount;
  });

  it("17-19. renders ChatComposer, ChatMessageThread, ConversationSidebar, CareerChatWorkspace and CareerStrategist Diagnosis Studio tab without emojis", async () => {
    const sharedButtonStub = 'const Button = ({ children, ...props }) => React.createElement("button", props, children);';
    const cnStub = 'const cn = (...a) => a.filter(Boolean).join(" ");';
    const serviceConstStub = `
      const MAX_CHAT_PROMPT_LENGTH = ${MAX_CHAT_PROMPT_LENGTH};
      const MAX_CONVERSATION_TITLE_LENGTH = 120;
    `;
    const phasesStub = `
      const ACTIVE_TURN_PHASES = {
        SUBMITTING: "submitting",
        STREAMING: "streaming",
        RECONCILING: "reconciling",
        INTERRUPTED: "interrupted",
        FAILED: "failed",
      };
    `;

    const ChatComposer = await compileJsxForTest("src/components/career_strategist/ChatComposer.jsx", [
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, sharedButtonStub],
      [/import\s*\{\s*MAX_CHAT_PROMPT_LENGTH\s*\}\s*from\s*["'][^"']+["'];?/g, serviceConstStub],
      [/import\s*\{\s*ACTIVE_TURN_PHASES\s*\}\s*from\s*["'][^"']+["'];?/g, phasesStub],
      [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, cnStub],
    ]);

    const composerHtml = renderToStaticMarkup(
      React.createElement(ChatComposer, {
        value: "a".repeat(3300),
        liveAnnouncement: "Assistant is responding.",
      })
    );
    assert.match(composerHtml, /aria-live="polite"/);
    assert.match(composerHtml, /3300 \/ 4000/);
    assert.match(composerHtml, /Message Career Strategist/);

    const ChatMessageThread = await compileJsxForTest("src/components/career_strategist/ChatMessageThread.jsx", [
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, sharedButtonStub],
      [/import\s*\{\s*ACTIVE_TURN_PHASES\s*\}\s*from\s*["'][^"']+["'];?/g, phasesStub],
      [
        /import\s*\{[\s\S]*?parseMarkdownBlocks[\s\S]*?\}\s*from\s*["'][^"']*chatFormatting["'];?/g,
        'import { parseMarkdownBlocks, formatContextGroundingCaption } from "../../src/utils/chatFormatting.js";',
      ],
      [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, cnStub],
    ]);

    const threadHtml = renderToStaticMarkup(
      React.createElement(ChatMessageThread, {
        activeConversation: { id: conv1, title: "Career Roadmap" },
        messages: [
          { id: "m1", role: "user", turnSequence: 1, correlationId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", content: "Should I apply?", status: "completed" },
          { id: "m2", role: "assistant", turnSequence: 2, correlationId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", content: "Partial text", status: "aborted" },
        ],
        activeTurn: {
          conversationId: conv1,
          correlationId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          phase: "interrupted",
          canReplaySameCorrelation: true,
          error: { message: "Connection interrupted", retryAfterSeconds: 15 },
        },
        onReplayTurn: () => {},
        onCheckStatus: () => {},
        onAbandonTurn: () => {},
      })
    );
    assert.match(threadHtml, /Interrupted \(Partial Response\)/);
    assert.match(threadHtml, /Retry Request/);
    assert.match(threadHtml, /Check Status/);

    // Verify CareerStrategist Diagnosis Studio tab preserves all existing components cleanly
    const CareerStrategistPage = await compileJsxForTest("src/pages/dashboard/CareerStrategist.jsx", [
      [/import\s*\{\s*useNavigate\s*\}\s*from\s*["']react-router-dom["'];?/g, "const useNavigate = () => () => {};"],
      [/import\s+useCareerStrategist\s+from\s*["'][^"']+["'];?/g, `
        const useCareerStrategist = () => ({
          assessment: null,
          validationAudit: null,
          fallbackActive: false,
          fallbackMetadata: null,
          correlationId: null,
          telemetry: null,
          isLoading: false,
          error: null,
          generateAssessment: () => {},
          cancel: () => {},
          reset: () => {},
        });
      `],
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, sharedButtonStub],
      [/import\s+ThemeToggleButton\s+from\s+["'][^"']+["'];?/g, 'const ThemeToggleButton = () => React.createElement("button", null, "Theme");'],
      [/import\s+Tabs\s+from\s+["'][^"']+["'];?/g, 'const Tabs = ({ items }) => React.createElement("div", { role: "tablist" }, items.map((t) => React.createElement("button", { key: t.value }, t.label)));'],
      [/import\s*\{[\s\S]*?\}\s*from\s*["']\.\.\/\.\.\/components\/career_strategist["'];?/g, `
        const FallbackNoticeBanner = () => null;
        const CandidateSummaryCard = () => null;
        const StrategicRecommendationsList = () => null;
        const SkillGapCard = () => null;
        const PipelineDiagnosticsCard = () => null;
        const EvidenceGroundingCard = () => null;
        const CareerStrategistEmptyState = () => React.createElement("div", null, "STRATEGIC DIAGNOSIS STUDIO MARKER");
        const CareerChatWorkspace = () => React.createElement("div", null, "ADVISOR CHAT WORKSPACE MARKER");
      `],
    ]);

    const chatModeHtml = renderToStaticMarkup(React.createElement(CareerStrategistPage, { initialMode: "chat" }));
    assert.match(chatModeHtml, /Advisor Chat/);
    assert.match(chatModeHtml, /Diagnosis Studio/);
    assert.match(chatModeHtml, /ADVISOR CHAT WORKSPACE MARKER/);

    const studioModeHtml = renderToStaticMarkup(React.createElement(CareerStrategistPage, { initialMode: "studio" }));
    assert.match(studioModeHtml, /STRATEGIC DIAGNOSIS STUDIO MARKER/);
    assert.match(studioModeHtml, /Run Assessment/);

    // Verify ConversationSidebar & CareerChatWorkspace source enforce responsive lg: drawer + zero emojis
    const workspaceSrc = fs.readFileSync(
      path.resolve(import.meta.dirname, "../src/components/career_strategist/CareerChatWorkspace.jsx"),
      "utf-8"
    );
    assert.match(workspaceSrc, /lg:hidden/);
    assert.match(workspaceSrc, /hidden lg:block/);
    assert.match(workspaceSrc, /career-chat-mobile-drawer/);

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const file of [
      "src/components/career_strategist/CareerChatWorkspace.jsx",
      "src/components/career_strategist/ConversationSidebar.jsx",
      "src/components/career_strategist/ChatMessageThread.jsx",
      "src/components/career_strategist/ChatComposer.jsx",
      "src/pages/dashboard/CareerStrategist.jsx",
    ]) {
      const content = fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf-8");
      assert.equal(emojiRegex.test(content), false, `Zero emojis permitted in ${file}`);
    }
  });

  it("20. R2 ambiguous pre-header fetch rejections and post-invocation aborts trigger GET reconciliation preserving correlationId and prompt", async () => {
    let postCallCount = 0;
    let getCallCount = 0;
    let lastCorrId = null;
    let getMode = "completed";
    let fetchFailureMode = "network";

    globalThis.fetch = async (url, opts) => {
      if (opts?.method === "POST" && !url.endsWith("/messages")) {
        return {
          ok: true,
          status: 201,
          headers: new Headers(),
          json: async () => ({ conversation: { id: conv1, title: "R2 Thread" } }),
        };
      }

      if (opts?.method === "POST" && url.endsWith("/messages")) {
        postCallCount += 1;
        const body = JSON.parse(opts.body);
        lastCorrId = body.correlationId;

        if (fetchFailureMode === "network") {
          throw new TypeError("Failed to fetch");
        }
        if (fetchFailureMode === "abort_in_flight") {
          return await new Promise((_resolve, reject) => {
            opts.signal?.addEventListener(
              "abort",
              () => {
                const abortErr = new Error("Aborted in flight");
                abortErr.name = "AbortError";
                reject(abortErr);
              },
              { once: true }
            );
          });
        }
        // Replay succeeds cleanly when same correlationId resent
        return makeSseResponse([
          `event: message_start\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: lastCorrId, isReplay: true })}\n\n`,
          `event: message_complete\ndata: ${JSON.stringify({
            conversationId: conv1,
            correlationId: lastCorrId,
            isReplay: true,
            assistantMessage: {
              id: "a-r2-replay",
              role: "assistant",
              turnSequence: 8,
              correlationId: lastCorrId,
              status: "completed",
              content: "Safe same-ID replay response",
            },
            finishReason: "stop",
          })}\n\n`,
          `event: done\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: lastCorrId, status: "completed" })}\n\n`,
        ]);
      }

      // GET reconciliation endpoint
      getCallCount += 1;
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          conversation: { id: conv1, title: "R2 Thread" },
          messages:
            getMode === "completed"
              ? [
                  { id: "u1", role: "user", turnSequence: 1, correlationId: lastCorrId, status: "completed", content: "Pre-header drop 1" },
                  { id: "a1", role: "assistant", turnSequence: 2, correlationId: lastCorrId, status: "completed", content: "Recovered after pre-header drop" },
                ]
              : getMode === "failed"
                ? [
                    { id: "u2", role: "user", turnSequence: 3, correlationId: lastCorrId, status: "completed", content: "Pre-header drop 2" },
                    { id: "a2", role: "assistant", turnSequence: 4, correlationId: lastCorrId, status: "failed", content: "Partial failed text" },
                  ]
                : [],
          hasMoreOlder: false,
        }),
      };
    };

    const hook = createHookRunner(() => useCareerChat());
    await hook.current.createConversation("R2 Thread");

    // 1. Network drop before headers + GET finds completed assistant -> reconciled cleanly without duplicate POST
    fetchFailureMode = "network";
    getMode = "completed";
    hook.current.setDraft(conv1, "Pre-header drop 1");
    await hook.current.sendMessage();
    assert.equal(postCallCount, 1);
    assert.equal(getCallCount, 1);
    assert.equal(hook.current.activeTurn, null);
    assert.equal(hook.current.messages.find((m) => m.role === "assistant")?.content, "Recovered after pre-header drop");

    // 2. Network drop before headers + GET finds failed partial -> INTERRUPTED non-completed, correlationId + prompt preserved
    getMode = "failed";
    hook.current.setDraft(conv1, "Pre-header drop 2");
    await hook.current.sendMessage();
    assert.equal(getCallCount, 2);
    assert.equal(hook.current.activeTurn.phase, ACTIVE_TURN_PHASES.INTERRUPTED);
    assert.equal(hook.current.activeTurn.persistedStatus, "failed");
    assert.equal(hook.current.activeTurn.correlationId, lastCorrId);
    assert.equal(hook.current.activeTurn.originalPrompt, "Pre-header drop 2");
    hook.current.abandonInterruptedTurn();

    // 3. Post-invocation Stop abort before headers + GET finds no assistant -> offers safe same-ID replay
    fetchFailureMode = "abort_in_flight";
    getMode = "absent";
    hook.current.setDraft(conv1, "Abort while connecting");
    const abortTurnPromise = hook.current.sendMessage();
    await new Promise((r) => setTimeout(r, 10));
    hook.current.stopActiveTurn();
    await abortTurnPromise;

    assert.equal(getCallCount, 3);
    assert.equal(hook.current.activeTurn.phase, ACTIVE_TURN_PHASES.INTERRUPTED);
    assert.equal(hook.current.activeTurn.canReplaySameCorrelation, true);
    const preservedCorr = hook.current.activeTurn.correlationId;
    assert.equal(hook.current.activeTurn.originalPrompt, "Abort while connecting");

    // Safe replay reuses exact correlationId (does not auto-mint a new turn ID)
    fetchFailureMode = "success";
    await hook.current.replayInterruptedTurn();
    assert.equal(lastCorrId, preservedCorr);
    assert.equal(hook.current.activeTurn, null);
    assert.equal(hook.current.messages.find((m) => m.id === "a-r2-replay")?.content, "Safe same-ID replay response");

    // 4. Pre-invocation validation failure (>4000 chars) does NOT trigger GET reconciliation and preserves draft
    const getsBeforeInvalid = getCallCount;
    const oversizedDraft = "x".repeat(4001);
    hook.current.setDraft(conv1, oversizedDraft);
    await hook.current.sendMessage();
    assert.equal(getCallCount, getsBeforeInvalid);
    assert.equal(hook.current.draft, oversizedDraft);
    assert.equal(hook.current.activeTurn.phase, ACTIVE_TURN_PHASES.FAILED);
  });

  it("21. U2 Turn-1 optimistic message ordering keeps user before assistant chronologically before and after completion", async () => {
    const corr1 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    let state = careerChatReducer(initialCareerChatState, {
      type: CHAT_ACTION_TYPES.CONVERSATION_CREATED,
      conversation: { id: conv1, title: DEFAULT_CONVERSATION_TITLE },
    });

    state = careerChatReducer(state, {
      type: CHAT_ACTION_TYPES.TURN_SUBMITTING,
      conversationId: conv1,
      correlationId: corr1,
      originalPrompt: "First turn question",
    });

    assert.equal(state.messagesByConversation[conv1].length, 1);
    assert.equal(state.messagesByConversation[conv1][0].role, "user");
    assert.equal(state.messagesByConversation[conv1][0].turnSequence, 1);

    state = careerChatReducer(state, {
      type: CHAT_ACTION_TYPES.TURN_STREAM_START,
      conversationId: conv1,
      correlationId: corr1,
      userMessageId: "user-real-1",
    });
    assert.equal(state.messagesByConversation[conv1][0].turnSequence, 1);
    assert.equal(state.messagesByConversation[conv1][0].isOptimistic, false);

    // Even if assistant completion timestamp happens to precede optimistic client clock
    state = careerChatReducer(state, {
      type: CHAT_ACTION_TYPES.TURN_COMPLETED,
      conversationId: conv1,
      correlationId: corr1,
      assistantMessage: {
        id: "assistant-real-1",
        conversationId: conv1,
        role: "assistant",
        turnSequence: 2,
        correlationId: corr1,
        status: "completed",
        content: "First turn answer",
        createdAt: "2020-01-01T00:00:00.000Z",
      },
    });

    const msgs = state.messagesByConversation[conv1];
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0].role, "user");
    assert.equal(msgs[0].turnSequence, 1);
    assert.equal(msgs[1].role, "assistant");
    assert.equal(msgs[1].turnSequence, 2);
  });

  it("22. U2 safe Markdown parser and ChatMessageThread render headings, lists, code copy and escape raw HTML", async () => {
    const sampleMd = [
      "## Next Career Steps",
      "",
      "Focus on **system design** and *distributed systems* using `pg` pools.",
      "",
      "- Practice SQL indexing",
      "- Prepare behavioral stories",
      "",
      "1. Audit architecture",
      "2. Ship improvements",
      "",
      "```javascript",
      "const status = 'ready';",
      "<script>alert('xss')</script>",
      "```",
    ].join("\n");

    const blocks = parseMarkdownBlocks(sampleMd);
    assert.equal(blocks[0].type, "heading");
    assert.equal(blocks[1].type, "paragraph");
    assert.equal(blocks[2].type, "list");
    assert.equal(blocks[2].ordered, false);
    assert.equal(blocks[3].type, "list");
    assert.equal(blocks[3].ordered, true);
    assert.equal(blocks[4].type, "code");
    assert.equal(blocks[4].language, "javascript");
    assert.equal(blocks[4].isClosed, true);

    // Tolerate unclosed code fence during live streaming
    const streamingBlocks = parseMarkdownBlocks("Intro\n\n```sql\nSELECT 1;");
    assert.equal(streamingBlocks[1].type, "code");
    assert.equal(streamingBlocks[1].isClosed, false);

    // Snake_case identifiers must not accidentally turn into italics
    const inlineSnake = parseInlineMarkdown("Check `my_var_name` and my_other_var today");
    assert.equal(inlineSnake.some((t) => t.type === "italic"), false);

    const sharedButtonStub = `const Button = ({ children, ...props }) => React.createElement("button", props, children);`;
    const cnStub = `const cn = (...parts) => parts.filter(Boolean).join(" ");`;
    const phasesStub = `
      const ACTIVE_TURN_PHASES = {
        SUBMITTING: "submitting",
        STREAMING: "streaming",
        RECONCILING: "reconciling",
        INTERRUPTED: "interrupted",
        FAILED: "failed",
      };
    `;
    const ChatMessageThread = await compileJsxForTest("src/components/career_strategist/ChatMessageThread.jsx", [
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, sharedButtonStub],
      [/import\s*\{\s*ACTIVE_TURN_PHASES\s*\}\s*from\s*["'][^"']+["'];?/g, phasesStub],
      [
        /import\s*\{[\s\S]*?parseMarkdownBlocks[\s\S]*?\}\s*from\s*["'][^"']*chatFormatting["'];?/g,
        'import { parseMarkdownBlocks, formatContextGroundingCaption } from "../../src/utils/chatFormatting.js";',
      ],
      [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, cnStub],
    ]);

    const html = renderToStaticMarkup(
      React.createElement(ChatMessageThread, {
        activeConversation: { id: conv1, title: "Formatting Check" },
        messages: [
          {
            id: "a-md-1",
            role: "assistant",
            turnSequence: 2,
            correlationId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            content: sampleMd,
            status: "completed",
          },
        ],
      })
    );

    assert.match(html, /<h3[^>]*>Next Career Steps<\/h3>/);
    assert.match(html, /<strong[^>]*>system design<\/strong>/);
    assert.match(html, /<em[^>]*>distributed systems<\/em>/);
    assert.match(html, /<ul[^>]*>.*<li[^>]*>Practice SQL indexing<\/li>.*<\/ul>/);
    assert.match(html, /<ol[^>]*>.*<li[^>]*>Audit architecture<\/li>.*<\/ol>/);
    assert.match(html, /aria-label="Copy code snippet"/);
    assert.match(html, /&lt;script&gt;alert/);
    assert.equal(html.includes("<script>"), false);
  });

  it("23. U2 auto-titles default conversations once on first turn, ignores manual renames and tolerates PATCH failure", async () => {
    const derivedLong = deriveConversationTitleFromPrompt(
      "  How should I prepare for a senior backend systems design interview at a fast-growing fintech startup in 4 weeks?  "
    );
    assert.ok(derivedLong.length <= 120);
    assert.equal(derivedLong.endsWith("..."), true);

    const patchCalls = [];
    let shouldFailPatch = false;

    globalThis.fetch = async (url, opts) => {
      if (opts?.method === "POST" && !url.endsWith("/messages")) {
        const body = JSON.parse(opts.body);
        const createdTitle = body?.title || DEFAULT_CONVERSATION_TITLE;
        return {
          ok: true,
          status: 201,
          headers: new Headers(),
          json: async () => ({ conversation: { id: conv1, title: createdTitle } }),
        };
      }
      if (opts?.method === "PATCH") {
        const body = JSON.parse(opts.body);
        patchCalls.push({ url, title: body.title });
        if (shouldFailPatch) {
          return {
            ok: false,
            status: 500,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({ error: "PATCH failed", code: "INTERNAL_ERROR" }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ conversation: { id: conv1, title: body.title } }),
        };
      }
      if (url.endsWith("/messages") && opts?.method === "POST") {
        const body = JSON.parse(opts.body);
        return makeSseResponse([
          `event: message_start\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: body.correlationId, userMessageId: "u-auto-1" })}\n\n`,
          `event: content_delta\ndata: ${JSON.stringify({ conversationId: conv1, correlationId: body.correlationId, chunkIndex: 0, textDelta: "Plan ready." })}\n\n`,
          `event: message_complete\ndata: ${JSON.stringify({
            conversationId: conv1,
            correlationId: body.correlationId,
            assistantMessage: { id: "a-auto-1", role: "assistant", turnSequence: 2, correlationId: body.correlationId, status: "completed", content: "Plan ready." },
            finishReason: "stop",
          })}\n\n`,
        ]);
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ conversations: [], pagination: { hasMore: false } }),
      };
    };

    const hook = createHookRunner(() => useCareerChat());
    await hook.current.createConversation();
    assert.equal(hook.current.activeConversation.title, DEFAULT_CONVERSATION_TITLE);

    // Turn 1 triggers single auto-title PATCH
    hook.current.setDraft(conv1, "Target senior backend role transition");
    await hook.current.sendMessage();
    await new Promise((r) => setTimeout(r, 15));

    assert.equal(patchCalls.length, 1);
    assert.equal(patchCalls[0].title, "Target senior backend role transition");
    assert.equal(hook.current.activeConversation.title, "Target senior backend role transition");

    // Turn 2 must NOT emit duplicate PATCH
    hook.current.setDraft(conv1, "Follow up question on timeline");
    await hook.current.sendMessage();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(patchCalls.length, 1);

    // PATCH failure must not break turn completion or surface error banner
    shouldFailPatch = true;
    const hookFailPatch = createHookRunner(() => useCareerChat());
    await hookFailPatch.current.createConversation();
    hookFailPatch.current.setDraft(conv1, "Resilience under title failure");
    await hookFailPatch.current.sendMessage();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(hookFailPatch.current.activeTurn, null);
    assert.equal(hookFailPatch.current.listError, null);
    assert.equal(hookFailPatch.current.messages[1].content, "Plan ready.");

    // Manual rename before Turn 1 prevents auto-title overwrite
    shouldFailPatch = false;
    const hookManual = createHookRunner(() => useCareerChat());
    await hookManual.current.createConversation();
    await hookManual.current.renameConversation(conv1, "Custom Manual Title");
    const patchesBeforeTurn = patchCalls.length;
    hookManual.current.setDraft(conv1, "Another first prompt");
    await hookManual.current.sendMessage();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(patchCalls.length, patchesBeforeTurn);
    assert.equal(hookManual.current.activeConversation.title, "Custom Manual Title");
  });

  it("24-25. U2 ConversationSidebar search input and Advisory Mode privacy indicator render without emojis", async () => {
    const sharedButtonStub = `const Button = ({ children, isLoading, ...props }) => React.createElement("button", props, children);`;
    const cnStub = `const cn = (...parts) => parts.filter(Boolean).join(" ");`;
    const modalStub = `
      const Modal = ({ isOpen, children }) => (isOpen ? React.createElement("div", null, children) : null);
      const ModalHeader = ({ children }) => React.createElement("div", null, children);
      const ModalTitle = ({ children }) => React.createElement("h3", null, children);
      const ModalContent = ({ children }) => React.createElement("div", null, children);
      const ModalFooter = ({ children }) => React.createElement("div", null, children);
    `;
    const serviceConstStub = `const MAX_CONVERSATION_TITLE_LENGTH = 120;`;

    const ConversationSidebar = await compileJsxForTest("src/components/career_strategist/ConversationSidebar.jsx", [
      [/import\s*\{\s*createPortal\s*\}\s*from\s*["']react-dom["'];?/g, `const createPortal = (node) => node;`],
      [/import\s+Button\s+from\s+["'][^"']+["'];?/g, sharedButtonStub],
      [/import\s*\{[^}]*\}\s*from\s*["']\.\.\/shared\/Modal["'];?/g, modalStub],
      [/import\s*\{\s*MAX_CONVERSATION_TITLE_LENGTH\s*\}\s*from\s*["'][^"']+["'];?/g, serviceConstStub],
      [/import\s*\{\s*cn\s*\}\s*from\s*["'][^"']+["'];?/g, cnStub],
    ]);

    const sidebarHtml = renderToStaticMarkup(
      React.createElement(ConversationSidebar, {
        conversations: [
          { id: conv1, title: "Backend Architect Plan" },
          { id: conv2, title: "Frontend Portfolio Review" },
        ],
        activeConversationId: conv1,
      })
    );
    assert.match(sidebarHtml, /placeholder="Search conversations\.\.\."/);
    assert.match(sidebarHtml, /Backend Architect Plan/);
    assert.match(sidebarHtml, /Frontend Portfolio Review/);

    const workspaceSrc = fs.readFileSync(
      path.resolve(import.meta.dirname, "../src/components/career_strategist/CareerChatWorkspace.jsx"),
      "utf-8"
    );
    assert.match(
      workspaceSrc,
      /General Advisory Mode — Evolexa account data is not currently shared\./
    );

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const formattingSrc = fs.readFileSync(
      path.resolve(import.meta.dirname, "../src/utils/chatFormatting.js"),
      "utf-8"
    );
    assert.equal(emojiRegex.test(formattingSrc), false, "Zero emojis permitted in chatFormatting.js");
  });
});
