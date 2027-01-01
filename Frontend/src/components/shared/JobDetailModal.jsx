import React, { useEffect, useState } from "react";
import StatusBadge from "../applications_page/StatusBadge";
import StageQuickSelect from "../applications_page/StageQuickSelect";
import JobTypeBadge from "./JobTypeBadge";
import Modal, { ModalHeader, ModalTitle, ModalContent, ModalFooter } from "./Modal";
import Button from "./Button";
import Input from "./Input";
import Select from "./Select";
import { STATUS_DOT_CLASS, STATUS_META, STATUS_ORDER } from "../../constants/jobStatus";
import { formatDate, toDateInputValue } from "../../utils/formatDate";
import { formatCompensation } from "../../utils/formatCompensation";
import {
  COMP_CURRENCY_OPTIONS,
  COMP_PERIOD_OPTIONS,
  JOB_TYPE_OPTIONS,
  WORK_MODE_META,
  WORK_MODE_OPTIONS,
  formatHistoryTimestamp,
  formatStageDuration,
  getDeadlineMeta,
  getStaleMeta,
  isSafeHttpUrl,
} from "../../utils/jobMeta";
import { getApiUrl } from "../../utils/config";
import { useToast } from "../../hooks/useToast";
import { cn } from "../../utils/cn";

function buildDraftFromJob(job) {
  return {
    company: job?.company || "",
    role: job?.role || "",
    status: job?.status || "applied",
    jobType: job?.jobType || "fulltime",
    workMode: job?.workMode || "",
    appliedDate: toDateInputValue(job?.appliedDate),
    deadline: toDateInputValue(job?.deadline),
    resumeUsed: job?.resumeUsed || "",
    link: job?.link || "",
    compensationMin:
      job?.compensationMin !== null && job?.compensationMin !== undefined
        ? String(job.compensationMin)
        : "",
    compensationMax:
      job?.compensationMax !== null && job?.compensationMax !== undefined
        ? String(job.compensationMax)
        : "",
    compensationPeriod: job?.compensationPeriod || "",
    compensationCurrency: job?.compensationCurrency || "INR",
    notes: job?.notes || "",
  };
}

function DetailRow({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] font-sans font-medium text-ink-secondary">{label}</dt>
      <dd className="mt-1 text-[15px] text-ink min-w-0 break-words">{children}</dd>
    </div>
  );
}

