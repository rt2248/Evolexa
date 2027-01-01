import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import KanbanColumn from "../dashboard_page/KanbanColumn";
import { STATUS_META, STATUS_ORDER, STATUS_TEXT_CLASS } from "../../constants/jobStatus";
import { cn } from "../../utils/cn";

const AUTO_SCROLL_MIN_SPEED = 4; // px per 16.67ms frame at inner edge threshold
const AUTO_SCROLL_MAX_SPEED = 22; // px per 16.67ms frame pinned at window/board edge

/**
 * Reusable keyboard hint showing Left/Right arrow navigation for the board.
 */
export function PipelineBoardKeyHint({ className }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-sans text-ink-secondary",
        className
      )}
      aria-label="Use Left and Right Arrow keys to navigate stages"
    >
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        <kbd className="inline-flex items-center justify-center w-[22px] h-[22px] rounded border border-border-subtle bg-surface-secondary text-ink">
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.1" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
        </kbd>
        <kbd className="inline-flex items-center justify-center w-[22px] h-[22px] rounded border border-border-subtle bg-surface-secondary text-ink">
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.1" d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </kbd>
      </span>
      <span>Navigate stages</span>
    </span>
  );
}

/**
 * PipelineBoard — Shared interactive 7-stage Kanban board with:
 * - Live stage runway quick-jump strip showing visible columns
 * - Clickable Left / Right scroll controls
 * - Edge auto-scrolling during drags
 * - Non-drag move menu on cards & optional quick-add per lane
 */
