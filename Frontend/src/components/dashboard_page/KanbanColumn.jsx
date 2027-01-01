import React, { useCallback, useEffect, useRef, useState } from "react";
import { STATUS_META, STATUS_DOT_CLASS } from "../../constants/jobStatus";
import KanbanCard from "./KanbanCard";
import { cn } from "../../utils/cn";

function KanbanColumn({
  status,
  jobs = [],
  onCardClick,
  onDropCard,
  onQuickAdd,
  onCardDragStart,
  onCardDragEnd,
  draggingCardId,
  isHighlighted = false,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [hasBottomOverflow, setHasBottomOverflow] = useState(false);
  const scrollRef = useRef(null);
  const meta = STATUS_META[status] || { label: status, color: "slate" };
  const dotClass = STATUS_DOT_CLASS[status] || "bg-ink-secondary";

  const checkOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setHasBottomOverflow(el.scrollHeight - el.clientHeight - el.scrollTop > 4);
  }, []);

  useEffect(() => {
    checkOverflow();
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => checkOverflow();
    el.addEventListener("scroll", onScroll, { passive: true });
    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => checkOverflow());
      observer.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", onScroll);
      observer?.disconnect();
    };
  }, [jobs.length, checkOverflow]);

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (onDropCard) {
      let jobData = null;
      try {
        const raw = e.dataTransfer.getData("application/json");
        if (raw) jobData = JSON.parse(raw);
      } catch (err) {
        console.error("Failed to parse drag payload: ", err);
      }
      const jobId = e.dataTransfer.getData("text/plain");
      onDropCard(status, jobId, jobData);
    }
  };

  const cardListKey = jobs.map((j) => j.id).join(",");

  return (
    <div
      id={`kanban-col-${status}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "group/col relative glass-primary rounded-3xl w-[276px] sm:w-[296px] shrink-0 flex flex-col h-full min-h-[260px] max-h-full overflow-hidden transition-all duration-200",
        isDragOver && "glass-elevated border-brand/70 ring-2 ring-brand/30 scale-[1.01]",
        isHighlighted && "ring-2 ring-brand/75 border-brand/75 shadow-md"
      )}
    >
      {/* Glass Column Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-border-subtle/60 rounded-t-3xl shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span aria-hidden="true" className={cn("w-2 h-2 rounded-full shrink-0", dotClass)} />
          <h3 className="font-display text-ink text-[15px] font-bold tracking-tight truncate">
            {meta.label}
          </h3>
          <span className="font-mono text-[13px] font-semibold text-ink-secondary tabular-nums ml-0.5">
            {jobs.length}
          </span>
        </div>

        {onQuickAdd && (
          <button
            type="button"
            onClick={() => onQuickAdd(status)}
            aria-label={`Add application to ${meta.label}`}
            title={`Add to ${meta.label}`}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-ink-secondary hover:text-ink hover:bg-surface-overlay/85 opacity-85 lg:opacity-40 lg:group-hover/col:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 5v14M5 12h14" />
            </svg>
          </button>
        )}
      </div>

      {/* Uniform-Height Cards Lane (with subtle scroll fade cue when overflowing) */}
      <div
        ref={scrollRef}
        className={cn(
          "flex flex-col gap-3 px-3 py-3 pb-4 overflow-y-auto scrollbar-subtle flex-1 min-h-0",
          hasBottomOverflow && "column-scroll-fade-bottom"
        )}
      >
        {jobs.length === 0 ? (
          <div
            key={`empty-${status}`}
            className={cn(
              "flex flex-col items-center justify-center flex-1 py-10 px-4 text-center rounded-lg transition-colors animate-state-settle",
              isDragOver ? "bg-brand/10 text-brand" : "text-ink-secondary"
            )}
          >
            <p className="text-[14px] font-sans font-medium">
              {isDragOver ? "Release to move here" : "No roles"}
            </p>
          </div>
        ) : (
          <div key={cardListKey} className="flex flex-col gap-3 animate-state-settle">
            {jobs.map((job) => (
              <KanbanCard
                key={job.id}
                job={job}
                isDragging={String(draggingCardId) === String(job.id)}
                onDragStart={onCardDragStart}
                onDragEnd={onCardDragEnd}
                onClick={() => onCardClick(job)}
                onMoveStage={onDropCard}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default KanbanColumn;
