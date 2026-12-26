import React, { useState } from 'react'

const PERMISSION_ITEMS = [
  { id: 'skills', name: 'Skills & Tech Stack', desc: 'Compare strengths against saved listings', defaultOn: true },
  { id: 'pipeline', name: 'Application Pipeline', desc: 'Spot stalled interviews and follow-ups', defaultOn: true },
  { id: 'history', name: 'Work History', desc: 'Tailor prep questions to prior roles', defaultOn: false },
  { id: 'resume', name: 'Resume Document', desc: 'Shared only when explicitly toggled on', defaultOn: false },
]

function StrategistPermissionsPreview() {
  const [enabledMap, setEnabledMap] = useState(() =>
    Object.fromEntries(PERMISSION_ITEMS.map((item) => [item.id, item.defaultOn]))
  )
  const sharedCount = Object.values(enabledMap).filter(Boolean).length

  const toggle = (id) => {
    setEnabledMap((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[var(--lp-line)] pb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
        <span>Data Access Controls</span>
        <span style={{ color: sharedCount > 0 ? 'var(--lp-green)' : 'var(--lp-ink-muted)' }}>
          {sharedCount} / {PERMISSION_ITEMS.length} Shared
        </span>
      </div>
      <ul className="divide-y divide-[var(--lp-line)]">
        {PERMISSION_ITEMS.map((perm) => {
          const isOn = Boolean(enabledMap[perm.id])
          return (
            <li key={perm.id} className="py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-[14.5px] font-semibold text-[var(--lp-ink)]">{perm.name}</p>
                <p className="text-xs text-[var(--lp-ink-muted)]">{perm.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isOn}
                aria-label={`Toggle ${perm.name}`}
                onClick={() => toggle(perm.id)}
                className="relative inline-flex items-center w-11 h-6 rounded-full shrink-0 border transition-colors duration-200 cursor-pointer"
                style={{
                  background: isOn ? 'var(--lp-brand)' : 'var(--lp-surface-subtle)',
                  borderColor: isOn ? 'var(--lp-brand)' : 'var(--lp-line-strong)',
                }}
              >
                <span
                  className="w-[18px] h-[18px] rounded-full transition-transform duration-200"
                  style={{
                    background: isOn ? 'var(--lp-brand-ink)' : 'var(--lp-ink-muted)',
                    transform: isOn ? 'translateX(21px)' : 'translateX(2px)',
                  }}
                />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const WORKSPACE_TABS = [
  {
    id: 'discovery',
    index: '01',
    label: 'Match Scoring',
    heading: 'Transparent 0–100 compatibility scoring.',
    copy: 'Every job listing is evaluated against your declared skills, work history, and target role using deterministic rules — no opaque AI grades.',
    meta: 'Skill Match · Experience Fit · Role Alignment',
    renderVisual: () => (
      <div className="space-y-6">
        <div className="flex items-baseline justify-between border-b border-[var(--lp-line)] pb-4">
          <div>
            <p className="font-display text-lg font-semibold text-[var(--lp-ink)]">Platform Engineer</p>
            <p className="text-sm text-[var(--lp-ink-secondary)]">Meridian Systems · Remote</p>
          </div>
          <span className="font-mono text-3xl font-bold" style={{ color: 'var(--lp-brand)' }}>
            91
          </span>
        </div>

        <div className="space-y-5">
          {[
            { label: 'Core Technical Skills', value: 94, detail: 'Go, PostgreSQL, Docker, REST', color: 'var(--lp-brand)' },
            { label: 'Experience Horizon', value: 86, detail: 'Target level aligned', color: 'var(--lp-cyan)' },
            { label: 'Domain Overlap', value: 78, detail: 'Backend & Distributed Systems', color: 'var(--lp-green)' },
          ].map((row) => (
            <div key={row.label} className="space-y-2">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-sm font-medium text-[var(--lp-ink)]">{row.label}</span>
                <span className="font-mono text-sm font-semibold text-[var(--lp-ink)]">{row.value}%</span>
              </div>
              <div className="h-[4px] w-full rounded-full bg-[var(--lp-line)] overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${row.value}%`, background: row.color }} />
              </div>
              <p className="font-mono text-xs text-[var(--lp-ink-muted)]">{row.detail}</p>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'pipeline',
    index: '02',
    label: 'Pipeline',
    heading: 'Seven deliberate stages from wishlist to offer.',
    copy: 'Move opportunities cleanly through Saved, Applied, OA, Interview, Offer, Accepted, or Rejected — with timestamps and attached notes.',
    meta: 'Kanban Board · Table View · History Ledger',
    renderVisual: () => (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--lp-line)] pb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
          <span>Active Stage Ledger</span>
          <span>09 Active</span>
        </div>
        <ul className="divide-y divide-[var(--lp-line)]">
          {[
            { company: 'Northstar Labs', role: 'Senior Frontend Engineer', stage: 'Interview', color: 'var(--lp-brand)', when: 'Thu · 10:30 AM' },
            { company: 'Fieldnote', role: 'Product Engineer', stage: 'Assessment', color: 'var(--lp-cyan)', when: 'Due in 2 days' },
            { company: 'Meridian Systems', role: 'Platform Engineer', stage: 'Offer', color: 'var(--lp-green)', when: 'Decision Fri' },
            { company: 'Juniper Cloud', role: 'Software Engineer', stage: 'Applied', color: 'var(--lp-ink-secondary)', when: '4 days ago' },
          ].map((item) => (
            <li key={item.company} className="py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-[15px] font-semibold text-[var(--lp-ink)] truncate">
                  {item.company}
                </p>
                <p className="text-xs text-[var(--lp-ink-secondary)] truncate">{item.role}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-xs font-semibold" style={{ color: item.color }}>
                  {item.stage}
                </p>
                <p className="font-mono text-[11px] text-[var(--lp-ink-muted)]">{item.when}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    ),
  },
  {
    id: 'insights',
    index: '03',
    label: 'Insights',
    heading: 'See where applications convert — or stall.',
    copy: 'Real conversion funnels, 30/90-day submission velocity, and inactivity radar built directly from your stage transition timestamps.',
    meta: 'Conversion Funnel · Submission Velocity · Radar Alerts',
    renderVisual: () => (
      <div className="space-y-6">
        <div className="flex items-baseline justify-between border-b border-[var(--lp-line)] pb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
          <span>Conversion Funnel</span>
          <span>Last 90 Days</span>
        </div>
        <div className="space-y-4">
          {[
            { stage: 'Tracked', count: '28', pct: 100, color: 'var(--lp-ink-secondary)' },
            { stage: 'Submitted', count: '21', pct: 75, color: 'var(--lp-cyan)' },
            { stage: 'Interview', count: '08', pct: 38, color: 'var(--lp-brand)' },
            { stage: 'Offer', count: '03', pct: 14, color: 'var(--lp-green)' },
          ].map((bar) => (
            <div key={bar.stage} className="space-y-1.5">
              <div className="flex items-baseline justify-between font-mono text-xs">
                <span className="text-[var(--lp-ink)] font-medium">{bar.stage}</span>
                <span className="text-[var(--lp-ink-secondary)]">
                  {bar.count} · {bar.pct}%
                </span>
              </div>
              <div className="h-[6px] w-full rounded-full bg-[var(--lp-line)] overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${bar.pct}%`, background: bar.color }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'strategist',
    index: '04',
    label: 'Strategist',
    heading: 'Career advice grounded in your own data.',
    copy: 'Every data category defaults to off. Opt in to share only your profile, skills, or active applications when asking for tailored guidance.',
    meta: 'Opt-In Permissions · Grounded Context · Persistent Goals',
    renderVisual: () => <StrategistPermissionsPreview />,
  },
]

export default function WorkflowStageSection() {
  const [activeId, setActiveId] = useState('discovery')
  const activeIndex = Math.max(
    0,
    WORKSPACE_TABS.findIndex((t) => t.id === activeId)
  )
  const activeTab = WORKSPACE_TABS[activeIndex] || WORKSPACE_TABS[0]

  return (
    <section id="workflow" className="lp-reveal py-24 lg:py-32 border-t border-[var(--lp-line)] relative">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-14">
        {/* Heading */}
        <div className="max-w-2xl space-y-4">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[var(--lp-brand)]">
            Inside the Workspace
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
            Four tools, one quiet <span className="lp-italic-accent">system.</span>
          </h2>
        </div>

        {/* Numbered Open Hairline Tab Rail with sliding solar indicator on desktop */}
        <div
          role="tablist"
          aria-label="Workspace modules"
          className="relative grid grid-cols-2 lg:grid-cols-4 border-b border-[var(--lp-line)] gap-y-2"
        >
          {WORKSPACE_TABS.map((tab) => {
            const isActive = tab.id === activeId
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveId(tab.id)}
                className={`group relative pb-4 pr-4 text-left transition-colors cursor-pointer ${
                  isActive ? 'text-[var(--lp-ink)]' : 'text-[var(--lp-ink-muted)] hover:text-[var(--lp-ink)]'
                }`}
              >
                <span
                  className="font-mono text-xs block mb-1 transition-colors"
                  style={{ color: isActive ? 'var(--lp-brand)' : undefined }}
                >
                  {tab.index}
                </span>
                <span className="font-display text-base sm:text-lg font-semibold tracking-tight">
                  {tab.label}
                </span>
                {/* Mobile underline */}
                <span
                  aria-hidden="true"
                  className="lg:hidden absolute bottom-[-1px] left-0 right-4 h-[2px] rounded-full transition-colors duration-200"
                  style={{
                    background: isActive ? 'var(--lp-brand)' : 'transparent',
                  }}
                />
              </button>
            )
          })}
          {/* Desktop sliding underline beam */}
          <span
            aria-hidden="true"
            className="hidden lg:block absolute bottom-[-1px] left-0 w-1/4 h-[2px] rounded-full transition-transform duration-300"
            style={{
              background: 'var(--lp-brand)',
              transform: `translateX(${activeIndex * 100}%)`,
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>

        {/* Active Stage */}
        <div
          key={activeTab.id}
          role="tabpanel"
          className="lp-panel-in grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center"
        >
          <div className="lg:col-span-5 space-y-5">
            <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] leading-[1.15] text-[var(--lp-ink)]">
              {activeTab.heading}
            </h3>
            <p className="text-[15.5px] sm:text-base leading-[1.7] text-[var(--lp-ink-secondary)]">
              {activeTab.copy}
            </p>
            <p className="pt-3 border-t border-[var(--lp-line)] font-mono text-xs text-[var(--lp-ink-muted)] tracking-wide">
              {activeTab.meta}
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="lp-instrument-panel rounded-2xl p-6 sm:p-8">
              {activeTab.renderVisual()}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
