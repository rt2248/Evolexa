import React, { useState, useRef } from 'react'
import gsap from 'gsap'
import BrandLogo from '../shared/BrandLogo'
import SlidingTabs from '../shared/SlidingTabs'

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

export default function HeroProductPreview() {
  const [activeKey, setActiveKey] = useState('interview')
  const bodyRef = useRef(null)
  const tweenRef = useRef(null)
  const current = DEMO_STAGES.find((s) => s.key === activeKey) || DEMO_STAGES[1]

  const handleSelectStage = (key) => {
    if (key === activeKey) return
    setActiveKey(key)
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && bodyRef.current) {
      tweenRef.current?.kill()
      tweenRef.current = gsap.fromTo(
        bodyRef.current,
        { opacity: 0.45, y: 6 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' }
      )
    }
  }

  return (
    <section
      id="preview"
      className="lp-reveal py-24 lg:py-32 relative border-t border-[var(--lp-line)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
        {/* Left Lead */}
        <div className="lg:col-span-5 space-y-5">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[var(--lp-brand)]">
            Interactive Preview
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
            See the next move{' '}
            <span className="lp-italic-accent whitespace-nowrap">at a glance.</span>
          </h2>
          <p className="text-[15.5px] sm:text-base leading-[1.7] text-[var(--lp-ink-secondary)] max-w-md">
            Toggle a stage on the right to see how every application keeps its latest update, fit score, and next step locked together.
          </p>
          <p className="pt-3 border-t border-[var(--lp-line)] font-mono text-xs text-[var(--lp-ink-muted)] tracking-wide">
            Saved · Applied · OA · Interview · Offer
          </p>
        </div>

        {/* Right: Elevated Preview Card with Slow Calm Revolving Perimeter Beam */}
        <div className="lg:col-span-7">
          <div className="lp-hero-orbit-shell">
            <div aria-hidden="true" className="lp-hero-orbit-halo">
              <div className="lp-hero-orbit-spinner" />
            </div>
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

                <SlidingTabs
                  value={activeKey}
                  onChange={handleSelectStage}
                  size="sm"
                  ariaLabel="Preview application stage"
                  items={DEMO_STAGES.map((stage) => ({
                    value: stage.key,
                    label: stage.label,
                  }))}
                />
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

              {/* Body */}
              <div ref={bodyRef} className="px-5 sm:px-7 py-6 sm:py-7 space-y-6" aria-live="polite">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--lp-ink)]">
                      {current.role}
                    </h3>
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
