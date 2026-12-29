/**
 * Shared dynamic route importers and prefetch helpers.
 * Keeping React.lazy() and prefetchRoute() on the exact same import() factories
 * guarantees warmed chunks match the rendered routes 1:1.
 */

const routeImporters = {
  "/dashboard": () => import("../pages/dashboard/Dashboard"),
  "/jobsearch": () => import("../pages/dashboard/JobSearch"),
  "/applications": () => import("../pages/dashboard/Applications"),
  "/insights": () => import("../pages/dashboard/Insights"),
  "/career-strategist": () => import("../pages/dashboard/CareerStrategist"),
  "/network": () => import("../pages/dashboard/Network"),
  "/profile": () => import("../pages/dashboard/Profile"),
  "/docs": () => import("../pages/docs/DocsPage"),
};

const WORKSPACE_PREFETCH_PATHS = [
  "/profile",
  "/jobsearch",
  "/applications",
  "/insights",
  "/dashboard",
  "/career-strategist",
  "/network",
];

const prefetched = new Set();

function shouldSkipBackgroundPrefetch() {
  if (typeof navigator === "undefined") return true;
  const conn = navigator.connection;
  if (!conn) return false;
  return Boolean(conn.saveData || conn.effectiveType === "slow-2g" || conn.effectiveType === "2g");
}

function prefetchRoute(path) {
  if (!path || typeof path !== "string") return;
  const cleanPath = path.split("?")[0];
  const importer = routeImporters[cleanPath];
  if (!importer || prefetched.has(cleanPath)) return;

  prefetched.add(cleanPath);
  importer().catch(() => {
    // Allow retry on subsequent hover/navigation if transient network error occurred
    prefetched.delete(cleanPath);
  });
}

function prefetchWorkspaceRoutes() {
  if (shouldSkipBackgroundPrefetch()) return () => {};

  let cancelled = false;
  let timerId = null;
  let idleId = null;

  const start = () => {
    if (cancelled) return;
    WORKSPACE_PREFETCH_PATHS.forEach((path, index) => {
      window.setTimeout(() => {
        if (!cancelled) prefetchRoute(path);
      }, index * 250);
    });
  };

  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
    idleId = window.requestIdleCallback(start, { timeout: 2500 });
  } else if (typeof window !== "undefined") {
    timerId = window.setTimeout(start, 1200);
  }

  return () => {
    cancelled = true;
    if (idleId !== null && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(idleId);
    }
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
  };
}

export { routeImporters, prefetchRoute, prefetchWorkspaceRoutes };
