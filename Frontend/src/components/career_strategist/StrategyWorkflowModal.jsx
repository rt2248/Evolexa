import React, { useState, useEffect } from "react";
import Button from "../shared/Button";
import SlidingTabs from "../shared/SlidingTabs";
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalContent,
  ModalFooter,
} from "../shared/Modal";
import {
  GOAL_STATUS_OPTIONS,
  MILESTONE_STATUS_OPTIONS,
} from "../../services/careerStrategyService";
import {
  isGoalOverdue,
  summarizeCareerOverview,
} from "../../utils/careerOverview";
import { cn } from "../../utils/cn";

const MODAL_TABS = [
  { value: "overview", label: "Overview" },
  { value: "workflows", label: "Workflows" },
  { value: "goals", label: "Goals" },
];

const WORKFLOW_LABELS = {
  transition_plan: "Transition Plan",
  interview_prep: "Interview Prep",
  skill_roadmap: "Skill Roadmap",
  application_strategy: "Application Strategy",
  custom: "Career Goal",
};

const CATEGORY_LABELS = {
  career_profile: "Career Profile",
  skills: "Recorded Skills",
  experience: "Work Experience",
  career_insights: "Career Insights",
  saved_jobs: "Saved & Tracked Jobs",
  job_matching: "Job Matching & Fit",
  resume_metadata: "Resume Metadata",
};

function emptyGoalDraft() {
  return {
    workflowType: "custom",
    title: "",
    targetRole: "",
    targetDate: "",
    summary: "",
    progressMetric: "",
    milestones: [],
  };
}

