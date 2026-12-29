import BrandLogo from "../shared/BrandLogo";
import React from "react";
import { useNavigate } from "react-router-dom";
import JobTypeBadge from "../shared/JobTypeBadge";
import WorkModeBadge from "./WorkModeBadge";
import ExperienceLevelBadge from "./ExperienceLevelBadge";
import MatchScoreBadge from "./MatchScoreBadge";
import Button from "../shared/Button";
import Loader from "../shared/Loader";
import { useTrackListing } from "../../hooks/useTrackListing";
import { recordExternalListingClick } from "../../utils/promptStorage";
import { formatDate } from "../../utils/formatDate";
import { formatCompensation } from "../../utils/formatCompensation";
import arrowBack from "../../assets/icons/navigation/arrow-back.svg";
import { cn } from "../../utils/cn";

const SOURCE_LABELS = {
    greenhouse: "Greenhouse",
    lever: "Lever",
    ashby: "Ashby",
    himalayas: "Himalayas",
    remotive: "Remotive",
    arbeitnow: "Arbeitnow",
    jooble: "Jooble",
    adzuna: "Adzuna",
};

function getSourceLabel(source) {
    if (!source || typeof source !== "string") return null;
    const key = source.trim().toLowerCase();
    return SOURCE_LABELS[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : null);
}

