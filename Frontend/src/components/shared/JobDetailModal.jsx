import React from "react";
import StatusBadge from "../applications_page/StatusBadge";
import JobTypeBadge from "./JobTypeBadge";
import Modal, { ModalHeader, ModalTitle, ModalContent, ModalFooter } from "./Modal";
import Button from "./Button";
import { formatDate } from "../../utils/formatDate";
import { formatCompensation } from "../../utils/formatCompensation";

const WORK_MODE_LABELS = {
    remote: "Remote",
    onsite: "Onsite",
    hybrid: "Hybrid",
};

function JobDetailModal({ job, onClose }) {
    if (!job) return null;

    const compensation = formatCompensation(job);

    return (
        <Modal isOpen={Boolean(job)} onClose={onClose} size="lg">
            <ModalHeader onClose={onClose}>
                <ModalTitle>{job.role}</ModalTitle>
                <div className="flex items-center gap-2 text-sm sm:text-base font-sans mt-1.5 text-muted flex-wrap">
                    <span className="text-ink-secondary font-medium">{job.company}</span>
                    <span className="text-border-primary/80">·</span>
                    <StatusBadge status={job.status} className="text-xs sm:text-sm" />
                    <span className="text-border-primary/80">·</span>
                    <JobTypeBadge jobType={job.jobType} />
                </div>
            </ModalHeader>

            <ModalContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl glass-well text-sm">
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">Work Mode</p>
                        <p className="text-ink font-medium text-sm sm:text-base mt-1">{job.workMode ? WORK_MODE_LABELS[job.workMode] : "—"}</p>
                    </div>
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">Compensation</p>
                        <p className="text-cyan font-mono font-bold text-sm sm:text-base mt-1">{compensation || "—"}</p>
                    </div>
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">Applied Date</p>
                        <p className="text-ink text-sm sm:text-base mt-1">{job.status === "saved" ? "Not applied yet" : formatDate(job.appliedDate)}</p>
                    </div>
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">Deadline</p>
                        <p className="text-ink font-mono font-medium text-sm sm:text-base mt-1">{formatDate(job.deadline)}</p>
                    </div>
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">Resume Version</p>
                        <p className="text-ink font-medium text-sm sm:text-base mt-1">{job.resumeUsed || "—"}</p>
                    </div>
                    <div>
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">Job Link</p>
                        {job.link ? (
                            <a
                                href={job.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-brand hover:underline mt-1 inline-flex items-center gap-1.5 font-medium text-sm sm:text-base truncate"
                            >
                                <span>View posting</span>
                                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                </svg>
                            </a>
                        ) : (
                            <p className="text-ink text-sm sm:text-base mt-1">—</p>
                        )}
                    </div>
                </div>

                {job.notes && (
                    <div className="mt-5 p-4 rounded-xl glass-well">
                        <p className="text-ink-secondary text-xs font-sans font-semibold uppercase tracking-wider">Notes & Comments</p>
                        <p className="text-ink text-sm sm:text-base mt-1.5 leading-relaxed font-sans whitespace-pre-wrap">{job.notes}</p>
                    </div>
                )}
            </ModalContent>

            <ModalFooter>
                <Button variant="secondary" onClick={onClose}>
                    Close
                </Button>
            </ModalFooter>
        </Modal>
    );
}

export default JobDetailModal;