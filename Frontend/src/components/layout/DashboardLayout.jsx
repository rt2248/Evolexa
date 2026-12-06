import React, { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import SideBar from "../dashboard_page/SideBar";
import ThemeToggleButton from "../shared/ThemeToggleButton";
import AmbientBackdrop from "../shared/AmbientBackdrop";
import useAppTheme from "../../hooks/useAppTheme";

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
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="p-2 -ml-1.5 rounded-xl text-ink hover:bg-surface-overlay/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
              aria-label="Open navigation menu"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.85" d="M4 6h16M4 12h16M4 18h10" />
              </svg>
            </button>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-brand text-brand-foreground flex items-center justify-center font-display font-bold text-xs shadow-sm">
                EX
              </div>
              <span className="font-display font-bold text-base text-ink tracking-tight">
                Evolexa
              </span>
            </div>
          </div>
          <ThemeToggleButton className="w-9 h-9" />
        </header>

        <div key={location.pathname} className="flex-1 flex flex-col min-w-0 overflow-hidden animate-page-enter">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
