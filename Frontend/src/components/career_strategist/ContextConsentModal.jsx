import React from "react";
import Button from "../shared/Button";
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalContent,
  ModalFooter,
} from "../shared/Modal";
import { cn } from "../../utils/cn";

function formatConsentTimestamp(iso) {
  if (!iso) return "";
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function ContextConsentModal({
  isOpen,
  onClose,
  categories = [],
  permissions = {},
  enabledCount = 0,
  updatedAt = null,
  isLoading = false,
  savingCategories = {},
  isRevokingAll = false,
  loadError = null,
  saveError = null,
  onToggleCategory,
  onRevokeAll,
  onRetryLoad,
  onClearSaveError,
}) {
  const savedLabel = formatConsentTimestamp(updatedAt);
  const errorMessage = saveError?.message || loadError?.message || null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg">
      <ModalHeader onClose={onClose}>
        <ModalTitle>Career Data Access</ModalTitle>
      </ModalHeader>

      <ModalContent className="space-y-4">
        <p className="text-sm text-ink-secondary leading-relaxed">
          Choose which Evolexa account categories the Career Strategist may read when answering your questions. Permissions are optional, default to off, and take effect on your next message.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red/10 border border-red/35 text-xs sm:text-sm text-red flex items-center justify-between gap-3"
          >
            <span>{errorMessage}</span>
            <div className="flex items-center gap-2 shrink-0">
              {loadError && onRetryLoad && (
                <Button variant="outline" size="sm" onClick={onRetryLoad}>
                  Retry
                </Button>
              )}
              {saveError && onClearSaveError && (
                <Button variant="ghost" size="sm" onClick={onClearSaveError}>
                  Dismiss
                </Button>
              )}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading context permissions">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 rounded-lg bg-surface-secondary/60 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="divide-y divide-border-subtle/60 border-t border-b border-border-subtle/60">
            {categories.map((cat) => {
              const isEnabled = permissions[cat.key] === true;
              const isRowSaving = Boolean(savingCategories[cat.key]);
              const isDisabled = isRowSaving || isRevokingAll || Boolean(loadError);

              return (
                <div
                  key={cat.key}
                  className="py-3.5 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-ink">
                        {cat.label}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-mono",
                          isEnabled ? "text-brand font-medium" : "text-ink-secondary"
                        )}
                      >
                        {isRowSaving ? "Saving..." : isEnabled ? "Shared" : "Private"}
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      {cat.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isEnabled}
                    aria-label={`${isEnabled ? "Disable" : "Enable"} ${cat.label} sharing`}
                    disabled={isDisabled}
                    onClick={() => onToggleCategory?.(cat.key, !isEnabled)}
                    className={cn(
                      "relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
                      isDisabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
                      isEnabled
                        ? "bg-brand border-brand"
                        : "bg-surface-secondary border-border-primary"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none inline-block h-4 w-4 rounded-full shadow transition-transform mt-[3px]",
                        isEnabled
                          ? "translate-x-[22px] bg-brand-foreground"
                          : "translate-x-[3px] bg-ink-secondary"
                      )}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </ModalContent>

      <ModalFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
        <span className="text-xs font-mono text-ink-secondary mr-auto">
          {savedLabel
            ? `${enabledCount} shared · Saved ${savedLabel}`
            : `${enabledCount} of ${categories.length} shared`}
        </span>

        <div className="flex items-center justify-end gap-2">
          {enabledCount > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => onRevokeAll?.()}
              isLoading={isRevokingAll}
              disabled={isRevokingAll || isLoading || Object.keys(savingCategories).length > 0}
            >
              Revoke All
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </ModalFooter>
    </Modal>
  );
}
