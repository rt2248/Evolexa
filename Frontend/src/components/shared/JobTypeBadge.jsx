import React from "react";
import { JOB_TYPE_META } from "../../constants/jobType";
import { cn } from "../../utils/cn";

const TEXT_COLORS = {
    cyan: "text-status-applied",
    indigo: "text-ink-secondary",
    violet: "text-status-interview",
    amber: "text-status-oa",
    pink: "text-status-accepted",
};

function JobTypeBadge({ jobType, className }) {
    const meta = JOB_TYPE_META[jobType] || { label: jobType, color: "indigo" };
    const colorClass = TEXT_COLORS[meta.color] || "text-ink-secondary";

    return (
        <span className={cn("text-[13px] sm:text-sm font-medium font-sans shrink-0 whitespace-nowrap", colorClass, className)}>
            {meta.label}
        </span>
    );
}

export default JobTypeBadge;
