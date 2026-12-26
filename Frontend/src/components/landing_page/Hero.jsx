import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import BrandLogo from '../shared/BrandLogo'

const STAGE_ORDER = [
  { full: 'Saved', short: 'Saved' },
  { full: 'Applied', short: 'Applied' },
  { full: 'Assessment', short: 'OA' },
  { full: 'Interview', short: 'Round' },
  { full: 'Offer', short: 'Offer' },
]

const DEMO_STAGES = [
  {
    key: 'applied',
    label: 'Applied',
    stageIndex: 1,
    stepLabel: '02 / 07',
    accent: 'var(--lp-cyan)',
    role: 'Senior Frontend Engineer',
    company: 'Northstar Labs · Remote',
    matchScore: '92%',
    update: 'Resume and portfolio submitted to engineering team.',
    nextAction: 'Send a concise follow-up note if no update arrives in 5 days.',
    timeline: [
      { label: 'Role saved from Job Discovery', date: 'Mon' },
      { label: 'Application submitted with tailored resume', date: 'Tue' },
    ],
  },
  {
    key: 'interview',
    label: 'Interview',
    stageIndex: 3,
    stepLabel: '04 / 07',
    accent: 'var(--lp-brand)',
    role: 'Senior Frontend Engineer',
    company: 'Northstar Labs · Remote',
    matchScore: '92%',
    update: 'Technical architecture conversation scheduled for Thursday.',
    nextAction: 'Review state-management notes and prepare two system design questions.',
    timeline: [
      { label: 'Recruiter screen completed', date: 'Thu' },
      { label: 'Round 2 · Architecture interview booked', date: 'Next' },
    ],
  },
  {
    key: 'offer',
    label: 'Offer',
    stageIndex: 4,
    stepLabel: '06 / 07',
    accent: 'var(--lp-green)',
    role: 'Senior Frontend Engineer',
    company: 'Northstar Labs · Remote',
    matchScore: '92%',
    update: 'Written compensation package received for review.',
    nextAction: 'Compare equity terms and respond before Friday deadline.',
    timeline: [
      { label: 'Final hiring manager debrief passed', date: 'Tue' },
      { label: 'Offer letter attached to role notes', date: 'Today' },
    ],
  },
]

