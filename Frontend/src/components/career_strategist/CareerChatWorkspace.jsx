import React, { useState, useEffect, useRef } from "react";
import useCareerChat, { ACTIVE_TURN_PHASES } from "../../hooks/useCareerChat";
import ConversationSidebar from "./ConversationSidebar";
import ChatMessageThread from "./ChatMessageThread";
import ChatComposer from "./ChatComposer";
import { cn } from "../../utils/cn";

export default function CareerChatWorkspace({ onUnauthorized, className }) {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const mobileDrawerButtonRef = useRef(null);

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
    onUnauthorized:
      onUnauthorized ||
      (() => {
        if (typeof window !== "undefined" && window.location) {
          window.location.assign("/login");
        }
      }),
  });

  // Load initial conversation list and messages for first selected conversation
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await loadConversations({ append: false, autoSelectFirst: true });
      if (!cancelled && res?.conversations?.length > 0) {
        await loadMessages(res.conversations[0].id, { prependOlder: false });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadConversations, loadMessages]);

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
    </div>
  );
}
