import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { STATUS_DOT_CLASS, STATUS_META, STATUS_ORDER } from "../../constants/jobStatus";
import { cn } from "../../utils/cn";

/**
 * Open hairline stage tab bar covering All + all 7 pipeline stages.
 * Uses a sliding solar-gold active underline and a conditional right fade cue
 * on horizontally overflowing mobile viewports.
 */
export default function StageTabs({ value, onChange, counts = {}, totalCount = 0, className }) {
  const trackRef = useRef(null);
  const tabRefs = useRef({});
  const hasMeasuredRef = useRef(false);

  const [indicator, setIndicator] = useState({ left: 0, width: 0, ready: false, animate: false });
  const [hasRightOverflow, setHasRightOverflow] = useState(false);

  const items = [
    { value: "", label: "All", shortLabel: "All", count: totalCount, dotClass: null },
    ...STATUS_ORDER.map((status) => ({
      value: status,
      label: STATUS_META[status].label,
      shortLabel: STATUS_META[status].shortLabel,
      count: counts[status] || 0,
      dotClass: STATUS_DOT_CLASS[status],
    })),
  ];

  const updateOverflow = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setHasRightOverflow(track.scrollWidth - track.clientWidth - track.scrollLeft > 4);
  }, []);

  const measure = useCallback((tabValue, shouldAnimate) => {
    const key = tabValue || "__all__";
    const btn = tabRefs.current[key];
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
        prev.ready && Math.abs(prev.left - next.left) < 0.5 && Math.abs(prev.width - next.width) < 0.5
          ? prev
          : next
      );
    }
    updateOverflow();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const resized = measure(value, false);
      if (resized) {
        setIndicator((prev) =>
          prev.ready && Math.abs(prev.left - resized.left) < 0.5 && Math.abs(prev.width - resized.width) < 0.5
            ? prev
            : resized
        );
      }
      updateOverflow();
    });
    if (trackRef.current) observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, [value, totalCount, measure, updateOverflow]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const onScroll = () => updateOverflow();
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => track.removeEventListener("scroll", onScroll);
  }, [updateOverflow]);

  return (
    <div className={cn("relative border-b border-border-subtle/80", className)}>
      <nav
        ref={trackRef}
        role="tablist"
        aria-label="Filter applications by stage"
        className={cn(
          "relative flex items-center gap-1 sm:gap-2 overflow-x-auto overflow-y-hidden scrollbar-rail flex-nowrap",
          hasRightOverflow && "tab-rail-fade-right"
        )}
      >
        {/* Sliding active underline beam */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-t-full bg-brand z-0",
            indicator.animate && "transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            indicator.ready ? "opacity-100" : "opacity-0"
          )}
          style={{
            transform: `translate3d(${indicator.left}px, 0, 0)`,
            width: `${indicator.width}px`,
          }}
        />

        {items.map((item) => {
          const isActive = value === item.value;
          const refKey = item.value || "__all__";
          return (
            <button
              key={refKey}
              ref={(el) => {
                tabRefs.current[refKey] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              title={item.label}
              onClick={() => onChange?.(item.value)}
              className={cn(
                "group relative z-10 inline-flex items-center gap-2 px-3 sm:px-3.5 min-h-[44px] py-2.5 whitespace-nowrap shrink-0 cursor-pointer select-none transition-colors duration-150 outline-none",
                "focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:rounded-md",
                isActive
                  ? "text-ink font-semibold"
                  : item.count === 0
                  ? "text-ink-secondary/65 hover:text-ink font-medium"
                  : "text-ink-secondary hover:text-ink font-medium"
              )}
            >
              {item.dotClass && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "w-2 h-2 rounded-full shrink-0 transition-opacity",
                    item.dotClass,
                    isActive || item.count > 0 ? "opacity-100" : "opacity-45 group-hover:opacity-80"
                  )}
                />
              )}
              <span className="font-sans text-[14px]">
                <span className="2xl:hidden">{item.shortLabel}</span>
                <span className="hidden 2xl:inline">{item.label}</span>
              </span>
              <span
                className={cn(
                  "font-mono text-[13px] tabular-nums transition-colors",
                  isActive ? "text-brand font-semibold" : "text-ink-secondary/80"
                )}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