function JobDetailModal({ job, onClose, onStatusChange, onJobUpdated, onJobDeleted }) {
  const toast = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(() => buildDraftFromJob(job));
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const jobId = job?.id ?? null;
  const jobStatus = job?.status ?? null;

  useEffect(() => {
    setIsEditing(false);
    setConfirmDelete(false);
    setFormError("");
    setCopiedLink(false);
    setDraft(buildDraftFromJob(job));
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!jobId) {
      setHistory([]);
      return;
    }

    const token = localStorage.getItem("token");
    if (!token) return;

    const controller = new AbortController();
    const fetchHistory = async () => {
      try {
        setHistoryLoading(true);
        setHistoryError("");
        const res = await fetch(getApiUrl(`/api/jobs/${jobId}/history`), {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setHistoryError(data.message || "Could not load stage history.");
          setHistory([]);
          return;
        }
        setHistory(Array.isArray(data.history) ? data.history : []);
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        setHistoryError("Network error while loading history.");
        setHistory([]);
      } finally {
        if (!controller.signal.aborted) setHistoryLoading(false);
      }
    };

    fetchHistory();
    return () => {
      controller.abort();
    };
  }, [jobId, jobStatus]);

  if (!job) return null;

  const compensation = formatCompensation(job);
  const safeUrl = isSafeHttpUrl(job.link) ? job.link.trim() : null;
  const deadlineMeta = getDeadlineMeta(job);
  const staleMeta = getStaleMeta(job);

  const handleEnterEdit = () => {
    setDraft(buildDraftFromJob(job));
    setFormError("");
    setConfirmDelete(false);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraft(buildDraftFromJob(job));
    setFormError("");
    setIsEditing(false);
  };

  const updateField = (key) => (e) => {
    setDraft((prev) => ({ ...prev, [key]: e.target.value }));
    if (formError) setFormError("");
  };

  const handleSaveEdit = async (e) => {
    e?.preventDefault();
    const company = draft.company.trim();
    const role = draft.role.trim();
    if (!company || !role) {
      setFormError("Company and role are required.");
      return;
    }
    if (draft.link.trim() && !isSafeHttpUrl(draft.link)) {
      setFormError("Job link must start with http:// or https://");
      return;
    }

    const minVal = draft.compensationMin.trim() ? Number(draft.compensationMin) : null;
    const maxVal = draft.compensationMax.trim() ? Number(draft.compensationMax) : null;
    if ((minVal !== null && (!Number.isFinite(minVal) || minVal <= 0)) || (maxVal !== null && (!Number.isFinite(maxVal) || maxVal <= 0))) {
      setFormError("Compensation values must be positive numbers.");
      return;
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setFormError("Minimum compensation cannot exceed maximum compensation.");
      return;
    }

    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      setIsSaving(true);
      setFormError("");
      const res = await fetch(getApiUrl(`/api/jobs/${job.id}`), {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          company,
          role,
          status: draft.status,
          jobType: draft.jobType,
          workMode: draft.workMode || null,
          appliedDate: draft.appliedDate || null,
          deadline: draft.deadline || null,
          resumeUsed: draft.resumeUsed.trim() || null,
          link: draft.link.trim() || null,
          compensationMin: minVal,
          compensationMax: maxVal,
          compensationPeriod: draft.compensationPeriod || null,
          compensationCurrency: draft.compensationCurrency || "INR",
          notes: draft.notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.message || "Failed to save changes.");
        return;
      }
      onJobUpdated?.(data.job);
      setIsEditing(false);
      toast.success("Application updated");
    } catch {
      setFormError("Network error while saving changes.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      setIsDeleting(true);
      const res = await fetch(getApiUrl(`/api/jobs/${job.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || "Failed to delete application");
        setConfirmDelete(false);
        return;
      }
      toast.success(`Removed ${job.company} — ${job.role}`);
      onJobDeleted?.(job.id);
      onClose?.();
    } catch {
      toast.error("Network error while deleting application");
      setConfirmDelete(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopyLink = async () => {
    if (!safeUrl || !navigator?.clipboard) return;
    try {
      await navigator.clipboard.writeText(safeUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleFormKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleSaveEdit();
    }
  };

  return (
    <Modal isOpen={Boolean(job)} onClose={onClose} size={isEditing ? "lg" : "xl"}>
      <ModalHeader onClose={onClose} className="pb-4 mb-5">
        <ModalTitle className="text-xl sm:text-2xl tracking-tight leading-snug">
          {isEditing ? "Edit Application" : job.role}
        </ModalTitle>
        {!isEditing && (
          <div className="flex items-center gap-x-2.5 gap-y-1.5 text-[14px] sm:text-[15px] font-sans mt-2 flex-wrap">
            <span className="text-ink font-medium">{job.company}</span>
            <span className="text-border-primary" aria-hidden="true">·</span>
            <JobTypeBadge jobType={job.jobType} className="text-[14px] sm:text-[14px]" />
            <span className="text-border-primary" aria-hidden="true">·</span>
            {onStatusChange ? (
              <StageQuickSelect
                status={job.status}
                onChange={(nextStatus) => onStatusChange(nextStatus, job.id)}
                align="left"
                size="sm"
                className="-ml-1.5"
              />
            ) : (
              <StatusBadge status={job.status} className="text-[14px]" />
            )}
          </div>
        )}
      </ModalHeader>

      <ModalContent className="py-0">
        {isEditing ? (
          <form id="edit-application-form" onSubmit={handleSaveEdit} onKeyDown={handleFormKeyDown} className="space-y-4">
            {formError && (
              <div className="px-3.5 py-2.5 rounded-lg bg-red/10 border border-red/40 text-red text-[14px] font-sans">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Input
                label="Company"
                value={draft.company}
                onChange={updateField("company")}
                required
                className="h-10"
              />
              <Input
                label="Role"
                value={draft.role}
                onChange={updateField("role")}
                required
                className="h-10"
              />
              <Select
                label="Stage"
                value={draft.status}
                onChange={updateField("status")}
                className="h-10"
              >
                {STATUS_ORDER.map((stage) => (
                  <option key={stage} value={stage}>
                    {STATUS_META[stage].label}
                  </option>
                ))}
              </Select>
              <Select
                label="Job Type"
                value={draft.jobType}
                onChange={updateField("jobType")}
                className="h-10"
              >
                {JOB_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
              <Select
                label="Work Mode"
                value={draft.workMode}
                onChange={updateField("workMode")}
                className="h-10"
              >
                <option value="">Not specified</option>
                {WORK_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
              <Input
                label="Resume Version"
                value={draft.resumeUsed}
                onChange={updateField("resumeUsed")}
                placeholder="e.g. Resume_Backend_v2.pdf"
                className="h-10"
              />
              <Input
                label="Applied Date"
                type="date"
                value={draft.appliedDate}
                onChange={updateField("appliedDate")}
                className="h-10"
              />
              <Input
                label="Deadline"
                type="date"
                value={draft.deadline}
                onChange={updateField("deadline")}
                className="h-10"
              />
            </div>

            <div className="pt-3.5 border-t border-border-subtle/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <Input
                label="Comp Min"
                type="number"
                min="0"
                step="any"
                value={draft.compensationMin}
                onChange={updateField("compensationMin")}
                placeholder="e.g. 1200000"
                className="h-10"
              />
              <Input
                label="Comp Max"
                type="number"
                min="0"
                step="any"
                value={draft.compensationMax}
                onChange={updateField("compensationMax")}
                placeholder="e.g. 1800000"
                className="h-10"
              />
              <Select
                label="Period"
                value={draft.compensationPeriod}
                onChange={updateField("compensationPeriod")}
                className="h-10"
              >
                <option value="">Not set</option>
                {COMP_PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
              <Select
                label="Currency"
                value={draft.compensationCurrency}
                onChange={updateField("compensationCurrency")}
                className="h-10"
              >
                {COMP_CURRENCY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="pt-3.5 border-t border-border-subtle/80 space-y-3.5">
              <Input
                label="Job Posting URL"
                type="url"
                value={draft.link}
                onChange={updateField("link")}
                placeholder="https://company.com/careers/..."
                className="h-10"
              />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="edit-job-notes" className="text-[13px] font-medium text-ink-secondary">
                  Notes
                </label>
                <textarea
                  id="edit-job-notes"
                  rows={2}
                  value={draft.notes}
                  onChange={updateField("notes")}
                  placeholder="Interview prep, recruiter contacts, OA links..."
                  className="w-full px-3.5 py-2 text-[14px] leading-relaxed bg-surface-secondary/65 text-ink placeholder:text-muted rounded-lg border border-border-primary focus:border-brand focus:ring-2 focus:ring-brand/30 outline-none resize-y"
                />
              </div>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)] gap-7 lg:gap-8">
            {/* Left Column: Open Hairline Metadata & Notes (No Nested Boxes) */}
            <div className="min-w-0">
              {(deadlineMeta?.tone === "danger" || staleMeta.isStale) && (
                <div className="mb-5 pb-4 border-b border-border-subtle/80 flex items-center gap-2.5 text-[14px] font-sans">
                  <span
                    className={cn(
                      "w-2 h-2 rounded-full shrink-0",
                      deadlineMeta?.tone === "danger" ? "bg-status-rejected" : "bg-status-oa"
                    )}
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      "font-medium",
                      deadlineMeta?.tone === "danger" ? "text-status-rejected" : "text-status-oa"
                    )}
                  >
                    {deadlineMeta?.tone === "danger"
                      ? `Deadline ${deadlineMeta.label.replace(/^Overdue/, "overdue")}`
                      : `No stage update in ${staleMeta.days} days — consider following up`}
                  </span>
                </div>
              )}

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                <DetailRow label="Work Mode">
                  <span className="font-medium">
                    {job.workMode ? WORK_MODE_META[job.workMode]?.label || job.workMode : "—"}
                  </span>
                </DetailRow>
                <DetailRow label="Compensation">
                  <span className={cn("font-mono font-semibold tabular-nums", compensation ? "text-cyan" : "text-ink-secondary font-normal")}>
                    {compensation || "—"}
                  </span>
                </DetailRow>
                <DetailRow label="Applied Date">
                  <span className="font-mono text-[14px] tabular-nums">
                    {job.status === "saved" || !job.appliedDate ? "Not applied yet" : formatDate(job.appliedDate)}
                  </span>
                </DetailRow>
                <DetailRow label="Deadline">
                  <span
                    className={cn(
                      "font-mono text-[14px] tabular-nums font-medium",
                      deadlineMeta?.tone === "danger"
                        ? "text-status-rejected"
                        : deadlineMeta?.tone === "warning"
                        ? "text-status-oa"
                        : "text-ink"
                    )}
                  >
                    {job.deadline ? formatDate(job.deadline) : "—"}
                  </span>
                </DetailRow>
                <DetailRow label="Resume Version">
                  <span className={cn("font-medium", !job.resumeUsed && "text-ink-secondary font-normal")}>
                    {job.resumeUsed || "—"}
                  </span>
                </DetailRow>
                <DetailRow label="Job Link">
                  {safeUrl ? (
                    <div className="inline-flex items-center gap-2 flex-wrap">
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-brand hover:underline inline-flex items-center gap-1.5 font-medium"
                      >
                        <span>View posting</span>
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        aria-label="Copy job link"
                        title={copiedLink ? "Copied" : "Copy link"}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[13px] font-sans text-ink-secondary hover:text-ink hover:bg-surface-overlay/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                      >
                        {copiedLink ? (
                          <>
                            <svg className="w-3.5 h-3.5 text-status-accepted" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
                            </svg>
                            <span className="text-status-accepted font-medium">Copied</span>
                          </>
                        ) : (
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        )}
                      </button>
                    </div>
                  ) : (
                    <span className="text-ink-secondary">—</span>
                  )}
                </DetailRow>
              </dl>

              <div className="mt-6 pt-5 border-t border-border-subtle/80">
                <h3 className="text-[13px] font-sans font-semibold uppercase tracking-wider text-ink-secondary">
                  Notes
                </h3>
                {job.notes ? (
                  <p className="text-ink text-[15px] mt-2 leading-relaxed font-sans whitespace-pre-wrap">
                    {job.notes}
                  </p>
                ) : (
                  <p className="text-ink-secondary text-[14px] mt-2 font-sans">
                    No notes recorded yet.
                    {onJobUpdated && " Use Edit to add prep details or recruiter context."}
                  </p>
                )}
              </div>
            </div>

            {/* Right Column: Real Stage History Timeline */}
            <div className="pt-5 lg:pt-0 border-t lg:border-t-0 lg:border-l border-border-subtle/80 lg:pl-7 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="text-[13px] font-sans font-semibold uppercase tracking-wider text-ink-secondary">
                  Stage History
                </h3>
                {history.length > 0 && (
                  <span className="font-mono text-[13px] text-ink-secondary tabular-nums">
                    {history.length} {history.length === 1 ? "event" : "events"}
                  </span>
                )}
              </div>

              {historyLoading ? (
                <p className="text-[14px] text-ink-secondary font-sans">Loading history...</p>
              ) : historyError ? (
                <p className="text-[14px] text-status-rejected font-sans">{historyError}</p>
              ) : history.length === 0 ? (
                <p className="text-[14px] text-ink-secondary font-sans">
                  No transitions recorded yet for this application.
                </p>
              ) : (
                <ol className="space-y-0">
                  {history.map((entry, idx) => {
                    const isLast = idx === history.length - 1;
                    const toMeta = STATUS_META[entry.toStatus] || { label: entry.toStatus };
                    const fromMeta = entry.fromStatus
                      ? STATUS_META[entry.fromStatus] || { label: entry.fromStatus }
                      : null;
                    const duration = idx > 0
                      ? formatStageDuration(history[idx - 1].changedAt, entry.changedAt)
                      : null;

                    return (
                      <li key={entry.id || `${entry.toStatus}-${idx}`} className="flex items-stretch gap-3.5">
                        {/* Shared flex column keeps dot and vertical line mathematically centered */}
                        <div className="flex flex-col items-center shrink-0 pt-1.5">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "w-2.5 h-2.5 rounded-full shrink-0",
                              STATUS_DOT_CLASS[entry.toStatus] || "bg-ink-secondary",
                              isLast && "ring-4 ring-surface-overlay/80"
                            )}
                          />
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="w-px flex-1 bg-border-primary/80 my-1.5 min-h-[20px]"
                            />
                          )}
                        </div>
                        <div className={cn("min-w-0 flex-1", !isLast && "pb-4")}>
                          <p className="text-[14px] font-sans text-ink leading-snug">
                            {fromMeta ? (
                              <>
                                <span className="text-ink-secondary">{fromMeta.label}</span>
                                <span className="text-border-primary mx-1.5" aria-hidden="true">→</span>
                                <span className="font-semibold">{toMeta.label}</span>
                              </>
                            ) : (
                              <>
                                <span className="text-ink-secondary">Added as </span>
                                <span className="font-semibold">{toMeta.label}</span>
                              </>
                            )}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 text-[13px] font-mono text-ink-secondary tabular-nums flex-wrap">
                            <span>{formatHistoryTimestamp(entry.changedAt)}</span>
                            {duration && (
                              <>
                                <span className="text-border-primary" aria-hidden="true">·</span>
                                <span>{duration} after prior</span>
                              </>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        )}
      </ModalContent>

      <ModalFooter className="flex-wrap gap-3">
        {isEditing ? (
          <>
            <span />
            <div className="flex items-center gap-2.5 ml-auto">
              <Button variant="ghost" onClick={handleCancelEdit} disabled={isSaving} className="text-[14px]">
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="edit-application-form"
                isLoading={isSaving}
                className="text-[14px]"
              >
                Save Changes
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 flex-wrap">
              {onJobDeleted &&
                (confirmDelete ? (
                  <>
                    <Button
                      variant="destructive"
                      size="md"
                      onClick={handleConfirmDelete}
                      isLoading={isDeleting}
                      className="text-[14px]"
                    >
                      Confirm Delete
                    </Button>
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => setConfirmDelete(false)}
                      disabled={isDeleting}
                      className="text-[14px] text-ink-secondary"
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={() => setConfirmDelete(true)}
                    className="text-[14px] text-status-rejected hover:bg-red/10"
                  >
                    Delete
                  </Button>
                ))}
              {onJobUpdated && !confirmDelete && (
                <Button variant="outline" size="md" onClick={handleEnterEdit} className="text-[14px]">
                  Edit Details
                </Button>
              )}
            </div>
            <Button variant="secondary" onClick={onClose} className="ml-auto text-[14px]">
              Close
            </Button>
          </>
        )}
      </ModalFooter>
    </Modal>
  );
}

export default JobDetailModal;
