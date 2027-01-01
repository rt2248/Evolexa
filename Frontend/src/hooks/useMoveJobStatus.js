import { useCallback, useRef } from "react";
import { useToast } from "./useToast";
import { getApiUrl } from "../utils/config";
import { getLocalDateString } from "../utils/formatDate";
import { STATUS_META } from "../constants/jobStatus";

/**
 * Shared optimistic job status transition hook with backend PATCH persistence,
 * rollback on error, and toast feedback with one-click Undo.
 */
export function useMoveJobStatus({ jobs, setJobs, onMoved, showSuccessToast = false }) {
  const toast = useToast();
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  return useCallback(
    async (targetStatus, jobId, options = {}) => {
      if (!jobId || !targetStatus) return;

      const list = jobsRef.current || [];
      const currentJob = list.find((j) => String(j.id) === String(jobId));
      if (!currentJob || currentJob.status === targetStatus) return;

      const previousStatus = currentJob.status;
      const previousAppliedDate = currentJob.appliedDate;
      const previousSnapshot = [...list];
      const nowIso = new Date().toISOString();
      const isUndo = Boolean(options.isUndo);

      // Optimistic update
      setJobs((prevJobs) =>
        prevJobs.map((j) =>
          String(j.id) === String(jobId)
            ? {
                ...j,
                status: targetStatus,
                updatedAt: nowIso,
                appliedDate: isUndo
                  ? previousAppliedDate
                  : j.status === "saved" && targetStatus === "applied" && !j.appliedDate
                  ? getLocalDateString()
                  : j.appliedDate,
              }
            : j
        )
      );

      const token = localStorage.getItem("token");
      if (!token) return;

      try {
        const response = await fetch(getApiUrl(`/api/jobs/${jobId}/status`), {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: targetStatus }),
        });

        const data = await response.json();

        if (!response.ok) {
          setJobs(previousSnapshot);
          toast.error(data.message || "Failed to update application status");
          return;
        }

        if (data.job) {
          setJobs((prevJobs) =>
            prevJobs.map((j) => (String(j.id) === String(jobId) ? { ...j, ...data.job } : j))
          );
        }

        if (showSuccessToast && !isUndo) {
          const targetLabel = STATUS_META[targetStatus]?.label || targetStatus;
          toast.success(`Moved ${currentJob.company} to ${targetLabel}`, {
            action: {
              label: "Undo",
              onClick: async () => {
                // Revert status (and auto-stamped appliedDate if it was newly set)
                if (previousStatus === "saved" && targetStatus === "applied" && !previousAppliedDate) {
                  try {
                    const undoRes = await fetch(getApiUrl(`/api/jobs/${jobId}`), {
                      method: "PATCH",
                      headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                      },
                      body: JSON.stringify({ status: previousStatus, appliedDate: null }),
                    });
                    const undoData = await undoRes.json();
                    if (undoRes.ok && undoData.job) {
                      setJobs((prevJobs) =>
                        prevJobs.map((j) => (String(j.id) === String(jobId) ? { ...j, ...undoData.job } : j))
                      );
                      toast.info(`Restored ${currentJob.company} to ${STATUS_META[previousStatus]?.label || previousStatus}`);
                      onMoved?.(undoData.job);
                      return;
                    }
                  } catch {
                    // Fall through to standard status revert
                  }
                }
                const res = await fetch(getApiUrl(`/api/jobs/${jobId}/status`), {
                  method: "PATCH",
                  headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({ status: previousStatus }),
                }).catch(() => null);
                if (!res || !res.ok) {
                  toast.error("Could not undo stage change");
                  return;
                }
                const undoData = await res.json();
                if (undoData.job) {
                  setJobs((prevJobs) =>
                    prevJobs.map((j) => (String(j.id) === String(jobId) ? { ...j, ...undoData.job } : j))
                  );
                }
                toast.info(`Restored ${currentJob.company} to ${STATUS_META[previousStatus]?.label || previousStatus}`);
                onMoved?.(undoData.job);
              },
            },
          });
        }
        onMoved?.(data.job);
      } catch (err) {
        console.error("Error updating job status:", err);
        setJobs(previousSnapshot);
        toast.error("Network error while updating status");
      }
    },
    [setJobs, onMoved, showSuccessToast, toast]
  );
}
