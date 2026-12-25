import React, { useRef, useEffect, useId } from "react";
import Button from "../shared/Button";
import { MAX_CHAT_PROMPT_LENGTH } from "../../services/careerChatService";
import { ACTIVE_TURN_PHASES } from "../../hooks/useCareerChat";
import { cn } from "../../utils/cn";

const COUNTER_VISIBILITY_THRESHOLD = 3200;

export default function ChatComposer({
  value = "",
  disabled = false,
  activeTurn = null,
  liveAnnouncement = "",
  onChange,
  onSubmit,
  onStop,
  className,
}) {
  const textareaId = useId();
  const textareaRef = useRef(null);
  const isComposingRef = useRef(false);

  const isBusy =
    activeTurn &&
    (activeTurn.phase === ACTIVE_TURN_PHASES.SUBMITTING ||
      activeTurn.phase === ACTIVE_TURN_PHASES.STREAMING ||
      activeTurn.phase === ACTIVE_TURN_PHASES.RECONCILING);

  const trimmedLength = value.trim().length;
  const rawLength = value.length;
  const isOverLimit = rawLength > MAX_CHAT_PROMPT_LENGTH;
  const canSend = !disabled && !isBusy && trimmedLength > 0 && !isOverLimit;

  // Auto-resize textarea height cleanly without exceeding 160px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!canSend) return;
    onSubmit?.();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      if (isComposingRef.current || e.nativeEvent?.isComposing) {
        return;
      }
      e.preventDefault();
      if (canSend) {
        onSubmit?.();
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        "shrink-0 border-t border-border-subtle/70 bg-surface-primary/55 px-4 sm:px-6 lg:px-8 py-3.5",
        className
      )}
    >
      {/* Screen-reader lifecycle announcements (coarse turn milestones only; never per-token) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <label htmlFor={textareaId} className="sr-only">
        Message Career Strategist
      </label>

      <div className="flex items-end gap-2.5 max-w-4xl mx-auto">
        <div className="flex-1 min-w-0">
          <textarea
            id={textareaId}
            ref={textareaRef}
            rows={1}
            value={value}
            maxLength={MAX_CHAT_PROMPT_LENGTH}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.value)}
            onKeyDown={handleKeyDown}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={() => {
              isComposingRef.current = false;
            }}
            placeholder={
              disabled
                ? "Select or start a conversation to ask a question..."
                : "Ask about your job search, interviews, or resume strategy..."
            }
            aria-describedby={`${textareaId}-hint`}
            className={cn(
              "w-full min-h-[44px] max-h-[160px] resize-none rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
              "bg-surface-secondary/75 text-ink placeholder:text-ink-secondary/75 border border-border-primary",
              "focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25",
              "disabled:opacity-50 disabled:cursor-not-allowed transition-colors scrollbar-subtle",
              isOverLimit && "border-red focus:border-red focus:ring-red/30"
            )}
          />
        </div>

        {isBusy ? (
          <Button
            type="button"
            variant="destructive"
            size="md"
            onClick={onStop}
            disabled={activeTurn?.phase === ACTIVE_TURN_PHASES.RECONCILING}
            aria-label="Stop response generation"
            className="min-h-[44px] px-4 shrink-0"
          >
            Stop
          </Button>
        ) : (
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={!canSend}
            aria-label="Send message"
            className="min-h-[44px] px-4 shrink-0"
          >
            Send
          </Button>
        )}
      </div>

      <div
        id={`${textareaId}-hint`}
        className="max-w-4xl mx-auto mt-1.5 flex items-center justify-between text-xs text-ink-secondary"
      >
        <span>Enter to send, Shift+Enter for new line</span>
        {rawLength >= COUNTER_VISIBILITY_THRESHOLD && (
          <span
            className={cn(
              "font-mono",
              isOverLimit ? "text-red font-semibold" : "text-ink-secondary"
            )}
          >
            {rawLength} / {MAX_CHAT_PROMPT_LENGTH}
          </span>
        )}
      </div>
    </form>
  );
}
