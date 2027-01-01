import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../utils/cn";

/**
 * Custom glass popover dropdown (no native <select> triangle doubling,
 * keyboard navigable, portal-rendered so it is never clipped).
 */
export default function FilterDropdown({
  label,
  value,
  options = [],
  onChange,
  ariaLabel,
  className,
  align = "left",
  isActive,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, minWidth: 168 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const selected = options.find((opt) => opt.value === value) || options[0];

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, 192);
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(options.length * 40 + 12, 290);
    const openAbove = spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    let left = align === "right" ? rect.right - menuWidth : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - menuWidth - 12));

    setCoords({
      top: openAbove ? rect.top - 6 : rect.bottom + 6,
      left,
      minWidth: menuWidth,
      openAbove,
    });
  }, [align, options.length]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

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
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleScrollOrResize = () => updatePosition();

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
  }, [isOpen, updatePosition]);

  const isFiltered = isActive !== undefined ? isActive : Boolean(value);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel || label || "Select option"}
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "inline-flex items-center justify-between gap-2 h-11 sm:h-10 px-3.5 rounded-lg border text-[14px] font-sans transition-colors cursor-pointer whitespace-nowrap select-none outline-none",
          "focus-visible:ring-2 focus-visible:ring-brand/50",
          isOpen || isFiltered
            ? "bg-surface-elevated/90 border-brand/55 text-ink"
            : "bg-surface-secondary/65 border-border-primary text-ink hover:bg-surface-elevated/80 hover:border-border-primary",
          className
        )}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {label && (
            <span className="text-ink-secondary font-normal shrink-0">{label}</span>
          )}
          <span className={cn("truncate", isFiltered ? "text-ink font-semibold" : "text-ink font-medium")}>
            {selected?.label}
          </span>
        </span>
        <svg
          className={cn(
            "w-3.5 h-3.5 text-ink-secondary shrink-0 transition-transform duration-150",
            isOpen && "rotate-180 text-brand"
          )}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel || label}
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              minWidth: `${coords.minWidth}px`,
              transform: coords.openAbove ? "translateY(-100%)" : undefined,
              zIndex: 80,
            }}
            className="glass-floating rounded-xl p-1.5 max-h-72 overflow-y-auto scrollbar-subtle animate-page-enter"
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value || "__empty__"}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange?.(opt.value);
                    setIsOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={cn(
                    "w-full flex items-center justify-between gap-3 px-3 py-2 min-h-[38px] rounded-lg text-left text-[14px] font-sans transition-colors cursor-pointer",
                    active
                      ? "bg-brand/15 text-ink font-semibold"
                      : "text-ink-secondary hover:bg-surface-overlay/70 hover:text-ink font-medium"
                  )}
                >
                  <span className="inline-flex items-center gap-2 min-w-0 truncate">
                    {opt.dotClass && (
                      <span
                        className={cn("w-2 h-2 rounded-full shrink-0", opt.dotClass)}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {active && (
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
