import React, { useEffect, useRef, useState } from "react";
import { cn } from "../../utils/cn";

/**
 * ToggleSwitch — Symmetric, mathematically centered pill toggle with
 * tactile spring travel, press squish, subtle hover lift, morphing check icon,
 * and a delicate ring pulse on activation. Zero border-width layout shift.
 */
export default function ToggleSwitch({
  checked = false,
  onChange,
  onClick,
  disabled = false,
  size = "md",
  ariaLabel,
  className,
}) {
  const isSmall = size === "sm";
  const mountedRef = useRef(false);
  const [pulseSeq, setPulseSeq] = useState(0);
  const prevCheckedRef = useRef(checked);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevCheckedRef.current = checked;
      return;
    }
    if (prevCheckedRef.current !== checked) {
      prevCheckedRef.current = checked;
      if (checked) {
        setPulseSeq((s) => s + 1);
      }
    }
  }, [checked]);

  const handleClick = (e) => {
    if (disabled) return;
    if (onClick) {
      onClick(e);
    } else if (onChange) {
      onChange(!checked);
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        "toggle-switch-track group relative inline-flex items-center p-[3px] rounded-full shrink-0 outline-none select-none",
        "transition-colors duration-200 ease-out",
        "focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        isSmall ? "w-10 h-[22px]" : "w-12 h-[26px]",
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
        checked
          ? "toggle-switch-on bg-brand ring-1 ring-inset ring-brand/60"
          : "toggle-switch-off",
        className
      )}
    >
      {/* Activation ring pulse */}
      {pulseSeq > 0 && (
        <span
          key={pulseSeq}
          aria-hidden="true"
          className="toggle-switch-pulse pointer-events-none absolute inset-0 rounded-full"
        />
      )}

      {/* Thumb with exact symmetrical 3px padding on all sides */}
      <span
        aria-hidden="true"
        className={cn(
          "toggle-switch-thumb relative flex items-center justify-center rounded-full shadow-sm pointer-events-none",
          "motion-reduce:transition-none",
          isSmall ? "w-4 h-4" : "w-5 h-5",
          checked
            ? cn(
                "bg-brand-foreground origin-right",
                isSmall ? "translate-x-[18px]" : "translate-x-[22px]"
              )
            : "bg-white origin-left translate-x-0",
          !disabled && "group-hover:scale-[1.06] group-active:scale-x-[1.18]"
        )}
      >
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className={cn(
            "transition-all duration-200 ease-out motion-reduce:transition-none",
            isSmall ? "w-2.5 h-2.5" : "w-3 h-3",
            checked
              ? "text-brand opacity-100 scale-100 rotate-0"
              : "text-transparent opacity-0 scale-0 -rotate-45"
          )}
        >
          <path
            d="M2.5 6.3L5 8.8L9.6 3.6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </button>
  );
}