export default function StrategyWorkflowModal({
  isOpen,
  onClose,
  initialTab = "overview",
  initialWorkflowId = "transition_plan",
  workflows = [],
  goals = [],
  consentPermissions = {},
  isLoadingGoals = false,
  isPreparingWorkflow = false,
  isSavingGoal = false,
  mutatingGoalIds = {},
  error = null,
  activeConversationId = null,
  isTurnBusy = false,
  onPrepareWorkflow,
  onLaunchPromptInChat,
  onOpenConversation,
  onRefreshGoals,
  onConfirmSaveGoal,
  onUpdateGoal,
  onDeleteGoal,
  onAddMilestone,
  onUpdateMilestone,
  onDeleteMilestone,
  onOpenConsentSettings,
  onClearError,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(initialWorkflowId);
  const [targetRole, setTargetRole] = useState("");
  const [company, setCompany] = useState("");
  const [timeframe, setTimeframe] = useState("");
  const [focusNotes, setFocusNotes] = useState("");

  const [goalFilter, setGoalFilter] = useState("all");
  const [showGoalDraftForm, setShowGoalDraftForm] = useState(false);
  const [goalDraft, setGoalDraft] = useState(emptyGoalDraft());
  const [draftMilestoneInput, setDraftMilestoneInput] = useState("");
  const [inlineMilestoneByGoal, setInlineMilestoneByGoal] = useState({});
  const [confirmDeleteGoalId, setConfirmDeleteGoalId] = useState(null);
  const [editingGoalId, setEditingGoalId] = useState(null);
  const [editingGoalForm, setEditingGoalForm] = useState({
    title: "",
    targetRole: "",
    targetDate: "",
    progressMetric: "",
    summary: "",
  });

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (initialWorkflowId) setSelectedWorkflowId(initialWorkflowId);
      setEditingGoalId(null);
      setConfirmDeleteGoalId(null);
    }
  }, [isOpen, initialTab, initialWorkflowId]);

  const overview = summarizeCareerOverview(goals);
  const selectedWorkflow = workflows.find((w) => w.id === selectedWorkflowId) || workflows[0] || null;
  const missingCategories = selectedWorkflow
    ? (selectedWorkflow.recommendedCategories || []).filter((cat) => consentPermissions[cat] !== true)
    : [];
  const existingActiveForSelectedWorkflow = selectedWorkflow
    ? goals.find((g) => g.status === "active" && g.workflowType === selectedWorkflow.id) || null
    : null;

  const handleStartInChat = async () => {
    if (!selectedWorkflow || isTurnBusy) return;
    const prepared = await onPrepareWorkflow?.(selectedWorkflow.id, {
      targetRole,
      company,
      timeframe,
      focusNotes,
    });
    if (prepared?.prompt) {
      const titleHint = targetRole.trim()
        ? `${selectedWorkflow.shortLabel || selectedWorkflow.label}: ${targetRole.trim()}`
        : selectedWorkflow.label;
      onClose?.();
      await onLaunchPromptInChat?.(prepared.prompt, titleHint);
    }
  };

  const handleDraftGoalFromWorkflow = async () => {
    if (!selectedWorkflow) return;
    const prepared = await onPrepareWorkflow?.(selectedWorkflow.id, {
      targetRole,
      company,
      timeframe,
      focusNotes,
    });
    if (prepared?.suggestedGoalDraft) {
      const d = prepared.suggestedGoalDraft;
      setGoalDraft({
        workflowType: d.workflowType || selectedWorkflow.id,
        title: d.title || "",
        targetRole: d.targetRole || "",
        targetDate: "",
        summary: d.summary || "",
        progressMetric: d.progressMetric || "",
        milestones: Array.isArray(d.milestones) ? d.milestones.map((m) => ({ ...m, status: "pending" })) : [],
      });
      setShowGoalDraftForm(true);
      setActiveTab("goals");
    }
  };

  const handleAddDraftMilestone = () => {
    const trimmed = draftMilestoneInput.trim();
    if (!trimmed) return;
    setGoalDraft((prev) => ({
      ...prev,
      milestones: [...prev.milestones, { title: trimmed, status: "pending" }],
    }));
    setDraftMilestoneInput("");
  };

  const handleConfirmGoalSave = async (e) => {
    e?.preventDefault();
    if (!goalDraft.title.trim()) return;
    const saved = await onConfirmSaveGoal?.({
      workflowType: goalDraft.workflowType,
      title: goalDraft.title.trim(),
      targetRole: goalDraft.targetRole.trim() || null,
      targetDate: goalDraft.targetDate.trim() || null,
      summary: goalDraft.summary.trim() || null,
      progressMetric: goalDraft.progressMetric.trim() || null,
      conversationId: activeConversationId || null,
      milestones: goalDraft.milestones,
    });
    if (saved) {
      setGoalDraft(emptyGoalDraft());
      setShowGoalDraftForm(false);
    }
  };

  const startEditingGoal = (goal) => {
    setEditingGoalId(goal.id);
    setEditingGoalForm({
      title: goal.title || "",
      targetRole: goal.targetRole || "",
      targetDate: goal.targetDate || "",
      progressMetric: goal.progressMetric || "",
      summary: goal.summary || "",
    });
  };

  const handleSaveGoalEdit = async (e, goalId) => {
    e?.preventDefault();
    const trimmedTitle = editingGoalForm.title.trim();
    if (!trimmedTitle) return;
    const updated = await onUpdateGoal?.(goalId, {
      title: trimmedTitle,
      targetRole: editingGoalForm.targetRole.trim() || null,
      targetDate: editingGoalForm.targetDate.trim() || null,
      progressMetric: editingGoalForm.progressMetric.trim() || null,
      summary: editingGoalForm.summary.trim() || null,
    });
    if (updated) {
      setEditingGoalId(null);
    }
  };

  const handleDiscussGoalInChat = async (goal) => {
    if (isTurnBusy) return;
    const milestoneLines = (goal.milestones || [])
      .map((m) => `- [${m.status}] ${m.title}`)
      .join("\n");
    const prompt = [
      `Review my confirmed career goal: **${goal.title}** (${goal.progress?.completedMilestones || 0}/${goal.progress?.totalMilestones || 0} milestones completed, status: ${goal.status}).`,
      goal.targetRole ? `Target role: ${goal.targetRole}.` : null,
      goal.targetDate ? `Target date: ${goal.targetDate}.` : null,
      milestoneLines ? `Current milestones:\n${milestoneLines}` : null,
      "Please review progress, identify likely blockers, and suggest concrete next steps or refinements without changing saved records.",
    ]
      .filter(Boolean)
      .join("\n\n");
    onClose?.();
    await onLaunchPromptInChat?.(prompt, `Goal review: ${goal.title}`);
  };

  const handleAddInlineMilestone = async (goalId) => {
    const text = (inlineMilestoneByGoal[goalId] || "").trim();
    if (!text) return;
    const res = await onAddMilestone?.(goalId, { title: text, status: "pending" });
    if (res) {
      setInlineMilestoneByGoal((prev) => ({ ...prev, [goalId]: "" }));
    }
  };

  const filteredGoals =
    goalFilter === "all" ? goals : goals.filter((g) => g.status === goalFilter);

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl">
      <ModalHeader onClose={onClose}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full pr-6">
          <ModalTitle>Career Strategy Hub</ModalTitle>
          <SlidingTabs
            value={activeTab}
            onChange={(val) => {
              setActiveTab(val);
              onClearError?.();
            }}
            items={MODAL_TABS}
            ariaLabel="Career strategy hub section"
            size="sm"
          />
        </div>
      </ModalHeader>

      <ModalContent className="space-y-5 max-h-[68vh] overflow-y-auto custom-scrollbar">
        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red/10 border border-red/35 text-xs sm:text-sm text-red flex items-center justify-between gap-3"
          >
            <span>{error.message || "Unable to complete request."}</span>
            <div className="flex items-center gap-2 shrink-0">
              {onRefreshGoals && (
                <Button variant="outline" size="sm" onClick={onRefreshGoals}>
                  Refresh
                </Button>
              )}
              {onClearError && (
                <Button variant="ghost" size="sm" onClick={onClearError}>
                  Dismiss
                </Button>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: UNIFIED CAREER OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-ink-secondary">
                Persisted overview of your confirmed career goals, milestones, and active plans.
              </p>
              {onRefreshGoals && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onRefreshGoals}
                  disabled={isLoadingGoals}
                  className="text-xs h-7 px-2.5 shrink-0"
                >
                  {isLoadingGoals ? "Refreshing..." : "Refresh"}
                </Button>
              )}
            </div>

            {isLoadingGoals && goals.length === 0 ? (
              <div className="space-y-3" aria-busy="true" aria-label="Loading career overview">
                <div className="h-16 rounded-lg bg-surface-secondary/60 animate-pulse" />
                <div className="h-24 rounded-lg bg-surface-secondary/50 animate-pulse" />
              </div>
            ) : overview.totalGoals === 0 ? (
              <div className="py-10 px-4 text-center space-y-4 border-y border-border-subtle/60">
                <div className="space-y-1.5">
                  <p className="text-sm font-display font-semibold text-ink">
                    No active career plans yet
                  </p>
                  <p className="text-xs text-ink-secondary leading-relaxed max-w-md mx-auto">
                    Start a structured workflow to build a transition roadmap, interview plan, or skill sequence. Goals are saved only when you confirm them.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button variant="primary" size="sm" onClick={() => setActiveTab("workflows")}>
                    Explore Workflows
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setGoalDraft(emptyGoalDraft());
                      setShowGoalDraftForm(true);
                      setActiveTab("goals");
                    }}
                  >
                    Create Career Goal
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {/* Key Persisted Metrics Row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-border-subtle/60">
                  <div>
                    <span className="block text-[11px] font-mono text-ink-secondary uppercase tracking-wider">
                      Active Goals
                    </span>
                    <span className="block font-display text-2xl font-bold text-ink mt-0.5">
                      {overview.activeCount}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-mono text-ink-secondary uppercase tracking-wider">
                      Completed Goals
                    </span>
                    <span className="block font-display text-2xl font-bold text-ink mt-0.5">
                      {overview.completedCount}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-mono text-ink-secondary uppercase tracking-wider">
                      Milestones
                    </span>
                    <span className="block font-display text-2xl font-bold text-ink mt-0.5">
                      {overview.completedMilestones}/{overview.totalMilestones}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-mono text-ink-secondary uppercase tracking-wider">
                      Overdue Goals
                    </span>
                    <span
                      className={cn(
                        "block font-display text-2xl font-bold mt-0.5",
                        overview.overdueGoals.length > 0 ? "text-red" : "text-ink"
                      )}
                    >
                      {overview.overdueGoals.length}
                    </span>
                  </div>
                </div>

                {/* Overall Milestone Progress */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">Overall Milestone Progress</span>
                    <span className="font-mono text-ink-secondary">{overview.overallPercent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-secondary overflow-hidden">
                    <div
                      className="h-full bg-brand transition-all duration-300"
                      style={{ width: `${overview.overallPercent}%` }}
                    />
                  </div>
                </div>

                {/* Active Strategy Breakdown */}
                <div className="space-y-2">
                  <h3 className="text-xs font-mono text-ink-secondary uppercase tracking-wider">
                    Active Plans by Strategy
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {["transition_plan", "interview_prep", "skill_roadmap", "application_strategy"].map((wfId) => {
                      const count = overview.activePlansByType[wfId] || 0;
                      return (
                        <button
                          key={wfId}
                          type="button"
                          onClick={() => {
                            setSelectedWorkflowId(wfId);
                            setActiveTab("workflows");
                          }}
                          className="text-left px-3 py-2.5 rounded-lg border border-border-subtle/70 bg-surface-secondary/35 hover:bg-surface-elevated/70 hover:border-brand/45 transition-colors cursor-pointer"
                        >
                          <span className="block text-xs font-semibold text-ink">
                            {WORKFLOW_LABELS[wfId]}
                          </span>
                          <span className="block text-[11px] font-mono text-ink-secondary mt-0.5">
                            {count > 0 ? `${count} active` : "Start plan"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Upcoming & Incomplete Milestones */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono text-ink-secondary uppercase tracking-wider">
                      Next Up Milestones
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setGoalFilter("active");
                        setActiveTab("goals");
                      }}
                      className="text-xs font-medium text-brand hover:underline underline-offset-2 cursor-pointer"
                    >
                      Manage Goals
                    </button>
                  </div>

                  {overview.nextMilestones.length === 0 ? (
                    <p className="text-xs text-ink-secondary py-2">
                      No incomplete milestones on active goals.
                    </p>
                  ) : (
                    <div className="divide-y divide-border-subtle/50 border-y border-border-subtle/50">
                      {overview.nextMilestones.map((item) => (
                        <div
                          key={item.milestoneId}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="block font-medium text-ink truncate">
                              {item.milestoneTitle}
                            </span>
                            <span className="block text-[11px] text-ink-secondary mt-0.5">
                              {item.goalTitle}
                              {item.goalTargetDate ? ` · Due ${item.goalTargetDate}` : ""}
                              {item.isOverdue ? " · Overdue" : ""}
                              {item.milestoneStatus === "blocked" ? " · Blocked" : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {item.goalConversationId && onOpenConversation && (
                              <button
                                type="button"
                                onClick={() => onOpenConversation(item.goalConversationId)}
                                className="text-[11px] font-medium text-brand hover:underline underline-offset-2 cursor-pointer"
                              >
                                Open Thread
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setGoalFilter("active");
                                setActiveTab("goals");
                              }}
                              className="text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
                            >
                              Update
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: STRATEGY WORKFLOWS */}
        {activeTab === "workflows" && (
          <div className="space-y-5">
            <div className="divide-y divide-border-subtle/60 border-y border-border-subtle/60">
              {workflows.map((wf) => {
                const isSelected = wf.id === selectedWorkflow?.id;
                return (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => setSelectedWorkflowId(wf.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      "w-full text-left py-3.5 px-3 flex items-start justify-between gap-3 transition-colors cursor-pointer",
                      isSelected
                        ? "bg-surface-elevated/70 border-l-2 border-brand"
                        : "hover:bg-surface-secondary/45 border-l-2 border-transparent"
                    )}
                  >
                    <div className="space-y-1 min-w-0">
                      <span className="block text-sm font-display font-semibold text-ink">
                        {wf.label}
                      </span>
                      <span className="block text-xs text-ink-secondary leading-relaxed">
                        {wf.description}
                      </span>
                    </div>
                    {isSelected && (
                      <span className="text-[11px] font-mono text-brand font-medium shrink-0 mt-0.5">
                        Selected
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedWorkflow && (
              <div className="space-y-4">
                {existingActiveForSelectedWorkflow && (
                  <div className="px-3 py-2 rounded-md border border-border-primary bg-surface-secondary/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-ink-secondary">
                      Active plan already exists:{" "}
                      <span className="font-semibold text-ink">
                        {existingActiveForSelectedWorkflow.title}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setGoalFilter("active");
                        setActiveTab("goals");
                      }}
                      className="font-medium text-brand hover:underline underline-offset-2 cursor-pointer"
                    >
                      View Existing Goal
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="workflow-target-role" className="text-xs font-medium text-ink">
                      Target Role <span className="text-ink-secondary font-normal">(optional)</span>
                    </label>
                    <input
                      id="workflow-target-role"
                      type="text"
                      value={targetRole}
                      maxLength={120}
                      onChange={(e) => setTargetRole(e.target.value)}
                      placeholder="e.g. Senior Backend Engineer"
                      className="w-full h-9 px-3 text-sm bg-surface-secondary text-ink placeholder:text-ink-secondary/70 rounded-md border border-border-primary focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="workflow-company" className="text-xs font-medium text-ink">
                      Target Company <span className="text-ink-secondary font-normal">(optional)</span>
                    </label>
                    <input
                      id="workflow-company"
                      type="text"
                      value={company}
                      maxLength={120}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="e.g. Acme Systems"
                      className="w-full h-9 px-3 text-sm bg-surface-secondary text-ink placeholder:text-ink-secondary/70 rounded-md border border-border-primary focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="workflow-timeframe" className="text-xs font-medium text-ink">
                      Timeframe <span className="text-ink-secondary font-normal">(optional)</span>
                    </label>
                    <input
                      id="workflow-timeframe"
                      type="text"
                      value={timeframe}
                      maxLength={60}
                      onChange={(e) => setTimeframe(e.target.value)}
                      placeholder="e.g. Next 8 weeks"
                      className="w-full h-9 px-3 text-sm bg-surface-secondary text-ink placeholder:text-ink-secondary/70 rounded-md border border-border-primary focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="workflow-focus-notes" className="text-xs font-medium text-ink">
                      Priorities / Questions <span className="text-ink-secondary font-normal">(optional)</span>
                    </label>
                    <input
                      id="workflow-focus-notes"
                      type="text"
                      value={focusNotes}
                      maxLength={400}
                      onChange={(e) => setFocusNotes(e.target.value)}
                      placeholder="e.g. Focus on system design & STAR stories"
                      className="w-full h-9 px-3 text-sm bg-surface-secondary text-ink placeholder:text-ink-secondary/70 rounded-md border border-border-primary focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
                    />
                  </div>
                </div>

                {selectedWorkflow.id === "interview_prep" && Array.isArray(selectedWorkflow.stages) && (
                  <div className="pt-1 space-y-1.5">
                    <p className="text-xs font-medium text-ink">6-Stage Preparation Structure</p>
                    <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-ink-secondary list-decimal list-inside">
                      {selectedWorkflow.stages.map((stage) => (
                        <li key={stage}>{stage}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {missingCategories.length > 0 && (
                  <div className="pt-2 border-t border-border-subtle/50 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                    <span>
                      Disabled recommended categories:{" "}
                      <span className="font-mono text-ink">
                        {missingCategories.map((k) => CATEGORY_LABELS[k] || k).join(", ")}
                      </span>
                    </span>
                    {onOpenConsentSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose?.();
                          onOpenConsentSettings();
                        }}
                        className="font-medium text-brand hover:underline underline-offset-2 cursor-pointer"
                      >
                        Data Access Settings
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GOALS & MILESTONES */}
        {activeTab === "goals" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="goal-status-filter" className="text-xs text-ink-secondary">
                  Status
                </label>
                <select
                  id="goal-status-filter"
                  value={goalFilter}
                  onChange={(e) => setGoalFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs bg-surface-secondary text-ink rounded-md border border-border-primary focus:outline-none focus:border-brand/60"
                >
                  <option value="all">All ({goals.length})</option>
                  {GOAL_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st.charAt(0).toUpperCase() + st.slice(1)}
                    </option>
                  ))}
                </select>
                {onRefreshGoals && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onRefreshGoals}
                    disabled={isLoadingGoals}
                    className="h-8 px-2 text-xs"
                  >
                    Refresh
                  </Button>
                )}
              </div>

              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setGoalDraft(emptyGoalDraft());
                  setShowGoalDraftForm((prev) => !prev);
                }}
              >
                {showGoalDraftForm ? "Close Draft" : "New Career Goal"}
              </Button>
            </div>

            {showGoalDraftForm && (
              <form
                onSubmit={handleConfirmGoalSave}
                className="p-4 rounded-lg bg-surface-secondary/50 border border-border-primary space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-display font-semibold text-ink">
                    Confirm New Career Goal
                  </h3>
                  <span className="text-[11px] font-mono text-ink-secondary">
                    Draft — not saved until confirmed
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="draft-goal-title" className="text-xs font-medium text-ink">
                      Goal Title
                    </label>
                    <input
                      id="draft-goal-title"
                      type="text"
                      required
                      maxLength={160}
                      value={goalDraft.title}
                      onChange={(e) => setGoalDraft((p) => ({ ...p, title: e.target.value }))}
                      placeholder="e.g. Transition to Senior Backend Engineer"
                      className="w-full h-9 px-3 text-sm bg-surface-primary text-ink rounded-md border border-border-primary focus:outline-none focus:border-brand/60"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="draft-goal-role" className="text-xs font-medium text-ink">
                      Target Role
                    </label>
                    <input
                      id="draft-goal-role"
                      type="text"
                      maxLength={120}
                      value={goalDraft.targetRole}
                      onChange={(e) => setGoalDraft((p) => ({ ...p, targetRole: e.target.value }))}
                      className="w-full h-9 px-3 text-sm bg-surface-primary text-ink rounded-md border border-border-primary focus:outline-none focus:border-brand/60"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="draft-goal-date" className="text-xs font-medium text-ink">
                      Target Date
                    </label>
                    <input
                      id="draft-goal-date"
                      type="date"
                      value={goalDraft.targetDate}
                      onChange={(e) => setGoalDraft((p) => ({ ...p, targetDate: e.target.value }))}
                      className="w-full h-9 px-3 text-sm bg-surface-primary text-ink rounded-md border border-border-primary focus:outline-none focus:border-brand/60"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="draft-goal-metric" className="text-xs font-medium text-ink">
                      Progress Indicator
                    </label>
                    <input
                      id="draft-goal-metric"
                      type="text"
                      maxLength={240}
                      value={goalDraft.progressMetric}
                      onChange={(e) => setGoalDraft((p) => ({ ...p, progressMetric: e.target.value }))}
                      placeholder="e.g. 6 interview stages completed with mock feedback"
                      className="w-full h-9 px-3 text-sm bg-surface-primary text-ink rounded-md border border-border-primary focus:outline-none focus:border-brand/60"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <p className="text-xs font-medium text-ink">Milestones</p>
                  {goalDraft.milestones.length > 0 && (
                    <ul className="space-y-1.5">
                      {goalDraft.milestones.map((ms, idx) => (
                        <li
                          key={`${ms.title}-${idx}`}
                          className="flex items-center justify-between gap-2 text-xs text-ink"
                        >
                          <span className="truncate">{idx + 1}. {ms.title}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setGoalDraft((prev) => ({
                                ...prev,
                                milestones: prev.milestones.filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-ink-secondary hover:text-red cursor-pointer shrink-0"
                            aria-label={`Remove milestone ${ms.title}`}
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draftMilestoneInput}
                      maxLength={160}
                      onChange={(e) => setDraftMilestoneInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddDraftMilestone();
                        }
                      }}
                      placeholder="Add a milestone..."
                      className="flex-1 h-8 px-2.5 text-xs bg-surface-primary text-ink rounded-md border border-border-primary focus:outline-none focus:border-brand/60"
                    />
                    <Button type="button" variant="outline" size="sm" onClick={handleAddDraftMilestone}>
                      Add
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowGoalDraftForm(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    isLoading={isSavingGoal}
                    disabled={isSavingGoal || !goalDraft.title.trim()}
                  >
                    Confirm &amp; Save Goal
                  </Button>
                </div>
              </form>
            )}

            {isLoadingGoals ? (
              <div className="space-y-3" aria-busy="true" aria-label="Loading career goals">
                <div className="h-20 rounded-lg bg-surface-secondary/60 animate-pulse" />
                <div className="h-20 rounded-lg bg-surface-secondary/50 animate-pulse" />
              </div>
            ) : filteredGoals.length === 0 ? (
              <div className="py-10 text-center space-y-2 border-y border-border-subtle/50">
                <p className="text-sm font-medium text-ink">No saved career goals yet</p>
                <p className="text-xs text-ink-secondary leading-relaxed max-w-md mx-auto">
                  Draft a goal from a Strategy Workflow or create one manually. Goals are persisted only after you confirm them.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border-subtle/70 border-y border-border-subtle/60">
                {filteredGoals.map((goal) => {
                  const isMutating = Boolean(mutatingGoalIds[goal.id]);
                  const completed = goal.progress?.completedMilestones || 0;
                  const total = goal.progress?.totalMilestones || 0;
                  const pct = goal.progress?.completionPercent || 0;
                  const overdue = isGoalOverdue(goal);
                  const isEditingThis = editingGoalId === goal.id;

                  return (
                    <div key={goal.id} className="py-4 space-y-3">
                      {isEditingThis ? (
                        <form
                          onSubmit={(e) => handleSaveGoalEdit(e, goal.id)}
                          className="p-3.5 rounded-lg bg-surface-secondary/50 border border-border-primary space-y-3"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="sm:col-span-2 space-y-1">
                              <label htmlFor={`edit-goal-title-${goal.id}`} className="text-xs font-medium text-ink">Title</label>
                              <input
                                id={`edit-goal-title-${goal.id}`}
                                type="text"
                                required
                                maxLength={160}
                                value={editingGoalForm.title}
                                onChange={(e) => setEditingGoalForm((p) => ({ ...p, title: e.target.value }))}
                                className="w-full h-8 px-2.5 text-sm bg-surface-primary text-ink rounded border border-border-primary"
                              />
                            </div>
                            <div className="space-y-1">
                              <label htmlFor={`edit-goal-role-${goal.id}`} className="text-xs font-medium text-ink">Target Role</label>
                              <input
                                id={`edit-goal-role-${goal.id}`}
                                type="text"
                                maxLength={120}
                                value={editingGoalForm.targetRole}
                                onChange={(e) => setEditingGoalForm((p) => ({ ...p, targetRole: e.target.value }))}
                                className="w-full h-8 px-2.5 text-xs bg-surface-primary text-ink rounded border border-border-primary"
                              />
                            </div>
                            <div className="space-y-1">
                              <label htmlFor={`edit-goal-date-${goal.id}`} className="text-xs font-medium text-ink">Target Date</label>
                              <input
                                id={`edit-goal-date-${goal.id}`}
                                type="date"
                                value={editingGoalForm.targetDate}
                                onChange={(e) => setEditingGoalForm((p) => ({ ...p, targetDate: e.target.value }))}
                                className="w-full h-8 px-2.5 text-xs bg-surface-primary text-ink rounded border border-border-primary"
                              />
                            </div>
                            <div className="sm:col-span-2 space-y-1">
                              <label htmlFor={`edit-goal-metric-${goal.id}`} className="text-xs font-medium text-ink">Progress Indicator</label>
                              <input
                                id={`edit-goal-metric-${goal.id}`}
                                type="text"
                                maxLength={240}
                                value={editingGoalForm.progressMetric}
                                onChange={(e) => setEditingGoalForm((p) => ({ ...p, progressMetric: e.target.value }))}
                                className="w-full h-8 px-2.5 text-xs bg-surface-primary text-ink rounded border border-border-primary"
                              />
                            </div>
                            <div className="sm:col-span-2 space-y-1">
                              <label htmlFor={`edit-goal-summary-${goal.id}`} className="text-xs font-medium text-ink">Summary</label>
                              <textarea
                                id={`edit-goal-summary-${goal.id}`}
                                rows={2}
                                maxLength={1000}
                                value={editingGoalForm.summary}
                                onChange={(e) => setEditingGoalForm((p) => ({ ...p, summary: e.target.value }))}
                                className="w-full px-2.5 py-1.5 text-xs bg-surface-primary text-ink rounded border border-border-primary"
                              />
                            </div>
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingGoalId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="submit"
                              variant="primary"
                              size="sm"
                              disabled={isMutating || !editingGoalForm.title.trim()}
                            >
                              Save Changes
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-display font-semibold text-ink">
                                {goal.title}
                              </h3>
                              <span className="text-[11px] font-mono text-ink-secondary">
                                {WORKFLOW_LABELS[goal.workflowType] || "Goal"}
                              </span>
                              {overdue && (
                                <span className="text-[11px] font-mono font-medium text-red">
                                  Overdue
                                </span>
                              )}
                            </div>
                            {(goal.targetRole || goal.targetDate) && (
                              <p className="text-xs text-ink-secondary">
                                {goal.targetRole ? `Target: ${goal.targetRole}` : ""}
                                {goal.targetRole && goal.targetDate ? " · " : ""}
                                {goal.targetDate ? `Due ${goal.targetDate}` : ""}
                              </p>
                            )}
                            {goal.summary && (
                              <p className="text-xs text-ink-secondary leading-relaxed">
                                {goal.summary}
                              </p>
                            )}
                            {goal.progressMetric && (
                              <p className="text-xs text-ink-secondary">
                                Metric: {goal.progressMetric}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <select
                              aria-label={`Status for ${goal.title}`}
                              value={goal.status}
                              disabled={isMutating}
                              onChange={(e) => onUpdateGoal?.(goal.id, { status: e.target.value })}
                              className="h-7 px-2 text-xs bg-surface-secondary text-ink rounded border border-border-primary focus:outline-none"
                            >
                              {GOAL_STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st}>
                                  {st.charAt(0).toUpperCase() + st.slice(1)}
                                </option>
                              ))}
                            </select>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isMutating}
                              onClick={() => startEditingGoal(goal)}
                              className="h-7 text-xs px-2"
                            >
                              Edit
                            </Button>
                            {goal.conversationId && onOpenConversation && (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => onOpenConversation(goal.conversationId)}
                                className="h-7 text-xs px-2 text-brand"
                              >
                                Open Thread
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isMutating || isTurnBusy}
                              title={isTurnBusy ? "Wait for the active advisor response to finish" : undefined}
                              onClick={() => handleDiscussGoalInChat(goal)}
                              className="h-7 text-xs px-2.5"
                            >
                              Discuss
                            </Button>
                            {confirmDeleteGoalId === goal.id ? (
                              <Button
                                variant="destructive"
                                size="sm"
                                disabled={isMutating}
                                onClick={async () => {
                                  await onDeleteGoal?.(goal.id);
                                  setConfirmDeleteGoalId(null);
                                }}
                                className="h-7 text-xs px-2"
                              >
                                Confirm Delete
                              </Button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteGoalId(goal.id)}
                                disabled={isMutating}
                                aria-label={`Delete goal ${goal.title}`}
                                className="text-xs text-ink-secondary hover:text-red px-1.5 py-1 cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono text-ink-secondary">
                          <span>{total > 0 ? `${completed} / ${total} milestones` : "No milestones yet"}</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-secondary overflow-hidden">
                          <div
                            className="h-full bg-brand transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5 pl-2 border-l border-border-subtle/70">
                        {(goal.milestones || []).map((ms) => (
                          <div
                            key={ms.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  "font-medium",
                                  ms.status === "completed" ? "line-through text-ink-secondary" : "text-ink"
                                )}
                              >
                                {ms.title}
                              </span>
                              {ms.successCriteria && (
                                <span className="block text-[11px] text-ink-secondary">
                                  {ms.successCriteria}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <select
                                aria-label={`Milestone status for ${ms.title}`}
                                value={ms.status}
                                disabled={isMutating}
                                onChange={(e) =>
                                  onUpdateMilestone?.(goal.id, ms.id, { status: e.target.value })
                                }
                                className="h-6 px-1.5 text-[11px] font-mono bg-surface-secondary text-ink rounded border border-border-subtle/80"
                              >
                                {MILESTONE_STATUS_OPTIONS.map((st) => (
                                  <option key={st} value={st}>
                                    {st.replace("_", " ")}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => onDeleteMilestone?.(goal.id, ms.id)}
                                aria-label={`Remove milestone ${ms.title}`}
                                className="text-[11px] text-ink-secondary hover:text-red cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}

                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            maxLength={160}
                            value={inlineMilestoneByGoal[goal.id] || ""}
                            onChange={(e) =>
                              setInlineMilestoneByGoal((prev) => ({
                                ...prev,
                                [goal.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddInlineMilestone(goal.id);
                              }
                            }}
                            placeholder="Add milestone..."
                            className="flex-1 h-7 px-2.5 text-xs bg-surface-secondary text-ink rounded border border-border-subtle/80 focus:outline-none focus:border-brand/60"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isMutating || !(inlineMilestoneByGoal[goal.id] || "").trim()}
                            onClick={() => handleAddInlineMilestone(goal.id)}
                            className="h-7 text-xs px-2.5"
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </ModalContent>

      <ModalFooter className="flex flex-wrap items-center justify-between gap-2">
        {activeTab === "workflows" ? (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDraftGoalFromWorkflow}
              isLoading={isPreparingWorkflow}
              disabled={isPreparingWorkflow || !selectedWorkflow}
            >
              Preview &amp; Confirm Goal
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleStartInChat}
                isLoading={isPreparingWorkflow}
                disabled={isPreparingWorkflow || isTurnBusy || !selectedWorkflow}
                title={isTurnBusy ? "Wait for the active advisor response to finish" : undefined}
              >
                {isTurnBusy ? "Reply in progress..." : "Start in Chat"}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-end gap-2 w-full">
            <Button variant="outline" size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        )}
      </ModalFooter>
    </Modal>
  );
}
