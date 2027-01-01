export const STATUS_META = {
    saved: { label: "Saved", shortLabel: "Saved", color: "slate", isTerminal: false },
    applied: { label: "Applied", shortLabel: "Applied", color: "cyan", isTerminal: false },
    oa: { label: "Online Assessment", shortLabel: "OA", color: "amber", isTerminal: false },
    interview: { label: "Interview", shortLabel: "Interview", color: "violet", isTerminal: false },
    offer: { label: "Offer", shortLabel: "Offer", color: "gold", isTerminal: false },
    accepted: { label: "Accepted", shortLabel: "Accepted", color: "green", isTerminal: true },
    rejected: { label: "Rejected", shortLabel: "Rejected", color: "red", isTerminal: true },
};

export const STATUS_ORDER = ["saved", "applied", "oa", "interview", "offer", "accepted", "rejected"];

export const STATUS_TEXT_CLASS = {
    saved: "text-status-wishlist",
    applied: "text-status-applied",
    oa: "text-status-oa",
    interview: "text-status-interview",
    offer: "text-status-offer",
    accepted: "text-status-accepted",
    rejected: "text-status-rejected",
};

export const STATUS_DOT_CLASS = {
    saved: "bg-status-wishlist",
    applied: "bg-status-applied",
    oa: "bg-status-oa",
    interview: "bg-status-interview",
    offer: "bg-status-offer",
    accepted: "bg-status-accepted",
    rejected: "bg-status-rejected",
};