export default function Hero() {
  const [activeKey, setActiveKey] = useState('interview')
  const heroRef = useRef(null)
  const bodyRef = useRef(null)
  const activeTweenRef = useRef(null)

  const current = DEMO_STAGES.find((s) => s.key === activeKey) || DEMO_STAGES[1]

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const ctx = gsap.context(() => {
      gsap
        .timeline({ defaults: { ease: 'power3.out' } })
        .fromTo('.lp-hero-copy', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.65 })
        .fromTo('.lp-hero-stage', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.72 }, '-=0.4')
    }, heroRef)

    return () => {
      ctx.revert()
      activeTweenRef.current?.kill()
    }
  }, [])

  const handleSelectStage = (key) => {
    if (key === activeKey) return
    setActiveKey(key)
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && bodyRef.current) {
      activeTweenRef.current?.kill()
      activeTweenRef.current = gsap.fromTo(
        bodyRef.current,
        { opacity: 0.45, y: 6 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' }
      )
    }
  }

  return (
    <section
      ref={heroRef}
      id="pipeline"
      className="relative isolate pt-28 pb-20 sm:pt-36 sm:pb-24 lg:pt-44 lg:pb-32 overflow-hidden"
    >
      <div aria-hidden="true" className="lp-hero-grid pointer-events-none absolute inset-0 -z-10" />
      <div aria-hidden="true" className="lp-hero-glow pointer-events-none absolute inset-0 -z-10" />

      <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-12 items-center">
        {/* Left: Editorial Copy */}
        <div className="lp-hero-copy lg:col-span-5 space-y-7">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-[var(--lp-brand)]">
            Career Operating Environment
          </p>

          <h1 className="font-display text-[2.85rem] sm:text-6xl lg:text-[4.15rem] xl:text-[4.55rem] font-bold leading-[1.03] tracking-[-0.04em] text-[var(--lp-ink)]">
            Every role,
            <br />
            saved <span className="lp-italic-accent whitespace-nowrap">to signed.</span>
          </h1>

          <p className="text-base sm:text-[17.5px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-[42ch]">
            Track applications, score job fit deterministically, and keep interview context in one quiet workspace.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/signup"
              className="lp-btn-primary inline-flex items-center gap-2 h-12 px-6 rounded-lg text-[15px]"
            >
              <span>Start free</span>
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </Link>
            <Link
              to="/docs"
              className="lp-btn-ghost inline-flex items-center h-12 px-5 rounded-lg text-[15px]"
            >
              Read docs
            </Link>
          </div>

          <div className="pt-6 border-t border-[var(--lp-line)] grid grid-cols-3 gap-4 max-w-md">
            <div>
              <p className="font-mono text-xl font-semibold text-[var(--lp-ink)]">07</p>
              <p className="text-xs text-[var(--lp-ink-muted)] mt-0.5">Pipeline stages</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-[var(--lp-ink)]">0–100</p>
              <p className="text-xs text-[var(--lp-ink-muted)] mt-0.5">Rule-based fit</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-[var(--lp-ink)]">Opt-in</p>
              <p className="text-xs text-[var(--lp-ink-muted)] mt-0.5">AI data access</p>
            </div>
          </div>
        </div>

        {/* Right: Elevated Product Surface with Revolving Evolexa Border Beam */}
        <div className="lp-hero-stage lg:col-span-7">
          <div className="lp-hero-orbit-shell">
            {/* Soft outer ambient halo synced with the revolving beam */}
            <div aria-hidden="true" className="lp-hero-orbit-halo">
              <div className="lp-hero-orbit-spinner" />
            </div>

            {/* Crisp 1.5px revolving perimeter track */}
            <div aria-hidden="true" className="lp-hero-orbit-clip">
              <div className="lp-hero-orbit-spinner" />
            </div>

            <div className="lp-hero-orbit-inner">
            {/* Top Bar */}
            <div className="px-5 sm:px-7 py-4 border-b border-[var(--lp-line)] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo className="h-6 w-6 shrink-0" alt="" />
                <span className="hidden sm:inline font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-ink-muted)] truncate">
                  Application Preview · {current.stepLabel}
                </span>
              </div>

              <div
                role="tablist"
                aria-label="Preview application stage"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--lp-surface-subtle)] border border-[var(--lp-line)] shrink-0"
              >
                {DEMO_STAGES.map((stage) => {
                  const isActive = stage.key === activeKey
                  return (
                    <button
                      key={stage.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => handleSelectStage(stage.key)}
                      className={`lp-stage-tab px-2.5 sm:px-3 py-1 rounded-md text-xs font-display cursor-pointer ${
                        isActive ? 'lp-stage-tab-active' : ''
                      }`}
                    >
                      {stage.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Stage Progress Hairline */}
            <div className="px-5 sm:px-7 pt-6 pb-5 border-b border-[var(--lp-line)]">
              <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
                {STAGE_ORDER.map((stage, idx) => {
                  const isCurrent = idx === current.stageIndex
                  const isDone = idx < current.stageIndex
                  return (
                    <div key={stage.full} className="min-w-0">
                      <div
                        className="h-[3px] rounded-full transition-colors duration-300"
                        style={{
                          background: isCurrent
                            ? current.accent
                            : isDone
                            ? 'var(--lp-cyan)'
                            : 'var(--lp-line)',
                        }}
                      />
                      <p
                        className={`mt-2 text-[10px] sm:text-xs font-mono truncate transition-colors ${
                          isCurrent
                            ? 'text-[var(--lp-ink)] font-semibold'
                            : isDone
                            ? 'text-[var(--lp-ink-secondary)]'
                            : 'text-[var(--lp-ink-muted)]'
                        }`}
                      >
                        <span className="sm:hidden">{stage.short}</span>
                        <span className="hidden sm:inline">{stage.full}</span>
                      </p>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Body (Open hairline layout — zero nested cards) */}
            <div ref={bodyRef} className="px-5 sm:px-7 py-6 sm:py-7 space-y-6" aria-live="polite">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--lp-ink)]">
                    {current.role}
                  </h2>
                  <p className="text-sm sm:text-[15px] text-[var(--lp-ink-secondary)] mt-1">
                    {current.company}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--lp-cyan)' }}>
                    {current.matchScore}
                  </p>
                  <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--lp-ink-muted)]">
                    Match fit
                  </p>
                </div>
              </div>

              <div className="pt-5 border-t border-[var(--lp-line)] grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
                    Latest Update
                  </p>
                  <p className="text-[14.5px] leading-relaxed text-[var(--lp-ink)]">
                    {current.update}
                  </p>
                </div>

                <div className="space-y-1.5 sm:pl-6 sm:border-l sm:border-[var(--lp-line)]">
                  <p
                    className="font-mono text-[11px] uppercase tracking-[0.14em] font-semibold"
                    style={{ color: current.accent }}
                  >
                    Next Action
                  </p>
                  <p className="text-[14.5px] leading-relaxed text-[var(--lp-ink)]">
                    {current.nextAction}
                  </p>
                </div>
              </div>

              <div className="pt-5 border-t border-[var(--lp-line)] space-y-2.5">
                {current.timeline.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-4 text-sm">
                    <span className="flex items-center gap-2.5 text-[var(--lp-ink-secondary)] min-w-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: current.accent }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="font-mono text-xs text-[var(--lp-ink-muted)] shrink-0">
                      {item.date}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
