import React from "react";
import StatusBadge from "./StatusBadge";
import JobTypeBadge from "../shared/JobTypeBadge";
import { formatDate } from "../../utils/formatDate";
import { formatCompensation } from "../../utils/formatCompensation";

function JobCard({ job, onClick }) {
    const compensation = formatCompensation(job);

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
            className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-5 cursor-pointer group hover:bg-surface-overlay/35 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
            <div className="min-w-0 w-full sm:w-auto flex-1">
                <h3 className="font-display text-ink font-semibold truncate text-lg sm:text-xl group-hover:text-brand transition-colors">
                    {job.role}
                </h3>
                <p className="text-ink-secondary text-sm sm:text-base font-sans mt-1 flex items-center gap-2 flex-wrap">
                    <span className="text-ink-secondary font-medium">{job.company}</span>
                    <span className="text-border-primary/80">·</span>
                    <JobTypeBadge jobType={job.jobType} />
                </p>
            </div>

            <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-5 shrink-0 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-border-subtle/50">
                <div className="text-xs sm:text-sm font-sans text-left sm:text-right">
                    {compensation && (
                        <div className="text-cyan font-mono font-medium text-sm sm:text-base tabular-nums">{compensation}</div>
                    )}
                    <div className="text-ink-secondary font-mono text-xs sm:text-sm mt-0.5">
                        {job.status === "saved" ? "Not applied yet" : `Applied: ${formatDate(job.appliedDate)}`}
                    </div>
                </div>
                <StatusBadge status={job.status} className="text-xs sm:text-sm shrink-0" />
            </div>
        </div>
    );
}

export default JobCard;