export default function ListingDetailPane({ listing, onBack, className }) {
    const { isTracked, getJobId, addToTracker, isInFlight } = useTrackListing();
    const navigate = useNavigate();

    if (!listing) {
        return (
            <div className={cn("h-full flex flex-col items-center justify-center p-8 text-center glass-elevated rounded-3xl", className)}>
                <BrandLogo className="mb-4 h-12 w-12" />
                <h3 className="font-display text-lg sm:text-xl font-bold text-ink mb-1.5">
                    Select a Job Opportunity
                </h3>
                <p className="text-ink-secondary text-sm sm:text-base font-sans max-w-sm leading-relaxed">
                    Choose a listing from the collection to inspect full role requirements, compensation, and compatibility breakdown.
                </p>
            </div>
        );
    }

    const compensation = formatCompensation(listing);
    const tracked = isTracked(listing.id);
    const inFlight = isInFlight(listing.id);
    const matchExplanation = listing.matchExplanation;
    const hasMatchData = listing.score !== undefined && listing.score !== null && listing.tier !== "ONBOARDING_BASELINE";

    return (
        <article className={cn("flex flex-col h-full glass-elevated rounded-3xl overflow-hidden", className)}>
            {/* Scrollable Content Region */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-7 custom-scrollbar space-y-6">
                
                {/* Mobile Back Control */}
                {onBack && (
                    <div className="lg:hidden pb-3 border-b border-border-subtle">
                        <button
                            type="button"
                            onClick={onBack}
                            className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink hover:font-bold hover:scale-110 origin-left cursor-pointer transition-all duration-200 ease-out motion-reduce:transition-none motion-reduce:transform-none"
                            aria-label="Back to job listings list"
                        >
                            <img src={arrowBack} className="w-4 h-4 opacity-80" alt="" aria-hidden="true" />
                            <span>Back to listings</span>
                        </button>
                    </div>
                )}

                {/* Job Header */}
                <div>
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                        <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-ink tracking-tight leading-snug">
                            {listing.title}
                        </h1>
                        {hasMatchData && (
                            <MatchScoreBadge score={listing.score} tier={listing.tier} showTier size="md" />
                        )}
                    </div>

                    <p className="text-muted text-sm sm:text-base font-sans mt-2 flex items-center gap-2 flex-wrap">
                        <span className="text-ink font-semibold">{listing.company}</span>
                        {listing.location && (
                            <>
                                <span className="text-border-primary/80" aria-hidden="true">·</span>
                                <span>{listing.location}</span>
                            </>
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
                        {listing.experienceLevel && (
                            <>
                                <span className="text-border-primary/80" aria-hidden="true">·</span>
                                <ExperienceLevelBadge experienceLevel={listing.experienceLevel} />
                            </>
                        )}
                    </p>
                    {getSourceLabel(listing.source) && (
                        <p className="mt-2 font-mono text-xs text-ink-secondary">
                            Source:{" "}
                            {listing.sourceUrl ? (
                                <a
                                    href={listing.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-ink hover:text-brand underline underline-offset-2 transition-colors"
                                >
                                    {getSourceLabel(listing.source)}
                                </a>
                            ) : (
                                <span className="text-ink">{getSourceLabel(listing.source)}</span>
                            )}
                        </p>
                    )}
                </div>

                {/* Match Compatibility Breakdown (For You View) */}
                {hasMatchData && matchExplanation && (
                    <div className="p-4 sm:p-5 rounded-xl glass-elevated border-l-[3px] border-l-cyan text-sm space-y-4">
                        <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
                            <h2 className="font-display font-bold text-ink text-base tracking-tight flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-cyan" aria-hidden="true" />
                                Candidate Compatibility Breakdown
                            </h2>
                            {listing.evidence && (
                                <span className="text-ink-secondary font-mono text-xs">
                                    Coverage: {Math.round((listing.evidence.applicableCoverage || 0) * 100)}%
                                </span>
                            )}
                        </div>

                        {/* Skills Breakdown */}
                        <div>
                            <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider mb-2">
                                Skills Alignment
                            </p>
                            <div className="flex flex-wrap gap-2 text-xs font-sans">
                                {matchExplanation.matchedSkills?.map((s) => (
                                    <span key={s} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-green/15 text-green border border-green/35 font-medium">
                                        <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                                        </svg>
                                        #{s}
                                    </span>
                                ))}
                                {matchExplanation.transferableMatches?.map((t) => (
                                    <span key={t.requiredSkill} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan/15 text-cyan border border-cyan/35 font-medium">
                                        <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                                        </svg>
                                        #{t.requiredSkill} <span className="text-ink-secondary text-[11px]">(via {t.transferableFrom})</span>
                                    </span>
                                ))}
                                {matchExplanation.missingSkills?.map((m) => (
                                    <span key={m} className="px-2.5 py-1 rounded-md bg-surface-overlay text-muted border border-border-subtle">
                                        #{m}
                                    </span>
                                ))}
                                {(!matchExplanation.matchedSkills?.length &&
                                  !matchExplanation.transferableMatches?.length &&
                                  !matchExplanation.missingSkills?.length) && (
                                    <span className="text-muted text-xs italic">
                                        No specific skill requirements evaluated for this role.
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Seniority & Alignment Summary */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border-subtle/60 text-xs">
                            <div>
                                <span className="text-muted block mb-0.5">Seniority Compatibility</span>
                                <span className="text-ink font-medium capitalize">
                                    {matchExplanation.seniority?.candidateLevel
                                        ? `${matchExplanation.seniority.candidateLevel} candidate vs ${matchExplanation.seniority.listingLevel || "unspecified"} listing`
                                        : "Not evaluated"}
                                </span>
                            </div>
                            <div>
                                <span className="text-muted block mb-0.5">Location Alignment</span>
                                <span className="text-ink font-medium">
                                    {matchExplanation.locationFit === "REMOTE_EXCLUDED"
                                        ? "Remote listing (Location invariant)"
                                        : matchExplanation.locationFit === "MATCH"
                                        ? "Metropolitan region match"
                                        : matchExplanation.locationFit === "MISMATCH"
                                        ? "Different metropolitan region"
                                        : "Unevaluated"}
                                </span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Key Metrics: Compensation & Posted Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl glass-well text-sm">
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">
                            Compensation
                        </p>
                        <p className="text-cyan font-mono font-bold text-base sm:text-lg mt-1">
                            {compensation || "Undisclosed"}
                        </p>
                    </div>
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">
                            Date Posted
                        </p>
                        <p className="text-ink font-mono font-bold text-base sm:text-lg mt-1">
                            {formatDate(listing.postedDate)}
                        </p>
                    </div>
                </div>

                {/* Description */}
                {listing.description && (
                    <div className="p-4 sm:p-5 rounded-xl glass-well">
                        <h2 className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider mb-2">
                            Job Description
                        </h2>
                        <p className="text-ink text-sm sm:text-base leading-relaxed font-sans whitespace-pre-wrap">
                            {listing.description}
                        </p>
                    </div>
                )}

                {/* Requirements */}
                {listing.requirements && listing.requirements.length > 0 && (
                    <div className="p-4 sm:p-5 rounded-xl glass-well">
                        <h2 className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider mb-2.5">
                            Role Requirements
                        </h2>
                        <ul className="text-ink text-sm sm:text-base leading-relaxed font-sans space-y-2 list-disc list-inside">
                            {listing.requirements.map((req, i) => (
                                <li key={i} className="text-ink-secondary">
                                    {req}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Tags */}
                {listing.tags && listing.tags.length > 0 && (
                    <div>
                        <h2 className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider mb-2">
                            Skills & Topic Tags
                        </h2>
                        <div className="flex flex-wrap gap-2 text-xs sm:text-sm font-sans font-medium">
                            {listing.tags.map((tag) => (
                                <span key={tag} className="px-2.5 py-1 rounded-md glass-well text-cyan font-mono">
                                    #{tag}
                                </span>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* Sticky Action Footer */}
            <div className="p-4 sm:p-5 border-t border-border-subtle/80 glass-floating rounded-none flex items-center justify-between gap-3 shrink-0">
                <div>
                    {tracked ? (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                const jobId = getJobId(listing.id);
                                navigate(jobId ? `/applications?job=${jobId}` : "/applications");
                            }}
                            className="text-ink-secondary hover:text-ink text-sm px-3.5 py-2"
                        >
                            View in Tracker
                        </Button>
                    ) : (
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={inFlight}
                            onClick={() => addToTracker(listing)}
                            className="border-brand/50 text-brand hover:bg-brand/10 flex items-center gap-1.5 text-sm px-3.5 py-2"
                        >
                            {inFlight ? (
                                <>
                                    <Loader size="xs" ariaLabel="Adding" />
                                    <span>Adding...</span>
                                </>
                            ) : (
                                "+ Add to Tracker"
                            )}
                        </Button>
                    )}
                </div>

                {listing.link && (
                    <a
                        href={listing.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordExternalListingClick(listing)}
                    >
                        <Button variant="primary" size="sm" className="text-sm px-4 py-2 font-semibold inline-flex items-center gap-1.5">
                            <span>View Posting &amp; Apply</span>
                            <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                        </Button>
                    </a>
                )}
            </div>
        </article>
    );
}
