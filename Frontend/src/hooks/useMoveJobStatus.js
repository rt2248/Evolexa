import { useCallback } from "react";
import { useToast } from "./useToast";
import { getApiUrl } from "../utils/config";
import { getLocalDateString } from "../utils/formatDate";
import { STATUS_META } from "../constants/jobStatus";

/**
 * Shared optimistic job status transition hook with backend PATCH persistence,
 * rollback on error, and toast feedback.
 */
export function useMoveJobStatus({ jobs, setJobs, onMoved, showSuccessToast = false }) {
  const toast = useToast();

  return useCallback(
    async (targetStatus, jobId) => {
      if (!jobId || !targetStatus) return;

      const currentJob = jobs.find((j) => String(j.id) === String(jobId));
      if (!currentJob || currentJob.status === targetStatus) return;

      const previousJobs = [...jobs];
      const nowIso = new Date().toISOString();

      // Optimistic update
      setJobs((prevJobs) =>
        prevJobs.map((j) =>
          String(j.id) === String(jobId)
            ? {
                ...j,
                status: targetStatus,
                updatedAt: nowIso,
                appliedDate:
                  j.status === "saved" && targetStatus === "applied" && !j.appliedDate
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
          setJobs(previousJobs);
          toast.error(data.message || "Failed to update application status");
          return;
        }

        if (data.job) {
          setJobs((prevJobs) =>
            prevJobs.map((j) => (String(j.id) === String(jobId) ? { ...j, ...data.job } : j))
          );
        }
        if (showSuccessToast) {
          const label = STATUS_META[targetStatus]?.label || targetStatus;
          toast.success(`Moved ${currentJob.company} to ${label}`);
        }
        onMoved?.(data.job);
      } catch (err) {
        console.error("Error updating job status:", err);
        setJobs(previousJobs);
        toast.error("Network error while updating status");
      }
    },
    [jobs, setJobs, onMoved, showSuccessToast, toast]
  );
}
