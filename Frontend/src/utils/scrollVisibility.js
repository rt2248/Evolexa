/**
 * Global scroll-visibility controller.
 *
 * Keeps scrollbars invisible at rest, responds immediately on scroll start
 * (starts from a visible floor on frame 0 and eases to full in 70ms),
 * holds briefly while scrolling, and fades out smoothly after stopping.
 */

const FADE_IN_MS = 70;
const INITIAL_JUMP = 0.45;
const HOLD_MS = 450;
const FADE_OUT_MS = 280;

const states = new WeakMap();
let initialized = false;

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeOutQuad(t) {
  return 1 - (1 - t) ** 2;
}

function prefersReducedMotion() {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  } catch {
    return false;
  }
}

function resolveTarget(rawTarget) {
  if (!rawTarget || rawTarget === window || rawTarget === document || rawTarget === document.body) {
    return document.documentElement;
  }
  return rawTarget instanceof HTMLElement ? rawTarget : null;
}

function isScrollableElement(el) {
  if (!el) return false;
  if (el === document.documentElement) {
    return (
      document.documentElement.scrollHeight > window.innerHeight + 1 ||
      document.documentElement.scrollWidth > window.innerWidth + 1
    );
  }
  const style = window.getComputedStyle(el);
  const canScrollY =
    (style.overflowY === "auto" || style.overflowY === "scroll") &&
    el.scrollHeight > el.clientHeight + 1;
  const canScrollX =
    (style.overflowX === "auto" || style.overflowX === "scroll") &&
    el.scrollWidth > el.clientWidth + 1;
  return canScrollY || canScrollX;
}

function findScrollableAncestor(start) {
  let node = resolveTarget(start);
  while (node && node !== document.documentElement) {
    if (isScrollableElement(node)) {
      return node;
    }
    node = node.parentElement;
  }
  return isScrollableElement(document.documentElement) ? document.documentElement : null;
}

function cancelAnimations(state) {
  if (state.rafId) {
    window.cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
  if (state.hideTimer) {
    window.clearTimeout(state.hideTimer);
    state.hideTimer = 0;
  }
}

function animateAlpha(el, state, from, target, durationMs, easingFn) {
  if (state.rafId) {
    window.cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }

  state.alpha = from;
  el.style.setProperty("--sb-alpha", from.toFixed(3));

  if (prefersReducedMotion() || durationMs <= 0 || Math.abs(target - from) < 0.01) {
    state.alpha = target;
    el.style.setProperty("--sb-alpha", target.toFixed(3));
    if (target === 0) {
      el.removeAttribute("data-scrolling");
      el.style.removeProperty("--sb-alpha");
    }
    return;
  }

  const startTime = performance.now();
  const delta = target - from;

  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const value = from + delta * easingFn(progress);

    state.alpha = value;
    el.style.setProperty("--sb-alpha", value.toFixed(3));

    if (progress < 1) {
      state.rafId = window.requestAnimationFrame(step);
    } else {
      state.rafId = 0;
      if (target === 0) {
        el.removeAttribute("data-scrolling");
        el.style.removeProperty("--sb-alpha");
      }
    }
  };

  state.rafId = window.requestAnimationFrame(step);
}

function markScrolling(el) {
  if (!el) return;

  let state = states.get(el);
  if (!state) {
    state = { alpha: 0, rafId: 0, hideTimer: 0 };
    states.set(el, state);
  }

  if (el.getAttribute("data-scrolling") !== "true") {
    el.setAttribute("data-scrolling", "true");
  }

  if (state.hideTimer) {
    window.clearTimeout(state.hideTimer);
    state.hideTimer = 0;
  }

  if (state.alpha < 0.99) {
    const startFrom = Math.max(state.alpha, INITIAL_JUMP);
    const remainingMs = Math.round(FADE_IN_MS * (1 - state.alpha));
    animateAlpha(el, state, startFrom, 1, Math.max(35, remainingMs), easeOutCubic);
  }

  state.hideTimer = window.setTimeout(() => {
    state.hideTimer = 0;
    animateAlpha(el, state, state.alpha, 0, FADE_OUT_MS, easeOutQuad);
  }, HOLD_MS);
}

export function initScrollVisibility() {
  if (initialized || typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  initialized = true;

  // Capture phase catches scroll events from every nested container in the DOM
  window.addEventListener(
    "scroll",
    (event) => {
      markScrolling(resolveTarget(event.target));
    },
    { capture: true, passive: true }
  );

  // Instant response on wheel/trackpad intent
  window.addEventListener(
    "wheel",
    (event) => {
      const target = findScrollableAncestor(event.target);
      if (target) {
        markScrolling(target);
      }
    },
    { capture: true, passive: true }
  );

  window.addEventListener("pagehide", () => {
    const rootState = states.get(document.documentElement);
    if (rootState) cancelAnimations(rootState);
  });
}
