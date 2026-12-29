import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import useCareerStrategist from "../../hooks/useCareerStrategist";
import Button from "../../components/shared/Button";
import ThemeToggleButton from "../../components/shared/ThemeToggleButton";
import SlidingTabs from "../../components/shared/SlidingTabs";
import { clearPromptStorageOnLogout } from "../../utils/promptStorage";
import {
  FallbackNoticeBanner,
  CandidateSummaryCard,
  StrategicRecommendationsList,
  SkillGapCard,
  PipelineDiagnosticsCard,
  EvidenceGroundingCard,
  CareerStrategistEmptyState,
  CareerChatWorkspace,
} from "../../components/career_strategist";

/**
 * Loading Skeleton Component.
 */
function AssessmentSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Generating assessment...">
      <div className="p-4 rounded-xl glass-primary flex items-center gap-4">
        <div className="w-8 h-8 rounded-lg bg-surface-secondary" />
        <div className="space-y-2 flex-1">
          <div className="h-4 bg-surface-secondary rounded w-1/3" />
          <div className="h-3 bg-surface-secondary rounded w-1/2" />
        </div>
      </div>

      <div className="p-6 rounded-xl glass-primary space-y-4">
        <div className="h-5 bg-surface-secondary rounded w-1/4" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="h-16 bg-surface-secondary rounded-lg" />
          <div className="h-16 bg-surface-secondary rounded-lg" />
        </div>
        <div className="h-20 bg-surface-secondary rounded-lg" />
      </div>

      <div className="space-y-4">
        <div className="h-5 bg-surface-secondary rounded w-1/4" />
        <div className="h-28 bg-surface-secondary rounded-xl" />
        <div className="h-28 bg-surface-secondary rounded-xl" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-44 bg-surface-secondary rounded-xl" />
        <div className="h-44 bg-surface-secondary rounded-xl" />
      </div>
    </div>
  );
}

/**
 * CareerStrategist - Main Page for AI-driven, evidence-grounded strategic diagnosis.
 */
const STRATEGY_MODES = [
  { value: "chat", label: "Advisor Chat" },
  { value: "studio", label: "Diagnosis Studio" },
];

