import BrandLogo from "../shared/BrandLogo";
import React, { Suspense, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import SideBar from "../dashboard_page/SideBar";
import ThemeToggleButton from "../shared/ThemeToggleButton";
import AmbientBackdrop from "../shared/AmbientBackdrop";
import RouteLoader from "../shared/RouteLoader";
import useAppTheme from "../../hooks/useAppTheme";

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
  const location = useLocation();
  const { theme } = useAppTheme();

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
            <Outlet />
          </div>
        </Suspense>
      </div>
    </div>
  );
}
