import React, { useRef } from "react";
import { formatShortDate } from "../../utils/formatDate";
import { formatCompensation } from "../../utils/formatCompensation";
import { WORK_MODE_META, getDeadlineMeta, getStaleMeta } from "../../utils/jobMeta";
import JobTypeBadge from "../shared/JobTypeBadge";
import StageQuickSelect from "../applications_page/StageQuickSelect";
import { cn } from "../../utils/cn";

const TERMINAL_STAGES = new Set(["accepted", "rejected"]);

function KanbanCard({ job, onClick, onMoveStage, onDragStart, onDragEnd, isDragging }) {
  const compensation = formatCompensation(job);
  const workModeLabel = job.workMode ? WORK_MODE_META[job.workMode]?.label : null;
  const deadlineMeta = getDeadlineMeta(job);
  const staleMeta = getStaleMeta(job);
  const isTerminal = TERMINAL_STAGES.has(job.status);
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
    // Guard against triggering onClick immediately after drop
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

  // Single concise, honest timeline line (never shows stale past Deadlines on Accepted/Rejected)
  let timelineLine = null;
  if (deadlineMeta) {
    timelineLine = {
      label: deadlineMeta.label,
      className:
        deadlineMeta.tone === "danger"
          ? "text-status-rejected font-medium"
          : deadlineMeta.tone === "warning"
          ? "text-status-oa font-medium"
          : "text-ink-secondary",
    };
  } else if (staleMeta.isStale) {
    timelineLine = {
      label: staleMeta.label,
      className: "text-status-oa font-medium",
    };
  } else if (isTerminal && job.appliedDate) {
    timelineLine = {
      label: `Applied ${formatShortDate(job.appliedDate)}`,
      className: "text-ink-secondary",
    };
  } else if (job.status === "saved") {
    timelineLine = {
      label: "Not applied",
      className: "text-ink-secondary",
    };
  } else if (job.appliedDate) {
    timelineLine = {
      label: `Applied ${formatShortDate(job.appliedDate)}`,
      className: "text-ink-secondary",
    };
  }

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
        isRejected && "opacity-75 hover:opacity-100",
        isDragging && "opacity-40 scale-95 border-dashed border-brand ring-2 ring-brand/25"
      )}
    >
      {/* Tier 1: Role Title + Non-Drag Stage Move Trigger (touch/keyboard friendly) */}
      <div className="flex items-start justify-between gap-2">
        <h4 className="font-display text-ink text-[15.5px] leading-snug font-semibold line-clamp-2 group-hover/card:text-brand transition-colors min-w-0">
          {job.role}
        </h4>

        {onMoveStage && (
          <div className="shrink-0 -mt-1 -mr-1.5 opacity-90 lg:opacity-0 lg:group-hover/card:opacity-100 lg:focus-within:opacity-100 transition-opacity">
            <StageQuickSelect
              status={job.status}
              onChange={(targetStatus) => onMoveStage(targetStatus, job.id)}
              iconOnly
              align="right"
              ariaLabel={`Move ${job.company} ${job.role}`}
            />
          </div>
        )}
      </div>

      {/* Tier 2: Company · Job Type + Quiet Metadata Cues */}
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[13.5px] font-sans">
        <p className="min-w-0 truncate flex items-center gap-1.5">
          <span className="text-ink-secondary font-medium truncate">{job.company}</span>
          <span className="text-border-primary shrink-0" aria-hidden="true">·</span>
          <JobTypeBadge jobType={job.jobType} className="text-[13px] sm:text-[13px]" />
        </p>

        {(job.resumeUsed || job.notes) && (
          <span className="inline-flex items-center gap-1.5 text-ink-secondary/80 shrink-0">
            {job.resumeUsed && (
              <span title={`Resume: ${job.resumeUsed}`} aria-label={`Resume attached: ${job.resumeUsed}`}>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </span>
            )}
            {job.notes && (
              <span title="Has notes" aria-label="Has notes">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M7 8h10M7 12h6m-8 8l3-3h9a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v13z" />
                </svg>
              </span>
            )}
          </span>
        )}
      </div>

      {/* Tier 3: Consistent Two-Row Footer (never wraps unpredictably) */}
      <div className="mt-3 pt-2.5 border-t border-border-subtle/55 space-y-1">
        <div className="flex items-center justify-between gap-2 text-[13.5px]">
          <span className="font-mono font-semibold tabular-nums truncate">
            {compensation ? (
              <span className="text-cyan">{compensation}</span>
            ) : (
              <span className="text-ink-secondary font-sans font-normal">—</span>
            )}
          </span>
          {workModeLabel && (
            <span className="font-sans text-[13px] text-ink-secondary shrink-0">
              {workModeLabel}
            </span>
          )}
        </div>

        {timelineLine && (
          <p className={cn("font-mono text-[13px] tabular-nums truncate", timelineLine.className)}>
            {timelineLine.label}
          </p>
        )}
      </div>
    </div>
  );
}

export default KanbanCard;
