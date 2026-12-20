/**
 * Pure presentation-layer aggregation helpers for the Career Overview tab.
 * Aggregates ONLY existing persisted career goals and milestones without
 * introducing a second scoring or analysis engine.
 */

export function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function isGoalOverdue(goal, todayIso = getTodayIsoDate()) {
  if (!goal || goal.status !== "active" || !goal.targetDate) {
    return false;
  }
  return String(goal.targetDate).slice(0, 10) < todayIso;
}

export function summarizeCareerOverview(goals = [], todayIso = getTodayIsoDate()) {
  const safeGoals = Array.isArray(goals) ? goals : [];

  let activeCount = 0;
  let completedCount = 0;
  let pausedCount = 0;
  let archivedCount = 0;
  let totalMilestones = 0;
  let completedMilestones = 0;

  const overdueGoals = [];
  const activePlansByType = {};
  const nextMilestones = [];

  for (const goal of safeGoals) {
    if (!goal || typeof goal !== "object") continue;

    if (goal.status === "active") {
      activeCount += 1;
      const wf = goal.workflowType || "custom";
      activePlansByType[wf] = (activePlansByType[wf] || 0) + 1;
      if (isGoalOverdue(goal, todayIso)) {
        overdueGoals.push(goal);
      }
    } else if (goal.status === "completed") {
      completedCount += 1;
    } else if (goal.status === "paused") {
      pausedCount += 1;
    } else if (goal.status === "archived") {
      archivedCount += 1;
    }

    const msList = Array.isArray(goal.milestones) ? goal.milestones : [];
    for (const ms of msList) {
      if (!ms || typeof ms !== "object") continue;
      if (goal.status !== "archived") {
        totalMilestones += 1;
        if (ms.status === "completed") {
          completedMilestones += 1;
        }
      }
      if (goal.status === "active" && ms.status !== "completed") {
        nextMilestones.push({
          milestoneId: ms.id,
          milestoneTitle: ms.title,
          milestoneStatus: ms.status,
          milestoneStage: ms.stage || null,
          goalId: goal.id,
          goalTitle: goal.title,
          goalWorkflowType: goal.workflowType || "custom",
          goalTargetDate: goal.targetDate || null,
          goalConversationId: goal.conversationId || null,
          isOverdue: isGoalOverdue(goal, todayIso),
        });
      }
    }
  }

  // Prioritize overdue first, then blocked / in_progress, then earliest due date
  const statusRank = { blocked: 0, in_progress: 1, pending: 2 };
  nextMilestones.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    const rankDiff = (statusRank[a.milestoneStatus] ?? 3) - (statusRank[b.milestoneStatus] ?? 3);
    if (rankDiff !== 0) return rankDiff;
    if (a.goalTargetDate && b.goalTargetDate) {
      return a.goalTargetDate.localeCompare(b.goalTargetDate);
    }
    if (a.goalTargetDate) return -1;
    if (b.goalTargetDate) return 1;
    return 0;
  });

  const overallPercent =
    totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : 0;

  return {
    activeCount,
    completedCount,
    pausedCount,
    archivedCount,
    totalGoals: safeGoals.length,
    totalMilestones,
    completedMilestones,
    overallPercent,
    overdueGoals,
    activePlansByType,
    nextMilestones: nextMilestones.slice(0, 6),
  };
}
