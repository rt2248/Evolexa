import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../utils/cn";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const HIDDEN_POSE = {
  above: "translate3d(0, -14px, 0) scale(0.92)",
  below: "translate3d(0, 14px, 0) scale(0.92)",
};
const FADE_POSE = {
  above: "translate3d(0, -4px, 0)",
  below: "translate3d(0, 4px, 0)",
};
const MAX_STAGGER_SLOTS = 10;
const STAGGER_STEP_S = 0.038;
const FADE_SIZE_PX = 56;
const SPRING_EASE =
  "linear(0, 0.0603, 0.2033, 0.3821, 0.5633, 0.7258, 0.8584, 0.9574, 1.0242, 1.0634, 1.0809, 1.0828, 1.0747, 1.0613, 1.046, 1.0313, 1.0186, 1.0085, 1.0012, 0.9965, 0.994, 0.9931, 0.9933, 0.9941, 0.9953, 0.9966, 0.9978, 0.9988, 1)";

const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const FADE_STEPS = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
const FADE_MASK = `linear-gradient(to bottom, ${[
  ...FADE_STEPS.map((t) => `rgba(0, 0, 0, ${smootherstep(t).toFixed(3)}) calc(var(--al-fade-top) * ${t})`),
  ...[...FADE_STEPS]
    .reverse()
    .map((t) => `rgba(0, 0, 0, ${smootherstep(t).toFixed(3)}) calc(100% - var(--al-fade-bottom) * ${t})`),
].join(", ")})`;

/**
 * Tactile spring-tracked list adapted from React Bits AnimatedList.
 * Features live scroll-driven above/below spring pop-in/out, smootherstep edge fade masks,
 * a damped-spring hover/selection ring, and Arrow/Home/End/Enter navigation.
 */
