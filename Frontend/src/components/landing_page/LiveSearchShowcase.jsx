import React, { useState, useMemo, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'

const PRESET_QUERIES = ['All', 'Frontend', 'Systems', 'Platform', 'Northstar']

const SAMPLE_LISTINGS = [
  {
    id: 's-1',
    role: 'Infrastructure Engineer',
    company: 'Northstar Labs',
    location: 'Remote',
    stack: 'Go · Kubernetes · Platform',
    score: 94,
    tier: 'Strong Fit',
  },
  {
    id: 's-2',
    role: 'Frontend Engineer',
    company: 'Fieldnote',
    location: 'Remote',
    stack: 'React · TypeScript · Accessibility',
    score: 89,
    tier: 'Strong Fit',
  },
  {
    id: 's-3',
    role: 'Systems Engineer',
    company: 'Meridian Systems',
    location: 'Hybrid · Bengaluru',
    stack: 'Rust · Observability · Networking',
    score: 82,
    tier: 'Good Fit',
  },
  {
    id: 's-4',
    role: 'Product Engineer',
    company: 'Harbor Health',
    location: 'Remote',
    stack: 'Python · Data Systems · APIs',
    score: 76,
    tier: 'Good Fit',
  },
  {
    id: 's-5',
    role: 'Platform Software Engineer',
    company: 'Juniper Cloud',
    location: 'Remote',
    stack: 'TypeScript · Go · Distributed',
    score: 86,
    tier: 'Strong Fit',
  },
]

export default function LiveSearchShowcase() {
  const [query, setQuery] = useState('')
  const sectionRef = useRef(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        gsap.fromTo(
          sectionRef.current?.querySelectorAll('.lp-ledger-reveal'),
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: 0.55, stagger: 0.07, ease: 'power2.out' }
        )
        observer.disconnect()
      },
      { threshold: 0.14 }
    )
    if (sectionRef.current) observer.observe(sectionRef.current)
    return () => observer.disconnect()
  }, [])

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    if (!trimmed) return SAMPLE_LISTINGS.slice(0, 4)
    return SAMPLE_LISTINGS.filter(
      (item) =>
        item.role.toLowerCase().includes(trimmed) ||
        item.company.toLowerCase().includes(trimmed) ||
        item.stack.toLowerCase().includes(trimmed) ||
        item.location.toLowerCase().includes(trimmed)
    )
  }, [query])

  const handlePreset = (preset) => {
    setQuery(preset === 'All' ? '' : preset)
  }

  return (
    <section
      ref={sectionRef}
      id="discovery"
      className="lp-reveal py-24 lg:py-32 border-t border-[var(--lp-line)] relative"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        {/* Left: Editorial Controls */}
        <div className="lg:col-span-4 lg:sticky lg:top-28 space-y-6">
          <div className="space-y-4">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[var(--lp-brand)]">
              Job Discovery
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-[1.08] text-[var(--lp-ink)]">
              Filter by fit, <span className="lp-italic-accent">not noise.</span>
            </h2>
            <p className="text-[15.5px] leading-[1.68] text-[var(--lp-ink-secondary)]">
              Evolexa scores every listing against your profile using repeatable rules — zero guesswork or black-box rankings.
            </p>
          </div>

          {/* Hairline Search Input */}
          <div className="pt-2">
            <label htmlFor="landing-job-search" className="sr-only">
              Search roles by title, skill, or company
            </label>
            <div className="relative flex items-center">
              <svg
                className="w-4 h-4 text-[var(--lp-ink-muted)] absolute left-0 pointer-events-none"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                id="landing-job-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, stack, or company..."
                className="lp-hairline-input w-full pl-7 pr-12 py-3 text-[15px] font-sans"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-0 text-xs font-mono text-[var(--lp-ink-muted)] hover:text-[var(--lp-ink)] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Clean Text Filters (No pill spam) */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
            {PRESET_QUERIES.map((preset) => {
              const isActive =
                (preset === 'All' && !query.trim()) ||
                query.toLowerCase() === preset.toLowerCase()
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handlePreset(preset)}
                  className={`pb-1 text-sm font-display transition-colors cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-[var(--lp-ink)] font-semibold border-[var(--lp-brand)]'
                      : 'text-[var(--lp-ink-muted)] border-transparent hover:text-[var(--lp-ink)]'
                  }`}
                >
                  {preset}
                </button>
              )
            })}
          </div>
        </div>

        {/* Right: Open Hairline Listing Ledger (Zero nested card boxes) */}
        <div className="lg:col-span-8">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--lp-line-strong)] font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
            <span>Role · Company · Stack</span>
            <span>Match Score</span>
          </div>

          {filtered.length > 0 ? (
            <ul className="divide-y divide-[var(--lp-line)]">
              {filtered.map((item) => {
                const barColor = item.score >= 86 ? 'var(--lp-brand)' : 'var(--lp-cyan)'
                return (
                  <li
                    key={item.id}
                    className="lp-ledger-reveal group py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--lp-ink)] group-hover:text-[var(--lp-brand)] transition-colors">
                        {item.role}
                      </h3>
                      <p className="text-sm text-[var(--lp-ink-secondary)]">
                        <span className="font-medium text-[var(--lp-ink)]">{item.company}</span>
                        <span className="mx-2 text-[var(--lp-ink-muted)]">·</span>
                        <span>{item.location}</span>
                      </p>
                      <p className="font-mono text-xs text-[var(--lp-ink-muted)] pt-0.5">
                        {item.stack}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-7 shrink-0">
                      <div className="w-28 space-y-1.5">
                        <div className="flex items-baseline justify-between font-mono">
                          <span className="text-sm font-bold text-[var(--lp-ink)]">{item.score}%</span>
                          <span className="text-[11px]" style={{ color: barColor }}>
                            {item.tier}
                          </span>
                        </div>
                        <div className="h-[3px] w-full rounded-full bg-[var(--lp-line)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${item.score}%`, background: barColor }}
                          />
                        </div>
                      </div>

                      <Link
                        to="/signup"
                        className="inline-flex items-center gap-1.5 text-sm font-display font-semibold text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-all hover:translate-x-0.5 shrink-0"
                      >
                        <span>Track</span>
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 12h14m-6-6 6 6-6 6" />
                        </svg>
                      </Link>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="py-16 text-center border-b border-[var(--lp-line)]">
              <p className="font-display text-lg font-semibold text-[var(--lp-ink)]">
                No sample roles match "{query}"
              </p>
              <p className="text-sm text-[var(--lp-ink-secondary)] mt-1">
                Try Frontend, Systems, Platform, or Northstar.
              </p>
            </div>
          )}

          <p className="pt-4 font-mono text-xs text-[var(--lp-ink-muted)]">
            Illustrative sample roles · Live scores adapt to your profile skills &amp; experience.
          </p>
        </div>
      </div>
    </section>
  )
}
