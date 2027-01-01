import { parseDateValue, formatShortDate } from "./formatDate";

export const WORK_MODE_META = {
    remote: { label: "Remote" },
    hybrid: { label: "Hybrid" },
    onsite: { label: "Onsite" },
};

export const WORK_MODE_OPTIONS = [
    { value: "remote", label: "Remote" },
    { value: "hybrid", label: "Hybrid" },
    { value: "onsite", label: "Onsite" },
];

export const JOB_TYPE_OPTIONS = [
    { value: "fulltime", label: "Full-time" },
    { value: "internship", label: "Internship" },
    { value: "parttime", label: "Part-time" },
    { value: "contract", label: "Contract" },
];

export const COMP_PERIOD_OPTIONS = [
    { value: "yearly", label: "Per year" },
    { value: "monthly", label: "Per month" },
];

export const COMP_CURRENCY_OPTIONS = [
    { value: "INR", label: "INR (₹)" },
    { value: "USD", label: "USD ($)" },
    { value: "EUR", label: "EUR (€)" },
    { value: "GBP", label: "GBP (£)" },
];

export const STALE_THRESHOLD_DAYS = 14;
const ACTIVE_FOLLOW_UP_STAGES = new Set(["applied", "oa"]);
const TERMINAL_STAGES = new Set(["accepted", "rejected"]);

export function isSafeHttpUrl(url) {
    if (typeof url !== "string" || !url.trim()) return false;
    try {
        const parsed = new URL(url.trim());
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

export function getCalendarDayDiff(targetDateValue, baseDate = new Date()) {
    const target = parseDateValue(targetDateValue);
    if (!target) return null;
    const baseMid = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    const targetMid = new Date(target.getFullYear(), target.getMonth(), target.getDate());
    return Math.round((targetMid.getTime() - baseMid.getTime()) / 86400000);
}

export function getDeadlineMeta(job) {
    if (!job?.deadline || TERMINAL_STAGES.has(job.status)) return null;
    const daysLeft = getCalendarDayDiff(job.deadline);
    if (daysLeft === null) return null;

    if (daysLeft < 0) {
        return {
            daysLeft,
            tone: "danger",
            label: `Overdue · ${formatShortDate(job.deadline)}`,
            shortLabel: `Overdue ${Math.abs(daysLeft)}d`,
        };
    }
    if (daysLeft === 0) {
        return {
            daysLeft,
            tone: "warning",
            label: "Due today",
            shortLabel: "Due today",
        };
    }
    if (daysLeft <= 14) {
        return {
            daysLeft,
            tone: "warning",
            label: `Due in ${daysLeft}d · ${formatShortDate(job.deadline)}`,
            shortLabel: `Due in ${daysLeft}d`,
        };
    }
    return {
        daysLeft,
        tone: "muted",
        label: `Due ${formatShortDate(job.deadline)}`,
        shortLabel: `Due ${formatShortDate(job.deadline)}`,
    };
}

export function getStaleMeta(job) {
    if (!job || !ACTIVE_FOLLOW_UP_STAGES.has(job.status)) {
        return { isStale: false, days: 0, label: null };
    }
    const anchor = job.appliedDate || job.updatedAt || job.createdAt;
    const diff = getCalendarDayDiff(anchor);
    if (diff === null) return { isStale: false, days: 0, label: null };
    const daysAgo = -diff;
    if (daysAgo >= STALE_THRESHOLD_DAYS) {
        return {
            isStale: true,
            days: daysAgo,
            label: `Follow up · ${daysAgo}d`,
        };
    }
    return { isStale: false, days: Math.max(0, daysAgo), label: null };
}

export function getComparableCompensation(job) {
    if (!job) return 0;
    const min = Number(job.compensationMin) || 0;
    const max = Number(job.compensationMax) || 0;
    const raw = max > 0 ? max : min;
    if (!raw || !Number.isFinite(raw)) return 0;
    // Normalize monthly amounts to yearly equivalents for sorting within the same currency scale
    const annualized = job.compensationPeriod === "monthly" ? raw * 12 : raw;
    return annualized;
}

export function formatHistoryTimestamp(isoString) {
    const date = parseDateValue(isoString);
    if (!date) return "—";
    const datePart = date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
    const timePart = date.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    });
    return `${datePart} · ${timePart}`;
}

export function formatStageDuration(prevIso, nextIso) {
    const start = parseDateValue(prevIso);
    const end = parseDateValue(nextIso);
    if (!start || !end) return null;
    const diffMs = Math.max(0, end.getTime() - start.getTime());
    const diffHours = diffMs / 3600000;
    if (diffHours < 1) return "< 1h";
    if (diffHours < 24) return `${Math.round(diffHours)}h`;
    const diffDays = Math.round(diffHours / 24);
    if (diffDays < 14) return `${diffDays}d`;
    const diffWeeks = Math.round(diffDays / 7);
    return `${diffWeeks}w`;
}

// Neutralize spreadsheet formula injection and RFC-4180 quote CSV values
function escapeCsvCell(raw) {
    if (raw === null || raw === undefined) return "";
    let str = String(raw);
    if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
    }
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

export function exportJobsToCsv(jobs = [], filename = "evolexa-applications.csv") {
    const headers = [
        "Company",
        "Role",
        "Stage",
        "Job Type",
        "Work Mode",
        "Comp Min",
        "Comp Max",
        "Period",
        "Currency",
        "Applied Date",
        "Deadline",
        "Resume Version",
        "Job Link",
        "Notes",
    ];

    const rows = jobs.map((job) => [
        job.company || "",
        job.role || "",
        job.status || "",
        job.jobType || "",
        job.workMode || "",
        job.compensationMin ?? "",
        job.compensationMax ?? "",
        job.compensationPeriod || "",
        job.compensationCurrency || "",
        job.appliedDate || "",
        job.deadline || "",
        job.resumeUsed || "",
        isSafeHttpUrl(job.link) ? job.link.trim() : "",
        job.notes || "",
    ]);

    const csv = [headers, ...rows]
        .map((row) => row.map(escapeCsvCell).join(","))
        .join("\r\n");

    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
