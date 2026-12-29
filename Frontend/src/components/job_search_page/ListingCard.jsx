import React from "react";
import { useNavigate } from "react-router-dom";
import JobTypeBadge from "../shared/JobTypeBadge";
import WorkModeBadge from "./WorkModeBadge";
import MatchScoreBadge from "./MatchScoreBadge";
import Card from "../shared/Card";
import Button from "../shared/Button";
import AddToTrackerButton from "../shared/AddToTrackerButton";
import { useTrackListing } from "../../hooks/useTrackListing";
import { formatCompensation } from "../../utils/formatCompensation";
import { formatRelativeDate } from "../../utils/formatRelativeDate";
import { cn } from "../../utils/cn";

function ListingCard({
    listing,
    onClick,
    isSelected = false,
    showMatch = false,
    score,
    tier,
}) {
    const compensation = formatCompensation(listing);
    const { isTracked, getJobId, addToTracker, isInFlight } = useTrackListing();
    const navigate = useNavigate();

    const tracked = isTracked(listing.id);
    const inFlight = isInFlight(listing.id);

    const effectiveScore = score !== undefined ? score : listing.score;
    const effectiveTier = tier !== undefined ? tier : listing.tier;
    const shouldShowBadge = showMatch && effectiveTier !== "ONBOARDING_BASELINE" && effectiveScore > 0;

    return (
        <Card
            hoverable
            onClick={onClick}
            className={cn(
                "glass-card glass-interactive rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 cursor-pointer group transition-all",
                isSelected
                    ? "border-brand/75 ring-1 ring-brand/40 bg-surface-elevated/85"
                    : "hover:border-brand/45"
            )}
        >
            <div className="min-w-0 w-full sm:w-auto flex-1">
                {shouldShowBadge && (
                    <div className="mb-2">
                        <MatchScoreBadge score={effectiveScore} tier={effectiveTier} size="sm" />
                    </div>
                )}
                <h3 className={cn(
                    "font-display font-semibold truncate text-lg sm:text-xl transition-colors",
                    isSelected ? "text-brand" : "text-ink group-hover:text-brand"
                )}>
                    {listing.title}
                </h3>
                <p className="text-muted text-sm sm:text-base font-sans mt-1.5 flex items-center gap-x-2 gap-y-1 flex-wrap">
                    <span className="text-ink-secondary font-medium">{listing.company}</span>
                    {listing.location && (
                        <span
                            className="inline-flex items-center gap-2 min-w-0 max-w-full"
                            title={listing.location}
                        >
                            <span className="text-border-primary/80" aria-hidden="true">·</span>
                            <span className="truncate max-w-[240px] sm:max-w-[280px]">{listing.location}</span>
                        </span>
                    )}
                    {(listing.jobType || listing.employmentType) && (
                        <>
                            <span className="text-border-primary/80" aria-hidden="true">·</span>
                            <JobTypeBadge jobType={listing.jobType || listing.employmentType} />
                        </>
                    )}
                    {listing.workMode && (
                        <>
                            <span className="text-border-primary/80" aria-hidden="true">·</span>
                            <WorkModeBadge workMode={listing.workMode} />
                        </>
                    )}
                </p>
            </div>

            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2.5 shrink-0 w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-border-subtle">
                <div className="text-xs sm:text-sm font-sans text-left sm:text-right">
                    {compensation && (
                        <div className="text-cyan font-mono font-medium text-sm sm:text-base">{compensation}</div>
                    )}
                    <div className="text-muted font-mono text-xs sm:text-sm">
                        {formatRelativeDate(listing.postedDate)}
                    </div>
                </div>

                {tracked ? (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={(e) => {
                            e.stopPropagation();
                            const jobId = getJobId(listing.id);
                            navigate(jobId ? `/applications?job=${jobId}` : "/applications");
                        }}
                        className="text-sm px-3 py-1.5 text-ink-secondary hover:text-ink hover:border-cyan/60"
                    >
                        View in Tracker
                    </Button>
                ) : (
                    <AddToTrackerButton
                        inFlight={inFlight}
                        onClick={(e) => {
                            e.stopPropagation();
                            addToTracker(listing);
                        }}
                        className="text-sm px-3 py-1.5"
                    />
                )}
            </div>
        </Card>
    );
}

export default ListingCard;
