import React, { useState, useEffect, useMemo } from "react"
import { useSearchParams } from "react-router-dom"
import JobCard from "../../components/applications_page/JobCard"
import JobDetailModal from "../../components/shared/JobDetailModal"
import PipelineBoard, { PipelineBoardKeyHint } from "../../components/shared/PipelineBoard"
import SlidingTabs from "../../components/shared/SlidingTabs"
import Input from "../../components/shared/Input"
import Select from "../../components/shared/Select"
import Button from "../../components/shared/Button"
import ThemeToggleButton from "../../components/shared/ThemeToggleButton"
import Loader from "../../components/shared/Loader"
import { useJobs } from "../../hooks/useJobs"
import { useMoveJobStatus } from "../../hooks/useMoveJobStatus"
import { STATUS_ORDER } from "../../constants/jobStatus"
import { cn } from "../../utils/cn"

const VIEW_TABS = [
  { value: "list", label: "List" },
  { value: "board", label: "Board" },
]

const Applications = () => {

  const [searchParams, setSearchParams] = useSearchParams()
  const jobParam = searchParams.get("job")
  const viewParam = searchParams.get("view")
  const stageParam = searchParams.get("stage")

  const activeView = viewParam === "board" ? "board" : "list"
  const focusedStage = stageParam && STATUS_ORDER.includes(stageParam) ? stageParam : null

  const { jobs, setJobs, isLoading, error, refetch } = useJobs()
  const [selectedJob, setSelectedJob] = useState(null)
  const [hasRefetchedForParam, setHasRefetchedForParam] = useState(false)

  // Shared drag-and-drop status update with optimistic persistence & rollback
  const handleDropCard = useMoveJobStatus({ jobs, setJobs })

  // Handle ?job=<id> deep linking parameter
  useEffect(() => {
    if (!jobParam) {
      setHasRefetchedForParam(false)
      return
    }

    if (!isLoading && jobs) {
      const matched = jobs.find((j) => String(j.id) === String(jobParam))
      if (matched) {
        setSelectedJob(matched)
        const updated = new URLSearchParams(searchParams)
        updated.delete("job")
        setSearchParams(updated, { replace: true })
        setHasRefetchedForParam(false)
      } else if (!hasRefetchedForParam) {
        // Newly added job might not yet be in list; refetch once
        setHasRefetchedForParam(true)
        refetch()
      }
    }
  }, [jobParam, jobs, isLoading, hasRefetchedForParam, refetch, searchParams, setSearchParams])

  // Smooth-scroll highlighted stage column into view when opening Board with ?stage=
  useEffect(() => {
    if (activeView !== "board" || !focusedStage || isLoading) return
    const timer = setTimeout(() => {
      const el = document.getElementById(`kanban-col-${focusedStage}`)
      if (el) {
        el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
      }
    }, 100)
    return () => clearTimeout(timer)
  }, [activeView, focusedStage, isLoading])

  // Search & Filtering State
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [typeFilter, setTypeFilter] = useState("")

  const handleViewChange = (nextView) => {
    const updated = new URLSearchParams(searchParams)
    if (nextView === "board") {
      updated.set("view", "board")
    } else {
      updated.delete("view")
      updated.delete("stage")
    }
    setSearchParams(updated)
  }

  const clearFocusedStage = () => {
    const updated = new URLSearchParams(searchParams)
    updated.delete("stage")
    setSearchParams(updated, { replace: true })
  }

  const handleResetFilters = () => {
    setSearchQuery("")
    if (activeView === "board") {
      setTypeFilter("")
      if (focusedStage) clearFocusedStage()
    } else {
      setStatusFilter("")
    }
  }

  // Filter jobs dynamically by role/company search and active-view filter
  const filteredJobs = useMemo(() => {
    return (jobs || []).filter((job) => {
      const matchesSearch =
        !searchQuery ||
        job.role?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        job.company?.toLowerCase().includes(searchQuery.toLowerCase())

      if (activeView === "board") {
        const matchesType = !typeFilter || job.jobType === typeFilter
        return matchesSearch && matchesType
      }

      const matchesStatus = !statusFilter || job.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [jobs, searchQuery, statusFilter, typeFilter, activeView])

  const hasActiveFilters =
    activeView === "board"
      ? Boolean(searchQuery || typeFilter || focusedStage)
      : Boolean(searchQuery || statusFilter)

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
        {/* Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6 shrink-0">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl text-ink font-bold tracking-tight">
              All Applications
            </h1>
            {jobs && jobs.length > 0 && (
              <p className="font-mono text-sm sm:text-base font-bold text-cyan mt-1">
                {filteredJobs.length} {filteredJobs.length === 1 ? "record" : "records"}
              </p>
            )}
            <p className="text-ink-secondary text-sm sm:text-base mt-1.5 font-sans leading-relaxed">
              {activeView === "board"
                ? "Drag applications across stages to update progress."
                : "Comprehensive record of your active and historical job applications."}
            </p>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
            <SlidingTabs
              value={activeView}
              onChange={handleViewChange}
              ariaLabel="Applications view mode"
              items={VIEW_TABS}
            />
            <ThemeToggleButton className="hidden md:inline-flex" />
          </div>
        </div>

        {/* Filtering & Search Toolbar */}
        {!isLoading && !error && jobs && jobs.length > 0 && (
          <div className="glass-floating flex flex-col gap-3 mb-6 p-3.5 sm:p-4 rounded-2xl shrink-0">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="flex-1 min-w-[200px]">
                <Input
                  placeholder="Filter applications by role or company..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-10 text-sm"
                />
              </div>

              {activeView === "board" ? (
                <div className="w-full sm:w-48">
                  <Select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    placeholder="All Job Types"
                    className="h-10 text-sm"
                  >
                    <option value="">All Job Types</option>
                    <option value="fulltime">Full Time</option>
                    <option value="parttime">Part Time</option>
                    <option value="internship">Internship</option>
                    <option value="contract">Contract</option>
                  </Select>
                </div>
              ) : (
                <div className="w-full sm:w-48">
                  <Select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    placeholder="All Statuses"
                    className="h-10 text-sm"
                  >
                    <option value="">All Statuses</option>
                    <option value="saved">Saved</option>
                    <option value="applied">Applied</option>
                    <option value="oa">Online Assessment</option>
                    <option value="interview">Interview</option>
                    <option value="offer">Offer</option>
                    <option value="accepted">Accepted</option>
                    <option value="rejected">Rejected</option>
                  </Select>
                </div>
              )}

              {activeView === "board" && (
                <PipelineBoardKeyHint className="hidden lg:inline-flex shrink-0 pl-1" />
              )}

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  className="text-sm text-ink-secondary hover:text-ink shrink-0"
                >
                  Reset
                </Button>
              )}
            </div>

            {/* Quick Stage Filter Chips (List view only; Board columns are stages) */}
            {activeView === "list" && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-rail pt-1">
                {[
                  { value: "", label: "All", count: jobs.length },
                  { value: "saved", label: "Saved", count: jobs.filter((j) => j.status === "saved").length },
                  { value: "applied", label: "Applied", count: jobs.filter((j) => j.status === "applied").length },
                  { value: "oa", label: "Assessment", count: jobs.filter((j) => j.status === "oa").length },
                  { value: "interview", label: "Interview", count: jobs.filter((j) => j.status === "interview").length },
                  { value: "offer", label: "Offer", count: jobs.filter((j) => j.status === "offer").length },
                ].map((chip) => {
                  const active = statusFilter === chip.value
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setStatusFilter(chip.value)}
                      aria-pressed={active}
                      className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-sans font-medium transition-all cursor-pointer border ${
                        active
                          ? "bg-brand/15 text-brand border-brand/45 font-semibold"
                          : "bg-surface/40 text-ink-secondary border-border-subtle/70 hover:text-ink hover:border-border-primary"
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span className="font-mono tabular-nums opacity-85">{chip.count}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {/* Focused Stage Indicator (Board view via deep link) */}
            {activeView === "board" && focusedStage && (
              <div className="flex items-center gap-2 text-[13px] font-sans pt-0.5">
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
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Loader size="md" label="Loading applications..." />
          </div>
        )}

        {/* Error State */}
        {error && !isLoading && (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <div className="p-3.5 rounded-xl bg-red/10 border border-red/50 text-red text-sm sm:text-base mb-3 inline-flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
              <span>{error}</span>
            </div>
            <p className="text-ink-secondary text-sm font-sans">Please check your network connection.</p>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && jobs.length === 0 && (
          <div className="glass-primary flex flex-col items-center justify-center p-12 text-center rounded-2xl">
            <p className="text-ink font-display text-xl font-semibold mb-1">No Applications Yet</p>
            <p className="text-ink-secondary text-sm sm:text-base max-w-sm">
              Start tracking your job search by adding applications to your pipeline.
            </p>
          </div>
        )}

        {/* No Filter Results State */}
        {!isLoading && !error && jobs.length > 0 && filteredJobs.length === 0 && (
          <div className="glass-primary flex flex-col items-center justify-center p-12 text-center rounded-2xl">
            <p className="text-ink font-display text-lg font-semibold mb-1">No Matching Applications</p>
            <p className="text-muted text-sm sm:text-base mb-4">
              No applications match your current search or filter criteria.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleResetFilters}
              className="text-sm px-4 py-2"
            >
              Clear Filters
            </Button>
          </div>
        )}

        {/* Content: List Ledger or Interactive Kanban Board */}
        {!isLoading && !error && filteredJobs.length > 0 && (
          activeView === "board" ? (
            <div
              key="view-board"
              className="flex-1 flex flex-col min-h-0 animate-page-enter"
            >
              <PipelineBoard
                jobs={filteredJobs}
                onSelectJob={setSelectedJob}
                onDropCard={handleDropCard}
                selectedStage={focusedStage}
                className="min-h-[460px] md:min-h-0"
              />
            </div>
          ) : (
            <div
              key="view-list"
              className="glass-primary rounded-3xl overflow-hidden divide-y divide-border-subtle/50 animate-page-enter"
            >
              {filteredJobs.map((job) => (
                <JobCard key={job.id} job={job} onClick={() => setSelectedJob(job)} />
              ))}
            </div>
          )
        )}
      </main>

      <JobDetailModal job={selectedJob} onClose={() => setSelectedJob(null)} />
    </>
  )
}

export default Applications