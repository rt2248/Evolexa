import { useState, useRef, useCallback, useEffect } from "react";
import {
  listConversations,
  createConversation,
  getConversation,
  renameConversation,
  deleteConversation,
  streamChatMessage,
  generateCorrelationId,
  CareerChatError,
  CHAT_ERROR_CODES,
  TRANSMISSION_STATUS,
  CHAT_DEFAULT_LIST_LIMIT,
  CHAT_DEFAULT_MESSAGES_LIMIT,
} from "../services/careerChatService.js";
import {
  DEFAULT_CONVERSATION_TITLE,
  deriveConversationTitleFromPrompt,
} from "../utils/chatFormatting.js";

export const ACTIVE_TURN_PHASES = Object.freeze({
  SUBMITTING: "submitting",
  STREAMING: "streaming",
  RECONCILING: "reconciling",
  INTERRUPTED: "interrupted",
  FAILED: "failed",
});

export const CHAT_ACTION_TYPES = Object.freeze({
  LIST_START: "LIST_START",
  LIST_SUCCESS: "LIST_SUCCESS",
  LIST_ERROR: "LIST_ERROR",
  CONVERSATION_CREATED: "CONVERSATION_CREATED",
  CONVERSATION_RENAMED: "CONVERSATION_RENAMED",
  CONVERSATION_DELETED: "CONVERSATION_DELETED",
  MUTATION_START: "MUTATION_START",
  MUTATION_END: "MUTATION_END",
  SELECT_CONVERSATION: "SELECT_CONVERSATION",
  MESSAGES_START: "MESSAGES_START",
  MESSAGES_SUCCESS: "MESSAGES_SUCCESS",
  MESSAGES_ERROR: "MESSAGES_ERROR",
  SET_DRAFT: "SET_DRAFT",
  TURN_SUBMITTING: "TURN_SUBMITTING",
  TURN_STREAM_START: "TURN_STREAM_START",
  TURN_STREAM_DELTA: "TURN_STREAM_DELTA",
  TURN_RECONCILING: "TURN_RECONCILING",
  TURN_COMPLETED: "TURN_COMPLETED",
  TURN_INTERRUPTED: "TURN_INTERRUPTED",
  TURN_FAILED: "TURN_FAILED",
  TURN_DISMISS: "TURN_DISMISS",
  SET_LIVE_ANNOUNCEMENT: "SET_LIVE_ANNOUNCEMENT",
});

export const initialCareerChatState = Object.freeze({
  conversations: [],
  listOffset: 0,
  listHasMore: false,
  isLoadingList: false,
  isLoadingMoreList: false,
  listError: null,
  mutatingIds: {},
  isCreatingConversation: false,
  activeConversationId: null,
  messagesByConversation: {},
  hasMoreOlderByConversation: {},
  isLoadingMessages: false,
  isLoadingOlderMessages: false,
  messagesError: null,
  draftsByConversation: {},
  activeTurn: null,
  liveAnnouncement: "",
});

function buildMessageDedupKey(msg) {
  if (!msg) return "";
  if (typeof msg.correlationId === "string" && msg.correlationId.length > 0 && msg.role) {
    return `${msg.correlationId}::${msg.role}`;
  }
  return `id::${msg.id || Math.random()}`;
}

/**
 * Deduplicates messages by `(correlationId, role)`, preferring persisted server records
 * over temporary optimistic messages, and sorts deterministically by `turnSequence`.
 */
export function dedupeAndOrderMessages(existing = [], incoming = []) {
  const byKey = new Map();

  for (const msg of existing) {
    if (!msg) continue;
    byKey.set(buildMessageDedupKey(msg), msg);
  }

  for (const msg of incoming) {
    if (!msg) continue;
    const key = buildMessageDedupKey(msg);
    const prev = byKey.get(key);
    if (!prev || msg.isOptimistic !== true) {
      byKey.set(key, msg);
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const aSeq = typeof a.turnSequence === "number" ? a.turnSequence : Number.MAX_SAFE_INTEGER;
    const bSeq = typeof b.turnSequence === "number" ? b.turnSequence : Number.MAX_SAFE_INTEGER;
    if (aSeq !== bSeq) return aSeq - bSeq;
    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (aTime !== bTime) return aTime - bTime;
    if (a.role !== b.role) return a.role === "user" ? -1 : 1;
    return 0;
  });
}

function allocateProvisionalTurnSequence(existingMessages = [], correlationId) {
  if (correlationId) {
    const matchedUser = existingMessages.find(
      (m) => m.correlationId === correlationId && m.role === "user" && typeof m.turnSequence === "number"
    );
    if (matchedUser) {
      return matchedUser.turnSequence;
    }
  }
  let maxSeq = 0;
  for (const msg of existingMessages) {
    if (typeof msg?.turnSequence === "number" && msg.turnSequence > maxSeq) {
      maxSeq = msg.turnSequence;
    }
  }
  return maxSeq + 1;
}

