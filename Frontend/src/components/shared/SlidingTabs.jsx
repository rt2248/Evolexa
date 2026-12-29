import React, { useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../utils/cn";

/**
 * SlidingTabs — Golden segmented control sharing the sidebar's Speed-Blitz
 * transition DNA (horizontal elastic stretch-and-snap, motion-blur ghost trail,
 * edge speedlines, subtle ambient halo surge, impact ripple, specular sheen,
 * and pass-through wave on skipped tabs).
 */
function getTabGeometry(el, track) {
  if (!el || !track) return { left: 0, width: 0 };
  const elRect = el.getBoundingClientRect();
  const trackRect = track.getBoundingClientRect();
  const scaleX = track.offsetWidth > 0 ? trackRect.width / track.offsetWidth : 1;
  return {
    left: (elRect.left - trackRect.left) / scaleX - track.clientLeft + track.scrollLeft,
    width: elRect.width / scaleX,
  };
}

export default function SlidingTabs({
  value,
  onChange,
  items = [],
  ariaLabel,
  className,
  fullWidth = false,
  size = "md",
}) {
  const trackRef = useRef(null);
  const pillRef = useRef(null);
  const tabRefs = useRef([]);
  const prevIndexRef = useRef(-1);
  const seqRef = useRef(0);

  const activeIndex = items.findIndex((item) => item.value === value);

  const [indicator, setIndicator] = useState({
    left: 0,
    width: 0,
    ready: false,
    blitz: null,
  });

  useLayoutEffect(() => {
    if (activeIndex === -1) {
      prevIndexRef.current = -1;
      setIndicator((prev) => ({ ...prev, ready: false, blitz: null }));
      return;
    }

    const el = tabRefs.current[activeIndex];
    const track = trackRef.current;
    if (!el || !track) return;

    const { left: toLeft, width: toWidth } = getTabGeometry(el, track);
    const prevIndex = prevIndexRef.current;
    prevIndexRef.current = activeIndex;

    if (prevIndex !== -1 && prevIndex !== activeIndex) {
      const prevEl = tabRefs.current[prevIndex];
      const prevGeom = prevEl ? getTabGeometry(prevEl, track) : { left: toLeft, width: toWidth };
      let fromLeft = prevGeom.left;
      let fromWidth = prevGeom.width;

      // Rapid mid-flight switches launch from the pill's live rendered position
      if (pillRef.current && typeof window !== "undefined") {
        const computed = window.getComputedStyle(pillRef.current);
        const matrix = new DOMMatrixReadOnly(computed.transform);
        const liveLeft = matrix.m41;
        const liveWidth = parseFloat(computed.width);
        if (Number.isFinite(liveLeft) && Math.abs(liveLeft - toLeft) > 2) {
          fromLeft = liveLeft;
        }
        if (Number.isFinite(liveWidth) && liveWidth > 0) {
          fromWidth = liveWidth;
        }
      }

      const delta = toLeft - fromLeft;
      const distance = Math.abs(delta);
      const direction = delta >= 0 ? 1 : -1;
      const durationMs = Math.round(Math.min(Math.max(290 + distance * 0.45, 320), 440));
      const stretchExtra = Math.min(distance * 0.58, 110);
      const stretchWidth = Math.round(Math.max(fromWidth, toWidth) + stretchExtra);
      const midLeft =
        direction > 0
          ? fromLeft + distance * 0.24
          : toLeft + distance * 0.14;
      const overshoot = direction * Math.min(Math.max(distance * 0.04, 2), 5);
      const overshootLeft = toLeft + overshoot;
      const squashWidth = Math.max(toWidth - 3, 24);
      const trailLeft = Math.min(fromLeft, toLeft);
      const trailWidth = distance + Math.max(fromWidth, toWidth);

      seqRef.current += 1;
      setIndicator({
        left: toLeft,
        width: toWidth,
        ready: true,
        blitz: {
          seq: seqRef.current,
          fromIndex: prevIndex,
          toIndex: activeIndex,
          fromLeft,
          toLeft,
          fromWidth,
          toWidth,
          midLeft,
          stretchWidth,
          overshootLeft,
          squashWidth,
          trailLeft,
          trailWidth,
          direction,
          durationMs,
        },
      });
    } else {
      setIndicator({
        left: toLeft,
        width: toWidth,
        ready: true,
        blitz: null,
      });
    }

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const currentEl = tabRefs.current[activeIndex];
      const currentTrack = trackRef.current;
      if (!currentEl || !currentTrack) return;
      const { left, width } = getTabGeometry(currentEl, currentTrack);
      setIndicator((prev) => {
        if (Math.abs(prev.left - left) < 0.05 && Math.abs(prev.width - width) < 0.05) {
          return prev;
        }
        return {
          ...prev,
          left,
          width,
          blitz: null,
        };
      });
    });
    if (trackRef.current) observer.observe(trackRef.current);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeIndex, items.length]);

  const blitz = indicator.blitz;

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative overflow-hidden glass-well rounded-xl p-1 select-none",
        fullWidth ? "grid w-full" : "inline-flex items-center",
        className
      )}
      style={
        fullWidth
          ? { gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {/* Transient Horizontal Speed-Blitz Effects */}
      {indicator.ready && blitz && (
        <div
          key={`fx-${blitz.seq}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden z-0"
          style={{
            "--hblitz-duration": `${blitz.durationMs}ms`,
            "--hblitz-grad-dir": blitz.direction > 0 ? "to right" : "to left",
          }}
        >
          {/* Motion-blur ghost corridor */}
          <div
            className="golden-blitz-trail absolute top-1 bottom-1 rounded-lg"
            style={{
              left: `${blitz.trailLeft}px`,
              width: `${blitz.trailWidth}px`,
              transformOrigin: blitz.direction > 0 ? "right center" : "left center",
            }}
          />

          {/* Top & Bottom kinetic speedlines */}
          <div
            className="golden-blitz-speedline absolute top-[5px] h-[1.5px] rounded-full"
            style={{
              left: `${blitz.trailLeft}px`,
              width: `${blitz.trailWidth}px`,
              transformOrigin: blitz.direction > 0 ? "right center" : "left center",
              "--line-delay": "0ms",
            }}
          />
          <div
            className="golden-blitz-speedline absolute bottom-[5px] h-[1.5px] rounded-full"
            style={{
              left: `${blitz.trailLeft}px`,
              width: `${blitz.trailWidth}px`,
              transformOrigin: blitz.direction > 0 ? "right center" : "left center",
              "--line-delay": "28ms",
            }}
          />

          {/* Landing impact ripple */}
          <div
            className="golden-blitz-ripple absolute top-1 bottom-1 rounded-lg"
            style={{
              left: `${blitz.toLeft}px`,
              width: `${blitz.toWidth}px`,
            }}
          />
        </div>
      )}

      {/* Elastic Active Golden Pill + Subtle Ambient Halo + Specular Sheen */}
      <div
        ref={pillRef}
        key={blitz ? `pill-${blitz.seq}` : "pill-static"}
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 bottom-1 left-0 z-0 rounded-lg",
          blitz ? "golden-blitz-pill" : "golden-blitz-pill-idle",
          indicator.ready ? "opacity-100" : "opacity-0"
        )}
        style={
          blitz
            ? {
                transform: `translate3d(${blitz.toLeft}px, 0, 0)`,
                width: `${blitz.toWidth}px`,
                "--hblitz-duration": `${blitz.durationMs}ms`,
                "--hblitz-from-x": `${blitz.fromLeft}px`,
                "--hblitz-mid-x": `${blitz.midLeft}px`,
                "--hblitz-overshoot-x": `${blitz.overshootLeft}px`,
                "--hblitz-to-x": `${blitz.toLeft}px`,
                "--hblitz-from-w": `${blitz.fromWidth}px`,
                "--hblitz-stretch-w": `${blitz.stretchWidth}px`,
                "--hblitz-squash-w": `${blitz.squashWidth}px`,
                "--hblitz-to-w": `${blitz.toWidth}px`,
              }
            : {
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                width: `${indicator.width}px`,
              }
        }
      >
        {/* Subtle ambient halo */}
        <div
          className={cn(
            "golden-blitz-halo absolute -inset-x-1 -inset-y-1 rounded-xl",
            blitz && "golden-blitz-halo-burst"
          )}
        />
        {/* Solid shiny golden pill surface */}
        <div className="golden-tab-pill relative w-full h-full rounded-lg overflow-hidden">
          {blitz && (
            <div
              className="golden-tab-sheen absolute inset-0"
              style={{ "--hblitz-duration": `${blitz.durationMs}ms` }}
            />
          )}
        </div>
      </div>

      {items.map((tab, index) => {
        const isActive = index === activeIndex;
        const minIdx = blitz ? Math.min(blitz.fromIndex, blitz.toIndex) : -1;
        const maxIdx = blitz ? Math.max(blitz.fromIndex, blitz.toIndex) : -1;
        const isPassed = Boolean(blitz && index > minIdx && index < maxIdx);
        const passDelay = isPassed ? Math.abs(index - blitz.fromIndex) * 26 : 0;

        return (
          <button
            key={tab.value}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange?.(tab.value)}
            className={cn(
              "group relative z-10 inline-flex items-center justify-center rounded-lg font-sans transition-colors duration-200 outline-none cursor-pointer whitespace-nowrap",
              "focus-visible:ring-2 focus-visible:ring-brand/60",
              size === "sm"
                ? "px-3 py-1.5 text-xs sm:text-sm"
                : "px-3 py-2 text-[13px] sm:text-sm",
              fullWidth && "w-full",
              isActive
                ? "text-brand-foreground font-semibold"
                : "text-ink-secondary hover:text-ink font-medium"
            )}
          >
            <span
              key={isPassed ? `pass-${blitz.seq}` : "inner"}
              style={
                isPassed
                  ? {
                      "--hpass-delay": `${passDelay}ms`,
                      "--hpass-nudge": `${blitz.direction * 2.5}px`,
                    }
                  : undefined
              }
              className={cn(
                "inline-flex items-center justify-center gap-1.5",
                isPassed && "golden-tab-pass"
              )}
            >
              <span className="inline-grid justify-items-center">
                <span
                  aria-hidden="true"
                  className="col-start-1 row-start-1 font-semibold invisible pointer-events-none select-none"
                >
                  {tab.label}
                </span>
                <span className="col-start-1 row-start-1">{tab.label}</span>
              </span>
              {tab.hasDot && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "w-1.5 h-1.5 rounded-full shrink-0 transition-colors duration-200",
                    isActive ? "bg-brand-foreground/80" : "bg-brand"
                  )}
                />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
