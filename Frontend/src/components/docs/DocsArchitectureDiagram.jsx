import React from "react";

const FLOW_ROWS = [
  {
    step: "01",
    label: "Authenticated Workspace",
    detail: "Career Strategist · Advisor Chat",
    accent: "ink",
  },
  {
    step: "02",
    label: "Authenticated API & Orchestration",
    detail: "Admission · Lease-Fencing · Durable Dispatch",
    accent: "cyan",
  },
];

export default function DocsArchitectureDiagram({ caption }) {
  return (
    <figure className="my-8 space-y-3">
      <div className="bg-surface-primary/80 border border-border-primary/80 rounded-md p-5 sm:p-7 overflow-x-auto scrollbar-subtle shadow-subtle">
        <div className="min-w-[600px] max-w-[720px] mx-auto space-y-0">
          {/* Top Linear Entry */}
          {FLOW_ROWS.map((row, idx) => (
            <div key={row.step} className="flex flex-col items-center">
              <div
                className="w-full max-w-[440px] flex items-center justify-between gap-4 px-4 py-3 rounded-sm bg-surface-secondary border border-border-subtle"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-mono text-xs font-semibold ${
                      row.accent === "cyan" ? "text-cyan" : "text-ink-secondary"
                    }`}
                  >
                    {row.step}
                  </span>
                  <span className="font-display text-sm font-semibold text-ink truncate">
                    {row.label}
                  </span>
                </div>
                <span className="font-mono text-xs text-ink-secondary whitespace-nowrap">
                  {row.detail}
                </span>
              </div>

              {/* Vertical Connector */}
              <div className="h-6 w-px bg-border-primary relative" aria-hidden="true">
                {idx === 1 ? null : (
                  <span className="absolute -bottom-1 -left-[3px] border-l-[3.5px] border-r-[3.5px] border-t-[5px] border-l-transparent border-r-transparent border-t-border-primary" />
                )}
              </div>
            </div>
          ))}

          {/* Fork SVG Connector */}
          <svg
            viewBox="0 0 600 28"
            className="w-full h-7 text-border-primary block"
            aria-hidden="true"
          >
            <line x1="300" y1="0" x2="300" y2="12" stroke="currentColor" strokeWidth="1.2" />
            <line x1="170" y1="12" x2="455" y2="12" stroke="currentColor" strokeWidth="1.2" />
            <line x1="170" y1="12" x2="170" y2="24" stroke="currentColor" strokeWidth="1.2" />
            <line x1="455" y1="12" x2="455" y2="24" stroke="currentColor" strokeWidth="1.2" />
            <polygon points="166,22 174,22 170,28" fill="currentColor" />
            <polygon points="451,22 459,22 455,28" fill="currentColor" />
          </svg>

          {/* Branch Columns */}
          <div className="grid grid-cols-12 gap-5 items-stretch">
            {/* Left Branch: Consent + Intelligence */}
            <div className="col-span-7 flex flex-col items-center space-y-2.5 bg-surface-secondary/50 border border-border-subtle border-l-2 border-l-brand rounded-sm p-4">
              <span className="font-mono text-xs uppercase tracking-wider text-brand font-semibold self-start">
                Per-Turn Grounding Pipeline
              </span>
              <div className="w-full flex items-center justify-between px-3 py-2 bg-surface-primary border border-border-subtle rounded-sm">
                <span className="font-display text-sm font-semibold text-ink">Consent Resolution</span>
                <span className="font-mono text-xs text-ink-secondary">7 opt-in permissions</span>
              </div>
              <div className="h-3 w-px bg-border-primary" aria-hidden="true" />
              <div className="w-full flex items-center justify-between px-3 py-2 bg-surface-primary border border-border-subtle rounded-sm">
                <span className="font-display text-sm font-semibold text-ink">Context Builder</span>
                <span className="font-mono text-xs text-ink-secondary">Allowlisted fields</span>
              </div>
              <div className="h-3 w-px bg-border-primary" aria-hidden="true" />
              <div className="w-full px-3 py-2 bg-surface-primary border border-border-subtle rounded-sm space-y-1">
                <span className="font-display text-sm font-semibold text-ink block">
                  Existing Evolexa Intelligence
                </span>
                <span className="font-mono text-xs text-cyan block">
                  jobMatchingEngine · skillMatcher · experienceCalculator
                </span>
              </div>
            </div>

            {/* Right Branch: Conversation State */}
            <div className="col-span-5 flex flex-col justify-between bg-surface-secondary/50 border border-border-subtle border-l-2 border-l-cyan rounded-sm p-4">
              <span className="font-mono text-xs uppercase tracking-wider text-cyan font-semibold">
                State Layer
              </span>
              <div className="space-y-2 my-auto py-3">
                <div className="px-3 py-2.5 bg-surface-primary border border-border-subtle rounded-sm">
                  <span className="font-display text-sm font-semibold text-ink block">
                    Conversation State
                  </span>
                  <span className="font-mono text-xs text-ink-secondary block mt-0.5">
                    ai_conversations · SSE recovery
                  </span>
                </div>
                <div className="px-3 py-2.5 bg-surface-primary border border-border-subtle rounded-sm">
                  <span className="font-display text-sm font-semibold text-ink block">
                    Strategy Workflows
                  </span>
                  <span className="font-mono text-xs text-ink-secondary block mt-0.5">
                    Drafts vs. confirmed goals
                  </span>
                </div>
              </div>
              <span className="font-mono text-xs text-ink-secondary">
                Account-isolated
              </span>
            </div>
          </div>

          {/* Converge SVG Connector */}
          <svg
            viewBox="0 0 600 28"
            className="w-full h-7 text-border-primary block"
            aria-hidden="true"
          >
            <line x1="175" y1="0" x2="175" y2="12" stroke="currentColor" strokeWidth="1.2" />
            <line x1="455" y1="0" x2="455" y2="12" stroke="currentColor" strokeWidth="1.2" />
            <line x1="175" y1="12" x2="455" y2="12" stroke="currentColor" strokeWidth="1.2" />
            <line x1="300" y1="12" x2="300" y2="24" stroke="currentColor" strokeWidth="1.2" />
            <polygon points="296,22 304,22 300,28" fill="currentColor" />
          </svg>

          {/* Sanitizer -> AI -> Groq -> SSE */}
          <div className="grid grid-cols-3 gap-3">
            <div className="px-3.5 py-2.5 bg-surface-secondary border border-border-subtle rounded-sm text-center">
              <span className="font-display text-sm font-semibold text-ink block">Context Sanitizer</span>
              <span className="font-mono text-xs text-brand block mt-0.5">12,288 B max · Scrubbed</span>
            </div>
            <div className="px-3.5 py-2.5 bg-surface-secondary border border-border-subtle rounded-sm text-center">
              <span className="font-display text-sm font-semibold text-ink block">AI Chat Service</span>
              <span className="font-mono text-xs text-ink-secondary block mt-0.5">Groq API</span>
            </div>
            <div className="px-3.5 py-2.5 bg-surface-secondary border border-border-subtle rounded-sm text-center">
              <span className="font-display text-sm font-semibold text-ink block">SSE Response</span>
              <span className="font-mono text-xs text-green block mt-0.5">Tokens + Grounding</span>
            </div>
          </div>

          <div className="flex justify-center">
            <div className="h-6 w-px bg-border-primary relative" aria-hidden="true">
              <span className="absolute -bottom-1 -left-[3px] border-l-[3.5px] border-r-[3.5px] border-t-[5px] border-l-transparent border-r-transparent border-t-border-primary" />
            </div>
          </div>

          {/* UI Fan-out Outcomes */}
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="px-3.5 py-2.5 border-t-2 border-t-cyan bg-surface-primary border-x border-b border-border-subtle rounded-sm text-center">
              <span className="font-display text-sm font-semibold text-ink block">Grounded Advice</span>
              <span className="font-mono text-xs text-ink-secondary block mt-0.5">Markdown + Code Copy</span>
            </div>
            <div className="px-3.5 py-2.5 border-t-2 border-t-brand bg-surface-primary border-x border-b border-border-subtle rounded-sm text-center">
              <span className="font-display text-sm font-semibold text-ink block">Strategy Workflows</span>
              <span className="font-mono text-xs text-ink-secondary block mt-0.5">4 guided workflows</span>
            </div>
            <div className="px-3.5 py-2.5 border-t-2 border-t-green bg-surface-primary border-x border-b border-border-subtle rounded-sm text-center">
              <span className="font-display text-sm font-semibold text-ink block">Confirmed Goals</span>
              <span className="font-mono text-xs text-ink-secondary block mt-0.5">PostgreSQL persistence</span>
            </div>
          </div>
        </div>
      </div>

      {caption && (
        <figcaption className="text-sm text-ink-secondary font-sans leading-relaxed">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
