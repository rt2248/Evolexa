import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../utils/cn";

/**
 * UnderlineTabs — Open hairline horizontal tab bar with a sliding solar-gold
 * underline beam and subtle upward ambient veil (matching Profile's tab bar).
 */
export default function UnderlineTabs({
  value,
  onChange,
  items = [],
  ariaLabel,
  centered = false,
  className,
}) {
  const trackRef = useRef(null);
  const tabRefs = useRef({});
  const hasMeasuredRef = useRef(false);

  const [indicator, setIndicator] = useState({
    left: 0,
    width: 0,
    ready: false,
    animate: false,
  });

  const measure = useCallback((tabValue, shouldAnimate) => {
    const btn = tabRefs.current[tabValue];
    const track = trackRef.current;
    if (!btn || !track) return null;
    const btnRect = btn.getBoundingClientRect();
    const trackRect = track.getBoundingClientRect();
    const scaleX = track.offsetWidth > 0 ? trackRect.width / track.offsetWidth : 1;
    return {
      left: (btnRect.left - trackRect.left) / scaleX - track.clientLeft + track.scrollLeft,
      width: btnRect.width / scaleX,
      ready: true,
      animate: shouldAnimate,
    };
  }, []);

  useLayoutEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const next = measure(value, hasMeasuredRef.current && !prefersReduced);
    hasMeasuredRef.current = true;
    if (next) {
      setIndicator((prev) =>
        prev.ready && prev.left === next.left && prev.width === next.width
          ? prev
          : next
      );
    }

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const resized = measure(value, false);
      if (resized) {
        setIndicator((prev) =>
          prev.ready && prev.left === resized.left && prev.width === resized.width
            ? prev
            : resized
        );
      }
    });

    if (trackRef.current) observer.observe(trackRef.current);
    const activeBtn = tabRefs.current[value];
    if (activeBtn) observer.observe(activeBtn);
    return () => observer.disconnect();
  }, [value, items.length, measure]);

  return (
    <nav
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative flex items-center gap-1 sm:gap-2 w-full border-b border-border-subtle/80 overflow-x-auto overflow-y-hidden scrollbar-rail flex-nowrap",
        centered && "justify-center",
        className
      )}
    >
      {/* Sliding Active Beam + Upward Ambient Veil */}
      <div
        aria-hidden="true"
        className={cn(
          "profile-nav-indicator pointer-events-none absolute bottom-0 left-0 z-0",
          indicator.animate &&
            "transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          indicator.ready ? "opacity-100" : "opacity-0"
        )}
        style={{
          transform: `translate3d(${indicator.left}px, 0, 0)`,
          width: `${indicator.width}px`,
        }}
      >
        <div className="profile-nav-veil h-9 w-full" />
        <div className="profile-nav-beam h-[2.5px] w-full rounded-t-full" />
      </div>

      {items.map((item) => {
        const isActive = value === item.value;

        return (
          <button
            key={item.value}
            ref={(el) => {
              tabRefs.current[item.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange?.(item.value)}
            className={cn(
              "group relative z-10 flex items-center justify-center gap-2 px-2.5 sm:px-3.5 pb-3.5 pt-2 whitespace-nowrap text-center transition-colors duration-200 outline-none cursor-pointer select-none",
              "focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:rounded-md",
              "after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-ink/25 after:origin-center after:scale-x-0 after:transition-transform after:duration-200",
              !isActive && "hover:after:scale-x-100",
              isActive
                ? "text-ink font-display font-semibold"
                : "text-ink-secondary hover:text-ink font-display font-medium"
            )}
          >
            {item.icon && (
              <span
                className={cn(
                  "shrink-0 transition-colors duration-200",
                  isActive
                    ? "text-brand"
                    : "text-ink-secondary group-hover:text-ink"
                )}
              >
                {item.icon}
              </span>
            )}

            <span className="inline-grid justify-items-center text-sm sm:text-base tracking-tight">
              <span
                className="col-start-1 row-start-1 font-semibold invisible pointer-events-none select-none"
                aria-hidden="true"
              >
                {item.label}
              </span>
              <span className="col-start-1 row-start-1">{item.label}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