export default function CareerStrategist({ initialMode = "chat" }) {
  const navigate = useNavigate();
  const [activeMode, setActiveMode] = useState(initialMode);
  const {
    assessment,
    validationAudit,
    fallbackActive,
    fallbackMetadata,
    correlationId,
    telemetry,
    isLoading,
    error,
    generateAssessment,
    cancel,
    reset: resetState,
  } = useCareerStrategist();

  const lastParamsRef = useRef({});

  const handleRunAssessment = (params) => {
    if (params && Object.keys(params).length > 0) {
      lastParamsRef.current = params;
    }
    generateAssessment(lastParamsRef.current);
  };

  const handleReset = () => {
    lastParamsRef.current = {};
    resetState();
  };

  return (
    <main
      className={
        activeMode === "chat"
          ? "flex-1 overflow-hidden p-4 sm:p-6 lg:p-8 pb-4 sm:pb-6 flex flex-col min-w-0 min-h-0"
          : "flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 lg:p-8 pb-12 sm:pb-16 flex flex-col min-w-0"
      }
      role="main"
      aria-label="Career Strategist Page"
    >
      {/* 1. Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 sm:mb-6 shrink-0">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <svg
              className="w-6 h-6 text-brand shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
            </svg>
            <h1 className="font-display text-2xl sm:text-3xl text-ink font-bold tracking-tight">
              Career Strategist
            </h1>
          </div>
          {activeMode === "studio" && (
            <p className="text-muted text-xs sm:text-sm mt-1 max-w-2xl leading-relaxed">
              Pipeline diagnostics, skill alignment, and evidence-checked recommendations derived from your tracked applications.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto shrink-0">
          <SlidingTabs
            value={activeMode}
            onChange={setActiveMode}
            items={STRATEGY_MODES}
            ariaLabel="Career strategist mode"
          />

          {activeMode === "studio" && (
            isLoading ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={cancel}
                className="text-xs"
                aria-label="Cancel in-flight assessment generation"
              >
                Cancel Generation
              </Button>
            ) : assessment ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReset}
                  className="text-xs"
                  title="Clear current assessment"
                >
                  Reset
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleRunAssessment()}
                  className="text-xs font-semibold"
                >
                  Regenerate Assessment
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleRunAssessment()}
                isLoading={isLoading}
                className="text-xs font-semibold"
              >
                Run Assessment
              </Button>
            )
          )}

          <ThemeToggleButton className="hidden md:inline-flex" />
        </div>
      </div>

      {activeMode === "chat" ? (
        <CareerChatWorkspace
          onUnauthorized={() => {
            clearPromptStorageOnLogout();
            try {
              localStorage.removeItem("token");
            } catch {
              // ignore
            }
            navigate("/login", { replace: true });
          }}
        />
      ) : (
        <>
          {/* 2. Error Banner */}
          {error && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl bg-red/10 border border-red/30 text-ink flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <svg
                  className="w-5 h-5 text-red shrink-0 mt-0.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="15" y1="9" x2="9" y2="15" />
                  <line x1="9" y1="9" x2="15" y2="15" />
                </svg>
                <div className="space-y-1">
                  <h4 className="font-semibold text-xs sm:text-sm text-red">
                    Assessment Failed ({error.code || "ERROR"})
                  </h4>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    {error.message || "An unexpected error occurred during assessment generation."}
                  </p>
                  {error.correlationId && (
                    <span className="text-xs font-mono text-muted block">
                      Correlation ID: {error.correlationId}
                    </span>
                  )}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRunAssessment()}
                className="text-xs text-ink shrink-0"
              >
                Retry
              </Button>
            </div>
          )}

          {/* 3. Main Content Area */}
          <div className="space-y-6">
            {isLoading ? (
              <AssessmentSkeleton />
            ) : assessment ? (
              <>
                {/* Fallback Notice Banner */}
                <FallbackNoticeBanner
                  fallbackActive={fallbackActive}
                  fallbackMetadata={fallbackMetadata}
                />

                {/* Candidate Summary Card */}
                <CandidateSummaryCard
                  candidateSummary={assessment.candidateSummary}
                  className="rounded-3xl"
                />

                {/* Asymmetric Active Intelligence Studio (7/5 Split) */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 lg:gap-8 items-start">
                  <div className="xl:col-span-7 space-y-6">
                    <StrategicRecommendationsList
                      recommendations={assessment.strategicRecommendations}
                      fallbackActive={fallbackActive}
                      pipelineHealth={assessment.candidateSummary?.pipelineHealth}
                    />
                  </div>

                  <div className="xl:col-span-5 space-y-6">
                    <SkillGapCard
                      skillGapAnalysis={assessment.skillGapAnalysis}
                      fallbackActive={fallbackActive}
                      pipelineHealth={assessment.candidateSummary?.pipelineHealth}
                      className="rounded-3xl"
                    />
                    <PipelineDiagnosticsCard
                      pipelineDiagnostics={assessment.pipelineDiagnostics}
                      pipelineHealth={assessment.candidateSummary?.pipelineHealth}
                      dataLimitationsNoted={assessment.evidenceGrounding?.dataLimitationsNoted}
                      className="rounded-3xl"
                    />
                    <EvidenceGroundingCard
                      evidenceGrounding={assessment.evidenceGrounding}
                      validationAudit={validationAudit}
                      telemetry={telemetry}
                      correlationId={correlationId}
                      verifiedCandidateSkills={assessment.skillGapAnalysis?.verifiedCandidateSkills}
                      fallbackActive={fallbackActive}
                      pipelineHealth={assessment.candidateSummary?.pipelineHealth}
                      className="rounded-3xl"
                    />
                  </div>
                </div>
              </>
            ) : (
              <CareerStrategistEmptyState
                onGenerate={handleRunAssessment}
                isLoading={isLoading}
              />
            )}
          </div>
        </>
      )}
    </main>
  );
}
