import React, { useRef, useState, useEffect, useCallback, memo } from "react";
import Button from "../shared/Button";
import { ACTIVE_TURN_PHASES } from "../../hooks/useCareerChat";
import { cn } from "../../utils/cn";

function formatMessageTime(isoDate) {
  if (!isoDate) return "";
  try {
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

const PersistedMessageRow = memo(function PersistedMessageRow({ message }) {
  const isUser = message.role === "user";
  const isInterrupted = !isUser && message.status === "aborted";
  const isFailed = !isUser && message.status === "failed";
  const timeLabel = formatMessageTime(message.createdAt);

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[76%] rounded-xl rounded-tr-sm px-4 py-3 bg-surface-elevated border border-border-primary/80 text-ink space-y-1">
          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{message.content}</p>
          {timeLabel && (
            <span className="block text-[11px] font-mono text-ink-secondary text-right">
              {timeLabel}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div
        className={cn(
          "max-w-[95%] sm:max-w-[86%] space-y-2",
          (isInterrupted || isFailed) &&
            "pl-3.5 border-l-2 border-amber"
        )}
      >
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-display font-semibold text-ink tracking-tight">
            Career Strategist
          </span>
          {isInterrupted && (
            <span className="text-xs font-mono font-medium text-amber">
              Interrupted (Partial Response)
            </span>
          )}
          {isFailed && (
            <span className="text-xs font-mono font-medium text-red">
              Incomplete (Error)
            </span>
          )}
          {timeLabel && !isInterrupted && !isFailed && (
            <span className="text-[11px] font-mono text-ink-secondary">{timeLabel}</span>
          )}
        </div>

        {message.content ? (
          <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap break-words">
            {message.content}
          </div>
        ) : (
          <p className="text-sm italic text-ink-secondary">
            No response content was saved before interruption.
          </p>
        )}
      </div>
    </div>
  );
});

export default function ChatMessageThread({
  activeConversation = null,
  messages = [],
  hasMoreOlderMessages = false,
  isLoadingMessages = false,
  isLoadingOlderMessages = false,
  messagesError = null,
  activeTurn = null,
  onLoadOlderMessages,
  onRetryLoadMessages,
  onCreateConversation,
  onReplayTurn,
  onCheckStatus,
  onAbandonTurn,
  className,
}) {
  const scrollContainerRef = useRef(null);
  const isPinnedToBottomRef = useRef(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const pinned = distanceFromBottom < 48;
    isPinnedToBottomRef.current = pinned;
    setShowJumpToLatest(!pinned);
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isPinnedToBottomRef.current = true;
    setShowJumpToLatest(false);
  }, []);

  // Reset scroll pin when switching conversations
  useEffect(() => {
    isPinnedToBottomRef.current = true;
    setShowJumpToLatest(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [activeConversation?.id]);

  // Follow newly arriving tokens/messages strictly while user remains pinned near the bottom
  const lastStreamLen = activeTurn?.streamedText?.length || 0;
  useEffect(() => {
    if (isPinnedToBottomRef.current && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [messages.length, lastStreamLen, activeTurn?.phase]);

  if (!activeConversation) {
    return (
      <div className={cn("flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center", className)}>
        <div className="max-w-md space-y-4">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Career Strategist Advisor
          </h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            Ask targeted questions about interview preparation, application prioritization, or career progression.
          </p>
          <Button
            variant="primary"
            size="md"
            onClick={() => onCreateConversation?.()}
            className="mt-2"
          >
            Start Conversation
          </Button>
        </div>
      </div>
    );
  }

  const isStreamingOrSubmitting =
    activeTurn &&
    (activeTurn.phase === ACTIVE_TURN_PHASES.SUBMITTING ||
      activeTurn.phase === ACTIVE_TURN_PHASES.STREAMING ||
      activeTurn.phase === ACTIVE_TURN_PHASES.RECONCILING);

  const hasMatchingPersistedAssistant =
    activeTurn?.correlationId &&
    messages.some(
      (m) => m.correlationId === activeTurn.correlationId && m.role === "assistant"
    );

  const shouldRenderStreamingBlock =
    activeTurn &&
    activeTurn.conversationId === activeConversation.id &&
    (isStreamingOrSubmitting ||
      (!hasMatchingPersistedAssistant &&
        (activeTurn.phase === ACTIVE_TURN_PHASES.INTERRUPTED ||
          activeTurn.phase === ACTIVE_TURN_PHASES.FAILED)));

  return (
    <div className={cn("relative flex-1 min-h-0 flex flex-col", className)}>
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        tabIndex={0}
        role="log"
        aria-label="Conversation messages"
        className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-6 lg:px-8 py-6 space-y-6 focus-visible:outline-none"
      >
        {hasMoreOlderMessages && (
          <div className="flex justify-center pb-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onLoadOlderMessages?.()}
              isLoading={isLoadingOlderMessages}
              disabled={isLoadingOlderMessages}
              className="text-xs"
            >
              Load earlier messages
            </Button>
          </div>
        )}

        {messagesError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-red/10 border border-red/35 text-xs sm:text-sm text-red flex items-center justify-between gap-3"
          >
            <span>{messagesError.message || "Unable to load conversation messages."}</span>
            {onRetryLoadMessages && (
              <Button variant="outline" size="sm" onClick={onRetryLoadMessages}>
                Retry
              </Button>
            )}
          </div>
        )}

        {isLoadingMessages && messages.length === 0 ? (
          <div className="space-y-4 py-4" aria-busy="true" aria-label="Loading messages">
            <div className="h-14 w-2/3 ml-auto rounded-lg bg-surface-secondary/65 animate-pulse" />
            <div className="h-24 w-3/4 rounded-lg bg-surface-secondary/50 animate-pulse" />
          </div>
        ) : messages.length === 0 && !activeTurn ? (
          <div className="py-12 max-w-xl mx-auto text-center space-y-2">
            <h3 className="font-display text-lg font-semibold text-ink">
              {activeConversation.title}
            </h3>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Submit a question below to begin your session.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <PersistedMessageRow
              key={msg.id || `${msg.correlationId}-${msg.role}`}
              message={msg}
            />
          ))
        )}

        {/* Active Streaming / Reconciling / Interrupted Assistant Row */}
        {shouldRenderStreamingBlock && (
          <div className="flex justify-start">
            <div
              className={cn(
                "max-w-[95%] sm:max-w-[86%] space-y-2.5",
                (activeTurn.phase === ACTIVE_TURN_PHASES.INTERRUPTED ||
                  activeTurn.phase === ACTIVE_TURN_PHASES.FAILED) &&
                  "pl-3.5 border-l-2 border-amber"
              )}
            >
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-display font-semibold text-ink tracking-tight">
                  Career Strategist
                </span>
                {activeTurn.phase === ACTIVE_TURN_PHASES.SUBMITTING && (
                  <span className="text-xs font-mono text-ink-secondary">Connecting...</span>
                )}
                {activeTurn.phase === ACTIVE_TURN_PHASES.STREAMING && (
                  <span className="text-xs font-mono text-cyan">Responding...</span>
                )}
                {activeTurn.phase === ACTIVE_TURN_PHASES.RECONCILING && (
                  <span className="text-xs font-mono text-brand">Checking saved state...</span>
                )}
                {activeTurn.phase === ACTIVE_TURN_PHASES.INTERRUPTED && (
                  <span className="text-xs font-mono font-medium text-amber">
                    Response Interrupted
                  </span>
                )}
                {activeTurn.phase === ACTIVE_TURN_PHASES.FAILED && (
                  <span className="text-xs font-mono font-medium text-red">
                    Request Failed
                  </span>
                )}
              </div>

              {activeTurn.streamedText ? (
                <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap break-words">
                  {activeTurn.streamedText}
                </div>
              ) : activeTurn.phase === ACTIVE_TURN_PHASES.SUBMITTING ? (
                <p className="text-sm text-ink-secondary">Preparing response...</p>
              ) : null}
            </div>
          </div>
        )}

        {/* Reconciliation & Recovery Action Strip (Shown on Interrupted / Failed activeTurn) */}
        {activeTurn &&
          activeTurn.conversationId === activeConversation.id &&
          (activeTurn.phase === ACTIVE_TURN_PHASES.INTERRUPTED ||
            activeTurn.phase === ACTIVE_TURN_PHASES.FAILED) && (
            <div
              role="alert"
              className="max-w-2xl p-3.5 rounded-lg bg-surface-secondary/75 border border-border-primary flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs sm:text-sm font-medium text-ink">
                  {activeTurn.error?.message || "This turn did not complete cleanly."}
                </p>
                {activeTurn.error?.retryAfterSeconds ? (
                  <p className="text-xs font-mono text-ink-secondary">
                    Retry window: wait ~{activeTurn.error.retryAfterSeconds}s before retrying.
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeTurn.canReplaySameCorrelation && onReplayTurn && (
                  <Button variant="primary" size="sm" onClick={onReplayTurn}>
                    Retry Request
                  </Button>
                )}
                {onCheckStatus && (
                  <Button variant="outline" size="sm" onClick={onCheckStatus}>
                    Check Status
                  </Button>
                )}
                {onAbandonTurn && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onAbandonTurn({ restoreDraftToComposer: true })}
                  >
                    Edit &amp; Resend
                  </Button>
                )}
              </div>
            </div>
          )}
      </div>

      {/* Jump to Latest Floating Button when scrolled manually above bottom */}
      {showJumpToLatest && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10">
          <Button
            variant="secondary"
            size="sm"
            onClick={scrollToBottom}
            aria-label="Jump to latest messages"
            className="shadow-elevated text-xs rounded-full px-3.5"
          >
            Jump to latest
          </Button>
        </div>
      )}
    </div>
  );
}
