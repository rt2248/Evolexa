import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import useInsights from "../../hooks/useInsights";
import Button from "../../components/shared/Button";
import ThemeToggleButton from "../../components/shared/ThemeToggleButton";
import StatusBadge from "../../components/applications_page/StatusBadge";
import DashboardMetricStrip from "../../components/dashboard_page/DashboardMetricStrip";
import {
  SubmissionActivityChart,
  PipelineDistributionChart,
  PipelineDistributionDetails,
  SkillFitChart,
} from "../../components/insights";
import { STATUS_ORDER } from "../../constants/jobStatus";
import { cn } from "../../utils/cn";

/**
 * Formats ISO timestamp to short date string (e.g. "Oct 12, 2026")
 */
function formatEnteredDate(isoString) {
  if (!isoString) return "";
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

/**
 * Insights - Dedicated Analytics & Insights Page
 *
 * Integrates Stage 6 SVG visualization components, backend volume & snapshot KPIs,
 * stale application alerts, and rule-based recommendations.
 */
export default function Insights() {
  const navigate = useNavigate();
  const {
    summary,
    pipeline,
    skillFit,
    selectedRange,
    onRangeChange,
    isLoading,
    isRangeLoading,
    error,
    refetch,
  } = useInsights();

  const [selectedStageKey, setSelectedStageKey] = useState(null);

  const statusCounts = useMemo(() => {
    const counts = {};
    for (const s of STATUS_ORDER) counts[s] = 0;
    const allStages = [
      ...(pipeline?.activeSegment?.stages || []),
      ...(pipeline?.closedSegment?.stages || []),
    ];
    for (const st of allStages) {
      if (counts[st.status] !== undefined) {
        counts[st.status] = Number(st.count) || 0;
      }
    }
    return counts;
  }, [pipeline]);

  const snapshotMetrics = summary?.snapshotMetrics || {
    activeInPipeline: 0,
    interviewsInProgress: 0,
    pendingOffers: 0,
  };

  const staleAlerts = summary?.staleAlerts || {
    thresholdDays: 14,
    staleCount: 0,
    applications: [],
    caveat:
      "Inactivity is measured from the most recent stage transition timestamp and indicates lack of stage movement, not verified employer response time.",
  };

  const ruleBasedInsights = summary?.ruleBasedInsights || [];

  return (
    <main
      className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 lg:p-8 pb-12 sm:pb-16 flex flex-col min-w-0"
      role="main"
      aria-label="Insights & Analytics Page"
    >
      {/* 1. Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-10 sm:mb-12 shrink-0">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl text-ink font-bold tracking-tight">
            Insights & Analytics
          </h1>
          <p className="text-muted text-sm sm:text-base mt-1.5 font-sans max-w-2xl leading-relaxed">
            Real-time pipeline metrics, submission momentum, stage conversion distributions, and skill matching generated from your tracked opportunities.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={refetch}
            disabled={isLoading}
            className="text-sm text-muted hover:text-ink flex items-center gap-1.5"
            aria-label="Refresh analytics data"
            title="Refresh analytics data"
          >
            <svg
              viewBox="0 0 16 16"
              className={cn("w-4 h-4", isLoading && "animate-spin text-cyan")}
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                d="M13.5 8a5.5 5.5 0 1 1-1.61-3.89L13.5 2.5m0 0v3.5m0-3.5H10"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <ThemeToggleButton className="hidden md:inline-flex" />
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="flex flex-col items-center justify-center p-16 text-center my-auto" aria-busy="true">
          <div className="w-9 h-9 rounded-full border-2 border-cyan border-t-transparent animate-spin mb-4" />
          <p className="text-ink font-display text-lg sm:text-xl font-semibold">
            Aggregating Opportunity Analytics...
          </p>
          <p className="text-muted text-sm font-sans mt-1.5">
            Analyzing status histories, calculating stage inactivity, and evaluating skill fit.
          </p>
        </div>
      )}

      {/* Error Alert */}
      {!isLoading && error && (
        <div
          className="dashboard-panel border-red/40 border-l-[3px] border-l-red rounded-xl p-4 sm:p-5 mb-6 text-sm sm:text-base text-red flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
          role="alert"
        >
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" fill="currentColor" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
            <div>
              <span className="font-semibold text-ink">Failed to load analytics:</span> {error}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={refetch} className="text-sm shrink-0">
            Retry Connection
          </Button>
        </div>
      )}

      {/* Main Dashboard Analytics Content */}
      {!isLoading && !error && (
        <div className="space-y-10 sm:space-y-12">
          {/* Career Strategist AI Callout */}
          <div className="glass-elevated rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 sm:gap-6 relative overflow-hidden">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-10 h-10 rounded-2xl glass-well flex items-center justify-center text-brand shrink-0 mt-0.5">
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.85"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9.5" />
                  <polygon points="15.8 8.2 13.7 13.7 8.2 15.8 10.3 10.3 15.8 8.2" fill="currentColor" fillOpacity="0.18" />
                </svg>
              </div>
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="font-display font-bold text-lg sm:text-xl text-ink tracking-tight">
                    Evolexa Career Strategist
                  </h3>
                  <span className="font-editorial italic text-sm sm:text-base text-brand">
                    Evidence-grounded pipeline diagnosis
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed max-w-2xl">
                  Combine active stage conversion metrics with your declared technical stack to uncover bottlenecks and prioritized next moves.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate("/career-strategist")}
              className="shrink-0 text-xs font-semibold px-4 py-2.5 rounded-xl inline-flex items-center gap-1.5"
            >
              <span>Launch Career Strategist</span>
              <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
                <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Button>
          </div>

          {/* 2. Overview Metrics (Unified Asymmetric Glass Telemetry Ribbon + Live State Bar) */}
          <section aria-labelledby="kpi-metrics-heading" className="space-y-4">
            <h2 id="kpi-metrics-heading" className="sr-only">
              Application Overview Metrics
            </h2>

            <DashboardMetricStrip
              statusCounts={statusCounts}
              summary={summary}
            />

            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 rounded-2xl glass-well text-xs sm:text-sm">
              <div className="flex items-center gap-2 font-sans font-semibold text-ink">
                <span className="w-1.5 h-1.5 rounded-full bg-brand shrink-0" aria-hidden="true" />
                <span>Live Stage Distribution:</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 font-mono">
                <span className="text-ink-secondary">
                  Active in Pipeline <strong className="text-cyan ml-1">{snapshotMetrics.activeInPipeline}</strong>
                </span>
                <span className="text-ink-secondary">
                  Interviews <strong className="text-brand ml-1">{snapshotMetrics.interviewsInProgress}</strong>
                </span>
                <span className="text-ink-secondary">
                  Pending Offers <strong className="text-green ml-1">{snapshotMetrics.pendingOffers}</strong>
                </span>
              </div>
            </div>
          </section>

          {/* 3. Primary Charts Row: Application Pipeline Distribution (Left) & Submission Activity (Right) */}
          <section id="primary-charts-section" aria-labelledby="primary-charts-heading">
            <h2 id="primary-charts-heading" className="sr-only">
              Application Pipeline Distribution and Submission Activity
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch">
              {/* Left Column: Application Pipeline Distribution (Recharts Pie/Donut Chart) */}
              <PipelineDistributionChart
                pipelineData={pipeline}
                activeInPipeline={snapshotMetrics.activeInPipeline}
                selectedStageKey={selectedStageKey}
                onSelectStageKey={setSelectedStageKey}
                showDetails={false}
                className="h-full flex flex-col"
              />

              {/* Right Column: Submission Activity (Activity Graph) */}
              <SubmissionActivityChart
                dailySeries={summary?.submissionActivity?.dailySeries || []}
                selectedRange={selectedRange}
                onRangeChange={onRangeChange}
                totalSubmittedInPeriod={summary?.submissionActivity?.totalSubmittedInPeriod}
                isLoading={isRangeLoading}
                className="h-full flex flex-col"
              />
            </div>
          </section>

          {/* 4. Static Pipeline Information (Spans Full Available Width Beneath Both Charts) */}
          <section aria-labelledby="pipeline-details-heading">
            <h2 id="pipeline-details-heading" className="sr-only">
              Pipeline Stage Breakdown
            </h2>
            <PipelineDistributionDetails
              pipelineData={pipeline}
              selectedStageKey={selectedStageKey}
              onSelectStageKey={setSelectedStageKey}
            />
          </section>

          {/* 5. Recommendations & Stale Application Follow-ups (Unified Glass Split Ledger) */}
          <section
            aria-labelledby="recommendations-heading"
            className="glass-primary rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-border-subtle/60"
          >
            {/* Rule-Based Recommendations (Left 6 Cols) */}
            <div className="lg:col-span-6 p-6 sm:p-7 flex flex-col">
              <div className="flex items-center justify-between mb-5 sm:mb-6">
                <h3 id="recommendations-heading" className="font-display text-ink text-lg sm:text-xl font-semibold leading-tight">
                  Smart Recommendations
                </h3>
                <span className="text-xs sm:text-sm text-ink-secondary">
                  {ruleBasedInsights.length} {ruleBasedInsights.length === 1 ? "signal" : "signals"}
                </span>
              </div>

              {ruleBasedInsights.length > 0 ? (
                <div className="divide-y divide-border-subtle/60 flex-1" role="list" aria-label="Recommendations list">
                  {ruleBasedInsights.map((rec) => {
                    const isWarning = rec.type === "warning";
                    const isPositive = rec.type === "positive";

                    return (
                      <div
                        key={rec.id}
                        role="listitem"
                        className={cn(
                          "py-4 first:pt-1 last:pb-1 pl-4 border-l-2 transition-all text-sm",
                          isWarning
                            ? "border-l-brand text-ink"
                            : isPositive
                            ? "border-l-green text-ink"
                            : "border-l-cyan text-ink-secondary"
                        )}
                      >
                        <div className="flex items-center gap-2.5 mb-1">
                          <span
                            className={cn(
                              "w-2 h-2 rounded-full shrink-0",
                              isWarning
                                ? "bg-brand"
                                : isPositive
                                ? "bg-green"
                                : "bg-cyan"
                            )}
                            aria-hidden="true"
                          />
                          <span className="font-display font-semibold text-sm sm:text-base text-ink">
                            {rec.title}
                          </span>
                        </div>
                        <p className="text-ink-secondary text-xs sm:text-sm leading-relaxed pl-4.5">
                          {rec.message}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center my-auto">
                  <p className="text-sm text-ink-secondary">No pending recommendations at this time.</p>
                </div>
              )}
            </div>

            {/* Stale Application Alerts (Right 6 Cols) */}
            <div className="lg:col-span-6 p-6 sm:p-7 flex flex-col">
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="font-display text-ink text-lg sm:text-xl font-semibold leading-tight">
                    Stale Application Alerts
                  </h3>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-xs sm:text-sm font-mono font-bold",
                      staleAlerts.staleCount > 0
                        ? "text-amber"
                        : "text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    <span
                      className={cn(
                        "w-1.5 h-1.5 rounded-full shrink-0",
                        staleAlerts.staleCount > 0 ? "bg-amber" : "bg-emerald-500"
                      )}
                      aria-hidden="true"
                    />
                    {staleAlerts.staleCount} flagged
                  </span>
                </div>
                <span className="text-xs sm:text-sm text-muted shrink-0">&gt; {staleAlerts.thresholdDays} days inactive</span>
              </div>

              {/* Explanatory Caveat */}
              <p className="text-xs sm:text-sm text-muted leading-relaxed mb-5 sm:mb-6">
                {staleAlerts.caveat}
              </p>

              {staleAlerts.staleCount > 0 ? (
                <div
                  className="divide-y divide-border-subtle/80 border-t border-border-subtle/80 flex-1"
                  role="list"
                  aria-label="Stale applications list"
                >
                  {staleAlerts.applications.map((app) => (
                    <div
                      key={app.id}
                      role="listitem"
                      className="py-3.5 first:pt-3.5 last:pb-1 px-2 -mx-2 rounded-lg hover:bg-surface-secondary/45 transition-colors flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm sm:text-base font-semibold text-ink truncate">
                            {app.company}
                          </span>
                          <span className="text-muted">•</span>
                          <span className="text-sm text-ink-secondary truncate">
                            {app.role}
                          </span>
                          <StatusBadge status={app.status} className="ml-0.5 text-xs sm:text-sm" />
                        </div>
                        {app.stageEnteredAt && (
                          <p className="text-xs sm:text-sm text-muted mt-0.5">
                            In stage since {formatEnteredDate(app.stageEnteredAt)}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-mono text-sm sm:text-base font-bold text-amber block">
                          {app.daysInactive}d inactive
                        </span>
                        <span className="text-xs text-muted font-sans">
                          Needs follow-up
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center my-auto border-t border-border-subtle/70">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/12 text-emerald-500 mx-auto mb-2.5 flex items-center justify-center">
                    <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" aria-hidden="true">
                      <path
                        d="M3.5 8.5L6.5 11.5L12.5 4.5"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  <p className="font-display font-semibold text-sm sm:text-base text-ink mb-1">
                    All Active Applications Moving
                  </p>
                  <p className="text-xs sm:text-sm text-muted max-w-xs mx-auto">
                    None of your applications in Applied or Online Assessment have been idle for more than {staleAlerts.thresholdDays} days.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* 6. Skill-Fit Analysis */}
          <section aria-labelledby="skill-fit-chart-heading">
            <h2 id="skill-fit-chart-heading" className="sr-only">
              Skill-Fit Analysis
            </h2>
            <SkillFitChart skillFitData={skillFit} />
          </section>
        </div>
      )}
    </main>
  );
}
