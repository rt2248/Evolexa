import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import JobSearchFilterBar from "../../components/job_search_page/JobSearchFilter";
import ListingCard from "../../components/job_search_page/ListingCard";
import ListingDetailPane from "../../components/job_search_page/ListingDetailPane";
import RecommendationBucketHeader from "../../components/job_search_page/RecommendationBucketHeader";
import Button from "../../components/shared/Button";
import ThemeToggleButton from "../../components/shared/ThemeToggleButton";
import SlidingTabs from "../../components/shared/SlidingTabs";
import { useJobListings } from "../../hooks/useJobListings";
import { useJobRecommendations } from "../../hooks/useJobRecommendations";
import warningIcon from "../../assets/icons/status/warning.svg";
import { cn } from "../../utils/cn";

function ListingCardSkeleton() {
    return (
        <div className="p-4 sm:p-5 rounded-xl border border-border-primary bg-surface-secondary/40 animate-pulse space-y-3">
            <div className="flex items-center justify-between gap-4">
                <div className="h-5 bg-surface-elevated rounded w-1/2" />
                <div className="h-5 bg-surface-elevated rounded w-20" />
            </div>
            <div className="h-4 bg-surface-elevated/60 rounded w-1/3" />
            <div className="flex items-center justify-between pt-2">
                <div className="h-4 bg-surface-elevated/40 rounded w-24" />
                <div className="h-8 bg-surface-elevated rounded w-28" />
            </div>
        </div>
    );
}

const BUCKET_INITIAL_LIMIT = 10;
const BUCKET_EXPAND_STEP = 20;
const ONBOARDING_INITIAL_LIMIT = 15;

const INITIAL_VISIBLE_COUNTS = {
    excellent: BUCKET_INITIAL_LIMIT,
    good: BUCKET_INITIAL_LIMIT,
    potential: BUCKET_INITIAL_LIMIT,
    onboarding: ONBOARDING_INITIAL_LIMIT,
};

function BucketShowMore({ shown, total, onShowMore, onShowAll }) {
    if (total <= shown) return null;
    const remaining = total - shown;
    const nextChunk = Math.min(remaining, BUCKET_EXPAND_STEP);

    return (
        <div className="flex items-center justify-between gap-3 pt-2 mt-1 text-xs sm:text-sm">
            <span className="font-mono text-xs text-ink-secondary">
                Showing {shown} of {total}
            </span>
            <div className="flex items-center gap-2">
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={onShowMore}
                    className="px-3 py-1.5 text-xs"
                >
                    Show {nextChunk} more
                </Button>
                {remaining > nextChunk && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onShowAll}
                        className="px-2.5 py-1.5 text-xs text-ink-secondary hover:text-ink"
                    >
                        Show all
                    </Button>
                )}
            </div>
        </div>
    );
}

