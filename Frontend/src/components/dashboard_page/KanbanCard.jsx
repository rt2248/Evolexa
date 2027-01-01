import React, { useRef } from "react";
import { formatDate } from "../../utils/formatDate";
import { formatCompensation } from "../../utils/formatCompensation";
import { getDeadlineMeta, getStaleMeta } from "../../utils/jobMeta";
import StageQuickSelect from "../applications_page/StageQuickSelect";
import { cn } from "../../utils/cn";

function KanbanCard({ job, onClick, onMoveStage, onDragStart, onDragEnd, isDragging }) {
  const compensation = formatCompensation(job);
  const deadlineMeta = getDeadlineMeta(job);
  const staleMeta = getStaleMeta(job);
  const isRejected = job.status === "rejected";
  const isDraggingRef = useRef(false);

  const handleDragStart = (e) => {
    isDraggingRef.current = true;
    e.dataTransfer.setData("application/json", JSON.stringify(job));
    e.dataTransfer.setData("text/plain", String(job.id));
    e.dataTransfer.effectAllowed = "move";
    if (onDragStart) onDragStart(job);
  };

  const handleDragEnd = () => {
    if (onDragEnd) onDragEnd(job);
    setTimeout(() => {
      isDraggingRef.current = false;
    }, 100);
  };

  const handleClick = (e) => {
    if (isDraggingRef.current) return;
    if (onClick) onClick(e);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick?.(e);
    }
  };

  // Show one short, actionable timing cue only when attention is genuinely needed
  let signal = null;
  if (deadlineMeta?.tone === "danger") {
    signal = {
      label: "Overdue",
      title: `Deadline passed: ${formatDate(job.deadline)}`,
      className: "text-status-rejected/90 font-medium",
    };
  } else if (deadlineMeta?.tone === "warning") {
    signal = {
      label: deadlineMeta.daysLeft === 0 ? "Today" : `Due ${deadlineMeta.daysLeft}d`,
      title: `Deadline: ${formatDate(job.deadline)}`,
      className: "text-status-oa font-medium",
    };
  } else if (staleMeta.isStale) {
    signal = {
      label: `${staleMeta.days}d stale`,
      title: `No stage update in ${staleMeta.days} days`,
      className: "text-status-oa font-medium",
    };
  }

  const hasFooter = Boolean(compensation || signal);

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={cn(
        "group/card relative glass-card glass-interactive rounded-2xl px-4 py-3.5 outline-none",
        "hover:-translate-y-0.5 cursor-grab active:cursor-grabbing select-none",
        "focus-visible:ring-2 focus-visible:ring-brand/60",
        isRejected && "opacity-70 hover:opacity-100",
        isDragging && "opacity-40 scale-95 border-dashed border-brand ring-2 ring-brand/25"
      )}
    >
      {/* Row 1: Role title + hover-only move trigger (overlay on desktop so titles never truncate prematurely) */}
      <div className="flex items-start justify-between gap-2 lg:block">
        <h4 className="font-display text-ink text-[15.5px] leading-snug font-semibold truncate group-hover/card:text-brand transition-colors min-w-0 lg:group-hover/card:pr-9 lg:group-focus-within/card:pr-9">
          {job.role}
        </h4>

        {onMoveStage && (
          <div className="shrink-0 -mt-1 -mr-1.5 lg:m-0 lg:absolute lg:top-2.5 lg:right-2.5 lg:z-10 max-lg:opacity-80 lg:opacity-0 lg:pointer-events-none lg:group-hover/card:opacity-100 lg:group-hover/card:pointer-events-auto lg:focus-within:opacity-100 lg:focus-within:pointer-events-auto transition-opacity">
            <StageQuickSelect
              status={job.status}
              onChange={(targetStatus) => onMoveStage(targetStatus, job.id)}
              iconOnly
              align="right"
              ariaLabel={`Move ${job.company} ${job.role}`}
              className="lg:bg-surface-elevated/95 lg:backdrop-blur-md lg:border lg:border-border-subtle"
            />
          </div>
        )}
      </div>

      {/* Row 2: Company name */}
      <p className="mt-1 text-[14px] font-sans text-ink-secondary truncate">
        {job.company}
      </p>

      {/* Row 3 (optional): Compensation + single short actionable cue, separated by whitespace */}
      {hasFooter && (
        <div className="mt-3.5 flex items-center justify-between gap-2 text-[13.5px] font-mono tabular-nums">
          <span className="truncate">
            {compensation ? (
              <span className="text-cyan font-semibold">{compensation}</span>
            ) : null}
          </span>
          {signal && (
            <span
              title={signal.title}
              className={cn("text-[13px] font-sans shrink-0", signal.className)}
            >
              {signal.label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default KanbanCard;
