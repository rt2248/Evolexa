import React from "react";
import { Link } from "react-router-dom";
import { DOC_MODULES, getDocPath } from "../../docs/registry";
import { cn } from "../../utils/cn";

function SidebarContent({ currentPath, onNavigate }) {
  const isHome = currentPath === "/docs";
  const activeModule = DOC_MODULES.find((mod) =>
    currentPath === getDocPath(mod.slug) || currentPath.startsWith(`${getDocPath(mod.slug)}/`)
  );
  const quickLinkRoute = activeModule?.appRoute || "/dashboard";
  const quickLinkLabel = activeModule?.appLabel || "Open Dashboard";

  return (
    <nav aria-label="Documentation Navigation" className="py-6 lg:py-8 pr-4 pl-2 space-y-8">
      {/* Index Entry */}
      <div className="space-y-1">
        <Link
          to="/docs"
          onClick={onNavigate}
          aria-current={isHome ? "page" : undefined}
          className={cn(
            "relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-display transition-colors",
            isHome
              ? "text-brand font-semibold bg-brand/10"
              : "text-ink-secondary hover:text-ink hover:bg-surface-overlay/50 font-medium"
          )}
        >
          {isHome && (
            <span
              aria-hidden="true"
              className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-brand"
            />
          )}
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 19.5A2.5 2.5 0 016.5 17H20" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
          </svg>
          <span>Overview</span>
        </Link>
      </div>

      {/* Registered Modules */}
      {DOC_MODULES.map((mod) => (
        <div key={mod.slug} className="space-y-2.5">
          <div className="px-3">
            <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-ink">
              {mod.shortTitle}
            </span>
          </div>

          <ul className="space-y-0.5 border-l border-border-subtle/80 ml-3 pl-2.5">
            {mod.pages.map((page) => {
              const target = getDocPath(mod.slug, page.slug);
              const isActive = currentPath === target;

              return (
                <li key={page.id}>
                  <Link
                    to={target}
                    onClick={onNavigate}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "relative block px-3 py-2 rounded-md text-sm font-sans leading-snug transition-colors",
                      isActive
                        ? "text-brand font-bold bg-brand/10"
                        : "text-ink-secondary hover:text-ink hover:bg-surface-overlay/45"
                    )}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute -left-[11px] top-1.5 bottom-1.5 w-[2px] bg-brand rounded-full"
                      />
                    )}
                    {page.navLabel}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {/* Quick Return Link */}
      <div className="pt-6 border-t border-border-subtle/70 px-3">
        <Link
          to={quickLinkRoute}
          onClick={onNavigate}
          className="inline-flex items-center gap-2 text-sm font-sans text-ink-secondary hover:text-cyan transition-colors"
        >
          <span>{quickLinkLabel}</span>
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M9 7h8v8" />
          </svg>
        </Link>
      </div>
    </nav>
  );
}

export default function DocsSidebar({ currentPath, isOpen, onClose }) {
  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 border-r border-border-subtle/70">
        <div className="sticky top-16 max-h-[calc(100vh-4rem)] overflow-y-auto scrollbar-subtle">
          <SidebarContent currentPath={currentPath} />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Documentation menu">
          <div
            className="fixed inset-0 bg-canvas/80 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[290px] max-w-[85vw] h-full glass-floating border-y-0 border-l-0 rounded-none overflow-y-auto scrollbar-subtle px-2">
            <div className="flex items-center justify-between px-4 h-16 border-b border-border-subtle/80">
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink">
                Documentation
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close documentation menu"
                className="p-1.5 rounded-lg bg-transparent text-ink-secondary hover:text-ink transition-all duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <SidebarContent currentPath={currentPath} onNavigate={onClose} />
          </aside>
        </div>
      )}
    </>
  );
}
