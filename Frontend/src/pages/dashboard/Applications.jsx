import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import JobCard, { LEDGER_GRID_CLASS } from "../../components/applications_page/JobCard";
import StageTabs from "../../components/applications_page/StageTabs";
import FilterDropdown from "../../components/applications_page/FilterDropdown";
import AddApplicationModal from "../../components/applications_page/AddApplicationModal";
import JobDetailModal from "../../components/shared/JobDetailModal";
import PipelineBoard from "../../components/shared/PipelineBoard";
import SlidingTabs from "../../components/shared/SlidingTabs";
import Input from "../../components/shared/Input";
import Button from "../../components/shared/Button";
import ThemeToggleButton from "../../components/shared/ThemeToggleButton";
import Loader from "../../components/shared/Loader";
import { useJobs } from "../../hooks/useJobs";
import { useMoveJobStatus } from "../../hooks/useMoveJobStatus";
import { useToast } from "../../hooks/useToast";
import { STATUS_DOT_CLASS, STATUS_META, STATUS_ORDER } from "../../constants/jobStatus";
import { parseDateValue, getLocalDateString } from "../../utils/formatDate";
import { exportJobsToCsv, getComparableCompensation, getDeadlineMeta, getStaleMeta } from "../../utils/jobMeta";
import { cn } from "../../utils/cn";

const VIEW_TABS = [
  { value: "list", label: "List" },
  { value: "board", label: "Board" },
];

const SORT_OPTIONS = [
  { value: "applied_desc", label: "Applied (Newest)" },
  { value: "applied_asc", label: "Applied (Oldest)" },
  { value: "updated_desc", label: "Recently Updated" },
  { value: "deadline_asc", label: "Deadline (Soonest)" },
  { value: "comp_desc", label: "Highest Compensation" },
  { value: "stage", label: "Stage Order" },
  { value: "company_asc", label: "Company (A–Z)" },
];

const WORK_MODE_FILTER_OPTIONS = [
  { value: "", label: "All Modes" },
  { value: "remote", label: "Remote" },
  { value: "hybrid", label: "Hybrid" },
  { value: "onsite", label: "Onsite" },
];

const JOB_TYPE_FILTER_OPTIONS = [
  { value: "", label: "All Types" },
  { value: "fulltime", label: "Full-time" },
  { value: "internship", label: "Internship" },
  { value: "parttime", label: "Part-time" },
  { value: "contract", label: "Contract" },
];

const ACTIVE_STAGES = new Set(["applied", "oa", "interview", "offer"]);
const STAGE_RANK = Object.fromEntries(STATUS_ORDER.map((s, idx) => [s, idx]));
const SORT_STORAGE_KEY = "evolexa_apps_sort";
const VALID_SORT_VALUES = new Set(SORT_OPTIONS.map((o) => o.value));

const readSavedSort = () => {
  try {
    const saved = localStorage.getItem(SORT_STORAGE_KEY);
    return saved && VALID_SORT_VALUES.has(saved) ? saved : "applied_desc";
  } catch {
    return "applied_desc";
  }
};

const getTime = (value) => {
  const d = parseDateValue(value);
  return d ? d.getTime() : null;
};

