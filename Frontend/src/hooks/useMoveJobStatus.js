import { useCallback } from "react";
import { useToast } from "./useToast";
import { getApiUrl } from "../utils/config";

/**
 * Shared optimistic job status transition hook with backend PATCH persistence,
 * rollback on error, and toast feedback.
 */
export function useMoveJobStatus({ jobs, setJobs, onMoved }) {
  const toast = useToast();

  return useCallback(
    async (targetStatus, jobId) => {
      if (!jobId || !targetStatus) return;

      const currentJob = jobs.find((j) => String(j.id) === String(jobId));
      if (!currentJob || currentJob.status === targetStatus) return;

      const previousJobs = [...jobs];

      // Optimistic update
      setJobs((prevJobs) =>
        prevJobs.map((j) =>
          String(j.id) === String(jobId)
            ? {
                ...j,
                status: targetStatus,
                appliedDate:
                  j.status === "saved" && targetStatus === "applied" && !j.appliedDate
                    ? new Date().toISOString().split("T")[0]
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
        onMoved?.(data.job);
      } catch (err) {
        console.error("Error updating job status:", err);
        setJobs(previousJobs);
        toast.error("Network error while updating status");
      }
    },
    [jobs, setJobs, onMoved, toast]
  );
}