export default function AnimatedLedgerList({
  items,
  listKey,
  onSelectItem,
  renderItem,
  groups = null,
  renderGroupHeader = null,
  disabled = false,
  className,
  showGradients = true,
  fadeSize = FADE_SIZE_PX,
}) {
  const rootRef = useRef(null);
  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const indicatorRef = useRef(null);
  const rowRefs = useRef([]);
  const engineRef = useRef(null);
  const keyboardRef = useRef(false);
  const navigatingRef = useRef(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const settingsRef = useRef({ items, onSelectItem, selectedIndex, disabled, showGradients, fadeSize });
  useEffect(() => {
    settingsRef.current = { items, onSelectItem, selectedIndex, disabled, showGradients, fadeSize };
  });

  // Reset selection cleanly when filter / search / sort changes
  useEffect(() => {
    setSelectedIndex(-1);
    navigatingRef.current = false;
    viewportRef.current?.scrollTo?.({ top: 0 });
  }, [listKey]);

  // Core scroll-reveal + fade-mask + damped-spring ring + keyboard engine
  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const indicator = indicatorRef.current;
    if (!root || !viewport || !track || !indicator) return undefined;

    const scrollParent = root.closest("main");
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const springEase = CSS.supports?.("transition-timing-function", "linear(0, 1)")
      ? SPRING_EASE
      : "cubic-bezier(0.34, 1.4, 0.64, 1)";
    const rowTransition = reduced
      ? "opacity 240ms ease"
      : `transform 620ms ${springEase}, opacity 300ms cubic-bezier(0.22, 1, 0.36, 1)`;
    const poses = reduced ? FADE_POSE : HIDDEN_POSE;

    const spring = { y: 0, h: 0, vy: 0, vh: 0, ty: 0, th: 0, ready: false };
    const fades = { top: "", bottom: "" };
    let raf = 0;
    let last = 0;
    let pointer = [0, 0];
    let engaged = false;

    const isInnerScrollActive = () => viewport.scrollHeight > viewport.clientHeight + 2;

    const applyPose = (element, state) => {
      element.dataset.state = state;
      const pose = state === "in" ? "" : poses[state] || "";
      element.style.transform = pose;
      element.style.opacity = pose ? "0" : "";
    };

    const syncRingState = () => {
      const idx = settingsRef.current.selectedIndex;
      const row = idx >= 0 ? rowRefs.current[idx] : null;
      if (!row) return;
      const state = row.dataset.state || "in";
      if (state === indicator.dataset.state) return;
      indicator.style.transitionDelay = row.style.transitionDelay;
      indicator.style.opacity = state === "in" ? "1" : "0";
      indicator.dataset.state = state;
    };

    const writeIndicator = () => {
      indicator.style.transform = `translate3d(0, ${spring.y.toFixed(2)}px, 0)`;
      indicator.style.height = `${spring.h.toFixed(2)}px`;
    };

    const stepFrame = (now) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      const omega = 30;
      const zeta = 0.78;
      const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
      const h = dt / steps;

      for (let i = 0; i < steps; i++) {
        spring.vy += (omega * omega * (spring.ty - spring.y) - 2 * zeta * omega * spring.vy) * h;
        spring.vh += (omega * omega * (spring.th - spring.h) - 2 * zeta * omega * spring.vh) * h;
        spring.y += spring.vy * h;
        spring.h += spring.vh * h;
      }

      const moving =
        Math.abs(spring.ty - spring.y) > 0.05 ||
        Math.abs(spring.th - spring.h) > 0.05 ||
        Math.abs(spring.vy) + Math.abs(spring.vh) > 0.5;

      if (!moving) {
        spring.y = spring.ty;
        spring.h = spring.th;
        spring.vy = 0;
        spring.vh = 0;
      }

      writeIndicator();
      if (moving) raf = requestAnimationFrame(stepFrame);
    };

    const place = (snap = false) => {
      const idx = settingsRef.current.selectedIndex;
      const row = idx >= 0 ? rowRefs.current[idx] : null;
      if (!row) {
        indicator.style.opacity = "0";
        indicator.dataset.state = "";
        spring.ready = false;
        return;
      }

      const trackRect = track.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      spring.ty = rowRect.top - trackRect.top;
      spring.th = rowRect.height;

      const rowVisible = (row.dataset.state || "in") === "in";
      indicator.style.transitionDelay = "";
      indicator.style.opacity = rowVisible ? "1" : "0";
      indicator.dataset.state = row.dataset.state || "in";

      if (snap || reduced || !spring.ready) {
        spring.y = spring.ty;
        spring.h = spring.th;
        spring.vy = 0;
        spring.vh = 0;
        spring.ready = true;
        writeIndicator();
        return;
      }

      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(stepFrame);
      }
    };

    const updateFades = () => {
      const s = settingsRef.current;
      const span = Math.max(1, s.fadeSize);
      const innerActive = s.showGradients && isInnerScrollActive();
      const top = innerActive ? Math.min(span, Math.max(0, viewport.scrollTop)) : 0;
      const bottom = innerActive
        ? Math.min(span, Math.max(0, viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop))
        : 0;
      const nextTop = `${top.toFixed(1)}px`;
      const nextBottom = `${bottom.toFixed(1)}px`;
      if (nextTop !== fades.top) {
        fades.top = nextTop;
        viewport.style.setProperty("--al-fade-top", nextTop);
      }
      if (nextBottom !== fades.bottom) {
        fades.bottom = nextBottom;
        viewport.style.setProperty("--al-fade-bottom", nextBottom);
      }
      // Keep non-scrolling column header pixel-aligned when the vertical scrollbar appears
      const sbw = Math.max(0, viewport.offsetWidth - viewport.clientWidth);
      root.closest("section")?.style.setProperty("--al-sb-w", `${sbw}px`);
    };

    const reveal = (entrance = false) => {
      const inner = isInnerScrollActive();
      const containerRect = inner
        ? viewport.getBoundingClientRect()
        : scrollParent
        ? scrollParent.getBoundingClientRect()
        : { top: 0, bottom: window.innerHeight, height: window.innerHeight };

      const viewTop = containerRect.top;
      const viewBottom = containerRect.bottom;
      const viewHeight = Math.max(1, containerRect.height || viewBottom - viewTop);
      const viewCenter = (viewTop + viewBottom) / 2;

      let order = 0;
      rowRefs.current.forEach((row) => {
        if (!row) return;
        const rect = row.getBoundingClientRect();
        const overlap = Math.min(viewBottom, rect.bottom) - Math.max(viewTop, rect.top);
        const minVisible = Math.min(rect.height, viewHeight) * 0.35;
        const state = overlap < minVisible ? (rect.top + rect.height / 2 < viewCenter ? "above" : "below") : "in";

        if (!entrance && state === row.dataset.state) return;

        const delay = entrance && state === "in" ? Math.min(order++, MAX_STAGGER_SLOTS) * STAGGER_STEP_S : 0;
        row.style.transition = rowTransition;
        row.style.transitionDelay = delay ? `${delay.toFixed(3)}s, ${delay.toFixed(3)}s` : "";
        applyPose(row, state);
      });

      syncRingState();
    };

    const resetAndReveal = () => {
      const rows = rowRefs.current.filter(Boolean);
      if (!rows.length) return;
      for (const el of rows) {
        el.style.transition = "none";
        el.dataset.state = "";
        applyPose(el, "below");
      }
      // Flush layout once so the spring pop-in animates cleanly from below pose
      void root.offsetHeight;
      updateFades();
      reveal(true);
      place(true);
    };

    const onScroll = () => {
      updateFades();
      reveal(false);
    };

    const resizeObserver = new ResizeObserver(() => {
      updateFades();
      reveal(false);
      place(true);
    });
    resizeObserver.observe(viewport);
    resizeObserver.observe(track);

    const onKeyDown = (event) => {
      const s = settingsRef.current;
      if (s.disabled || event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      const target = event.target;
      if (
        target?.closest?.(
          "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='listbox'], [role='menu'], button[aria-expanded='true']"
        )
      ) {
        return;
      }
      if (document.querySelector("[role='listbox'][data-stage-menu], button[aria-haspopup='listbox'][aria-expanded='true']")) {
        return;
      }

      const active = document.activeElement;
      const insideRoot = Boolean(active && root.contains(active));
      const idle = !active || active === document.body || active === document.documentElement;
      if (!insideRoot && !(engaged && idle)) return;
      if (insideRoot && active.closest("a, button")) return;

      const count = s.items.length;
      if (!count) return;

      const focusedRowEl = insideRoot ? active.closest("[data-ledger-index]") : null;
      const current = focusedRowEl ? Number(focusedRowEl.dataset.ledgerIndex) : s.selectedIndex;
      let next = null;
      if (event.key === "ArrowDown") next = current < 0 ? 0 : Math.min(count - 1, current + 1);
      else if (event.key === "ArrowUp") next = current < 0 ? count - 1 : Math.max(0, current - 1);
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = count - 1;
      else if (event.key === "Enter" && current >= 0 && current < count && idle) {
        event.preventDefault();
        s.onSelectItem?.(s.items[current], current);
        return;
      }

      if (next === null) return;
      event.preventDefault();
      keyboardRef.current = true;
      navigatingRef.current = true;
      setSelectedIndex(next);
      const nextRowBtn = rowRefs.current[next]?.querySelector("[role='button']");
      if (insideRoot && nextRowBtn) {
        nextRowBtn.focus({ preventScroll: true });
      }
    };

    const onPointerMove = (event) => {
      const moved = event.clientX !== pointer[0] || event.clientY !== pointer[1];
      pointer = [event.clientX, event.clientY];
      if (!navigatingRef.current || !moved) return;
      navigatingRef.current = false;
      const row = event.target instanceof Element ? event.target.closest("[data-ledger-index]") : null;
      if (row && root.contains(row)) {
        setSelectedIndex(Number(row.dataset.ledgerIndex));
      }
    };

    const onEnter = () => {
      engaged = true;
    };

    const onLeave = () => {
      engaged = false;
      const active = document.activeElement;
      const hasRowFocus = Boolean(active && root.contains(active));
      if (!navigatingRef.current && !hasRowFocus) setSelectedIndex(-1);
    };

    viewport.addEventListener("scroll", onScroll, { passive: true });
    scrollParent?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onScroll, { passive: true });
    root.addEventListener("pointerenter", onEnter);
    root.addEventListener("pointerleave", onLeave);
    root.addEventListener("pointermove", onPointerMove);

    engineRef.current = { place, syncRingState, updateFades, reveal, resetAndReveal, isInnerScrollActive };
    resetAndReveal();

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      viewport.removeEventListener("scroll", onScroll);
      scrollParent?.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onScroll);
      root.removeEventListener("pointerenter", onEnter);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointermove", onPointerMove);
      engineRef.current = null;
    };
  }, []);

  // Re-run spring scroll-reveal cleanly when filter / search / sort changes
  useIsomorphicLayoutEffect(() => {
    rowRefs.current.length = items.length;
    engineRef.current?.resetAndReveal();
  }, [listKey, items.length]);

  // Animate spring ring & scroll selected row clear of top/bottom fade masks
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.place(false);
    if (!keyboardRef.current) return;
    keyboardRef.current = false;

    const viewport = viewportRef.current;
    const row = selectedIndex >= 0 ? rowRefs.current[selectedIndex] : null;
    if (!viewport || !row) return;

    if (engine.isInnerScrollActive()) {
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      const room = Math.max(0, (viewport.clientHeight - row.offsetHeight) / 2);
      const margin = Math.min(showGradients ? Math.max(16, fadeSize + 8) : 16, room);
      if (top < viewport.scrollTop + margin) {
        viewport.scrollTo({ top: Math.max(0, top - margin), behavior: "smooth" });
      } else if (bottom > viewport.scrollTop + viewport.clientHeight - margin) {
        viewport.scrollTo({ top: bottom - viewport.clientHeight + margin, behavior: "smooth" });
      }
    } else {
      row.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }
  }, [selectedIndex, fadeSize, showGradients]);

  useEffect(() => {
    engineRef.current?.updateFades();
  }, [showGradients, fadeSize]);

  const handleRowHover = (index) => {
    if (!navigatingRef.current) setSelectedIndex(index);
  };

  let runningIndex = 0;

  return (
    <div ref={rootRef} className={cn("relative min-h-0 flex flex-col", className)}>
      <div
        ref={viewportRef}
        className="relative flex-1 min-h-0 overflow-x-hidden md:overflow-y-auto overscroll-contain p-2.5 sm:p-3 custom-scrollbar [--al-fade-top:0px] [--al-fade-bottom:0px]"
        style={
          showGradients
            ? {
                maskImage: FADE_MASK,
                WebkitMaskImage: FADE_MASK,
              }
            : undefined
        }
      >
        <div ref={trackRef} className="relative flex flex-col gap-2.5">
          {groups && renderGroupHeader
            ? groups.map((group) => (
                <div key={group.stage} className="flex flex-col gap-2.5">
                  {renderGroupHeader(group)}
                  {group.jobs.map((item) => {
                    const idx = runningIndex++;
                    const isActive = idx === selectedIndex;
                    return (
                      <div
                        key={item.id ?? idx}
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        data-ledger-index={idx}
                        data-active={isActive ? "true" : undefined}
                        onPointerEnter={() => handleRowHover(idx)}
                        onPointerDown={() => setSelectedIndex(idx)}
                        onFocus={() => setSelectedIndex(idx)}
                        onBlur={(e) => {
                          if (!rootRef.current?.contains(e.relatedTarget) && !rootRef.current?.matches(":hover")) {
                            setSelectedIndex(-1);
                          }
                        }}
                        className="relative origin-center will-change-transform"
                      >
                        {renderItem(item, idx, isActive)}
                      </div>
                    );
                  })}
                </div>
              ))
            : items.map((item, idx) => {
                const isActive = idx === selectedIndex;
                return (
                  <div
                    key={item.id ?? idx}
                    ref={(el) => {
                      rowRefs.current[idx] = el;
                    }}
                    data-ledger-index={idx}
                    data-active={isActive ? "true" : undefined}
                    onPointerEnter={() => handleRowHover(idx)}
                    onPointerDown={() => setSelectedIndex(idx)}
                    onFocus={() => setSelectedIndex(idx)}
                    onBlur={(e) => {
                      if (!rootRef.current?.contains(e.relatedTarget) && !rootRef.current?.matches(":hover")) {
                        setSelectedIndex(-1);
                      }
                    }}
                    className="relative origin-center will-change-transform"
                  >
                    {renderItem(item, idx, isActive)}
                  </div>
                );
              })}

          {/* Spring-tracked gliding selection highlight */}
          <span
            ref={indicatorRef}
            aria-hidden="true"
            className="ledger-indicator-ring pointer-events-none absolute top-0 left-0 right-0 z-[2] rounded-[10px] opacity-0 transition-opacity duration-200 ease-out origin-center"
          />
        </div>
      </div>
    </div>
  );
}
