import BrandLogo from "../shared/BrandLogo";
import React, { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import SideBar from "../dashboard_page/SideBar";
import ThemeToggleButton from "../shared/ThemeToggleButton";
import AmbientBackdrop from "../shared/AmbientBackdrop";
import RouteLoader from "../shared/RouteLoader";
import RouteErrorBoundary from "../shared/RouteErrorBoundary";
import { prefetchWorkspaceRoutes } from "../../routes/routePrefetch";
import useAppTheme from "../../hooks/useAppTheme";
import { getApiUrl } from "../../utils/config";

const ROUTE_LABELS = {
  "/dashboard": "Opening Application Pipeline...",
  "/jobsearch": "Opening Job Discovery...",
  "/applications": "Loading Applications...",
  "/insights": "Loading Insights...",
  "/career-strategist": "Opening Career Strategist...",
  "/network": "Loading Network...",
  "/profile": "Loading Profile...",
};

export default function DashboardLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [userData, setUserData] = useState(null);
  const [isLoadingUser, setIsLoadingUser] = useState(true);
  const location = useLocation();
  const { theme } = useAppTheme();

  // Single authenticated profile fetch shared with SideBar and nested workspace pages
  useEffect(() => {
    let cancelled = false;

    const fetchUserData = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        if (!cancelled) setIsLoadingUser(false);
        return;
      }

      try {
        setIsLoadingUser(true);
        const res = await fetch(getApiUrl("/api/profile/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setUserData(data.profile);
        } else {
          const authRes = await fetch(getApiUrl("/api/auth/me"), {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (authRes.ok) {
            const authData = await authRes.json();
            if (!cancelled) setUserData(authData.user);
          }
        }
      } catch (err) {
        console.error("Failed to fetch user data for workspace:", err);
      } finally {
        if (!cancelled) setIsLoadingUser(false);
      }
    };

    fetchUserData();

    const handleProfileUpdate = (e) => {
      if (e.detail) {
        setUserData((prev) => ({ ...prev, ...e.detail }));
      }
    };
    window.addEventListener("profile:updated", handleProfileUpdate);
    const cancelPrefetch = prefetchWorkspaceRoutes();
    return () => {
      cancelled = true;
      cancelPrefetch();
      window.removeEventListener("profile:updated", handleProfileUpdate);
    };
  }, []);

  return (
    <div
      className="relative flex h-screen overflow-hidden obsidian-ambient-canvas text-ink font-sans"
      data-theme={theme}
    >
      <AmbientBackdrop variant="workspace" />
      <SideBar
        isSidebarOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onExpand={() => setIsSidebarOpen(true)}
        onCollapse={() => setIsSidebarOpen(false)}
        userData={userData}
        isLoadingUser={isLoadingUser}
      />
      <div
        className="relative z-10 flex flex-col flex-1 min-w-0 h-screen md:ml-[88px] dashboard-window overflow-hidden"
      >
        {/* Mobile Floating Glass Navigation Header (< 768px) */}
        <header className="md:hidden shrink-0 flex items-center justify-between px-4 h-14 border-b border-border-subtle/80 glass-floating">
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            aria-label="Open navigation menu"
            title="Open navigation menu"
            className="inline-flex items-center justify-center p-1.5 -ml-1.5 rounded-lg bg-transparent transition-transform duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <BrandLogo className="h-8 w-8" alt="" />
          </button>
          <ThemeToggleButton className="w-9 h-9" />
        </header>

        <RouteErrorBoundary key={location.pathname}>
          <Suspense
            fallback={
              <RouteLoader
                variant="workspace"
                label={ROUTE_LABELS[location.pathname] || "Loading workspace..."}
              />
            }
          >
            <div
              key={location.pathname}
              className="flex-1 flex flex-col min-w-0 overflow-hidden animate-workspace-enter"
            >
              <Outlet context={{ userData, isLoadingUser }} />
            </div>
          </Suspense>
        </RouteErrorBoundary>
      </div>
    </div>
  );
}
