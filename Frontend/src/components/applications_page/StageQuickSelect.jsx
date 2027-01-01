import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STATUS_DOT_CLASS, STATUS_META, STATUS_ORDER, STATUS_TEXT_CLASS } from "../../constants/jobStatus";
import { cn } from "../../utils/cn";

/**
 * Inline stage switcher for ledger rows, Kanban cards, and modal headers.
 * Stops click propagation and supports Arrow/Home/End/Enter/Escape navigation.
 */
export default function StageQuickSelect({
  status,
  onChange,
  disabled = false,
  align = "right",
  compact = false,
  iconOnly = false,
  size = "md",
  ariaLabel = "Change application stage",
  className,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [coords, setCoords] = useState({ top: 0, left: 0, openAbove: false });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const listId = useId();

  const currentIndex = Math.max(0, STATUS_ORDER.indexOf(status));
  const meta = STATUS_META[status] || { label: status };
  const textClass = STATUS_TEXT_CLASS[status] || "text-ink-secondary";
  const dotClass = STATUS_DOT_CLASS[status] || "bg-ink-secondary";

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 212;
    const estimatedHeight = STATUS_ORDER.length * 38 + 16;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openAbove = spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    let left = align === "right" ? rect.right - menuWidth : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - menuWidth - 12));

    setCoords({
      top: openAbove ? rect.top - 6 : rect.bottom + 6,
      left,
      openAbove,
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    setActiveIndex(currentIndex);
  }, [isOpen, currentIndex, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setIsOpen(false);
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev + 1) % STATUS_ORDER.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev - 1 + STATUS_ORDER.length) % STATUS_ORDER.length);
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex(0);
      } else if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex(STATUS_ORDER.length - 1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        const nextStage = STATUS_ORDER[activeIndex];
        setIsOpen(false);
        if (nextStage && nextStage !== status) onChange?.(nextStage);
        triggerRef.current?.focus();
      } else if (e.key === "Tab") {
        setIsOpen(false);
      }
    };
    const handleScrollOrResize = () => setIsOpen(false);

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [isOpen, activeIndex, status, onChange]);

  const handleToggle = (e) => {
    e.stopPropagation();
    if (disabled) return;
    setIsOpen((prev) => !prev);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        aria-label={`${ariaLabel}: ${meta.label}`}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.stopPropagation();
          } else if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            e.stopPropagation();
            if (!disabled) setIsOpen(true);
          }
        }}
        className={cn(
          "group/stage inline-flex items-center rounded-lg transition-colors cursor-pointer outline-none whitespace-nowrap",
          "hover:bg-surface-overlay/80 focus-visible:ring-2 focus-visible:ring-brand/50",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          iconOnly
            ? "justify-center w-8 h-8 text-ink-secondary hover:text-ink"
            : cn(
                "gap-2",
                size === "md" ? "px-2.5 py-1.5 min-h-[36px] text-[14px]" : "px-2 py-1 min-h-[32px] text-[13.5px]"
              ),
          isOpen && "bg-surface-overlay/85 ring-1 ring-border-primary",
          className
        )}
      >
        {iconOnly ? (
          <svg
            className="w-4 h-4 shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.9"
              d="M8 7h12m0 0l-3.5-3.5M20 7l-3.5 3.5M16 17H4m0 0l3.5-3.5M4 17l3.5 3.5"
            />
          </svg>
        ) : (
          <>
            <span className={cn("w-2 h-2 rounded-full shrink-0", dotClass)} aria-hidden="true" />
            <span className={cn("font-sans font-semibold", textClass)}>
              {compact ? meta.shortLabel : meta.label}
            </span>
            <svg
              className={cn(
                "w-3.5 h-3.5 shrink-0 text-ink-secondary/75 transition-all duration-150",
                "opacity-75 lg:opacity-0 lg:group-hover/stage:opacity-100 lg:group-hover/row:opacity-100 lg:focus-visible:opacity-100",
                isOpen && "!opacity-100 rotate-180 text-brand"
              )}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </>
        )}
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label="Move application to stage"
            aria-activedescendant={activeIndex >= 0 ? `${listId}-opt-${activeIndex}` : undefined}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: "212px",
              transform: coords.openAbove ? "translateY(-100%)" : undefined,
              zIndex: 85,
            }}
            className="glass-floating rounded-xl p-1.5 animate-page-enter"
          >
            {STATUS_ORDER.map((stage, idx) => {
              const stageMeta = STATUS_META[stage];
              const isCurrent = stage === status;
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={stage}
                  id={`${listId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isCurrent}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                    if (!isCurrent) onChange?.(stage);
                    triggerRef.current?.focus();
                  }}
                  className={cn(
                    "w-full flex items-center justify-between gap-2.5 px-3 py-2 min-h-[36px] rounded-lg text-left text-[14px] font-sans transition-colors cursor-pointer",
                    isCurrent
                      ? "bg-surface-overlay/85 text-ink font-semibold"
                      : isHighlighted
                      ? "bg-surface-overlay/65 text-ink font-medium"
                      : "text-ink-secondary hover:bg-surface-overlay/60 hover:text-ink font-medium"
                  )}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <span
                      className={cn("w-2 h-2 rounded-full shrink-0", STATUS_DOT_CLASS[stage])}
                      aria-hidden="true"
                    />
                    <span className={cn("truncate", isCurrent && STATUS_TEXT_CLASS[stage])}>
                      {stageMeta.label}
                    </span>
                  </span>
                  {isCurrent && (
                    <svg
                      className="w-4 h-4 text-brand shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