function alignPairedUserTurnSequence(messages = [], assistantMessage) {
  if (!assistantMessage || typeof assistantMessage.turnSequence !== "number" || !assistantMessage.correlationId) {
    return messages;
  }
  const pairedUserSeq = Math.max(1, assistantMessage.turnSequence - 1);
  return messages.map((msg) => {
    if (
      msg.correlationId === assistantMessage.correlationId &&
      msg.role === "user" &&
      (typeof msg.turnSequence !== "number" || msg.turnSequence >= assistantMessage.turnSequence)
    ) {
      return { ...msg, turnSequence: pairedUserSeq };
    }
    return msg;
  });
}

function upsertConversationItem(list, conversation, moveToTop = false) {
  if (!conversation) return list;
  const filtered = list.filter((c) => c.id !== conversation.id);
  if (moveToTop) {
    return [conversation, ...filtered];
  }
  const idx = list.findIndex((c) => c.id === conversation.id);
  if (idx === -1) {
    return [conversation, ...filtered];
  }
  const copy = [...list];
  copy[idx] = { ...copy[idx], ...conversation };
  return copy;
}

export function careerChatReducer(state, action) {
  switch (action.type) {
    case CHAT_ACTION_TYPES.LIST_START:
      return {
        ...state,
        isLoadingList: !action.append,
        isLoadingMoreList: Boolean(action.append),
        listError: null,
      };

    case CHAT_ACTION_TYPES.LIST_SUCCESS: {
      const nextConversations = action.append
        ? [
            ...state.conversations,
            ...action.conversations.filter(
              (c) => !state.conversations.some((existing) => existing.id === c.id)
            ),
          ]
        : action.conversations;

      let nextActiveId = state.activeConversationId;
      if (nextActiveId && !nextConversations.some((c) => c.id === nextActiveId) && !action.append) {
        nextActiveId = nextConversations[0]?.id || null;
      } else if (!nextActiveId && nextConversations.length > 0 && action.autoSelectFirst) {
        nextActiveId = nextConversations[0].id;
      }

      return {
        ...state,
        conversations: nextConversations,
        listOffset: action.offset + action.conversations.length,
        listHasMore: Boolean(action.hasMore),
        isLoadingList: false,
        isLoadingMoreList: false,
        listError: null,
        activeConversationId: nextActiveId,
      };
    }

    case CHAT_ACTION_TYPES.LIST_ERROR:
      return {
        ...state,
        isLoadingList: false,
        isLoadingMoreList: false,
        listError: action.error,
      };

    case CHAT_ACTION_TYPES.MUTATION_START:
      if (action.kind === "create") {
        return { ...state, isCreatingConversation: true };
      }
      return {
        ...state,
        mutatingIds: { ...state.mutatingIds, [action.conversationId]: true },
      };

    case CHAT_ACTION_TYPES.MUTATION_END: {
      if (action.kind === "create") {
        return { ...state, isCreatingConversation: false };
      }
      const nextMutating = { ...state.mutatingIds };
      delete nextMutating[action.conversationId];
      return { ...state, mutatingIds: nextMutating };
    }

    case CHAT_ACTION_TYPES.CONVERSATION_CREATED: {
      const conv = action.conversation;
      return {
        ...state,
        isCreatingConversation: false,
        conversations: upsertConversationItem(state.conversations, conv, true),
        activeConversationId: conv.id,
        messagesByConversation: {
          ...state.messagesByConversation,
          [conv.id]: state.messagesByConversation[conv.id] || [],
        },
        hasMoreOlderByConversation: {
          ...state.hasMoreOlderByConversation,
          [conv.id]: false,
        },
        activeTurn: null,
        messagesError: null,
      };
    }

    case CHAT_ACTION_TYPES.CONVERSATION_RENAMED:
      return {
        ...state,
        conversations: upsertConversationItem(state.conversations, action.conversation, false),
      };

    case CHAT_ACTION_TYPES.CONVERSATION_DELETED: {
      const remaining = state.conversations.filter((c) => c.id !== action.conversationId);
      const nextMsgs = { ...state.messagesByConversation };
      delete nextMsgs[action.conversationId];
      const nextHasMoreOlder = { ...state.hasMoreOlderByConversation };
      delete nextHasMoreOlder[action.conversationId];
      const nextDrafts = { ...state.draftsByConversation };
      delete nextDrafts[action.conversationId];

      const wasActive = state.activeConversationId === action.conversationId;
      return {
        ...state,
        conversations: remaining,
        messagesByConversation: nextMsgs,
        hasMoreOlderByConversation: nextHasMoreOlder,
        draftsByConversation: nextDrafts,
        activeConversationId: wasActive ? remaining[0]?.id || null : state.activeConversationId,
        activeTurn: wasActive ? null : state.activeTurn,
        messagesError: wasActive ? null : state.messagesError,
      };
    }

    case CHAT_ACTION_TYPES.SELECT_CONVERSATION:
      return {
        ...state,
        activeConversationId: action.conversationId,
        messagesError: null,
        activeTurn:
          state.activeTurn?.conversationId === action.conversationId ? state.activeTurn : null,
      };

    case CHAT_ACTION_TYPES.MESSAGES_START:
      return {
        ...state,
        isLoadingMessages: !action.prependOlder,
        isLoadingOlderMessages: Boolean(action.prependOlder),
        messagesError: null,
      };

    case CHAT_ACTION_TYPES.MESSAGES_SUCCESS: {
      const convId = action.conversationId;
      const existing = state.messagesByConversation[convId] || [];
      const merged = action.prependOlder
        ? dedupeAndOrderMessages(action.messages, existing)
        : dedupeAndOrderMessages([], action.messages);

      const nextConversations = action.conversation
        ? upsertConversationItem(state.conversations, action.conversation, false)
        : state.conversations;

      return {
        ...state,
        conversations: nextConversations,
        messagesByConversation: {
          ...state.messagesByConversation,
          [convId]: merged,
        },
        hasMoreOlderByConversation: {
          ...state.hasMoreOlderByConversation,
          [convId]: Boolean(action.hasMoreOlder),
        },
        isLoadingMessages: false,
        isLoadingOlderMessages: false,
        messagesError: null,
      };
    }

    case CHAT_ACTION_TYPES.MESSAGES_ERROR:
      return {
        ...state,
        isLoadingMessages: false,
        isLoadingOlderMessages: false,
        messagesError: action.error,
      };

    case CHAT_ACTION_TYPES.SET_DRAFT:
      return {
        ...state,
        draftsByConversation: {
          ...state.draftsByConversation,
          [action.conversationId]: action.text,
        },
      };

    case CHAT_ACTION_TYPES.TURN_SUBMITTING: {
      const convId = action.conversationId;
      const existingMsgs = state.messagesByConversation[convId] || [];
      const provisionalSeq = allocateProvisionalTurnSequence(existingMsgs, action.correlationId);
      const optimisticUserMsg = {
        id: `optimistic-user-${action.correlationId}`,
        conversationId: convId,
        turnSequence: provisionalSeq,
        role: "user",
        content: action.originalPrompt,
        correlationId: action.correlationId,
        status: "completed",
        createdAt: new Date().toISOString(),
        isOptimistic: true,
      };

      return {
        ...state,
        messagesByConversation: {
          ...state.messagesByConversation,
          [convId]: dedupeAndOrderMessages(existingMsgs, [optimisticUserMsg]),
        },
        draftsByConversation: {
          ...state.draftsByConversation,
          [convId]: "",
        },
        activeTurn: {
          conversationId: convId,
          correlationId: action.correlationId,
          originalPrompt: action.originalPrompt,
          phase: ACTIVE_TURN_PHASES.SUBMITTING,
          stageReached: "submitting",
          streamedText: "",
          error: null,
          persistedStatus: null,
          canReplaySameCorrelation: false,
        },
        liveAnnouncement: "Sending message to career advisor.",
      };
    }

    case CHAT_ACTION_TYPES.TURN_STREAM_START: {
      if (
        !state.activeTurn ||
        state.activeTurn.conversationId !== action.conversationId ||
        state.activeTurn.correlationId !== action.correlationId
      ) {
        return state;
      }

      const convId = action.conversationId;
      const existingMsgs = state.messagesByConversation[convId] || [];
      let updatedMsgs = existingMsgs;
      if (action.userMessageId) {
        updatedMsgs = existingMsgs.map((m) =>
          m.correlationId === action.correlationId && m.role === "user"
            ? { ...m, id: action.userMessageId, isOptimistic: false }
            : m
        );
      }

      return {
        ...state,
        messagesByConversation: {
          ...state.messagesByConversation,
          [convId]: updatedMsgs,
        },
        activeTurn: {
          ...state.activeTurn,
          phase: ACTIVE_TURN_PHASES.STREAMING,
          stageReached: "message_start",
          contextGrounding: action.contextGrounding ?? state.activeTurn.contextGrounding ?? null,
        },
        liveAnnouncement: "Assistant is responding.",
      };
    }

    case CHAT_ACTION_TYPES.TURN_STREAM_DELTA: {
      if (
        !state.activeTurn ||
        state.activeTurn.conversationId !== action.conversationId ||
        state.activeTurn.correlationId !== action.correlationId
      ) {
        return state;
      }

      return {
        ...state,
        activeTurn: {
          ...state.activeTurn,
          phase: ACTIVE_TURN_PHASES.STREAMING,
          stageReached: "content_delta",
          streamedText: state.activeTurn.streamedText + action.textDelta,
        },
      };
    }

    case CHAT_ACTION_TYPES.TURN_RECONCILING: {
      if (
        !state.activeTurn ||
        state.activeTurn.conversationId !== action.conversationId ||
        state.activeTurn.correlationId !== action.correlationId
      ) {
        return state;
      }

      return {
        ...state,
        activeTurn: {
          ...state.activeTurn,
          phase: ACTIVE_TURN_PHASES.RECONCILING,
        },
        liveAnnouncement: "Checking saved conversation state.",
      };
    }

    case CHAT_ACTION_TYPES.TURN_COMPLETED: {
      const convId = action.conversationId;
      const existingMsgs = state.messagesByConversation[convId] || [];
      const resolvedGrounding = action.contextGrounding ?? state.activeTurn?.contextGrounding ?? null;
      const assistantMsg = action.assistantMessage
        ? {
            ...action.assistantMessage,
            ...(resolvedGrounding ? { contextGrounding: resolvedGrounding } : {}),
          }
        : null;
      const alignedExisting = alignPairedUserTurnSequence(existingMsgs, assistantMsg);
      const updatedConv = state.conversations.find((c) => c.id === convId);
      const nextConversations = updatedConv
        ? upsertConversationItem(
            state.conversations,
            { ...updatedConv, updatedAt: assistantMsg?.createdAt || new Date().toISOString() },
            true
          )
        : state.conversations;

      return {
        ...state,
        conversations: nextConversations,
        messagesByConversation: {
          ...state.messagesByConversation,
          [convId]: assistantMsg
            ? dedupeAndOrderMessages(alignedExisting, [assistantMsg])
            : alignedExisting,
        },
        activeTurn: null,
        liveAnnouncement: "Response complete.",
      };
    }

    case CHAT_ACTION_TYPES.TURN_INTERRUPTED: {
      const convId = action.conversationId;
      const existingMsgs = state.messagesByConversation[convId] || [];
      let nextMsgs = existingMsgs;

      if (action.partialMessage) {
        const alignedExisting = alignPairedUserTurnSequence(existingMsgs, action.partialMessage);
        nextMsgs = dedupeAndOrderMessages(alignedExisting, [action.partialMessage]);
      }

      return {
        ...state,
        messagesByConversation: {
          ...state.messagesByConversation,
          [convId]: nextMsgs,
        },
        activeTurn: {
          conversationId: convId,
          correlationId: action.correlationId,
          originalPrompt: action.originalPrompt,
          phase: ACTIVE_TURN_PHASES.INTERRUPTED,
          stageReached: state.activeTurn?.stageReached || "interrupted",
          streamedText: action.partialText ?? state.activeTurn?.streamedText ?? "",
          error: action.error,
          persistedStatus: action.persistedStatus || null,
          canReplaySameCorrelation: Boolean(action.canReplaySameCorrelation),
        },
        liveAnnouncement: "Response interrupted before completion.",
      };
    }

    case CHAT_ACTION_TYPES.TURN_FAILED: {
      const convId = action.conversationId;
      const existingMsgs = state.messagesByConversation[convId] || [];
      const nextMsgs = action.removeOptimisticUser
        ? existingMsgs.filter(
            (m) => !(m.isOptimistic && m.correlationId === action.correlationId && m.role === "user")
          )
        : existingMsgs;

      return {
        ...state,
        messagesByConversation: {
          ...state.messagesByConversation,
          [convId]: nextMsgs,
        },
        draftsByConversation:
          action.restoreDraft !== undefined
            ? { ...state.draftsByConversation, [convId]: action.restoreDraft }
            : state.draftsByConversation,
        activeTurn: {
          conversationId: convId,
          correlationId: action.correlationId,
          originalPrompt: action.originalPrompt,
          phase: ACTIVE_TURN_PHASES.FAILED,
          stageReached: state.activeTurn?.stageReached || "pre_headers",
          streamedText: state.activeTurn?.streamedText || "",
          error: action.error,
          persistedStatus: action.persistedStatus || null,
          canReplaySameCorrelation: Boolean(action.canReplaySameCorrelation),
        },
        liveAnnouncement: action.error?.message || "Message could not be completed.",
      };
    }

    case CHAT_ACTION_TYPES.TURN_DISMISS:
      return {
        ...state,
        activeTurn: null,
      };

    case CHAT_ACTION_TYPES.SET_LIVE_ANNOUNCEMENT:
      return {
        ...state,
        liveAnnouncement: action.message || "",
      };

    default:
      return state;
  }
}

