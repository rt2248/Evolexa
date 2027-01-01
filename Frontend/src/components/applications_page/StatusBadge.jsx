import React from "react";
import { STATUS_META, STATUS_TEXT_CLASS, STATUS_DOT_CLASS } from "../../constants/jobStatus";
import { cn } from "../../utils/cn";

function StatusBadge({ status, className }) {
    const meta = STATUS_META[status] || { label: status };
    const textColor = STATUS_TEXT_CLASS[status] || "text-ink-secondary";
    const dotColor = STATUS_DOT_CLASS[status] || "bg-ink-secondary";

    return (
        <span className={cn("inline-flex items-center gap-2 text-[13px] sm:text-sm font-medium font-sans shrink-0 whitespace-nowrap", textColor, className)}>
            <span className={cn("w-2 h-2 rounded-full shrink-0", dotColor)} aria-hidden="true" />
            {meta.label}
        </span>
    );
}

export default StatusBadge;
