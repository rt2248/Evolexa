import React from "react";
import StageQuickSelect from "./StageQuickSelect";
import StatusBadge from "./StatusBadge";
import JobTypeBadge from "../shared/JobTypeBadge";
import { formatDate } from "../../utils/formatDate";
import { formatCompensation } from "../../utils/formatCompensation";
import { WORK_MODE_META, getDeadlineMeta, getStaleMeta, isSafeHttpUrl } from "../../utils/jobMeta";
import { cn } from "../../utils/cn";

// Shared grid track template so the ledger header and every row align pixel-for-pixel.
export const LEDGER_GRID_CLASS =
  "lg:grid lg:grid-cols-[minmax(0,2fr)_84px_150px_172px_186px_40px] xl:grid-cols-[minmax(0,2.3fr)_96px_176px_196px_192px_44px] lg:items-center lg:gap-5 xl:gap-6";

const ACCENT_STRIPE_CLASS = {
  saved: "border-l-transparent group-hover/row:border-l-status-wishlist/60",
  applied: "border-l-transparent group-hover/row:border-l-status-applied/70",
  oa: "border-l-status-oa/45 group-hover/row:border-l-status-oa",
  interview: "border-l-status-interview/65 group-hover/row:border-l-status-interview",
  offer: "border-l-status-offer/80 group-hover/row:border-l-status-offer",
  accepted: "border-l-status-accepted/75 group-hover/row:border-l-status-accepted",
  rejected: "border-l-transparent group-hover/row:border-l-status-rejected/60",
};

function JobCard({ job, onClick, onStatusChange }) {
  const compensation = formatCompensation(job);
  const workModeLabel = job.workMode ? WORK_MODE_META[job.workMode]?.label : null;
  const deadlineMeta = getDeadlineMeta(job);
  const staleMeta = getStaleMeta(job);
  const safeUrl = isSafeHttpUrl(job.link) ? job.link.trim() : null;
  const isRejected = job.status === "rejected";

  const secondarySignal = deadlineMeta
    ? {
        label: deadlineMeta.label,
        className:
          deadlineMeta.tone === "danger"
            ? "text-status-rejected font-medium"
            : deadlineMeta.tone === "warning"
            ? "text-status-oa font-medium"
            : "text-ink-secondary",
      }
    : staleMeta.isStale
    ? {
        label: staleMeta.label,
        className: "text-status-oa/95 font-medium",
      }
    : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
      className={cn(
        "group/row relative border-l-[3px] px-4 sm:px-5 lg:px-6 py-4 lg:py-3.5 cursor-pointer transition-colors outline-none",
        "hover:bg-surface-overlay/45 focus-visible:bg-surface-overlay/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55",
        ACCENT_STRIPE_CLASS[job.status] || "border-l-transparent",
        isRejected && "opacity-75 hover:opacity-100",
        LEDGER_GRID_CLASS
      )}
    >
      {/* Mobile / Tablet Top Row + Desktop Col 1: Role & Company */}
      <div className="min-w-0 flex items-start justify-between gap-3 lg:block">
        <div className="min-w-0">
          <h3 className="font-display text-ink font-semibold text-[16px] sm:text-[17px] leading-snug truncate group-hover/row:text-brand transition-colors">
            {job.role}
          </h3>
          <div className="mt-1 flex items-center gap-x-2 gap-y-0.5 flex-wrap text-[14px] font-sans">
            <span className="text-ink-secondary font-medium truncate max-w-[240px]">
              {job.company}
            </span>
            <span className="text-border-primary" aria-hidden="true">·</span>
            <JobTypeBadge jobType={job.jobType} className="text-[13.5px] sm:text-[13.5px]" />
            {workModeLabel && (
              <span className="lg:hidden inline-flex items-center gap-2 text-ink-secondary text-[13.5px]">
                <span className="text-border-primary" aria-hidden="true">·</span>
                <span>{workModeLabel}</span>
              </span>
            )}
            {(job.resumeUsed || job.notes) && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-ink-secondary/75 ml-0.5 shrink-0">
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
        </div>

        {/* Mobile/Tablet inline Stage switcher (right-aligned next to role) */}
        <div className="lg:hidden shrink-0 -mr-1.5">
          {onStatusChange ? (
            <StageQuickSelect
              status={job.status}
              onChange={(nextStatus) => onStatusChange(nextStatus, job.id)}
              compact={job.status === "oa"}
              size="sm"
              align="right"
            />
          ) : (
            <StatusBadge status={job.status} className="text-[13.5px]" />
          )}
        </div>
      </div>

      {/* Desktop Col 2: Work Mode */}
      <div className="hidden lg:block text-[14px] font-sans text-ink-secondary truncate">
        {workModeLabel || <span className="text-muted/70">—</span>}
      </div>

      {/* Desktop Col 3: Compensation (tabular, left-aligned with sibling columns) */}
      <div className="hidden lg:block text-left font-mono text-[14px] font-semibold tabular-nums truncate">
        {compensation ? (
          <span className="text-cyan">{compensation}</span>
        ) : (
          <span className="text-muted/70 font-normal">—</span>
        )}
      </div>

      {/* Desktop Col 4: Timeline (Applied date + single actionable cue) */}
      <div className="hidden lg:flex lg:flex-col min-w-0">
        <span className="font-mono text-[13.5px] text-ink tabular-nums truncate">
          {job.status === "saved" || !job.appliedDate
            ? "Not applied"
            : formatDate(job.appliedDate)}
        </span>
        {secondarySignal && (
          <span className={cn("font-mono text-[13px] tabular-nums truncate mt-0.5", secondarySignal.className)}>
            {secondarySignal.label}
          </span>
        )}
      </div>

      {/* Desktop Col 5: Inline Stage Switcher */}
      <div className="hidden lg:flex lg:justify-start">
        {onStatusChange ? (
          <StageQuickSelect
            status={job.status}
            onChange={(nextStatus) => onStatusChange(nextStatus, job.id)}
            align="right"
          />
        ) : (
          <StatusBadge status={job.status} />
        )}
      </div>

      {/* Desktop Col 6: Quick Action (External link if present, else subtle chevron) */}
      <div className="hidden lg:flex lg:justify-end">
        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Open ${job.company} job posting`}
            title="Open job posting"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-ink-secondary/75 hover:text-brand hover:bg-surface-overlay/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        ) : (
          <span className="inline-flex items-center justify-center w-8 h-8 text-ink-secondary/45 group-hover/row:text-ink transition-colors" aria-hidden="true">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </span>
        )}
      </div>

      {/* Mobile / Tablet Bottom Meta Line */}
      <div className="lg:hidden mt-3 pt-2.5 border-t border-border-subtle/50 flex items-center justify-between gap-3 text-[13.5px]">
        <div className="font-mono font-semibold tabular-nums truncate">
          {compensation ? (
            <span className="text-cyan">{compensation}</span>
          ) : (
            <span className="text-muted/80 font-sans font-normal">No salary listed</span>
          )}
        </div>
        <div className="text-right font-mono text-[13px] tabular-nums shrink-0">
          {secondarySignal ? (
            <span className={secondarySignal.className}>{secondarySignal.label}</span>
          ) : (
            <span className="text-ink-secondary">
              {job.status === "saved" || !job.appliedDate
                ? "Not applied"
                : formatDate(job.appliedDate)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default JobCard;