export function useCareerChat({ onUnauthorized } = {}) {
  const [state, setState] = useState(initialCareerChatState);
  const dispatch = useCallback((action) => {
    setState((prev) => careerChatReducer(prev, action));
  }, []);

  const stateRef = useRef(state);
  stateRef.current = state;

  const isMountedRef = useRef(true);
  const activeConversationIdRef = useRef(state.activeConversationId);
  activeConversationIdRef.current = state.activeConversationId;

  const listAbortRef = useRef(null);
  const messagesAbortRef = useRef(null);
  const streamAbortRef = useRef(null);
  const streamGenRef = useRef(0);
  const autoTitledIdsRef = useRef(new Set());
  const manuallyRenamedIdsRef = useRef(new Set());
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      streamGenRef.current += 1;
      listAbortRef.current?.abort();
      messagesAbortRef.current?.abort();
      streamAbortRef.current?.abort();
    };
  }, []);

  const loadConversations = useCallback(
    async ({ append = false, autoSelectFirst = true } = {}) => {
      listAbortRef.current?.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;

      const offset = append ? stateRef.current.listOffset : 0;
      dispatch({ type: CHAT_ACTION_TYPES.LIST_START, append });

      try {
        const res = await listConversations({
          limit: CHAT_DEFAULT_LIST_LIMIT,
          offset,
          signal: controller.signal,
          onUnauthorized: onUnauthorizedRef.current,
        });

        if (!isMountedRef.current || controller.signal.aborted) return null;

        dispatch({
          type: CHAT_ACTION_TYPES.LIST_SUCCESS,
          conversations: res.conversations,
          offset: res.offset,
          hasMore: res.hasMore,
          append,
          autoSelectFirst,
        });

        return res;
      } catch (err) {
        if (!isMountedRef.current || err?.isAborted || controller.signal.aborted) return null;
        dispatch({ type: CHAT_ACTION_TYPES.LIST_ERROR, error: err });
        return null;
      }
    },
    [dispatch]
  );

  const loadMessages = useCallback(
    async (conversationId, { prependOlder = false } = {}) => {
      if (!conversationId) return null;
      messagesAbortRef.current?.abort();
      const controller = new AbortController();
      messagesAbortRef.current = controller;

      const currentMsgs = stateRef.current.messagesByConversation[conversationId] || [];
      const oldestSeq =
        prependOlder && currentMsgs.length > 0 && typeof currentMsgs[0].turnSequence === "number"
          ? currentMsgs[0].turnSequence
          : null;

      dispatch({ type: CHAT_ACTION_TYPES.MESSAGES_START, prependOlder });

      try {
        const res = await getConversation({
          conversationId,
          limit: CHAT_DEFAULT_MESSAGES_LIMIT,
          beforeTurnSequence: oldestSeq,
          signal: controller.signal,
          onUnauthorized: onUnauthorizedRef.current,
        });

        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          activeConversationIdRef.current !== conversationId
        ) {
          return null;
        }

        dispatch({
          type: CHAT_ACTION_TYPES.MESSAGES_SUCCESS,
          conversationId,
          conversation: res.conversation,
          messages: res.messages,
          hasMoreOlder: res.hasMoreOlder,
          prependOlder,
        });
        return res;
      } catch (err) {
        if (
          !isMountedRef.current ||
          err?.isAborted ||
          controller.signal.aborted ||
          activeConversationIdRef.current !== conversationId
        ) {
          return null;
        }
        dispatch({ type: CHAT_ACTION_TYPES.MESSAGES_ERROR, error: err });
        return null;
      }
    },
    [dispatch]
  );

  const selectConversation = useCallback(
    async (conversationId) => {
      if (stateRef.current.activeConversationId === conversationId) return;

      // Cancel any in-flight stream cleanly so stale chunks cannot bleed across threads
      if (streamAbortRef.current) {
        streamGenRef.current += 1;
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }

      activeConversationIdRef.current = conversationId;
      dispatch({ type: CHAT_ACTION_TYPES.SELECT_CONVERSATION, conversationId });

      if (conversationId) {
        await loadMessages(conversationId, { prependOlder: false });
      }
    },
    [dispatch, loadMessages]
  );

  const createNewConversation = useCallback(
    async (title = null) => {
      if (streamAbortRef.current) {
        streamGenRef.current += 1;
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }

      dispatch({ type: CHAT_ACTION_TYPES.MUTATION_START, kind: "create" });
      try {
        const conversation = await createConversation({
          title,
          onUnauthorized: onUnauthorizedRef.current,
        });
        if (!isMountedRef.current) return null;
        activeConversationIdRef.current = conversation.id;
        dispatch({ type: CHAT_ACTION_TYPES.CONVERSATION_CREATED, conversation });
        return conversation;
      } catch (err) {
        if (!isMountedRef.current) return null;
        dispatch({ type: CHAT_ACTION_TYPES.MUTATION_END, kind: "create" });
        dispatch({ type: CHAT_ACTION_TYPES.LIST_ERROR, error: err });
        return null;
      }
    },
    [dispatch]
  );

  const renameActiveOrTargetConversation = useCallback(
    async (conversationId, title) => {
      manuallyRenamedIdsRef.current.add(conversationId);
      dispatch({ type: CHAT_ACTION_TYPES.MUTATION_START, conversationId });
      try {
        const updated = await renameConversation({
          conversationId,
          title,
          onUnauthorized: onUnauthorizedRef.current,
        });
        if (!isMountedRef.current) return null;
        dispatch({ type: CHAT_ACTION_TYPES.CONVERSATION_RENAMED, conversation: updated });
        return updated;
      } catch (err) {
        if (!isMountedRef.current) return null;
        dispatch({ type: CHAT_ACTION_TYPES.LIST_ERROR, error: err });
        throw err;
      } finally {
        if (isMountedRef.current) {
          dispatch({ type: CHAT_ACTION_TYPES.MUTATION_END, conversationId });
        }
      }
    },
    [dispatch]
  );

  const removeConversation = useCallback(
    async (conversationId) => {
      if (
        stateRef.current.activeConversationId === conversationId &&
        streamAbortRef.current
      ) {
        streamGenRef.current += 1;
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }

      dispatch({ type: CHAT_ACTION_TYPES.MUTATION_START, conversationId });
      try {
        await deleteConversation({
          conversationId,
          onUnauthorized: onUnauthorizedRef.current,
        });
        if (!isMountedRef.current) return true;

        const prevActive = stateRef.current.activeConversationId;
        dispatch({ type: CHAT_ACTION_TYPES.CONVERSATION_DELETED, conversationId });

        if (prevActive === conversationId) {
          const remaining = stateRef.current.conversations.filter((c) => c.id !== conversationId);
          const nextId = remaining[0]?.id || null;
          activeConversationIdRef.current = nextId;
          if (nextId) {
            await loadMessages(nextId, { prependOlder: false });
          }
        }
        return true;
      } catch (err) {
        if (!isMountedRef.current) return false;
        dispatch({ type: CHAT_ACTION_TYPES.LIST_ERROR, error: err });
        return false;
      } finally {
        if (isMountedRef.current) {
          dispatch({ type: CHAT_ACTION_TYPES.MUTATION_END, conversationId });
        }
      }
    },
    [dispatch, loadMessages]
  );

  const setDraft = useCallback(
    (conversationId, text) => {
      if (!conversationId) return;
      dispatch({ type: CHAT_ACTION_TYPES.SET_DRAFT, conversationId, text });
    },
    [dispatch]
  );

  const reconcileInterruptedTurn = useCallback(
    async ({ conversationId, correlationId, originalPrompt, streamedText, causeError, gen }) => {
      if (
        !isMountedRef.current ||
        streamGenRef.current !== gen ||
        activeConversationIdRef.current !== conversationId
      ) {
        return null;
      }

      dispatch({
        type: CHAT_ACTION_TYPES.TURN_RECONCILING,
        conversationId,
        correlationId,
      });

      try {
        const fetched = await getConversation({
          conversationId,
          limit: CHAT_DEFAULT_MESSAGES_LIMIT,
          onUnauthorized: onUnauthorizedRef.current,
        });

        if (
          !isMountedRef.current ||
          streamGenRef.current !== gen ||
          activeConversationIdRef.current !== conversationId
        ) {
          return null;
        }

        dispatch({
          type: CHAT_ACTION_TYPES.MESSAGES_SUCCESS,
          conversationId,
          conversation: fetched.conversation,
          messages: fetched.messages,
          hasMoreOlder: fetched.hasMoreOlder,
          prependOlder: false,
        });

        const persistedAssistant = fetched.messages.find(
          (m) => m.correlationId === correlationId && m.role === "assistant"
        );

        if (persistedAssistant && persistedAssistant.status === "completed") {
          dispatch({
            type: CHAT_ACTION_TYPES.TURN_COMPLETED,
            conversationId,
            correlationId,
            assistantMessage: persistedAssistant,
          });
          return persistedAssistant;
        }

        if (persistedAssistant && (persistedAssistant.status === "aborted" || persistedAssistant.status === "failed")) {
          dispatch({
            type: CHAT_ACTION_TYPES.TURN_INTERRUPTED,
            conversationId,
            correlationId,
            originalPrompt,
            partialMessage: persistedAssistant,
            partialText: persistedAssistant.content || streamedText || "",
            persistedStatus: persistedAssistant.status,
            canReplaySameCorrelation: false,
            error:
              causeError ||
              new CareerChatError(
                "This response was interrupted before completing. Saved partial text is shown below.",
                { code: "AI_CHAT_INTERRUPTED", correlationId }
              ),
          });
          return null;
        }

        dispatch({
          type: CHAT_ACTION_TYPES.TURN_INTERRUPTED,
          conversationId,
          correlationId,
          originalPrompt,
          partialText: streamedText || "",
          persistedStatus: null,
          canReplaySameCorrelation: true,
          error:
            causeError ||
            new CareerChatError(
              "Connection closed before a response completed. You can check the saved status safely.",
              { code: CHAT_ERROR_CODES.PREMATURE_EOF, correlationId, isPrematureEof: true }
            ),
        });
        return null;
      } catch (reconcileErr) {
        if (
          !isMountedRef.current ||
          streamGenRef.current !== gen ||
          activeConversationIdRef.current !== conversationId
        ) {
          return null;
        }
        dispatch({
          type: CHAT_ACTION_TYPES.TURN_INTERRUPTED,
          conversationId,
          correlationId,
          originalPrompt,
          partialText: streamedText || "",
          persistedStatus: null,
          canReplaySameCorrelation: true,
          error: causeError || reconcileErr,
        });
        return null;
      }
    },
    [dispatch]
  );

  const executeSendTurn = useCallback(
    async ({ conversationId, content, correlationId }) => {
      if (!conversationId) return null;

      // Prevent conflicting simultaneous turn submissions while activeTurn is running
      const currentPhase = stateRef.current.activeTurn?.phase;
      if (
        currentPhase === ACTIVE_TURN_PHASES.SUBMITTING ||
        currentPhase === ACTIVE_TURN_PHASES.STREAMING ||
        currentPhase === ACTIVE_TURN_PHASES.RECONCILING
      ) {
        return null;
      }

      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
      }

      const controller = new AbortController();
      streamAbortRef.current = controller;
      const myGen = ++streamGenRef.current;

      const trimmedPrompt = typeof content === "string" ? content.trim() : "";
      const turnCorrelationId = correlationId || generateCorrelationId();
      const priorMessages = (stateRef.current.messagesByConversation[conversationId] || []).filter(
        (m) => m.correlationId !== turnCorrelationId
      );
      const isEligibleFirstTurnForAutoTitle = priorMessages.length === 0;

      dispatch({
        type: CHAT_ACTION_TYPES.TURN_SUBMITTING,
        conversationId,
        correlationId: turnCorrelationId,
        originalPrompt: trimmedPrompt,
      });

      const isStillCurrent = () =>
        isMountedRef.current &&
        streamGenRef.current === myGen &&
        activeConversationIdRef.current === conversationId;

      try {
        const result = await streamChatMessage({
          conversationId,
          content: trimmedPrompt,
          correlationId: turnCorrelationId,
          signal: controller.signal,
          onUnauthorized: onUnauthorizedRef.current,
          onStart: (startMeta) => {
            if (!isStillCurrent()) return;
            dispatch({
              type: CHAT_ACTION_TYPES.TURN_STREAM_START,
              conversationId,
              correlationId: turnCorrelationId,
              userMessageId: startMeta?.userMessageId || startMeta?.messageId || null,
              contextGrounding: startMeta?.contextGrounding || null,
            });
          },
          onDelta: (deltaMeta) => {
            if (!isStillCurrent()) return;
            if (typeof deltaMeta?.textDelta === "string" && deltaMeta.textDelta.length > 0) {
              dispatch({
                type: CHAT_ACTION_TYPES.TURN_STREAM_DELTA,
                conversationId,
                correlationId: turnCorrelationId,
                textDelta: deltaMeta.textDelta,
              });
            }
          },
        });

        if (!isStillCurrent()) return null;

        dispatch({
          type: CHAT_ACTION_TYPES.TURN_COMPLETED,
          conversationId,
          correlationId: turnCorrelationId,
          assistantMessage: result.assistantMessage,
          contextGrounding: result.contextGrounding || null,
        });

        // Best-effort client-driven auto-titling for newly created default-titled conversations
        if (isEligibleFirstTurnForAutoTitle) {
          const convSnapshot = stateRef.current.conversations.find((c) => c.id === conversationId);
          const nextTitle = deriveConversationTitleFromPrompt(trimmedPrompt);
          if (
            convSnapshot &&
            convSnapshot.title === DEFAULT_CONVERSATION_TITLE &&
            nextTitle &&
            !manuallyRenamedIdsRef.current.has(conversationId) &&
            !autoTitledIdsRef.current.has(conversationId)
          ) {
            autoTitledIdsRef.current.add(conversationId);
            void renameConversation({
              conversationId,
              title: nextTitle,
              onUnauthorized: onUnauthorizedRef.current,
            })
              .then((updated) => {
                if (!isMountedRef.current || !updated) return;
                // Preserve a manual rename if the user renamed while PATCH was in flight
                if (manuallyRenamedIdsRef.current.has(conversationId)) return;
                dispatch({ type: CHAT_ACTION_TYPES.CONVERSATION_RENAMED, conversation: updated });
              })
              .catch(() => {
                // Non-blocking: auto-title failures must never surface errors or disrupt chat flow
              });
          }
        }

        return result;
      } catch (err) {
        if (!isStillCurrent()) return null;

        const snapshotTurn = stateRef.current.activeTurn;
        const streamedSoFar = snapshotTurn?.streamedText || "";

        const isDefinitelyNotTransmitted =
          err?.isUncertainTransport !== true &&
          (err?.transmissionStatus === TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED ||
            err?.transmissionStatus === TRANSMISSION_STATUS.HTTP_REJECTED ||
            err?.isPreStream);

        if (isDefinitelyNotTransmitted) {
          const isTurnConflictOrQuarantine =
            err.code === CHAT_ERROR_CODES.TURN_IN_PROGRESS ||
            err.code === CHAT_ERROR_CODES.ATTEMPT_QUARANTINED ||
            err.code === CHAT_ERROR_CODES.REPLAY_CONFLICT;

          dispatch({
            type: CHAT_ACTION_TYPES.TURN_FAILED,
            conversationId,
            correlationId: turnCorrelationId,
            originalPrompt: trimmedPrompt,
            removeOptimisticUser: !isTurnConflictOrQuarantine,
            restoreDraft: isTurnConflictOrQuarantine ? undefined : (typeof content === "string" ? content : trimmedPrompt),
            canReplaySameCorrelation:
              err.code === CHAT_ERROR_CODES.TURN_IN_PROGRESS ||
              err.code === CHAT_ERROR_CODES.RATE_LIMITED ||
              err.code === CHAT_ERROR_CODES.USER_RATE_LIMITED ||
              err.code === CHAT_ERROR_CODES.GLOBAL_RATE_LIMITED ||
              err.code === CHAT_ERROR_CODES.CONCURRENCY_LIMIT,
            error: err,
          });
          return null;
        }

        // Ambiguous post-invocation transport drop/abort before headers, stream read failure,
        // premature EOF, mid-stream abort, or SSE terminal error -> always reconcile via GET!
        return await reconcileInterruptedTurn({
          conversationId,
          correlationId: turnCorrelationId,
          originalPrompt: trimmedPrompt,
          streamedText: streamedSoFar,
          causeError: err,
          gen: myGen,
        });
      } finally {
        if (streamAbortRef.current === controller) {
          streamAbortRef.current = null;
        }
      }
    },
    [dispatch, reconcileInterruptedTurn]
  );

  const sendMessage = useCallback(
    async (overridePrompt, overrideConversationId = null) => {
      const targetConvId =
        overrideConversationId || activeConversationIdRef.current || stateRef.current.activeConversationId;
      if (!targetConvId) return null;
      const draftText =
        typeof overridePrompt === "string"
          ? overridePrompt
          : stateRef.current.draftsByConversation[targetConvId] || "";

      return executeSendTurn({
        conversationId: targetConvId,
        content: draftText,
        correlationId: generateCorrelationId(),
      });
    },
    [executeSendTurn]
  );

  const replayInterruptedTurn = useCallback(async () => {
    const turn = stateRef.current.activeTurn;
    if (!turn || !turn.conversationId || !turn.correlationId || !turn.originalPrompt) {
      return null;
    }
    return executeSendTurn({
      conversationId: turn.conversationId,
      content: turn.originalPrompt,
      correlationId: turn.correlationId,
    });
  }, [executeSendTurn]);

  const checkTurnStatus = useCallback(async () => {
    const turn = stateRef.current.activeTurn;
    if (!turn || !turn.conversationId || !turn.correlationId) return null;
    const gen = streamGenRef.current;
    return reconcileInterruptedTurn({
      conversationId: turn.conversationId,
      correlationId: turn.correlationId,
      originalPrompt: turn.originalPrompt,
      streamedText: turn.streamedText,
      causeError: turn.error,
      gen,
    });
  }, [reconcileInterruptedTurn]);

  const abandonInterruptedTurn = useCallback(
    ({ restoreDraftToComposer = false } = {}) => {
      const turn = stateRef.current.activeTurn;
      if (turn && restoreDraftToComposer && turn.conversationId && turn.originalPrompt) {
        dispatch({
          type: CHAT_ACTION_TYPES.SET_DRAFT,
          conversationId: turn.conversationId,
          text: turn.originalPrompt,
        });
      }
      dispatch({ type: CHAT_ACTION_TYPES.TURN_DISMISS });
    },
    [dispatch]
  );

  const stopActiveTurn = useCallback(() => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
    }
  }, []);

  const activeConversation =
    state.conversations.find((c) => c.id === state.activeConversationId) || null;
  const activeMessages = state.activeConversationId
    ? state.messagesByConversation[state.activeConversationId] || []
    : [];
  const activeHasMoreOlder = state.activeConversationId
    ? Boolean(state.hasMoreOlderByConversation[state.activeConversationId])
    : false;
  const activeDraft = state.activeConversationId
    ? state.draftsByConversation[state.activeConversationId] || ""
    : "";

  return {
    state,
    conversations: state.conversations,
    listHasMore: state.listHasMore,
    isLoadingList: state.isLoadingList,
    isLoadingMoreList: state.isLoadingMoreList,
    listError: state.listError,
    mutatingIds: state.mutatingIds,
    isCreatingConversation: state.isCreatingConversation,
    activeConversationId: state.activeConversationId,
    activeConversation,
    messages: activeMessages,
    hasMoreOlderMessages: activeHasMoreOlder,
    isLoadingMessages: state.isLoadingMessages,
    isLoadingOlderMessages: state.isLoadingOlderMessages,
    messagesError: state.messagesError,
    draft: activeDraft,
    activeTurn: state.activeTurn,
    liveAnnouncement: state.liveAnnouncement,
    loadConversations,
    loadMessages,
    selectConversation,
    createConversation: createNewConversation,
    renameConversation: renameActiveOrTargetConversation,
    deleteConversation: removeConversation,
    setDraft,
    sendMessage,
    stopActiveTurn,
    replayInterruptedTurn,
    checkTurnStatus,
    abandonInterruptedTurn,
  };
}

export default useCareerChat;
