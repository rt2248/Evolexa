import React from "react";
import { Link } from "react-router-dom";
import BrandLogo from "../shared/BrandLogo";
import ThemeToggleButton from "../shared/ThemeToggleButton";
import searchIcon from "../../assets/icons/actions/search.svg";

function hasValidToken() {
  try {
    const token = localStorage.getItem("token");
    if (!token) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1]));
    return Boolean(payload.exp && payload.exp * 1000 > Date.now());
  } catch {
    return false;
  }
}

export default function DocsHeader({ onOpenSearch, onToggleSidebar, isSidebarOpen }) {
  const isAuthenticated = hasValidToken();

  return (
    <header className="sticky top-0 z-40 glass-floating border-x-0 border-t-0 rounded-none border-b border-border-subtle/80">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Mobile Drawer Toggle + Brand + Section Label */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={isSidebarOpen ? "Close documentation menu" : "Open documentation menu"}
            aria-expanded={isSidebarOpen}
            className="lg:hidden p-2 -ml-2 rounded-lg bg-transparent text-ink-secondary hover:text-ink transition-all duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              {isSidebarOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M4 6h16M4 12h16M4 18h10" />
              )}
            </svg>
          </button>

          <Link
            to="/"
            className="flex items-center gap-2.5 group shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded-md"
            aria-label="Evolexa Home"
          >
            <BrandLogo className="h-8 w-8 sm:hidden" />
            <BrandLogo variant="wordmark" className="hidden sm:inline-block h-[19px]" />
          </Link>

          <span className="h-5 w-px bg-border-primary/70 hidden sm:inline-block" aria-hidden="true" />

          <Link
            to="/docs"
            className="font-mono text-xs sm:text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-secondary hover:text-brand transition-colors truncate"
          >
            Docs
          </Link>
        </div>

        {/* Center/Right: Search Trigger + Theme + App Link */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="group flex items-center gap-2.5 h-9 px-3 rounded-lg bg-surface-secondary/75 hover:bg-surface-overlay/85 border border-border-subtle hover:border-border-primary text-ink-secondary hover:text-ink transition-colors cursor-pointer sm:min-w-[210px] md:min-w-[240px] justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            aria-label="Search documentation"
          >
            <span className="flex items-center gap-2 min-w-0">
              <img
                src={searchIcon}
                alt=""
                aria-hidden="true"
                className="w-4 h-4 sidebar-icon opacity-65 group-hover:opacity-100 transition-opacity shrink-0"
              />
              <span className="text-sm font-sans hidden sm:inline truncate">
                Search docs...
              </span>
            </span>
            <kbd className="hidden md:inline-flex items-center font-mono text-xs text-ink-secondary/80 px-1.5 py-0.5 rounded bg-surface-primary/80 border border-border-subtle">
              Ctrl K
            </kbd>
          </button>

          <ThemeToggleButton className="w-9 h-9" />

          <Link
            to={isAuthenticated ? "/dashboard" : "/login"}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-display font-semibold metallic-btn-primary whitespace-nowrap"
          >
            <span>{isAuthenticated ? "Workspace" : "Sign In"}</span>
            <svg className="w-4 h-4 hidden sm:block" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 12h14m-6-6l6 6-6 6" />
            </svg>
          </Link>
        </div>
      </div>
    </header>
  );
}
