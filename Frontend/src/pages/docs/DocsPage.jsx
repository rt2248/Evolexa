import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import AmbientBackdrop from "../../components/shared/AmbientBackdrop";
import {
  DocsHeader,
  DocsSidebar,
  DocsToc,
  DocsSearchModal,
  DocsBlockRenderer,
} from "../../components/docs";
import {
  DOC_MODULES,
  findDocEntry,
  getDocPath,
  getPageHeadings,
} from "../../docs/registry";
import useAppTheme from "../../hooks/useAppTheme";

function DocsHomeView() {
  return (
    <article className="max-w-[880px] space-y-12 animate-docs-enter">
      {/* Header */}
      <header className="space-y-4">
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-brand">
          Product &amp; Technical Reference
        </p>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-[-0.03em] text-ink leading-[1.08]">
          Evolexa Documentation
        </h1>
        <p className="font-sans text-base sm:text-[17px] leading-[1.7] text-ink-secondary max-w-[62ch]">
          Guides covering setup, job discovery, match scoring, application tracking, analytics, privacy controls, and career strategy.
        </p>
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <Link
            to="/docs/getting-started"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg text-sm font-display font-semibold metallic-btn-primary whitespace-nowrap"
          >
            <span>Quick Start</span>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 12h14m-6-6l6 6-6 6" />
            </svg>
          </Link>
          <Link
            to="/docs/career-strategist"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg text-sm font-display font-semibold metallic-btn-secondary whitespace-nowrap"
          >
            <span>Career Strategist</span>
          </Link>
        </div>
      </header>

      {/* Core Product Guides — Hairline-separated editorial directory */}
      <section className="space-y-2 border-t border-border-subtle/80 divide-y divide-border-subtle/70">
        {DOC_MODULES.map((mod, modIdx) => (
          <div
            key={mod.slug}
            className="py-8 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8 items-start"
          >
            {/* Module Title & Summary */}
            <div className="md:col-span-5 space-y-2">
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-xs font-semibold text-brand shrink-0">
                  {String(modIdx + 1).padStart(2, "0")}
                </span>
                <Link
                  to={getDocPath(mod.slug)}
                  className="font-display text-xl sm:text-[22px] font-bold tracking-tight text-ink hover:text-brand transition-colors"
                >
                  {mod.title}
                </Link>
              </div>
              <p className="font-sans text-[14.5px] leading-relaxed text-ink-secondary pl-6 md:pl-7">
                {mod.description}
              </p>
            </div>

            {/* Direct Chapter Links */}
            <div className="md:col-span-7 pl-6 md:pl-0">
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {mod.pages.map((page) => (
                  <li key={page.id}>
                    <Link
                      to={getDocPath(mod.slug, page.slug)}
                      className="group py-1.5 inline-flex items-center gap-2 text-[14.5px] font-sans text-ink/90 hover:text-brand transition-colors"
                    >
                      <svg
                        className="w-3.5 h-3.5 text-ink-muted group-hover:text-brand group-hover:translate-x-0.5 transition-all shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                      </svg>
                      <span>{page.navLabel}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </section>
    </article>
  );
}

function DocsMissingView() {
  return (
    <div className="max-w-[640px] py-12 space-y-5 animate-docs-enter">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-red">
        Document Not Found
      </p>
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
        No matching documentation page
      </h1>
      <p className="font-sans text-base leading-relaxed text-ink-secondary">
        The requested route does not match any registered Evolexa documentation chapter.
      </p>
      <div className="pt-2">
        <Link
          to="/docs"
          className="inline-flex items-center gap-2 h-10 px-4 rounded-lg text-sm font-display font-semibold metallic-btn-primary"
        >
          Return to Docs
        </Link>
      </div>
    </div>
  );
}

export default function DocsPage() {
  const { moduleSlug, pageSlug } = useParams();
  const location = useLocation();
  const { theme } = useAppTheme();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const isHome = !moduleSlug;
  const entry = useMemo(
    () => (isHome ? null : findDocEntry(moduleSlug, pageSlug || "")),
    [isHome, moduleSlug, pageSlug]
  );

  const headings = useMemo(
    () => (entry ? getPageHeadings(entry.page) : []),
    [entry]
  );

  // Keyboard shortcut: Ctrl+K / Cmd+K opens quick docs search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Scroll to anchor or top cleanly on route change (instant swap — no artificial loader delay)
  useEffect(() => {
    setIsSidebarOpen(false);
    if (location.hash) {
      const targetId = location.hash.slice(1);
      const timer = setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
      return () => clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname, location.hash]);

  return (
    <div
      className="relative min-h-screen obsidian-ambient-canvas text-ink font-sans flex flex-col animate-route-enter"
      data-theme={theme}
    >
      <AmbientBackdrop variant="workspace" />

      <DocsHeader
        onOpenSearch={() => setIsSearchOpen(true)}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        isSidebarOpen={isSidebarOpen}
      />

      <div className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto flex">
        <DocsSidebar
          currentPath={location.pathname}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />

        <main className="flex-1 min-w-0 px-5 sm:px-8 lg:px-12 xl:px-16 py-10 sm:py-12 pb-24 flex justify-between gap-10 xl:gap-14">
          <div className="flex-1 min-w-0">
            {isHome ? (
              <DocsHomeView />
            ) : !entry ? (
              <DocsMissingView />
            ) : (
              <article key={location.pathname} className="max-w-[780px] animate-docs-enter">
                {/* Breadcrumb */}
                <nav
                  aria-label="Breadcrumb"
                  className="flex flex-wrap items-center gap-2 font-mono text-xs text-ink-secondary mb-6"
                >
                  <Link to="/docs" className="hover:text-brand transition-colors">
                    Docs
                  </Link>
                  <span className="text-ink-muted" aria-hidden="true">/</span>
                  <Link
                    to={getDocPath(entry.module.slug)}
                    className="hover:text-brand transition-colors"
                  >
                    {entry.module.title}
                  </Link>
                  {entry.page.slug && (
                    <>
                      <span className="text-ink-muted" aria-hidden="true">/</span>
                      <span className="text-ink">{entry.page.navLabel}</span>
                    </>
                  )}
                </nav>

                {/* Page Header */}
                <header className="space-y-4 mb-10">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs">
                    <span className="text-brand font-semibold uppercase tracking-[0.14em]">
                      {entry.page.eyebrow}
                    </span>
                    <span className="text-ink-muted" aria-hidden="true">·</span>
                    <span className="text-ink-secondary">{entry.page.readingTime}</span>
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-[-0.025em] text-ink leading-[1.12]">
                    {entry.page.title}
                  </h1>

                  <p className="font-sans text-base sm:text-[17px] leading-[1.7] text-ink-secondary max-w-[66ch]">
                    {entry.page.summary}
                  </p>

                  {/* Metadata Ledger on Module Overview Page */}
                  {entry.page.slug === "" && entry.module.metadata?.length > 0 && (
                    <dl className="pt-5 mt-6 border-t border-border-subtle/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
                      {entry.module.metadata.map((item) => (
                        <div key={item.label} className="space-y-0.5">
                          <dt className="font-mono text-xs uppercase tracking-[0.1em] text-ink-secondary">
                            {item.label}
                          </dt>
                          <dd className="font-sans text-sm font-medium text-ink leading-snug">
                            {item.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </header>

                {/* Structured Documentation Content */}
                <div className="docs-content">
                  {entry.page.blocks.map((block, index) => (
                    <DocsBlockRenderer
                      key={block.id || `${block.type}-${index}`}
                      block={block}
                    />
                  ))}
                </div>

                {/* Prev / Next Chapter Navigation */}
                {(entry.prev || entry.next) && (
                  <nav
                    aria-label="Chapter Navigation"
                    className="mt-16 pt-8 border-t border-border-subtle/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-6"
                  >
                    {entry.prev ? (
                      <Link
                        to={entry.prev.path}
                        className="group space-y-1 text-left max-w-xs"
                      >
                        <span className="font-mono text-xs uppercase tracking-[0.12em] text-ink-secondary flex items-center gap-1.5">
                          <svg className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                          </svg>
                          Previous
                        </span>
                        <span className="block font-display text-base sm:text-lg font-semibold text-ink group-hover:text-brand transition-colors">
                          {entry.prev.page.navLabel}
                        </span>
                      </Link>
                    ) : (
                      <div />
                    )}

                    {entry.next && (
                      <Link
                        to={entry.next.path}
                        className="group space-y-1 text-left sm:text-right max-w-xs sm:ml-auto"
                      >
                        <span className="font-mono text-xs uppercase tracking-[0.12em] text-ink-secondary inline-flex items-center gap-1.5">
                          Next
                          <svg className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                          </svg>
                        </span>
                        <span className="block font-display text-base sm:text-lg font-semibold text-ink group-hover:text-brand transition-colors">
                          {entry.next.page.navLabel}
                        </span>
                      </Link>
                    )}
                  </nav>
                )}
              </article>
            )}
          </div>

          {!isHome && entry && (
            <div key={`toc-${location.pathname}`} className="animate-docs-toc-enter">
              <DocsToc headings={headings} />
            </div>
          )}
        </main>
      </div>

      <DocsSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
    </div>
  );
}
