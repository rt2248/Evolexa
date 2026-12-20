import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import useCareerChat, { ACTIVE_TURN_PHASES } from "../../hooks/useCareerChat";
import useCareerContextConsent from "../../hooks/useCareerContextConsent";
import useCareerStrategy from "../../hooks/useCareerStrategy";
import ConversationSidebar from "./ConversationSidebar";
import ChatMessageThread from "./ChatMessageThread";
import ChatComposer from "./ChatComposer";
import ContextConsentModal from "./ContextConsentModal";
import StrategyWorkflowModal from "./StrategyWorkflowModal";
import { cn } from "../../utils/cn";

export default function CareerChatWorkspace({ onUnauthorized, className }) {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isConsentModalOpen, setIsConsentModalOpen] = useState(false);
  const [isStrategyModalOpen, setIsStrategyModalOpen] = useState(false);
  const [strategyInitialTab, setStrategyInitialTab] = useState("workflows");
  const [strategyInitialWorkflowId, setStrategyInitialWorkflowId] = useState("transition_plan");
  const mobileDrawerButtonRef = useRef(null);

  const resolvedOnUnauthorized =
    onUnauthorized ||
    (() => {
      if (typeof window !== "undefined" && window.location) {
        window.location.assign("/login");
      }
    });

  const {
    conversations,
    listHasMore,
    isLoadingList,
    isLoadingMoreList,
    listError,
    mutatingIds,
    isCreatingConversation,
    activeConversationId,
    activeConversation,
    messages,
    hasMoreOlderMessages,
    isLoadingMessages,
    isLoadingOlderMessages,
    messagesError,
    draft,
    activeTurn,
    liveAnnouncement,
    loadConversations,
    loadMessages,
    selectConversation,
    createConversation,
    renameConversation,
    deleteConversation,
    setDraft,
    sendMessage,
    stopActiveTurn,
    replayInterruptedTurn,
    checkTurnStatus,
    abandonInterruptedTurn,
  } = useCareerChat({
    onUnauthorized: resolvedOnUnauthorized,
  });

  const {
    permissions: consentPermissions,
    categories: consentCategories,
    enabledCategories: enabledConsentCategories,
    enabledCount: enabledConsentCount,
    isVerified: isConsentVerified,
    updatedAt: consentUpdatedAt,
    isLoading: isLoadingConsent,
    savingCategories: savingConsentCategories,
    isRevokingAll: isRevokingAllConsent,
    loadError: consentLoadError,
    saveError: consentSaveError,
    loadConsent,
    toggleCategory: toggleConsentCategory,
    revokeAll: revokeAllConsent,
    clearSaveError: clearConsentSaveError,
  } = useCareerContextConsent({
    onUnauthorized: resolvedOnUnauthorized,
  });

  const {
    workflows,
    goals,
    activeGoalsCount,
    isLoadingGoals,
    isPreparingWorkflow,
    isSavingGoal,
    mutatingGoalIds,
    error: strategyError,
    loadGoals,
    prepareWorkflow,
    confirmAndSaveGoal,
    updateGoal,
    removeGoal,
    addMilestone,
    updateMilestone,
    removeMilestone,
    clearError: clearStrategyError,
  } = useCareerStrategy({
    onUnauthorized: resolvedOnUnauthorized,
  });

  // Load initial persisted consent preferences, goals, conversation list, and messages
  useEffect(() => {
    let cancelled = false;
    void loadConsent();
    void loadGoals();
    (async () => {
      const res = await loadConversations({ append: false, autoSelectFirst: true });
      if (!cancelled && res?.conversations?.length > 0) {
        await loadMessages(res.conversations[0].id, { prependOlder: false });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadConsent, loadGoals, loadConversations, loadMessages]);

  // Escape closes mobile drawer and restores focus to drawer toggle
  useEffect(() => {
    if (!isMobileDrawerOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsMobileDrawerOpen(false);
        setTimeout(() => mobileDrawerButtonRef.current?.focus(), 0);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobileDrawerOpen]);

  const closeMobileDrawer = () => {
    setIsMobileDrawerOpen(false);
    setTimeout(() => mobileDrawerButtonRef.current?.focus(), 0);
  };

  const isTurnBusy = Boolean(
    activeTurn &&
      (activeTurn.phase === ACTIVE_TURN_PHASES.SUBMITTING ||
        activeTurn.phase === ACTIVE_TURN_PHASES.STREAMING ||
        activeTurn.phase === ACTIVE_TURN_PHASES.RECONCILING)
  );

  const openStrategyModal = (tab = "overview", workflowId = "transition_plan") => {
    setStrategyInitialTab(tab);
    setStrategyInitialWorkflowId(workflowId);
    setIsStrategyModalOpen(true);
    if (!isLoadingGoals) {
      void loadGoals();
    }
  };

  const handleOpenConversationFromGoal = (conversationId) => {
    if (!conversationId) return;
    setIsStrategyModalOpen(false);
    void selectConversation(conversationId);
  };

  const linkedActiveGoals = activeConversationId
    ? goals.filter((g) => g.status === "active" && g.conversationId === activeConversationId)
    : [];

  const handleLaunchPromptInChat = async (prompt, titleHint = null) => {
    let targetConvId = activeConversationId;
    if (!targetConvId) {
      const created = await createConversation(titleHint ? titleHint.slice(0, 120) : null);
      targetConvId = created?.id || null;
    }
    if (!targetConvId) return;
    await sendMessage(prompt, targetConvId);
  };

  const enabledCategoryLabels = enabledConsentCategories.map((c) => c.label).join(", ");
  const transparencyText = isLoadingConsent && !isConsentVerified
    ? "Checking saved data-sharing permissions — defaulting to General Advisory Mode."
    : !isConsentVerified && consentLoadError
      ? "Saved data-sharing status unavailable — operating in General Advisory Mode (account data not shared)."
      : enabledConsentCount > 0
        ? `Personalized Advisory Mode — Authorized when available: ${enabledCategoryLabels}. Disabled categories are not available to the assistant.`
        : "General Advisory Mode — Evolexa account data is not currently shared. Disabled categories remain unavailable to the assistant.";

  return (
    <div
      className={cn(
        "relative flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden rounded-xl glass-primary",
        className
      )}
    >
      {/* Mobile/Tablet Drawer Toggle Header (< lg) */}
      <div className="lg:hidden flex items-center justify-between gap-3 px-4 py-2.5 border-b border-border-subtle/70 shrink-0 bg-surface-primary/50">
        <button
          ref={mobileDrawerButtonRef}
          type="button"
          onClick={() => setIsMobileDrawerOpen(true)}
          aria-expanded={isMobileDrawerOpen}
          aria-controls="career-chat-mobile-drawer"
          aria-label="Open conversations list"
          className="min-h-[40px] px-3 inline-flex items-center gap-2 rounded-lg text-xs font-medium text-ink bg-surface-secondary/80 border border-border-primary hover:bg-surface-overlay/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M4 6h16M4 12h12M4 18h8" />
          </svg>
          <span>Conversations</span>
        </button>

        <span className="text-xs font-semibold text-ink truncate">
          {activeConversation?.title || "New Session"}
        </span>
      </div>

      {/* Desktop Conversation Sidebar (lg+ 280-304px rail) */}
      <div className="hidden lg:block w-72 xl:w-80 shrink-0 min-h-0">
        <ConversationSidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          isLoadingList={isLoadingList}
          isLoadingMoreList={isLoadingMoreList}
          listHasMore={listHasMore}
          listError={listError}
          mutatingIds={mutatingIds}
          isCreatingConversation={isCreatingConversation}
          isTurnBusy={isTurnBusy}
          onSelectConversation={selectConversation}
          onCreateConversation={() => createConversation()}
          onRenameConversation={renameConversation}
          onDeleteConversation={deleteConversation}
          onLoadMore={() => loadConversations({ append: true, autoSelectFirst: false })}
          onRetryLoad={() => loadConversations({ append: false, autoSelectFirst: true })}
        />
      </div>

      {/* Mobile/Tablet Slide-Over Drawer (< lg) */}
      {isMobileDrawerOpen && (
        <div
          id="career-chat-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Conversations drawer"
          className="lg:hidden fixed inset-0 z-40 flex"
        >
          <div
            className="fixed inset-0 bg-canvas/70 backdrop-blur-sm"
            onClick={closeMobileDrawer}
            aria-hidden="true"
          />
          <div className="relative z-10 w-80 max-w-[85vw] h-full glass-floating">
            <ConversationSidebar
              conversations={conversations}
              activeConversationId={activeConversationId}
              isLoadingList={isLoadingList}
              isLoadingMoreList={isLoadingMoreList}
              listHasMore={listHasMore}
              listError={listError}
              mutatingIds={mutatingIds}
              isCreatingConversation={isCreatingConversation}
              isTurnBusy={isTurnBusy}
              onSelectConversation={selectConversation}
              onCreateConversation={() => createConversation()}
              onRenameConversation={renameConversation}
              onDeleteConversation={deleteConversation}
              onLoadMore={() => loadConversations({ append: true, autoSelectFirst: false })}
              onRetryLoad={() => loadConversations({ append: false, autoSelectFirst: true })}
              onCloseMobileDrawer={closeMobileDrawer}
            />
          </div>
        </div>
      )}

      {/* Main Conversation Thread & Docked Composer */}
      <section
        aria-label="Active conversation workspace"
        className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      >
        <div
          role="status"
          aria-label="Advisory mode privacy notice"
          className="px-4 sm:px-6 lg:px-8 py-2 border-b border-border-subtle/60 bg-surface-secondary/25 flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <svg
              className={cn(
                "w-3.5 h-3.5 shrink-0",
                isConsentVerified && enabledConsentCount > 0 ? "text-brand" : "text-ink-secondary"
              )}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
            <span className="text-xs text-ink-secondary leading-snug">
              {transparencyText}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0 max-w-full">
            {linkedActiveGoals.length > 0 && (
              <button
                type="button"
                onClick={() => openStrategyModal("goals")}
                className="text-[11px] font-mono text-ink-secondary hover:text-ink underline-offset-2 hover:underline cursor-pointer"
                title={`Linked active goal: ${linkedActiveGoals[0].title}`}
              >
                Linked goal: {linkedActiveGoals[0].title.length > 26 ? `${linkedActiveGoals[0].title.slice(0, 26)}...` : linkedActiveGoals[0].title}
              </button>
            )}
            <button
              type="button"
              onClick={() => openStrategyModal("overview")}
              className="text-xs font-medium text-ink hover:text-brand underline-offset-2 hover:underline shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded px-1 py-0.5"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => openStrategyModal("workflows", "transition_plan")}
              className="text-xs font-medium text-ink hover:text-brand underline-offset-2 hover:underline shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded px-1 py-0.5"
            >
              Workflows
            </button>
            <button
              type="button"
              onClick={() => openStrategyModal("goals")}
              className="text-xs font-medium text-ink hover:text-brand underline-offset-2 hover:underline shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded px-1 py-0.5"
            >
              {activeGoalsCount > 0 ? `Goals (${activeGoalsCount})` : "Goals"}
            </button>
            <button
              type="button"
              onClick={() => setIsConsentModalOpen(true)}
              className="text-xs font-medium text-brand hover:underline underline-offset-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded px-1 py-0.5"
            >
              Data Access
            </button>
          </div>
        </div>

        <ChatMessageThread
          activeConversation={activeConversation}
          messages={messages}
          hasMoreOlderMessages={hasMoreOlderMessages}
          isLoadingMessages={isLoadingMessages}
          isLoadingOlderMessages={isLoadingOlderMessages}
          messagesError={messagesError}
          activeTurn={activeTurn}
          onLoadOlderMessages={() => loadMessages(activeConversationId, { prependOlder: true })}
          onRetryLoadMessages={() => loadMessages(activeConversationId, { prependOlder: false })}
          onCreateConversation={() => createConversation()}
          onReplayTurn={replayInterruptedTurn}
          onCheckStatus={checkTurnStatus}
          onAbandonTurn={abandonInterruptedTurn}
          onOpenWorkflow={(wfId) => openStrategyModal("workflows", wfId)}
        />

        <ChatComposer
          value={draft}
          disabled={!activeConversationId}
          activeTurn={activeTurn}
          liveAnnouncement={liveAnnouncement}
          onChange={(nextText) => setDraft(activeConversationId, nextText)}
          onSubmit={() => sendMessage()}
          onStop={stopActiveTurn}
        />
      </section>

      {typeof document !== "undefined"
        ? createPortal(
            <>
              <ContextConsentModal
                isOpen={isConsentModalOpen}
                onClose={() => setIsConsentModalOpen(false)}
                categories={consentCategories}
                permissions={consentPermissions}
                enabledCount={enabledConsentCount}
                updatedAt={consentUpdatedAt}
                isLoading={isLoadingConsent}
                savingCategories={savingConsentCategories}
                isRevokingAll={isRevokingAllConsent}
                loadError={consentLoadError}
                saveError={consentSaveError}
                onToggleCategory={toggleConsentCategory}
                onRevokeAll={revokeAllConsent}
                onRetryLoad={loadConsent}
                onClearSaveError={clearConsentSaveError}
              />

              <StrategyWorkflowModal
                isOpen={isStrategyModalOpen}
                onClose={() => setIsStrategyModalOpen(false)}
                initialTab={strategyInitialTab}
                initialWorkflowId={strategyInitialWorkflowId}
                workflows={workflows}
                goals={goals}
                consentPermissions={consentPermissions}
                isLoadingGoals={isLoadingGoals}
                isPreparingWorkflow={isPreparingWorkflow}
                isSavingGoal={isSavingGoal}
                mutatingGoalIds={mutatingGoalIds}
                error={strategyError}
                activeConversationId={activeConversationId}
                isTurnBusy={isTurnBusy}
                onPrepareWorkflow={prepareWorkflow}
                onLaunchPromptInChat={handleLaunchPromptInChat}
                onOpenConversation={handleOpenConversationFromGoal}
                onRefreshGoals={() => void loadGoals()}
                onConfirmSaveGoal={confirmAndSaveGoal}
                onUpdateGoal={updateGoal}
                onDeleteGoal={removeGoal}
                onAddMilestone={addMilestone}
                onUpdateMilestone={updateMilestone}
                onDeleteMilestone={removeMilestone}
                onOpenConsentSettings={() => setIsConsentModalOpen(true)}
                onClearError={clearStrategyError}
              />
            </>,
            document.body
          )
        : null}
    </div>
  );
}
