import React, { useMemo, useRef, useState } from "react";
import KanbanColumn from "../dashboard_page/KanbanColumn";
import { STATUS_ORDER } from "../../constants/jobStatus";
import { cn } from "../../utils/cn";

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
 * PipelineBoard — Shared interactive 7-stage Kanban board with drag-and-drop,
 * active-drag dimming, stage highlighting, and keyboard arrow scrolling.
 */
export default function PipelineBoard({
  jobs = [],
  onSelectJob,
  onDropCard,
  selectedStage = null,
  className,
}) {
  const boardScrollRef = useRef(null);
  const [draggingCardId, setDraggingCardId] = useState(null);

  const jobsByStatus = useMemo(() => {
    return STATUS_ORDER.reduce((acc, status) => {
      acc[status] = jobs.filter((job) => job.status === status);
      return acc;
    }, {});
  }, [jobs]);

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
    const firstCol = container.firstElementChild;
    const step = firstCol ? firstCol.getBoundingClientRect().width + 20 : 340;
    const direction = e.key === "ArrowRight" ? 1 : -1;

    container.scrollBy({
      left: direction * step,
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
        ? "auto"
        : "smooth",
    });
  };

  const handleDrop = (targetStatus, jobId, jobData) => {
    setDraggingCardId(null);
    onDropCard?.(targetStatus, jobId, jobData);
  };

  return (
    <div
      ref={boardScrollRef}
      tabIndex={0}
      role="region"
      aria-label="Pipeline Board stages, use Left and Right Arrow keys to navigate horizontally"
      onKeyDown={handleBoardKeyDown}
      className={cn(
        "flex gap-4 sm:gap-5 overflow-x-auto flex-1 pb-4 pipeline-board-scrollbar snap-x min-w-0 min-h-[460px] rounded-xl focus:outline-none focus-visible:ring-1 focus-visible:ring-brand/60",
        className
      )}
    >
      {STATUS_ORDER.map((status) => (
        <div key={status} className="snap-start shrink-0 flex flex-col max-h-full">
          <KanbanColumn
            status={status}
            jobs={jobsByStatus[status] || []}
            draggingCardId={draggingCardId}
            onCardDragStart={(job) => setDraggingCardId(job.id)}
            onCardDragEnd={() => setDraggingCardId(null)}
            onCardClick={onSelectJob}
            onDropCard={handleDrop}
            isHighlighted={selectedStage === status}
          />
        </div>
      ))}
    </div>
  );
}