const JobSearch = () => {
    const navigate = useNavigate();

    // Navigation tab: 'for-you' (default) | 'jobs'
    const [activeTab, setActiveTab] = useState("for-you");

    // Selected listing for two-pane detail view
    const [selectedListing, setSelectedListing] = useState(null);

    // Mobile detail overlay toggle (< 1024px)
    const [isMobileDetailOpen, setIsMobileDetailOpen] = useState(false);

    // Progressive per-bucket visible limits for the For You feed
    const [visibleCounts, setVisibleCounts] = useState(INITIAL_VISIBLE_COUNTS);

    const expandBucket = (bucket, total, showAll = false) => {
        setVisibleCounts((prev) => ({
            ...prev,
            [bucket]: showAll ? total : Math.min(prev[bucket] + BUCKET_EXPAND_STEP, total),
        }));
    };

    // Personalized Recommendations State (For You)
    const {
        profileState,
        candidateEvidenceCoverage,
        summary: recSummary,
        recommendations,
        isLoading: isRecLoading,
        error: recError,
        refetch: refetchRec,
    } = useJobRecommendations();

    // General Catalog Listings State (Jobs)
    const {
        filters,
        updateFilter,
        clearFilters,
        listings: catalogListings,
        pagination: catalogPagination,
        setPage: setCatalogPage,
        isLoading: isCatalogLoading,
        error: catalogError,
    } = useJobListings();

    // Auto-select first available listing when active tab data arrives
    useEffect(() => {
        if (activeTab === "for-you") {
            const currentRecs = profileState === "ONBOARDING_BASELINE"
                ? recommendations.onboarding
                : [
                    ...recommendations.excellent,
                    ...recommendations.good,
                    ...recommendations.potential,
                ];

            if (currentRecs.length > 0) {
                setSelectedListing((prev) => {
                    if (!prev || !currentRecs.some((item) => item.id === prev.id)) {
                        return currentRecs[0];
                    }
                    return prev;
                });
            } else if (!isRecLoading) {
                setSelectedListing(null);
            }
        } else {
            if (catalogListings.length > 0) {
                setSelectedListing((prev) => {
                    if (!prev || !catalogListings.some((item) => item.id === prev.id)) {
                        return catalogListings[0];
                    }
                    return prev;
                });
            } else if (!isCatalogLoading) {
                setSelectedListing(null);
            }
        }
    }, [activeTab, recommendations, catalogListings, profileState, isRecLoading, isCatalogLoading]);

    const handleTabChange = (newTab) => {
        setActiveTab(newTab);
        setIsMobileDetailOpen(false);

        if (newTab === "for-you") {
            const firstRec = profileState === "ONBOARDING_BASELINE"
                ? recommendations.onboarding[0]
                : (recommendations.excellent[0] || recommendations.good[0] || recommendations.potential[0]);
            if (firstRec) setSelectedListing(firstRec);
        } else {
            if (catalogListings.length > 0) setSelectedListing(catalogListings[0]);
        }
    };

    const handleSelectListing = (listing) => {
        setSelectedListing(listing);
        setIsMobileDetailOpen(true);
    };

    const catalogTotal = catalogPagination?.total ?? catalogListings.length;

    const tabItems = [
        {
            value: "for-you",
            label: `For You${recSummary.totalRecommended > 0 ? ` (${recSummary.totalRecommended})` : ""}`,
        },
        {
            value: "jobs",
            label: `Jobs${catalogTotal > 0 ? ` (${catalogTotal})` : ""}`,
        },
    ];

    const hasRecommendations = recSummary.totalRecommended > 0;
    const isOnboardingBaseline = profileState === "ONBOARDING_BASELINE";
    const isEvaluatedZeroMatch = profileState === "EVALUATED" && !hasRecommendations;

    return (
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 custom-scrollbar">
            {/* Header Section */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl text-ink font-bold tracking-tight">
                        Job Discovery
                    </h1>
                    <p className="text-muted text-sm sm:text-base mt-1 font-sans leading-relaxed">
                        Explore personalized career matches and filter all available opportunities.
                    </p>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
                    <SlidingTabs
                        value={activeTab}
                        onChange={handleTabChange}
                        items={tabItems}
                        ariaLabel="Job discovery view"
                    />
                    <ThemeToggleButton className="hidden md:inline-flex" />
                </div>
            </div>

            {/* Catalog Filter Bar (Active on Jobs tab) */}
            {activeTab === "jobs" && (
                <JobSearchFilterBar
                    filters={filters}
                    updateFilter={updateFilter}
                    clearFilters={clearFilters}
                />
            )}

            {/* Candidate Evidence Banner (On For You tab when evidence exists) */}
            {activeTab === "for-you" && !isRecLoading && !recError && !isOnboardingBaseline && (
                <div className="glass-elevated flex items-center justify-between gap-4 px-4 py-3 mb-6 rounded-2xl text-xs sm:text-sm">
                    <div className="flex items-center gap-2 text-ink-secondary font-sans">
                        <span className="w-2 h-2 rounded-full bg-brand" aria-hidden="true" />
                        <span>Profile Evidence Alignment:</span>
                        <span className="text-brand font-mono font-bold">
                            {Math.round(candidateEvidenceCoverage * 100)}%
                        </span>
                        <span className="text-border-primary/80 hidden sm:inline">·</span>
                        <span className="text-ink-secondary hidden sm:inline">
                            {recSummary.totalRecommended} matching {recSummary.totalRecommended === 1 ? "opportunity" : "opportunities"}
                        </span>
                    </div>

                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setVisibleCounts(INITIAL_VISIBLE_COUNTS);
                            refetchRec();
                        }}
                        className="text-xs text-ink-secondary hover:text-ink h-7 px-2.5"
                    >
                        Refresh Matches
                    </Button>
                </div>
            )}

            {/* Split-Pane Layout Container */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Pane: Listing Collection Feed */}
                <div
                    className={cn(
                        "lg:col-span-5 flex flex-col gap-3 lg:max-h-[calc(100vh-210px)] lg:overflow-y-auto pr-1 custom-scrollbar",
                        isMobileDetailOpen ? "hidden lg:flex" : "flex"
                    )}
                >
                    {/* ---------------- FOR YOU TAB CONTENT ---------------- */}
                    {activeTab === "for-you" && (
                        <>
                            {/* Loading State */}
                            {isRecLoading && (
                                <div className="flex flex-col gap-3">
                                    <ListingCardSkeleton />
                                    <ListingCardSkeleton />
                                    <ListingCardSkeleton />
                                </div>
                            )}

                            {/* Error State (Zero emojis, SVG warning icon per Hard Rule 13) */}
                            {recError && !isRecLoading && (
                                <div className="glass-primary flex flex-col items-center justify-center p-8 sm:p-10 text-center border-red/30 rounded-3xl">
                                    <img src={warningIcon} className="w-8 h-8 mb-3" alt="" aria-hidden="true" />
                                    <p className="text-red font-medium text-base mb-1">
                                        {recError}
                                    </p>
                                    <p className="text-muted text-sm font-sans mb-4 max-w-sm">
                                        Could not load personalized recommendations. Please verify your connection or retry.
                                    </p>
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => refetchRec()}
                                        className="text-sm px-4 py-2"
                                    >
                                        Try Again
                                    </Button>
                                </div>
                            )}

                            {/* Onboarding Baseline State (Empty Profile) */}
                            {!isRecLoading && !recError && isOnboardingBaseline && (
                                <div>
                                    <div className="glass-elevated p-5 sm:p-6 mb-4 rounded-2xl border-l-[3px] border-l-brand">
                                        <div className="flex items-center gap-2 mb-1.5">
                                            <span className="w-2 h-2 rounded-full bg-brand animate-pulse" aria-hidden="true" />
                                            <h3 className="font-display font-bold text-ink text-sm sm:text-base">
                                                Complete Your Profile for Compatibility Scores
                                            </h3>
                                        </div>
                                        <p className="text-ink-secondary text-xs sm:text-sm font-sans leading-relaxed mb-3">
                                            Evolexa matches opportunities against your technical skills, work experience, and career trajectory. Add skills to your profile to unlock deterministic match percentages.
                                        </p>
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => navigate("/profile")}
                                            className="text-xs px-3 py-1.5 font-semibold text-brand hover:text-brand border-brand/40 inline-flex items-center gap-1.5"
                                        >
                                            <span>Complete Profile</span>
                                            <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
                                                <path d="M6 3.5 L10.5 8 L6 12.5" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                                            </svg>
                                        </Button>
                                    </div>

                                    {/* Unscored Catalog Listings for Onboarding */}
                                    <div className="flex flex-col gap-3">
                                        {recommendations.onboarding?.slice(0, visibleCounts.onboarding).map((listing) => (
                                            <ListingCard
                                                key={listing.id}
                                                listing={listing}
                                                isSelected={selectedListing?.id === listing.id}
                                                onClick={() => handleSelectListing(listing)}
                                                showMatch={false}
                                            />
                                        ))}
                                        <BucketShowMore
                                            shown={Math.min(visibleCounts.onboarding, recommendations.onboarding?.length || 0)}
                                            total={recommendations.onboarding?.length || 0}
                                            onShowMore={() => expandBucket("onboarding", recommendations.onboarding?.length || 0)}
                                            onShowAll={() => expandBucket("onboarding", recommendations.onboarding?.length || 0, true)}
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Evaluated Profile with Zero Matches */}
                            {!isRecLoading && !recError && isEvaluatedZeroMatch && (
                                <div className="glass-primary flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-3xl">
                                    <h3 className="text-ink font-display text-lg font-bold mb-1">
                                        No Direct Matches Found
                                    </h3>
                                    <p className="text-muted text-sm sm:text-base font-sans max-w-sm mb-4 leading-relaxed">
                                        None of the currently available job listings match your current profile criteria. You can browse all available positions in the complete Jobs catalog.
                                    </p>
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        onClick={() => handleTabChange("jobs")}
                                        className="text-sm px-4 py-2"
                                    >
                                        Browse Jobs Catalog
                                    </Button>
                                </div>
                            )}

                            {/* Successful Personalized Recommendations (Ordered Buckets) */}
                            {!isRecLoading && !recError && hasRecommendations && (
                                <div className="flex flex-col gap-4">
                                    {/* 1. Excellent Matches */}
                                    {recommendations.excellent?.length > 0 && (
                                        <section aria-label="Excellent Matches">
                                            <RecommendationBucketHeader
                                                title="Excellent Matches"
                                                count={recSummary.excellentCount}
                                                tier="EXCELLENT"
                                                subtitle="High evidence alignment across skills, seniority, and role"
                                            />
                                            <div className="flex flex-col gap-3 mt-2">
                                                {recommendations.excellent.slice(0, visibleCounts.excellent).map((listing) => (
                                                    <ListingCard
                                                        key={listing.id}
                                                        listing={listing}
                                                        isSelected={selectedListing?.id === listing.id}
                                                        onClick={() => handleSelectListing(listing)}
                                                        showMatch={true}
                                                    />
                                                ))}
                                                <BucketShowMore
                                                    shown={Math.min(visibleCounts.excellent, recommendations.excellent.length)}
                                                    total={recommendations.excellent.length}
                                                    onShowMore={() => expandBucket("excellent", recommendations.excellent.length)}
                                                    onShowAll={() => expandBucket("excellent", recommendations.excellent.length, true)}
                                                />
                                            </div>
                                        </section>
                                    )}

                                    {/* 2. Good Matches */}
                                    {recommendations.good?.length > 0 && (
                                        <section aria-label="Good Matches">
                                            <RecommendationBucketHeader
                                                title="Good Matches"
                                                count={recSummary.goodCount}
                                                tier="GOOD"
                                                subtitle="Strong alignment with transferable skills or adjacent seniority"
                                            />
                                            <div className="flex flex-col gap-3 mt-2">
                                                {recommendations.good.slice(0, visibleCounts.good).map((listing) => (
                                                    <ListingCard
                                                        key={listing.id}
                                                        listing={listing}
                                                        isSelected={selectedListing?.id === listing.id}
                                                        onClick={() => handleSelectListing(listing)}
                                                        showMatch={true}
                                                    />
                                                ))}
                                                <BucketShowMore
                                                    shown={Math.min(visibleCounts.good, recommendations.good.length)}
                                                    total={recommendations.good.length}
                                                    onShowMore={() => expandBucket("good", recommendations.good.length)}
                                                    onShowAll={() => expandBucket("good", recommendations.good.length, true)}
                                                />
                                            </div>
                                        </section>
                                    )}

                                    {/* 3. Potential Opportunities */}
                                    {recommendations.potential?.length > 0 && (
                                        <section aria-label="Potential Opportunities">
                                            <RecommendationBucketHeader
                                                title="Potential Opportunities"
                                                count={recSummary.potentialCount}
                                                tier="POTENTIAL"
                                                subtitle="Adjacent career tracks or partial evidence compatibility"
                                            />
                                            <div className="flex flex-col gap-3 mt-2">
                                                {recommendations.potential.slice(0, visibleCounts.potential).map((listing) => (
                                                    <ListingCard
                                                        key={listing.id}
                                                        listing={listing}
                                                        isSelected={selectedListing?.id === listing.id}
                                                        onClick={() => handleSelectListing(listing)}
                                                        showMatch={true}
                                                    />
                                                ))}
                                                <BucketShowMore
                                                    shown={Math.min(visibleCounts.potential, recommendations.potential.length)}
                                                    total={recommendations.potential.length}
                                                    onShowMore={() => expandBucket("potential", recommendations.potential.length)}
                                                    onShowAll={() => expandBucket("potential", recommendations.potential.length, true)}
                                                />
                                            </div>
                                        </section>
                                    )}
                                </div>
                            )}
                        </>
                    )}

                    {/* ---------------- JOBS CATALOG TAB CONTENT ---------------- */}
                    {activeTab === "jobs" && (
                        <>
                            {/* Loading State */}
                            {isCatalogLoading && (
                                <div className="flex flex-col gap-3">
                                    <ListingCardSkeleton />
                                    <ListingCardSkeleton />
                                    <ListingCardSkeleton />
                                </div>
                            )}

                            {/* Error State */}
                            {catalogError && !isCatalogLoading && (
                                <div className="flex flex-col items-center justify-center p-8 sm:p-10 text-center bg-surface-secondary/50 border border-red/30 rounded-2xl">
                                    <img src={warningIcon} className="w-8 h-8 mb-3" alt="" aria-hidden="true" />
                                    <p className="text-red font-medium text-base mb-1">
                                        {catalogError}
                                    </p>
                                    <p className="text-muted text-sm font-sans">
                                        Please check your network connection.
                                    </p>
                                </div>
                            )}

                            {/* Empty State */}
                            {!isCatalogLoading && !catalogError && catalogListings.length === 0 && (
                                <div className="glass-primary flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-3xl">
                                    <h3 className="text-ink font-display text-lg font-bold mb-1">
                                        No Matching Listings
                                    </h3>
                                    <p className="text-muted text-sm sm:text-base font-sans max-w-sm mb-4 leading-relaxed">
                                        No job listings match your current search keywords or active filter criteria.
                                    </p>
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={clearFilters}
                                        className="text-sm px-4 py-2"
                                    >
                                        Clear All Filters
                                    </Button>
                                </div>
                            )}

                            {/* Catalog Listings Feed */}
                            {!isCatalogLoading && !catalogError && catalogListings.length > 0 && (
                                <div className="flex flex-col gap-3">
                                    {catalogListings.map((listing) => (
                                        <ListingCard
                                            key={listing.id}
                                            listing={listing}
                                            isSelected={selectedListing?.id === listing.id}
                                            onClick={() => handleSelectListing(listing)}
                                            showMatch={false}
                                        />
                                    ))}

                                    {catalogPagination?.totalPages > 1 && (
                                        <nav
                                            aria-label="Job listings pagination"
                                            className="flex items-center justify-between gap-3 pt-3 mt-1 border-t border-border-subtle text-sm"
                                        >
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                disabled={catalogPagination.page <= 1}
                                                onClick={() => setCatalogPage((p) => Math.max(p - 1, 1))}
                                                className="px-3.5 py-1.5 text-xs sm:text-sm"
                                            >
                                                Previous
                                            </Button>
                                            <span className="font-mono text-xs text-ink-secondary">
                                                Page {catalogPagination.page} of {catalogPagination.totalPages}
                                            </span>
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                disabled={!catalogPagination.hasMore}
                                                onClick={() => setCatalogPage((p) => p + 1)}
                                                className="px-3.5 py-1.5 text-xs sm:text-sm"
                                            >
                                                Next
                                            </Button>
                                        </nav>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Right Pane: Selected Listing Detail View */}
                <div
                    className={cn(
                        "lg:col-span-7 lg:sticky lg:top-0 lg:h-[calc(100vh-210px)] overflow-hidden",
                        isMobileDetailOpen ? "block" : "hidden lg:block"
                    )}
                >
                    <ListingDetailPane
                        listing={selectedListing}
                        onBack={() => setIsMobileDetailOpen(false)}
                    />
                </div>
            </div>
        </main>
    );
};

export default JobSearch;
