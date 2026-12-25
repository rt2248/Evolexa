import React, { useEffect, useState } from "react";
import { cn } from "../../utils/cn";

export default function DocsToc({ headings = [] }) {
  const [activeId, setActiveId] = useState(headings[0]?.id || "");

  useEffect(() => {
    setActiveId(headings[0]?.id || "");
    if (!headings.length || typeof IntersectionObserver === "undefined") return;

    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter(Boolean);

    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-80px 0px -65% 0px",
        threshold: [0, 1],
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [headings]);

  if (!headings.length) return null;

  return (
    <aside className="hidden xl:block w-[224px] shrink-0" aria-label="On this page">
      <div className="sticky top-24 space-y-3 pl-4">
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
          On this page
        </p>
        <ul className="space-y-1 border-l border-border-subtle/80">
          {headings.map((heading) => {
            const isActive = activeId === heading.id;
            return (
              <li key={heading.id}>
                <a
                  href={`#${heading.id}`}
                  onClick={() => setActiveId(heading.id)}
                  className={cn(
                    "relative block pl-4 py-1 text-[13px] leading-snug transition-colors",
                    heading.level === 3 && "pl-7",
                    isActive
                      ? "text-brand font-semibold"
                      : "text-ink-secondary hover:text-ink"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute -left-[1px] top-1 bottom-1 w-[2px] bg-brand rounded-full"
                    />
                  )}
                  {heading.text}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
