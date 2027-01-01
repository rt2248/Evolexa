export function parseDateValue(dateString) {
    if (!dateString) return null;
    if (dateString instanceof Date) {
        return Number.isNaN(dateString.getTime()) ? null : dateString;
    }

    const raw = String(dateString).trim();
    if (!raw) return null;

    // Parse calendar YYYY-MM-DD (or midnight ISO date prefix) as local date to avoid UTC off-by-one shifts
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s]00:00)/);
    if (match) {
        const y = Number(match[1]);
        const m = Number(match[2]);
        const d = Number(match[3]);
        const localDate = new Date(y, m - 1, d);
        if (
            localDate.getFullYear() === y &&
            localDate.getMonth() === m - 1 &&
            localDate.getDate() === d
        ) {
            return localDate;
        }
        return null;
    }

    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(dateString) {
    const date = parseDateValue(dateString);
    if (!date) return "—";

    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

export function formatShortDate(dateString) {
    const date = parseDateValue(dateString);
    if (!date) return "—";

    const currentYear = new Date().getFullYear();
    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        ...(date.getFullYear() !== currentYear ? { year: "2-digit" } : {}),
    });
}

export function toDateInputValue(dateString) {
    const date = parseDateValue(dateString);
    if (!date) return "";
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function getLocalDateString(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}