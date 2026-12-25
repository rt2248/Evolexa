import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import Button from "../shared/Button";
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalContent,
  ModalFooter,
} from "../shared/Modal";
import { MAX_CONVERSATION_TITLE_LENGTH } from "../../services/careerChatService";
import { cn } from "../../utils/cn";

export default function ConversationSidebar({
  conversations = [],
  activeConversationId = null,
  isLoadingList = false,
  isLoadingMoreList = false,
  listHasMore = false,
  listError = null,
  mutatingIds = {},
  isCreatingConversation = false,
  isTurnBusy = false,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onLoadMore,
  onRetryLoad,
  onCloseMobileDrawer,
  className,
}) {
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [renameError, setRenameError] = useState("");
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

  const editInputRef = useRef(null);
  const deleteTriggerRef = useRef(null);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleConversations = normalizedSearch
    ? conversations.filter((conv) =>
        (conv.title || "").toLowerCase().includes(normalizedSearch)
      )
    : conversations;

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingId]);

  const startRename = (conv, e) => {
    e?.stopPropagation();
    setEditingId(conv.id);
    setEditingTitle(conv.title || "");
    setRenameError("");
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingTitle("");
    setRenameError("");
  };

  const submitRename = async (conversationId) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setRenameError("Title cannot be empty.");
      return;
    }
    if (trimmed.length > MAX_CONVERSATION_TITLE_LENGTH) {
      setRenameError(`Max ${MAX_CONVERSATION_TITLE_LENGTH} characters.`);
      return;
    }

    try {
      await onRenameConversation?.(conversationId, trimmed);
      cancelRename();
    } catch (err) {
      setRenameError(err?.message || "Failed to rename conversation.");
    }
  };

  const openDeleteModal = (conv, e) => {
    e?.stopPropagation();
    deleteTriggerRef.current = e?.currentTarget || null;
    setConfirmDeleteTarget(conv);
  };

  const closeDeleteModal = () => {
    setConfirmDeleteTarget(null);
    if (deleteTriggerRef.current && typeof deleteTriggerRef.current.focus === "function") {
      setTimeout(() => {
        deleteTriggerRef.current?.focus();
      }, 0);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget) return;
    const targetId = confirmDeleteTarget.id;
    const deleted = await onDeleteConversation?.(targetId);
    if (deleted) {
      setConfirmDeleteTarget(null);
    }
  };

  return (
    <aside
      aria-label="Saved conversations"
      className={cn(
        "flex flex-col h-full min-h-0 border-r border-border-subtle/70 bg-surface-primary/40",
        className
      )}
    >
      {/* Top Action Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-border-subtle/70 shrink-0">
        <h2 className="font-display text-sm font-semibold text-ink tracking-tight">
          Conversations
        </h2>
        <div className="flex items-center gap-1.5">
          <Button
            variant="primary"
            size="sm"
            onClick={() => onCreateConversation?.()}
            isLoading={isCreatingConversation}
            disabled={isCreatingConversation || isTurnBusy}
            aria-label="Start new conversation"
            className="min-h-[36px] text-xs px-3"
          >
            New Chat
          </Button>
          {onCloseMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobileDrawer}
              aria-label="Close conversations drawer"
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-transparent text-ink-secondary hover:text-ink transition-all duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Inline List Error */}
      {listError && (
        <div
          role="alert"
          className="mx-3 mt-3 px-3 py-2.5 rounded-md bg-red/10 border border-red/35 text-xs text-red flex items-center justify-between gap-2"
        >
          <span className="leading-snug">{listError.message || "Unable to load conversations."}</span>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="font-semibold underline underline-offset-2 shrink-0 hover:text-ink cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Search Filter */}
      {conversations.length > 0 && (
        <div className="px-3 py-2 border-b border-border-subtle/50 shrink-0">
          <div className="relative flex items-center">
            <svg
              className="w-3.5 h-3.5 text-ink-secondary absolute left-2.5 pointer-events-none"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <label htmlFor="conversation-sidebar-search" className="sr-only">
              Search conversations
            </label>
            <input
              id="conversation-sidebar-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              aria-label="Search conversations"
              className="w-full h-8 pl-8 pr-7 text-xs bg-surface-secondary/75 text-ink placeholder:text-ink-secondary/75 rounded-md border border-border-subtle/80 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-1.5 min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded text-ink-secondary hover:text-ink hover:bg-surface-overlay/70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Scrollable Conversation List */}
      <div className="flex-1 overflow-y-auto scrollbar-subtle divide-y divide-border-subtle/45">
        {isLoadingList && conversations.length === 0 ? (
          <div className="p-4 space-y-3" aria-busy="true" aria-label="Loading conversations">
            <div className="h-10 rounded bg-surface-secondary/70 animate-pulse" />
            <div className="h-10 rounded bg-surface-secondary/60 animate-pulse" />
            <div className="h-10 rounded bg-surface-secondary/50 animate-pulse" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-sm font-medium text-ink">No conversations yet</p>
            <p className="text-xs text-ink-secondary leading-relaxed">
              Create a conversation to start asking career strategy questions.
            </p>
          </div>
        ) : visibleConversations.length === 0 ? (
          <div className="p-6 text-center space-y-2.5">
            <p className="text-sm font-medium text-ink">No matching conversations</p>
            <p className="text-xs text-ink-secondary leading-relaxed break-words">
              No saved titles match &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSearchQuery("")}
              className="text-xs"
            >
              Clear search
            </Button>
          </div>
        ) : (
          visibleConversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const isMutating = Boolean(mutatingIds[conv.id]);
            const isEditing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                className={cn(
                  "group px-3 py-2.5 transition-colors",
                  isActive
                    ? "bg-surface-elevated/80 border-l-2 border-brand"
                    : "hover:bg-surface-secondary/50 border-l-2 border-transparent"
                )}
              >
                {isEditing ? (
                  <div className="space-y-1.5">
                    <label htmlFor={`rename-conv-${conv.id}`} className="sr-only">
                      Rename conversation title
                    </label>
                    <input
                      id={`rename-conv-${conv.id}`}
                      ref={editInputRef}
                      type="text"
                      value={editingTitle}
                      maxLength={MAX_CONVERSATION_TITLE_LENGTH}
                      disabled={isMutating}
                      onChange={(e) => {
                        setEditingTitle(e.target.value);
                        if (renameError) setRenameError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          submitRename(conv.id);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          cancelRename();
                        }
                      }}
                      className="w-full h-9 px-2.5 text-sm bg-surface-secondary text-ink rounded-md border border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/35"
                    />
                    {renameError && (
                      <p role="alert" className="text-xs text-red">
                        {renameError}
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={cancelRename}
                        disabled={isMutating}
                        className="h-7 px-2 text-xs"
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => submitRename(conv.id)}
                        isLoading={isMutating}
                        className="h-7 px-2.5 text-xs"
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation?.(conv.id);
                        onCloseMobileDrawer?.();
                      }}
                      disabled={isMutating}
                      aria-current={isActive ? "page" : undefined}
                      className="flex-1 min-w-0 text-left py-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 cursor-pointer"
                    >
                      <span
                        className={cn(
                          "block text-sm truncate",
                          isActive ? "font-semibold text-ink" : "text-ink-secondary group-hover:text-ink"
                        )}
                        title={conv.title}
                      >
                        {conv.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-85 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => startRename(conv, e)}
                        disabled={isMutating || isTurnBusy}
                        aria-label={`Rename ${conv.title}`}
                        className="min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center rounded-md text-ink-secondary hover:text-ink hover:bg-surface-overlay/70 disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 113 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => openDeleteModal(conv, e)}
                        disabled={isMutating || isTurnBusy}
                        aria-label={`Delete ${conv.title}`}
                        className="min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center rounded-md text-ink-secondary hover:text-red hover:bg-red/10 disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red/50"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {listHasMore && (
          <div className="p-3">
            <Button
              variant="outline"
              size="sm"
              onClick={onLoadMore}
              isLoading={isLoadingMoreList}
              disabled={isLoadingMoreList}
              className="w-full text-xs"
            >
              Load older conversations
            </Button>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal (portaled outside glass backdrop-filter ancestors) */}
      {typeof document !== "undefined"
        ? createPortal(
            <Modal
              isOpen={Boolean(confirmDeleteTarget)}
              onClose={closeDeleteModal}
              size="sm"
            >
              <ModalHeader onClose={closeDeleteModal}>
                <ModalTitle>Delete Conversation</ModalTitle>
              </ModalHeader>
              <ModalContent>
                <p className="text-sm text-ink-secondary leading-relaxed">
                  Delete{" "}
                  <span className="font-semibold text-ink">
                    {confirmDeleteTarget?.title || "this conversation"}
                  </span>
                  ? All messages in this thread will be permanently removed.
                </p>
              </ModalContent>
              <ModalFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={closeDeleteModal}
                  disabled={confirmDeleteTarget ? Boolean(mutatingIds[confirmDeleteTarget.id]) : false}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleConfirmDelete}
                  isLoading={confirmDeleteTarget ? Boolean(mutatingIds[confirmDeleteTarget.id]) : false}
                >
                  Delete Conversation
                </Button>
              </ModalFooter>
            </Modal>,
            document.body
          )
        : null}
    </aside>
  );
}
