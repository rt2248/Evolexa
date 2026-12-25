import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { searchDocs } from "../../docs/registry";
import searchIcon from "../../assets/icons/actions/search.svg";
import { cn } from "../../utils/cn";

export default function DocsSearchModal({ isOpen, onClose }) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const navigate = useNavigate();

  const results = useMemo(() => searchDocs(query), [query]);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setSelectedIndex(0);
      return;
    }

    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 20);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleSelect = (item) => {
    if (!item) return;
    const target = item.sectionId ? `${item.path}#${item.sectionId}` : item.path;
    onClose();
    navigate(target);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0
      );
      return;
    }
    if (e.key === "Enter" && results[selectedIndex]) {
      e.preventDefault();
      handleSelect(results[selectedIndex]);
    }
  };

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] sm:pt-[14vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Search Documentation"
    >
      <div
        className="fixed inset-0 bg-canvas/75 backdrop-blur-sm animate-modal-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-2xl glass-floating rounded-xl overflow-hidden animate-modal-content"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Row */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-border-subtle/80">
          <img
            src={searchIcon}
            alt=""
            aria-hidden="true"
            className="w-5 h-5 sidebar-icon opacity-70 shrink-0"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search overview, consent, workflows, database..."
            aria-label="Search documentation"
            className="flex-1 bg-transparent text-base text-ink placeholder:text-ink-muted outline-none font-sans"
          />
          <button
            type="button"
            onClick={onClose}
            className="font-mono text-xs text-ink-secondary hover:text-ink px-2 py-1 rounded bg-surface-secondary/70 border border-border-subtle transition-colors cursor-pointer"
          >
            Esc
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-[55vh] overflow-y-auto custom-scrollbar divide-y divide-border-subtle/60">
          {results.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-1.5">
              <p className="font-display text-base font-semibold text-ink">
                No matching documentation
              </p>
              <p className="text-sm text-ink-secondary">
                Try searching for consent, workflows, Groq, PostgreSQL, or goals.
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={`${item.path}-${item.sectionId}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleSelect(item)}
                  className={cn(
                    "w-full text-left px-5 py-3.5 transition-colors cursor-pointer flex items-start justify-between gap-4",
                    isSelected ? "bg-surface-overlay/75" : "hover:bg-surface-overlay/40"
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs uppercase tracking-wider text-ink-secondary">
                        {item.moduleTitle}
                      </span>
                      <span className="text-ink-muted" aria-hidden="true">/</span>
                      <span
                        className={cn(
                          "font-display text-sm font-semibold",
                          isSelected ? "text-brand" : "text-ink"
                        )}
                      >
                        {item.title}
                      </span>
                      {item.matchedHeading && (
                        <>
                          <span className="text-ink-muted" aria-hidden="true">→</span>
                          <span className="font-mono text-xs text-cyan">
                            {item.matchedHeading}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-ink-secondary line-clamp-1 font-sans">
                      {item.summary}
                    </p>
                  </div>
                  <svg
                    className={cn(
                      "w-4 h-4 shrink-0 mt-1 transition-transform",
                      isSelected ? "text-brand translate-x-0.5" : "text-ink-muted"
                    )}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