const Applications = () => {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const jobParam = searchParams.get("job");
  const viewParam = searchParams.get("view");
  const stageParam = searchParams.get("stage");

  const activeView = viewParam === "board" ? "board" : "list";
  const focusedStage = stageParam && STATUS_ORDER.includes(stageParam) ? stageParam : null;

  const { jobs, setJobs, isLoading, error, refetch } = useJobs();
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addDefaultStatus, setAddDefaultStatus] = useState("applied");
  const [hasRefetchedForParam, setHasRefetchedForParam] = useState(false);
  const searchInputRef = useRef(null);

  // Derive selectedJob live from jobs so inline stage moves or edits never go stale
  const selectedJob = useMemo(() => {
    if (!selectedJobId || !jobs) return null;
    return jobs.find((j) => String(j.id) === String(selectedJobId)) || null;
  }, [jobs, selectedJobId]);

  // Shared optimistic status transition with toast feedback
  const handleDropCard = useMoveJobStatus({
    jobs,
    setJobs,
    showSuccessToast: true,
  });

  const openAddModal = (initialStatus = null) => {
    setAddDefaultStatus(initialStatus || statusFilter || "applied");
    setIsAddOpen(true);
  };

  // Handle ?job=<id> deep linking parameter
  useEffect(() => {
    if (!jobParam) {
      setHasRefetchedForParam(false);
      return;
    }

    if (!isLoading && jobs) {
      const matched = jobs.find((j) => String(j.id) === String(jobParam));
      if (matched) {
        setSelectedJobId(matched.id);
        const updated = new URLSearchParams(searchParams);
        updated.delete("job");
        setSearchParams(updated, { replace: true });
        setHasRefetchedForParam(false);
      } else if (!hasRefetchedForParam) {
        setHasRefetchedForParam(true);
        refetch();
      }
    }
  }, [jobParam, jobs, isLoading, hasRefetchedForParam, refetch, searchParams, setSearchParams]);

  // Smooth-scroll highlighted stage column into view when opening Board with ?stage=
  useEffect(() => {
    if (activeView !== "board" || !focusedStage || isLoading) return;
    const timer = setTimeout(() => {
      const el = document.getElementById(`kanban-col-${focusedStage}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [activeView, focusedStage, isLoading]);

  // Search, Filtering & Sorting State
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [workModeFilter, setWorkModeFilter] = useState("");
  const [staleOnly, setStaleOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState(readSavedSort);

  // Persist user's preferred sort order across reloads
  useEffect(() => {
    try {
      localStorage.setItem(SORT_STORAGE_KEY, sortBy);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [sortBy]);

  // Power-user keyboard shortcuts: "/" focuses search, "n" opens Add Application
  useEffect(() => {
    const handleShortcut = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isAddOpen || selectedJobId) return;
      const target = e.target;
      if (
        target?.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog']")
      ) {
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setAddDefaultStatus(statusFilter || "applied");
        setIsAddOpen(true);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [isAddOpen, selectedJobId, statusFilter]);

  const handleViewChange = (nextView) => {
    const updated = new URLSearchParams(searchParams);
    if (nextView === "board") {
      updated.set("view", "board");
    } else {
      updated.delete("view");
      updated.delete("stage");
    }
    setSearchParams(updated);
  };

  const clearFocusedStage = () => {
    const updated = new URLSearchParams(searchParams);
    updated.delete("stage");
    setSearchParams(updated, { replace: true });
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setWorkModeFilter("");
    setTypeFilter("");
    setStaleOnly(false);
    setOverdueOnly(false);
    if (activeView === "board") {
      if (focusedStage) clearFocusedStage();
    } else {
      setStatusFilter("");
    }
  };

  const handleExportCsv = () => {
    if (!filteredJobs.length) return;
    exportJobsToCsv(filteredJobs, `evolexa-applications-${getLocalDateString()}.csv`);
    toast.success(`Exported ${filteredJobs.length} ${filteredJobs.length === 1 ? "application" : "applications"} to CSV`);
  };

  const handleJobCreated = (newJob) => {
    if (!newJob) return;
    setJobs((prev) => [newJob, ...(prev || [])]);
    toast.success(`Added ${newJob.company} — ${newJob.role}`);
  };

  const handleJobUpdated = (updatedJob) => {
    if (!updatedJob) return;
    setJobs((prev) =>
      (prev || []).map((j) => (String(j.id) === String(updatedJob.id) ? { ...j, ...updatedJob } : j))
    );
  };

  const handleJobDeleted = (deletedId) => {
    setJobs((prev) => (prev || []).filter((j) => String(j.id) !== String(deletedId)));
    setSelectedJobId(null);
  };

  // Precompute live pipeline counts & actionable telemetry
  const telemetry = useMemo(() => {
    const list = jobs || [];
    const counts = {};
    let active = 0;
    let offers = 0;
    let stale = 0;
    let overdue = 0;

    for (const job of list) {
      counts[job.status] = (counts[job.status] || 0) + 1;
      if (ACTIVE_STAGES.has(job.status)) active += 1;
      if (job.status === "offer") offers += 1;
      if (getStaleMeta(job).isStale) stale += 1;
      if (getDeadlineMeta(job)?.tone === "danger") overdue += 1;
    }

    return { total: list.length, counts, active, offers, stale, overdue };
  }, [jobs]);

  // Filter & sort applications deterministically
  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matched = (jobs || []).filter((job) => {
      const matchesSearch =
        !q ||
        job.role?.toLowerCase().includes(q) ||
        job.company?.toLowerCase().includes(q) ||
        job.notes?.toLowerCase().includes(q) ||
        job.workMode?.toLowerCase().includes(q) ||
        job.resumeUsed?.toLowerCase().includes(q);

      const matchesMode = !workModeFilter || job.workMode === workModeFilter;
      const matchesType = !typeFilter || job.jobType === typeFilter;
      const matchesStale = !staleOnly || getStaleMeta(job).isStale;
      const matchesOverdue = !overdueOnly || getDeadlineMeta(job)?.tone === "danger";

      if (activeView === "board") {
        return matchesSearch && matchesMode && matchesType && matchesStale && matchesOverdue;
      }

      const matchesStatus = !statusFilter || job.status === statusFilter;
      return matchesSearch && matchesStatus && matchesMode && matchesType && matchesStale && matchesOverdue;
    });

    const effectiveSort = activeView === "board" && sortBy === "stage" ? "applied_desc" : sortBy;

    return [...matched].sort((a, b) => {
      switch (effectiveSort) {
        case "applied_desc": {
          const tA = getTime(a.appliedDate) ?? getTime(a.createdAt) ?? 0;
          const tB = getTime(b.appliedDate) ?? getTime(b.createdAt) ?? 0;
          return tB - tA;
        }
        case "applied_asc": {
          const tA = getTime(a.appliedDate) ?? Number.MAX_SAFE_INTEGER;
          const tB = getTime(b.appliedDate) ?? Number.MAX_SAFE_INTEGER;
          return tA - tB;
        }
        case "updated_desc": {
          const tA = getTime(a.updatedAt) ?? getTime(a.createdAt) ?? 0;
          const tB = getTime(b.updatedAt) ?? getTime(b.createdAt) ?? 0;
          return tB - tA;
        }
        case "deadline_asc": {
          const dA = getTime(a.deadline) ?? Number.MAX_SAFE_INTEGER;
          const dB = getTime(b.deadline) ?? Number.MAX_SAFE_INTEGER;
          return dA - dB;
        }
        case "comp_desc": {
          return getComparableCompensation(b) - getComparableCompensation(a);
        }
        case "stage": {
          const rankDiff = (STAGE_RANK[a.status] ?? 99) - (STAGE_RANK[b.status] ?? 99);
          if (rankDiff !== 0) return rankDiff;
          const tA = getTime(a.appliedDate) ?? getTime(a.createdAt) ?? 0;
          const tB = getTime(b.appliedDate) ?? getTime(b.createdAt) ?? 0;
          return tB - tA;
        }
        case "company_asc": {
          return (a.company || "").localeCompare(b.company || "");
        }
        default:
          return 0;
      }
    });
  }, [jobs, searchQuery, statusFilter, typeFilter, workModeFilter, staleOnly, overdueOnly, sortBy, activeView]);

  // Group rows cleanly when Sort = Stage Order
  const groupedSections = useMemo(() => {
    if (activeView !== "list" || sortBy !== "stage") return null;
    const map = new Map();
    for (const job of filteredJobs) {
      if (!map.has(job.status)) map.set(job.status, []);
      map.get(job.status).push(job);
    }
    return STATUS_ORDER.filter((s) => map.has(s)).map((stage) => ({
      stage,
      jobs: map.get(stage),
    }));
  }, [activeView, sortBy, filteredJobs]);

  const hasActiveFilters =
    activeView === "board"
      ? Boolean(searchQuery || workModeFilter || typeFilter || staleOnly || overdueOnly || focusedStage)
      : Boolean(searchQuery || statusFilter || workModeFilter || typeFilter || staleOnly || overdueOnly);

  const visibleSortOptions = useMemo(
    () => (activeView === "board" ? SORT_OPTIONS.filter((o) => o.value !== "stage") : SORT_OPTIONS),
    [activeView]
  );

  const activeSortValue = activeView === "board" && sortBy === "stage" ? "applied_desc" : sortBy;

  const toggleColumnSort = (column) => {
    if (column === "company") {
      setSortBy((prev) => (prev === "company_asc" ? "applied_desc" : "company_asc"));
    } else if (column === "comp") {
      setSortBy((prev) => (prev === "comp_desc" ? "applied_desc" : "comp_desc"));
    } else if (column === "timeline") {
      setSortBy((prev) => (prev === "applied_desc" ? "applied_asc" : "applied_desc"));
    } else if (column === "stage") {
      setSortBy((prev) => (prev === "stage" ? "applied_desc" : "stage"));
    }
  };

  const renderSortIndicator = (isActive, ascending = false) => (
    <svg
      className={cn(
        "w-3.5 h-3.5 shrink-0 transition-transform",
        isActive ? "text-brand opacity-100" : "text-ink-secondary/45 opacity-0 group-hover/col:opacity-100",
        ascending && "rotate-180"
      )}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 9l-7 7-7-7" />
    </svg>
  );

  return (
    <>
      <main
        className={cn(
          "flex-1 p-4 sm:p-6 lg:p-8 flex flex-col min-w-0 min-h-0 custom-scrollbar",
          activeView === "board"
            ? "overflow-y-auto md:overflow-hidden"
            : "overflow-y-auto"
        )}
      >
        {/* Header Section: Direct Title + Live Pipeline Telemetry + Primary CTA */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 shrink-0">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-[32px] leading-tight text-ink font-bold tracking-tight">
              Applications
            </h1>
            {!isLoading && !error && telemetry.total > 0 && (
              <div className="mt-1.5 flex items-center gap-x-2.5 gap-y-1 flex-wrap font-mono text-[13.5px] sm:text-[14px] tabular-nums">
                <span className="text-ink-secondary">
                  <strong className="text-ink font-semibold">{telemetry.total}</strong> tracked
                </span>
                <span className="text-border-primary" aria-hidden="true">·</span>
                <span className="text-status-applied font-medium">
                  {telemetry.active} active
                </span>
                {telemetry.offers > 0 && (
                  <>
                    <span className="text-border-primary" aria-hidden="true">·</span>
                    <span className="text-status-offer font-medium">
                      {telemetry.offers} {telemetry.offers === 1 ? "offer" : "offers"}
                    </span>
                  </>
                )}
                {telemetry.stale > 0 && (
                  <button
                    type="button"
                    aria-pressed={staleOnly}
                    onClick={() => setStaleOnly((prev) => !prev)}
                    className="group/tel inline-flex items-center gap-x-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded"
                  >
                    <span className="hidden sm:inline text-border-primary font-normal" aria-hidden="true">·</span>
                    <span
                      className={cn(
                        "underline-offset-4 group-hover/tel:underline",
                        staleOnly
                          ? "text-ink font-semibold underline"
                          : "text-status-oa font-medium"
                      )}
                    >
                      {telemetry.stale} follow-up due
                    </span>
                  </button>
                )}
                {telemetry.overdue > 0 && (
                  <button
                    type="button"
                    aria-pressed={overdueOnly}
                    onClick={() => setOverdueOnly((prev) => !prev)}
                    className="group/tel inline-flex items-center gap-x-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded"
                  >
                    <span className="hidden sm:inline text-border-primary font-normal" aria-hidden="true">·</span>
                    <span
                      className={cn(
                        "underline-offset-4 group-hover/tel:underline",
                        overdueOnly
                          ? "text-ink font-semibold underline"
                          : "text-status-rejected font-medium"
                      )}
                    >
                      {telemetry.overdue} overdue
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap md:flex-nowrap shrink-0">
            <Button
              variant="primary"
              onClick={() => openAddModal()}
              className="h-10 px-3.5 sm:px-4 text-[14px] rounded-lg"
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" d="M12 5v14M5 12h14" />
              </svg>
              <span>Add Application</span>
            </Button>

            <SlidingTabs
              value={activeView}
              onChange={handleViewChange}
              ariaLabel="Applications view mode"
              items={VIEW_TABS}
            />

            <ThemeToggleButton className="hidden md:inline-flex" />
          </div>
        </header>

        {/* Unified Controls: Open Stage Tabs (List only) + Shared Minimal Utility Strip */}
        {!isLoading && !error && jobs && jobs.length > 0 && (
          <div className={cn("flex flex-col gap-4 shrink-0", activeView === "board" ? "mb-4" : "mb-5")}>
            {activeView === "list" && (
              <StageTabs
                value={statusFilter}
                onChange={setStatusFilter}
                counts={telemetry.counts}
                totalCount={telemetry.total}
              />
            )}

            <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 sm:gap-3">
              <div className="flex-1 min-w-0">
                <Input
                  ref={searchInputRef}
                  placeholder="Search role, company, resume, or notes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-11 sm:h-10 text-[14px]"
                  leftIcon={
                    <svg className="w-4 h-4 text-ink-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 110-15 7.5 7.5 0 010 15z" />
                    </svg>
                  }
                  rightIcon={
                    searchQuery ? (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Clear search"
                        className="text-ink-secondary hover:text-ink cursor-pointer p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    ) : (
                      <kbd
                        aria-hidden="true"
                        className="hidden lg:inline-flex items-center justify-center w-6 h-6 rounded border border-border-subtle bg-surface-primary/60 text-[13px] font-mono text-ink-secondary pointer-events-none"
                      >
                        /
                      </kbd>
                    )
                  }
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                <FilterDropdown
                  label="Mode:"
                  value={workModeFilter}
                  options={WORK_MODE_FILTER_OPTIONS}
                  onChange={setWorkModeFilter}
                  ariaLabel="Filter by work mode"
                  className="flex-1 sm:flex-none min-w-[132px]"
                />

                <FilterDropdown
                  label="Type:"
                  value={typeFilter}
                  options={JOB_TYPE_FILTER_OPTIONS}
                  onChange={setTypeFilter}
                  ariaLabel="Filter by job type"
                  className="flex-1 sm:flex-none min-w-[132px]"
                />

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <FilterDropdown
                    label="Sort:"
                    value={activeSortValue}
                    options={visibleSortOptions}
                    onChange={setSortBy}
                    ariaLabel="Sort applications"
                    align="right"
                    isActive={activeSortValue !== "applied_desc"}
                    className="flex-1 min-w-0 sm:flex-none sm:min-w-[186px]"
                  />

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={!filteredJobs.length}
                    title={`Export ${filteredJobs.length} filtered ${filteredJobs.length === 1 ? "application" : "applications"} as CSV`}
                    aria-label="Export filtered applications as CSV"
                    className="inline-flex items-center justify-center w-11 h-11 sm:w-10 sm:h-10 rounded-lg border border-border-primary bg-surface-secondary/65 hover:bg-surface-elevated/80 text-ink-secondary hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                    </svg>
                  </button>
                </div>

                {hasActiveFilters && (
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={handleResetFilters}
                    className="h-11 sm:h-10 px-3 text-[14px] text-ink-secondary hover:text-ink shrink-0"
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>

            {activeView === "board" && focusedStage && (
              <div className="flex items-center gap-2 text-[13.5px] font-sans">
                <span className="text-ink-secondary">Highlighted stage:</span>
                <span className="font-semibold text-brand capitalize">{focusedStage}</span>
                <button
                  type="button"
                  onClick={clearFocusedStage}
                  className="text-ink-secondary hover:text-ink cursor-pointer inline-flex items-center"
                  aria-label="Clear highlighted stage"
                  title="Clear highlighted stage"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center p-16 text-center">
            <Loader size="md" label="Loading applications..." />
          </div>
        )}

        {/* Error State */}
        {error && !isLoading && (
          <div className="flex flex-col items-center justify-center p-14 text-center">
            <div className="p-3.5 rounded-xl bg-red/10 border border-red/50 text-red text-[15px] mb-3 inline-flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
              <span>{error}</span>
            </div>
            <p className="text-ink-secondary text-[14px] font-sans mb-4">
              Check your network connection and retry.
            </p>
            <Button variant="secondary" onClick={refetch} className="text-[14px]">
              Retry
            </Button>
          </div>
        )}

        {/* Empty State (Zero tracked applications) */}
        {!isLoading && !error && jobs.length === 0 && (
          <div className="glass-primary flex flex-col items-center justify-center px-6 py-16 text-center rounded-xl">
            <p className="text-ink font-display text-2xl font-semibold">No Applications Tracked</p>
            <p className="text-ink-secondary text-[15px] max-w-md mt-2">
              Add a role manually or save listings from Job Search to build your pipeline.
            </p>
            <div className="flex items-center gap-3 mt-6 flex-wrap justify-center">
              <Button variant="primary" onClick={() => openAddModal("applied")} className="text-[14px]">
                Add Application
              </Button>
              <Link
                to="/jobsearch"
                className="inline-flex items-center justify-center h-10 px-4 rounded-lg border border-border-primary bg-surface-secondary/70 hover:bg-surface-overlay/85 text-[14px] font-medium text-ink transition-colors"
              >
                Browse Job Search
              </Link>
            </div>
          </div>
        )}

        {/* No Filter Results State */}
        {!isLoading && !error && jobs.length > 0 && filteredJobs.length === 0 && (
          <div className="glass-primary flex flex-col items-center justify-center px-6 py-14 text-center rounded-xl">
            <p className="text-ink font-display text-xl font-semibold">
              {searchQuery.trim()
                ? `No matches for "${searchQuery.trim()}"`
                : "No Matching Applications"}
            </p>
            <p className="text-ink-secondary text-[15px] mt-1.5 mb-5 max-w-md">
              {overdueOnly
                ? "No tracked applications currently have overdue deadlines."
                : staleOnly
                ? "None of your applied or assessment roles have gone 14+ days without an update."
                : "Adjust your stage tab or filters to view more tracked roles."}
            </p>
            <Button
              variant="secondary"
              onClick={handleResetFilters}
              className="text-[14px] px-4"
            >
              Clear Filters
            </Button>
          </div>
        )}

        {/* Content: Structured Aligned Ledger or Kanban Board */}
        {!isLoading && !error && filteredJobs.length > 0 && (
          activeView === "board" ? (
            <div
              key="view-board"
              className="flex-1 flex flex-col min-h-0 animate-page-enter"
            >
              <PipelineBoard
                jobs={filteredJobs}
                onSelectJob={(job) => setSelectedJobId(job?.id ?? null)}
                onDropCard={handleDropCard}
                onQuickAdd={openAddModal}
                selectedStage={focusedStage}
                className="min-h-[460px] md:min-h-0"
              />
            </div>
          ) : (
            <section
              key="view-list"
              aria-label="Applications ledger"
              className="glass-primary rounded-xl overflow-hidden animate-page-enter"
            >
              {/* Desktop Column Header Row (pixel-aligned with every JobCard row) */}
              <div
                className={cn(
                  "hidden px-6 py-3 border-b border-border-subtle/80 bg-surface-secondary/45 text-[13px] font-sans font-semibold tracking-wide text-ink-secondary select-none",
                  LEDGER_GRID_CLASS
                )}
              >
                <button
                  type="button"
                  onClick={() => toggleColumnSort("company")}
                  className="group/col inline-flex items-center gap-1.5 text-left hover:text-ink transition-colors cursor-pointer w-fit"
                >
                  <span>Role &amp; Company</span>
                  {renderSortIndicator(sortBy === "company_asc", sortBy === "company_asc")}
                </button>
                <span>Mode</span>
                <button
                  type="button"
                  onClick={() => toggleColumnSort("comp")}
                  className="group/col inline-flex items-center gap-1.5 text-left hover:text-ink transition-colors cursor-pointer w-fit"
                >
                  <span>Comp</span>
                  {renderSortIndicator(sortBy === "comp_desc")}
                </button>
                <button
                  type="button"
                  onClick={() => toggleColumnSort("timeline")}
                  className="group/col inline-flex items-center gap-1.5 text-left hover:text-ink transition-colors cursor-pointer w-fit"
                >
                  <span>Applied / Action</span>
                  {renderSortIndicator(
                    sortBy === "applied_desc" || sortBy === "applied_asc",
                    sortBy === "applied_asc"
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => toggleColumnSort("stage")}
                  className="group/col inline-flex items-center gap-1.5 text-left hover:text-ink transition-colors cursor-pointer w-fit pl-2.5"
                >
                  <span>Stage</span>
                  {renderSortIndicator(sortBy === "stage")}
                </button>
                <span className="sr-only">Action</span>
              </div>

              {/* Rows: Either grouped by Stage (when Sort = Stage Order) or flat hairline ledger */}
              {groupedSections ? (
                <div className="divide-y divide-border-subtle/70">
                  {groupedSections.map((group) => (
                    <div key={group.stage}>
                      <div className="px-4 sm:px-5 lg:px-6 py-2.5 bg-surface-secondary/55 border-b border-border-subtle/60 flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={cn("w-2 h-2 rounded-full shrink-0", STATUS_DOT_CLASS[group.stage])}
                        />
                        <span className="font-display text-[14px] font-semibold text-ink">
                          {STATUS_META[group.stage].label}
                        </span>
                        <span className="font-mono text-[13px] text-ink-secondary tabular-nums">
                          {group.jobs.length}
                        </span>
                      </div>
                      <div className="divide-y divide-border-subtle/45">
                        {group.jobs.map((job) => (
                          <JobCard
                            key={job.id}
                            job={job}
                            onClick={() => setSelectedJobId(job.id)}
                            onStatusChange={handleDropCard}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-border-subtle/45">
                  {filteredJobs.map((job) => (
                    <JobCard
                      key={job.id}
                      job={job}
                      onClick={() => setSelectedJobId(job.id)}
                      onStatusChange={handleDropCard}
                    />
                  ))}
                </div>
              )}

              {/* Subtle Ledger Footer Count */}
              <div className="px-4 sm:px-5 lg:px-6 py-3 border-t border-border-subtle/70 bg-surface-secondary/30 flex items-center justify-between gap-3 text-[13px] font-mono text-ink-secondary tabular-nums">
                <span>
                  Showing {filteredJobs.length} of {telemetry.total}{" "}
                  {telemetry.total === 1 ? "application" : "applications"}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="font-sans font-medium text-brand hover:underline cursor-pointer"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </section>
          )
        )}
      </main>

      <JobDetailModal
        job={selectedJob}
        onClose={() => setSelectedJobId(null)}
        onStatusChange={handleDropCard}
        onJobUpdated={handleJobUpdated}
        onJobDeleted={handleJobDeleted}
      />

      <AddApplicationModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onCreated={handleJobCreated}
        defaultStatus={addDefaultStatus}
      />
    </>
  );
};

export default Applications;
