import React from "react";
import { STATUS_META } from "../../constants/jobStatus";
import { cn } from "../../utils/cn";

const STATUS_TEXT_COLORS = {
    saved: "text-ink-secondary",
    applied: "text-cyan",
    oa: "text-brand",
    interview: "text-red",
    offer: "text-brand",
    accepted: "text-green",
    rejected: "text-red",
    muted: "text-ink-secondary",
};

const STATUS_DOT_COLORS = {
    saved: "bg-ink-secondary",
    applied: "bg-cyan",
    oa: "bg-brand",
    interview: "bg-red",
    offer: "bg-brand",
    accepted: "bg-green",
    rejected: "bg-red",
    muted: "bg-ink-secondary",
};

function StatusBadge({ status, className }) {
    const meta = STATUS_META[status] || { label: status, color: "muted" };
    const textColor = STATUS_TEXT_COLORS[status] || STATUS_TEXT_COLORS[meta.color] || "text-muted";
    const dotColor = STATUS_DOT_COLORS[status] || STATUS_DOT_COLORS[meta.color] || "bg-current";

    return (
        <span className={cn("inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium font-sans shrink-0", textColor, className)}>
            <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotColor)} aria-hidden="true" />
            {meta.label}
        </span>
    );
}

export default StatusBadge;
