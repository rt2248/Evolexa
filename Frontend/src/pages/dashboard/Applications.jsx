import React, { useState, useEffect, useMemo } from "react"
import { useSearchParams } from "react-router-dom"
import JobCard from "../../components/applications_page/JobCard"
import JobDetailModal from "../../components/shared/JobDetailModal"
import Input from "../../components/shared/Input"
import Select from "../../components/shared/Select"
import Button from "../../components/shared/Button"
import ThemeToggleButton from "../../components/shared/ThemeToggleButton"
import { useJobs } from "../../hooks/useJobs"

const Applications = () => {

  const [searchParams, setSearchParams] = useSearchParams()
  const jobParam = searchParams.get("job")

  const { jobs, isLoading, error, refetch } = useJobs()
  const [selectedJob, setSelectedJob] = useState(null)
  const [hasRefetchedForParam, setHasRefetchedForParam] = useState(false)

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

  // Search & Filtering State
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("")

  // Filter jobs dynamically by role/company search and status
  const filteredJobs = useMemo(() => {
    return (jobs || []).filter((job) => {
      const matchesSearch =
        !searchQuery ||
        job.role?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        job.company?.toLowerCase().includes(searchQuery.toLowerCase())

      const matchesStatus = !statusFilter || job.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [jobs, searchQuery, statusFilter])

  return (
    <>
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 custom-scrollbar">
          
          {/* Header Section */}
          <div className="flex items-start justify-between gap-4 mb-6">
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
                Comprehensive record of your active and historical job applications.
              </p>
            </div>
            <ThemeToggleButton className="hidden md:inline-flex" />
          </div>

          {/* Filtering & Search Toolbar */}
          {!isLoading && !error && jobs && jobs.length > 0 && (
            <div className="glass-floating flex flex-col gap-3 mb-7 p-3.5 sm:p-4 rounded-2xl">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="flex-1 min-w-[200px]">
                  <Input
                    placeholder="Filter applications by role or company..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-10 text-sm"
                  />
                </div>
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
                {(searchQuery || statusFilter) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("")
                      setStatusFilter("")
                    }}
                    className="text-sm text-ink-secondary hover:text-ink shrink-0"
                  >
                    Reset
                  </Button>
                )}
              </div>

              {/* Quick Stage Filter Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pt-1">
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
            </div>
          )}

          {/* Loading State */}
          {isLoading && (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <div className="w-8 h-8 rounded-full border-2 border-cyan border-t-transparent animate-spin mb-3" />
              <p className="text-muted text-base font-sans">Loading applications...</p>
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
                onClick={() => {
                  setSearchQuery("")
                  setStatusFilter("")
                }}
                className="text-sm px-4 py-2"
              >
                Clear Filters
              </Button>
            </div>
          )}

          {/* Applications Unified Glass Ledger (Eliminates repetitive stacked rectangular boxes) */}
          {!isLoading && !error && filteredJobs.length > 0 && (
            <div className="glass-primary rounded-3xl overflow-hidden divide-y divide-border-subtle/50">
              {filteredJobs.map((job) => (
                <JobCard key={job.id} job={job} onClick={() => setSelectedJob(job)} />
              ))}
            </div>
          )}
        </main>

      <JobDetailModal job={selectedJob} onClose={() => setSelectedJob(null)} />
    </>
  )
}

export default Applications