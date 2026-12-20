import { useState, useRef, useCallback, useEffect } from "react";
import {
  STRATEGY_WORKFLOW_CATALOG,
  listStrategyWorkflows,
  prepareStrategyWorkflow,
  listCareerGoals,
  createCareerGoal,
  updateCareerGoal,
  deleteCareerGoal,
  addGoalMilestone,
  updateGoalMilestone,
  deleteGoalMilestone,
} from "../services/careerStrategyService.js";

/**
 * Coordinates structured Career Strategy workflows and user-confirmed career goals/milestones.
 * Never persists goals automatically — createGoal requires explicit confirmation.
 */
export function useCareerStrategy({ onUnauthorized } = {}) {
  const [workflows, setWorkflows] = useState(STRATEGY_WORKFLOW_CATALOG);
  const [goals, setGoals] = useState([]);
  const [isLoadingGoals, setIsLoadingGoals] = useState(false);
  const [isPreparingWorkflow, setIsPreparingWorkflow] = useState(false);
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [mutatingGoalIds, setMutatingGoalIds] = useState({});
  const [error, setError] = useState(null);
  const [preparedPreview, setPreparedPreview] = useState(null);

  const isMountedRef = useRef(true);
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadGoals = useCallback(async ({ status } = {}) => {
    setIsLoadingGoals(true);
    setError(null);
    try {
      const [wfList, goalRes] = await Promise.all([
        listStrategyWorkflows({ onUnauthorized: onUnauthorizedRef.current }).catch(
          () => STRATEGY_WORKFLOW_CATALOG
        ),
        listCareerGoals({ status, onUnauthorized: onUnauthorizedRef.current }),
      ]);
      if (!isMountedRef.current) return null;
      if (Array.isArray(wfList) && wfList.length > 0) setWorkflows(wfList);
      setGoals(Array.isArray(goalRes?.goals) ? goalRes.goals : []);
      setIsLoadingGoals(false);
      return goalRes;
    } catch (err) {
      if (!isMountedRef.current || err?.isAborted) return null;
      setError(err);
      setIsLoadingGoals(false);
      return null;
    }
  }, []);

  const prepareWorkflow = useCallback(async (workflowType, inputs = {}) => {
    setIsPreparingWorkflow(true);
    setError(null);
    try {
      const prepared = await prepareStrategyWorkflow({
        workflowType,
        inputs,
        onUnauthorized: onUnauthorizedRef.current,
      });
      if (!isMountedRef.current) return null;
      setPreparedPreview(prepared);
      return prepared;
    } catch (err) {
      if (!isMountedRef.current || err?.isAborted) return null;
      setError(err);
      return null;
    } finally {
      if (isMountedRef.current) setIsPreparingWorkflow(false);
    }
  }, []);

  const confirmAndSaveGoal = useCallback(async (draftGoal) => {
    setIsSavingGoal(true);
    setError(null);
    try {
      const saved = await createCareerGoal({
        goal: { ...draftGoal, confirmed: true },
        onUnauthorized: onUnauthorizedRef.current,
      });
      if (!isMountedRef.current) return null;
      setGoals((prev) => [saved, ...prev]);
      return saved;
    } catch (err) {
      if (!isMountedRef.current) return null;
      setError(err);
      return null;
    } finally {
      if (isMountedRef.current) setIsSavingGoal(false);
    }
  }, []);

  const mutateGoal = useCallback(async (goalId, fn) => {
    setError(null);
    setMutatingGoalIds((prev) => ({ ...prev, [goalId]: true }));
    try {
      const updated = await fn();
      if (!isMountedRef.current) return null;
      if (updated === null) {
        setGoals((prev) => prev.filter((g) => g.id !== goalId));
      } else {
        setGoals((prev) => prev.map((g) => (g.id === goalId ? updated : g)));
      }
      return updated;
    } catch (err) {
      if (!isMountedRef.current) return null;
      setError(err);
      return null;
    } finally {
      if (isMountedRef.current) {
        setMutatingGoalIds((prev) => {
          const next = { ...prev };
          delete next[goalId];
          return next;
        });
      }
    }
  }, []);

  const updateGoal = useCallback(
    (goalId, patch) =>
      mutateGoal(goalId, () =>
        updateCareerGoal({ goalId, patch, onUnauthorized: onUnauthorizedRef.current })
      ),
    [mutateGoal]
  );

  const removeGoal = useCallback(
    (goalId) =>
      mutateGoal(goalId, async () => {
        await deleteCareerGoal({ goalId, onUnauthorized: onUnauthorizedRef.current });
        return null;
      }),
    [mutateGoal]
  );

  const addMilestone = useCallback(
    (goalId, milestone) =>
      mutateGoal(goalId, () =>
        addGoalMilestone({ goalId, milestone, onUnauthorized: onUnauthorizedRef.current })
      ),
    [mutateGoal]
  );

  const updateMilestone = useCallback(
    (goalId, milestoneId, patch) =>
      mutateGoal(goalId, () =>
        updateGoalMilestone({
          goalId,
          milestoneId,
          patch,
          onUnauthorized: onUnauthorizedRef.current,
        })
      ),
    [mutateGoal]
  );

  const removeMilestone = useCallback(
    (goalId, milestoneId) =>
      mutateGoal(goalId, () =>
        deleteGoalMilestone({
          goalId,
          milestoneId,
          onUnauthorized: onUnauthorizedRef.current,
        })
      ),
    [mutateGoal]
  );

  const activeGoalsCount = goals.filter((g) => g.status === "active").length;

  return {
    workflows,
    goals,
    activeGoalsCount,
    preparedPreview,
    isLoadingGoals,
    isPreparingWorkflow,
    isSavingGoal,
    mutatingGoalIds,
    error,
    loadGoals,
    prepareWorkflow,
    confirmAndSaveGoal,
    updateGoal,
    removeGoal,
    addMilestone,
    updateMilestone,
    removeMilestone,
    clearError: () => setError(null),
  };
}

export default useCareerStrategy;