export default function PipelineBoard({
  jobs = [],
  onSelectJob,
  onDropCard,
  onQuickAdd,
  selectedStage = null,
  staleCount = 0,
  overdueCount = 0,
  staleOnly = false,
  overdueOnly = false,
  onToggleStale,
  onToggleOverdue,
  className,
}) {
  const boardScrollRef = useRef(null);
  const dragPointerXRef = useRef(null);
  const [draggingCardId, setDraggingCardId] = useState(null);
  const [scrollState, setScrollState] = useState({
    canLeft: false,
    canRight: false,
    visibleStages: new Set(),
  });

  const jobsByStatus = useMemo(() => {
    return STATUS_ORDER.reduce((acc, status) => {
      acc[status] = jobs.filter((job) => job.status === status);
      return acc;
    }, {});
  }, [jobs]);

  const updateScrollState = useCallback(() => {
    const container = boardScrollRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const visible = new Set();

    for (const status of STATUS_ORDER) {
      const col = document.getElementById(`kanban-col-${status}`);
      if (!col) continue;
      const r = col.getBoundingClientRect();
      // Consider a column visible if at least 45% of its width sits inside the viewport
      const overlap = Math.min(r.right, cRect.right) - Math.max(r.left, cRect.left);
      if (overlap >= r.width * 0.45) {
        visible.add(status);
      }
    }

    setScrollState({
      canLeft: container.scrollLeft > 4,
      canRight: container.scrollWidth - container.clientWidth - container.scrollLeft > 4,
      visibleStages: visible,
    });
  }, []);

  useEffect(() => {
    updateScrollState();
    const container = boardScrollRef.current;
    if (!container) return;
    const onScroll = () => updateScrollState();
    container.addEventListener("scroll", onScroll, { passive: true });
    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => updateScrollState());
      observer.observe(container);
    }
    return () => {
      container.removeEventListener("scroll", onScroll);
      observer?.disconnect();
    };
  }, [jobs.length, updateScrollState]);

  const scrollByColumn = useCallback((direction) => {
    const container = boardScrollRef.current;
    if (!container) return;
    const firstCol = container.firstElementChild;
    const step = firstCol ? firstCol.getBoundingClientRect().width + 16 : 312;
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    container.scrollBy({
      left: direction * step,
      behavior: prefersReduced ? "auto" : "smooth",
    });
  }, []);

  const jumpToStage = useCallback((status) => {
    const col = document.getElementById(`kanban-col-${status}`);
    if (!col) return;
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    col.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      inline: "start",
      block: "nearest",
    });
  }, []);

  // Smooth horizontal edge auto-scroll while dragging a card near the board/window edge
  useEffect(() => {
    if (draggingCardId === null) {
      dragPointerXRef.current = null;
      return;
    }

    let rafId = 0;
    let lastTime = 0;
    let stopped = false;

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTime = 0;
    };

    const computeScrollDelta = (container, pointerX) => {
      if (pointerX === null || container.scrollWidth <= container.clientWidth) {
        return 0;
      }

      const rect = container.getBoundingClientRect();
      const edgeThreshold = Math.min(140, Math.max(84, rect.width * 0.14));

      if (pointerX < rect.left + edgeThreshold && container.scrollLeft > 0) {
        const depth = rect.left + edgeThreshold - pointerX;
        const intensity = Math.min(1, Math.max(0, depth / edgeThreshold));
        return -(
          AUTO_SCROLL_MIN_SPEED +
          (AUTO_SCROLL_MAX_SPEED - AUTO_SCROLL_MIN_SPEED) * intensity * intensity
        );
      }

      const maxScrollLeft = container.scrollWidth - container.clientWidth;
      if (pointerX > rect.right - edgeThreshold && container.scrollLeft < maxScrollLeft) {
        const depth = pointerX - (rect.right - edgeThreshold);
        const intensity = Math.min(1, Math.max(0, depth / edgeThreshold));
        return (
          AUTO_SCROLL_MIN_SPEED +
          (AUTO_SCROLL_MAX_SPEED - AUTO_SCROLL_MIN_SPEED) * intensity * intensity
        );
      }

      return 0;
    };

    const tick = (now) => {
      if (stopped) return;
      const container = boardScrollRef.current;
      const pointerX = dragPointerXRef.current;

      if (!container || pointerX === null) {
        stopLoop();
        return;
      }

      const dtFactor = lastTime ? Math.min(now - lastTime, 50) / 16.67 : 1;
      lastTime = now;

      const delta = computeScrollDelta(container, pointerX);
      if (delta === 0) {
        stopLoop();
        return;
      }

      container.scrollLeft += delta * dtFactor;
      rafId = requestAnimationFrame(tick);
    };

    const handleGlobalDragOver = (e) => {
      if (e.clientX === 0 && e.clientY === 0) return;
      dragPointerXRef.current = e.clientX;

      const container = boardScrollRef.current;
      if (!container) return;

      if (computeScrollDelta(container, e.clientX) !== 0) {
        if (!rafId) {
          lastTime = 0;
          rafId = requestAnimationFrame(tick);
        }
      } else {
        stopLoop();
      }
    };

    const endDrag = () => {
      dragPointerXRef.current = null;
      stopLoop();
      setDraggingCardId(null);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) endDrag();
    };

    window.addEventListener("dragover", handleGlobalDragOver);
    window.addEventListener("drop", endDrag);
    window.addEventListener("dragend", endDrag);
    window.addEventListener("blur", endDrag);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopped = true;
      stopLoop();
      dragPointerXRef.current = null;
      window.removeEventListener("dragover", handleGlobalDragOver);
      window.removeEventListener("drop", endDrag);
      window.removeEventListener("dragend", endDrag);
      window.removeEventListener("blur", endDrag);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [draggingCardId]);

  const handleBoardKeyDown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;

    const target = e.target;
    if (
      target !== e.currentTarget &&
      target?.closest?.(
        "input, textarea, select, button, a, summary, [role='button'], [role='menuitem'], [role='option'], [contenteditable='true']"
      )
    ) {
      return;
    }

    const container = boardScrollRef.current;
    if (!container || container.scrollWidth <= container.clientWidth) return;

    e.preventDefault();
    scrollByColumn(e.key === "ArrowRight" ? 1 : -1);
  };

  const handleDrop = (targetStatus, jobId, jobData) => {
    dragPointerXRef.current = null;
    setDraggingCardId(null);
    onDropCard?.(targetStatus, jobId, jobData);
  };

  return (
    <div className={cn("flex-1 flex flex-col min-h-0 min-w-0", className)}>
      {/* Stage Runway Quick-Jump Bar + Real Scroll Controls */}
      <div className="flex items-center justify-between gap-3 mb-3 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-rail flex-nowrap min-w-0 py-0.5">
          {STATUS_ORDER.map((status) => {
            const count = jobsByStatus[status]?.length || 0;
            const isVisible = scrollState.visibleStages.has(status);
            const isFocused = selectedStage === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => jumpToStage(status)}
                title={`Jump to ${STATUS_META[status].label}`}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[13px] font-sans whitespace-nowrap shrink-0 cursor-pointer outline-none",
                  "transition-[background-color,color,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97]",
                  "focus-visible:ring-2 focus-visible:ring-brand/50",
                  isFocused
                    ? "bg-brand/15 font-semibold opacity-100"
                    : isVisible
                    ? "bg-surface-secondary/85 font-semibold opacity-100"
                    : count === 0
                    ? "opacity-55 hover:opacity-90 hover:bg-surface-secondary/50 font-medium"
                    : "opacity-80 hover:opacity-100 hover:bg-surface-secondary/50 font-medium"
                )}
              >
                <span className={cn("transition-colors duration-200", STATUS_TEXT_CLASS[status] || "text-ink-secondary")}>
                  {STATUS_META[status].shortLabel}
                </span>
                <span className="font-mono text-[13px] text-ink-secondary tabular-nums transition-opacity duration-200">
                  {count}
                </span>
              </button>
            );
          })}

          {(staleCount > 0 || overdueCount > 0) && (onToggleStale || onToggleOverdue) && (
            <>
              <span
                aria-hidden="true"
                className="mx-1 h-4 w-px bg-border-primary/70 shrink-0"
              />
              {staleCount > 0 && onToggleStale && (
                <button
                  type="button"
                  aria-pressed={staleOnly}
                  onClick={onToggleStale}
                  title="Filter applied & assessment roles untouched for 14+ days"
                  className={cn(
                    "group inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[13px] font-sans whitespace-nowrap shrink-0 cursor-pointer outline-none",
                    "transition-[background-color,color,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97]",
                    "focus-visible:ring-2 focus-visible:ring-brand/50",
                    staleOnly
                      ? "bg-surface-secondary/95 font-semibold opacity-100"
                      : "opacity-85 hover:opacity-100 hover:bg-surface-secondary/50 font-medium"
                  )}
                >
                  <span
                    className={cn(
                      "underline-offset-4 group-hover:underline transition-colors duration-200",
                      staleOnly ? "text-ink underline" : "text-status-oa"
                    )}
                  >
                    Follow-up
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[13px] tabular-nums transition-colors duration-200",
                      staleOnly ? "text-ink font-semibold" : "text-ink-secondary"
                    )}
                  >
                    {staleCount}
                  </span>
                </button>
              )}
              {overdueCount > 0 && onToggleOverdue && (
                <button
                  type="button"
                  aria-pressed={overdueOnly}
                  onClick={onToggleOverdue}
                  title="Filter active roles with passed deadlines"
                  className={cn(
                    "group inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[13px] font-sans whitespace-nowrap shrink-0 cursor-pointer outline-none",
                    "transition-[background-color,color,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97]",
                    "focus-visible:ring-2 focus-visible:ring-brand/50",
                    overdueOnly
                      ? "bg-surface-secondary/95 font-semibold opacity-100"
                      : "opacity-85 hover:opacity-100 hover:bg-surface-secondary/50 font-medium"
                  )}
                >
                  <span
                    className={cn(
                      "underline-offset-4 group-hover:underline transition-colors duration-200",
                      overdueOnly ? "text-ink underline" : "text-status-rejected"
                    )}
                  >
                    Overdue
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[13px] tabular-nums transition-colors duration-200",
                      overdueOnly ? "text-ink font-semibold" : "text-ink-secondary"
                    )}
                  >
                    {overdueCount}
                  </span>
                </button>
              )}
            </>
          )}
        </div>

        {(scrollState.canLeft || scrollState.canRight) && (
          <div className="hidden sm:inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!scrollState.canLeft}
              onClick={() => scrollByColumn(-1)}
              aria-label="Scroll stages left"
              title="Scroll left"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border-subtle bg-surface-secondary/70 text-ink hover:bg-surface-overlay/85 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              type="button"
              disabled={!scrollState.canRight}
              onClick={() => scrollByColumn(1)}
              aria-label="Scroll stages right"
              title="Scroll right"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border-subtle bg-surface-secondary/70 text-ink hover:bg-surface-overlay/85 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        )}
      </div>

      {/* Horizontal Runway Scroll Region (uniform full-height lanes) */}
      <div
        ref={boardScrollRef}
        tabIndex={0}
        role="region"
        aria-label="Pipeline Board stages, use Left and Right Arrow keys to navigate horizontally"
        onKeyDown={handleBoardKeyDown}
        className={cn(
          "flex items-stretch gap-3.5 sm:gap-4 overflow-x-auto flex-1 pb-3 pipeline-board-scrollbar min-w-0 min-h-[420px] rounded-xl focus:outline-none focus-visible:ring-1 focus-visible:ring-brand/60",
          // Pause scroll-snap during active drag so edge auto-scroll glides smoothly
          draggingCardId === null && "snap-x"
        )}
      >
        {STATUS_ORDER.map((status) => (
          <div key={status} className="snap-start shrink-0 flex flex-col self-stretch min-h-0">
            <KanbanColumn
              status={status}
              jobs={jobsByStatus[status] || []}
              draggingCardId={draggingCardId}
              onCardDragStart={(job) => setDraggingCardId(job.id)}
              onCardDragEnd={() => {
                dragPointerXRef.current = null;
                setDraggingCardId(null);
              }}
              onCardClick={onSelectJob}
              onDropCard={handleDrop}
              onQuickAdd={onQuickAdd}
              isHighlighted={selectedStage === status}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
