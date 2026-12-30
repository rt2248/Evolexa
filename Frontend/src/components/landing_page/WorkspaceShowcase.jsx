import React, { useMemo, useState } from 'react'
import BrandLogo from '../shared/BrandLogo'
import SlidingTabs from '../shared/SlidingTabs'
import ToggleSwitch from '../shared/ToggleSwitch'
import SectionIntro from './SectionIntro'

const WORKSPACE_NOTES = [
  {
    tag: 'Pipeline',
    title: 'Seven-stage pipeline control',
    description:
      'Move roles from Saved through Offer, Accepted, or Rejected while keeping each timestamp and next step attached.',
  },
  {
    tag: 'Discovery',
    title: 'Fit-scored discovery ledger',
    description:
      'Filter listings by stack, company, or location with repeatable 0–100 compatibility rails matched to your profile.',
  },
  {
    tag: 'Opt-In AI',
    title: 'Analytics & opt-in strategy',
    description:
      'Inspect 30-day, 90-day, and all-time funnels alongside permission toggles that govern Career Strategist access.',
  },
]

const VIEW_TABS = [
  { value: 'pipeline', label: 'Pipeline' },
  { value: 'discovery', label: 'Discovery' },
  { value: 'analytics', label: 'Analytics' },
  { value: 'strategist', label: 'Strategist' },
]

const STAGES = [
  { id: 'saved', label: 'Saved', color: 'var(--lp-ink-secondary)' },
  { id: 'applied', label: 'Applied', color: 'var(--lp-cyan)' },
  { id: 'interview', label: 'Interview', color: 'var(--lp-brand)' },
  { id: 'offer', label: 'Offer', color: 'var(--lp-green)' },
]

const INITIAL_APPLICATIONS = [
  {
    id: 'app-1',
    company: 'Northstar Labs',
    role: 'Senior Frontend Engineer',
    meta: 'Remote · React, TypeScript',
    score: 92,
    stage: 'interview',
    next: 'Architecture round Thu · 10:30 AM',
  },
  {
    id: 'app-2',
    company: 'Meridian Systems',
    role: 'Platform Engineer',
    meta: 'Bengaluru · Go, Kubernetes',
    score: 88,
    stage: 'applied',
    next: 'Follow up scheduled in 4 days',
  },
  {
    id: 'app-3',
    company: 'Fieldnote',
    role: 'Product Engineer',
    meta: 'Remote · TypeScript, APIs',
    score: 84,
    stage: 'saved',
    next: 'Tailor resume before applying',
  },
  {
    id: 'app-4',
    company: 'Kestrel Cloud',
    role: 'Staff Infrastructure Engineer',
    meta: 'Remote · Distributed Systems',
    score: 94,
    stage: 'offer',
    next: 'Review equity terms by Friday',
  },
  {
    id: 'app-5',
    company: 'Alder Health',
    role: 'Full-Stack Engineer',
    meta: 'Hybrid · Python, React',
    score: 79,
    stage: 'applied',
    next: 'Waiting on recruiter screen',
  },
]

const DISCOVERY_ROLES = [
  {
    id: 'd-1',
    role: 'Infrastructure Engineer',
    company: 'Kestrel Cloud',
    location: 'Remote',
    stack: 'Go · Kubernetes · Observability',
    score: 94,
    tier: 'Strong Fit',
  },
  {
    id: 'd-2',
    role: 'Senior Frontend Engineer',
    company: 'Northstar Labs',
    location: 'Remote',
    stack: 'React · TypeScript · Design Systems',
    score: 92,
    tier: 'Strong Fit',
  },
  {
    id: 'd-3',
    role: 'Platform Engineer',
    company: 'Meridian Systems',
    location: 'Hybrid · Bengaluru',
    stack: 'Go · PostgreSQL · Distributed',
    score: 88,
    tier: 'Strong Fit',
  },
  {
    id: 'd-4',
    role: 'Systems Engineer',
    company: 'Harbor Telemetry',
    location: 'Remote',
    stack: 'Rust · Networking · Linux',
    score: 82,
    tier: 'Good Fit',
  },
  {
    id: 'd-5',
    role: 'Product Engineer',
    company: 'Fieldnote',
    location: 'Remote',
    stack: 'TypeScript · APIs · Accessibility',
    score: 78,
    tier: 'Good Fit',
  },
]

const DISCOVERY_FILTERS = ['All', 'Frontend', 'Go', 'Platform', 'Remote']

const ANALYTICS_WINDOWS = {
  '30d': {
    label: 'Last 30 Days',
    metrics: [
      { label: 'Submitted', value: '14', delta: '+4 vs prior', color: 'var(--lp-cyan)' },
      { label: 'Interview Rate', value: '36%', delta: '5 active loops', color: 'var(--lp-brand)' },
      { label: 'Median Reply', value: '4.2d', delta: 'Fastest: 18h', color: 'var(--lp-green)' },
    ],
    funnel: [
      { stage: 'Tracked', count: 18, pct: 100, color: 'var(--lp-ink-secondary)' },
      { stage: 'Applied', count: 14, pct: 78, color: 'var(--lp-cyan)' },
      { stage: 'Interview', count: 5, pct: 36, color: 'var(--lp-brand)' },
      { stage: 'Offer', count: 1, pct: 12, color: 'var(--lp-green)' },
    ],
    spark: 'M8 82 L68 74 L128 58 L188 64 L248 42 L308 46 L368 24 L428 18',
    sparkFill: 'M8 82 L68 74 L128 58 L188 64 L248 42 L308 46 L368 24 L428 18 L428 96 L8 96 Z',
  },
  '90d': {
    label: 'Last 90 Days',
    metrics: [
      { label: 'Submitted', value: '32', delta: 'Avg 2.5 / wk', color: 'var(--lp-cyan)' },
      { label: 'Interview Rate', value: '34%', delta: '11 loops booked', color: 'var(--lp-brand)' },
      { label: 'Median Reply', value: '5.1d', delta: '3 stalled flagged', color: 'var(--lp-green)' },
    ],
    funnel: [
      { stage: 'Tracked', count: 41, pct: 100, color: 'var(--lp-ink-secondary)' },
      { stage: 'Applied', count: 32, pct: 78, color: 'var(--lp-cyan)' },
      { stage: 'Interview', count: 11, pct: 34, color: 'var(--lp-brand)' },
      { stage: 'Offer', count: 3, pct: 16, color: 'var(--lp-green)' },
    ],
    spark: 'M8 86 L68 68 L128 72 L188 52 L248 48 L308 32 L368 28 L428 14',
    sparkFill: 'M8 86 L68 68 L128 72 L188 52 L248 48 L308 32 L368 28 L428 14 L428 96 L8 96 Z',
  },
  all: {
    label: 'All Time',
    metrics: [
      { label: 'Submitted', value: '58', delta: 'Across 4 tracks', color: 'var(--lp-cyan)' },
      { label: 'Interview Rate', value: '31%', delta: '18 total loops', color: 'var(--lp-brand)' },
      { label: 'Offers Logged', value: '04', delta: '2 final rounds', color: 'var(--lp-green)' },
    ],
    funnel: [
      { stage: 'Tracked', count: 74, pct: 100, color: 'var(--lp-ink-secondary)' },
      { stage: 'Applied', count: 58, pct: 78, color: 'var(--lp-cyan)' },
      { stage: 'Interview', count: 18, pct: 31, color: 'var(--lp-brand)' },
      { stage: 'Offer', count: 4, pct: 10, color: 'var(--lp-green)' },
    ],
    spark: 'M8 88 L68 80 L128 66 L188 60 L248 44 L308 38 L368 22 L428 12',
    sparkFill: 'M8 88 L68 80 L128 66 L188 60 L248 44 L308 38 L368 22 L428 12 L428 96 L8 96 Z',
  },
}

const STRATEGIST_GATES = [
  { id: 'skills', title: 'Skills & Tech Stack', desc: 'Rank gaps against saved job requirements', defaultOn: true },
  { id: 'pipeline', title: 'Active Pipeline', desc: 'Prioritize upcoming rounds and stale follow-ups', defaultOn: true },
  { id: 'history', title: 'Work History', desc: 'Tailor STAR stories to your past projects', defaultOn: false },
  { id: 'resume', title: 'Resume PDF', desc: 'Only included when explicitly toggled on', defaultOn: false },
]

function PipelineView() {
  const [apps, setApps] = useState(INITIAL_APPLICATIONS)
  const [selectedId, setSelectedId] = useState('app-1')

  const selected = apps.find((a) => a.id === selectedId) || apps[0]
  const stageIdx = STAGES.findIndex((s) => s.id === selected.stage)

  const moveStage = (id, dir) => {
    setApps((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const cur = STAGES.findIndex((s) => s.id === item.stage)
        const next = Math.min(STAGES.length - 1, Math.max(0, cur + dir))
        return { ...item, stage: STAGES[next].id }
      })
    )
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-[var(--lp-line)]">
      {/* Mini 4-column interactive board */}
      <div className="xl:col-span-8 p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {STAGES.map((stage) => {
          const columnItems = apps.filter((a) => a.stage === stage.id)
          return (
            <div key={stage.id} className="space-y-3 min-w-0">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--lp-line)]">
                <span className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--lp-ink-secondary)]">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: stage.color }}
                    aria-hidden="true"
                  />
                  {stage.label}
                </span>
                <span className="font-mono text-[11px] text-[var(--lp-ink-muted)]">
                  {columnItems.length}
                </span>
              </div>

              <div className="space-y-2.5 min-h-[120px]">
                {columnItems.length > 0 ? (
                  columnItems.map((item) => {
                    const isSelected = item.id === selectedId
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`w-full text-left p-3 rounded-lg border transition-all duration-200 cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--lp-surface-active)] border-[var(--lp-brand)]'
                            : 'bg-[var(--lp-surface-subtle)] border-[var(--lp-line)] hover:border-[var(--lp-line-strong)]'
                        }`}
                      >
                        <p className="font-display text-[13.5px] font-semibold text-[var(--lp-ink)] truncate">
                          {item.company}
                        </p>
                        <p className="text-[12px] text-[var(--lp-ink-secondary)] truncate mt-0.5">
                          {item.role}
                        </p>
                        <div className="mt-2.5 flex items-center justify-between font-mono text-[11px]">
                          <span style={{ color: item.score >= 88 ? 'var(--lp-brand)' : 'var(--lp-cyan)' }}>
                            {item.score}% fit
                          </span>
                          <span className="text-[var(--lp-ink-muted)]">{stage.label}</span>
                        </div>
                      </button>
                    )
                  })
                ) : (
                  <p className="py-6 text-center font-mono text-[11px] text-[var(--lp-ink-muted)]">
                    Empty
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Live Detail Inspector */}
      <aside className="xl:col-span-4 p-5 sm:p-6 flex flex-col justify-between gap-6 bg-[var(--lp-surface-subtle)]">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
                Selected Role
              </p>
              <h3 className="font-display text-lg font-bold text-[var(--lp-ink)] mt-1 truncate">
                {selected.company}
              </h3>
              <p className="text-sm text-[var(--lp-ink-secondary)] truncate">{selected.role}</p>
            </div>
            <span className="font-mono text-2xl font-bold shrink-0" style={{ color: 'var(--lp-cyan)' }}>
              {selected.score}
            </span>
          </div>

          <p className="font-mono text-xs text-[var(--lp-ink-muted)]">{selected.meta}</p>

          <div className="pt-4 border-t border-[var(--lp-line)] space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
              Current Stage
            </p>
            <p className="font-display text-sm font-semibold" style={{ color: STAGES[stageIdx]?.color }}>
              {STAGES[stageIdx]?.label}
            </p>
          </div>

          <div className="pt-4 border-t border-[var(--lp-line)] space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
              Next Action
            </p>
            <p className="text-sm leading-relaxed text-[var(--lp-ink)]">
              {selected.next}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 pt-4 border-t border-[var(--lp-line)]">
          <button
            type="button"
            disabled={stageIdx === 0}
            onClick={() => moveStage(selected.id, -1)}
            className="lp-btn-ghost flex-1 h-9 rounded-lg text-xs font-semibold disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={stageIdx === STAGES.length - 1}
            onClick={() => moveStage(selected.id, 1)}
            className="lp-btn-primary flex-1 h-9 rounded-lg text-xs disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            Advance stage
          </button>
        </div>
      </aside>
    </div>
  )
}

function DiscoveryView() {
  const [query, setQuery] = useState('')
  const [savedIds, setSavedIds] = useState(() => new Set(['d-2']))

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return DISCOVERY_ROLES
    return DISCOVERY_ROLES.filter(
      (r) =>
        r.role.toLowerCase().includes(q) ||
        r.company.toLowerCase().includes(q) ||
        r.stack.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q)
    )
  }, [query])

  const toggleSave = (id) => {
    setSavedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="p-5 sm:p-7 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="relative flex-1 max-w-md">
          <svg
            className="w-4 h-4 text-[var(--lp-ink-muted)] absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by role, stack, or company..."
            aria-label="Filter sample job roles"
            className="lp-hairline-input w-full pl-7 pr-12 py-2.5 text-sm font-sans"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-0 top-1/2 -translate-y-1/2 font-mono text-[11px] text-[var(--lp-ink-muted)] hover:text-[var(--lp-ink)] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {DISCOVERY_FILTERS.map((preset) => {
            const active =
              (preset === 'All' && !query.trim()) ||
              query.trim().toLowerCase() === preset.toLowerCase()
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setQuery(preset === 'All' ? '' : preset)}
                className={`pb-1 text-xs font-mono uppercase tracking-[0.1em] border-b-[1.5px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--lp-ink)] border-[var(--lp-brand)] font-semibold'
                    : 'text-[var(--lp-ink-muted)] border-transparent hover:text-[var(--lp-ink)]'
                }`}
              >
                {preset}
              </button>
            )
          })}
        </div>
      </div>

      {filtered.length > 0 ? (
        <ul className="divide-y divide-[var(--lp-line)] border-t border-[var(--lp-line)]">
          {filtered.map((item) => {
            const isSaved = savedIds.has(item.id)
            const barColor = item.score >= 88 ? 'var(--lp-brand)' : 'var(--lp-cyan)'
            return (
              <li
                key={item.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h4 className="font-display text-[15.5px] font-semibold text-[var(--lp-ink)]">
                      {item.role}
                    </h4>
                    <span className="text-xs text-[var(--lp-ink-secondary)]">
                      {item.company} · {item.location}
                    </span>
                  </div>
                  <p className="font-mono text-[11.5px] text-[var(--lp-ink-muted)]">{item.stack}</p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-6 shrink-0">
                  <div className="w-28 space-y-1">
                    <div className="flex items-baseline justify-between font-mono text-[11.5px]">
                      <span className="font-semibold text-[var(--lp-ink)]">{item.score}%</span>
                      <span style={{ color: barColor }}>{item.tier}</span>
                    </div>
                    <div className="h-[3px] w-full rounded-full bg-[var(--lp-line)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${item.score}%`, background: barColor }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleSave(item.id)}
                    className={`min-w-[74px] text-right font-mono text-xs font-semibold transition-colors cursor-pointer ${
                      isSaved
                        ? 'text-[var(--lp-green)]'
                        : 'text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)]'
                    }`}
                  >
                    {isSaved ? 'Saved' : 'Save role'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="py-12 text-center border-t border-[var(--lp-line)]">
          <p className="font-display text-base font-semibold text-[var(--lp-ink)]">
            No sample roles match "{query}"
          </p>
          <p className="text-xs text-[var(--lp-ink-secondary)] mt-1">
            Try Frontend, Go, Platform, or Remote.
          </p>
        </div>
      )}
    </div>
  )
}

function AnalyticsView() {
  const [windowKey, setWindowKey] = useState('90d')
  const data = ANALYTICS_WINDOWS[windowKey]

  return (
    <div className="p-5 sm:p-7 space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--lp-line)]">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
            Pipeline Telemetry
          </p>
          <h4 className="font-display text-lg font-bold text-[var(--lp-ink)] mt-0.5">
            {data.label}
          </h4>
        </div>
        <SlidingTabs
          value={windowKey}
          onChange={setWindowKey}
          size="sm"
          ariaLabel="Analytics timeframe"
          items={[
            { value: '30d', label: '30 days' },
            { value: '90d', label: '90 days' },
            { value: 'all', label: 'All time' },
          ]}
        />
      </div>

      {/* 3 clean metric figures separated by hairlines */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-0 sm:divide-x divide-[var(--lp-line)]">
        {data.metrics.map((m, i) => (
          <div key={m.label} className={i === 0 ? 'sm:pr-6' : i === 1 ? 'sm:px-6' : 'sm:pl-6'}>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--lp-ink-muted)]">
              {m.label}
            </p>
            <p className="font-display text-3xl sm:text-4xl font-bold tracking-tight mt-1" style={{ color: m.color }}>
              {m.value}
            </p>
            <p className="font-mono text-xs text-[var(--lp-ink-secondary)] mt-1">{m.delta}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2 items-end">
        {/* Funnel Bars */}
        <div className="lg:col-span-6 space-y-4">
          {data.funnel.map((row) => (
            <div key={`${windowKey}-${row.stage}`} className="space-y-1.5">
              <div className="flex items-baseline justify-between font-mono text-xs">
                <span className="text-[var(--lp-ink)] font-medium">{row.stage}</span>
                <span className="text-[var(--lp-ink-secondary)]">
                  {row.count} · {row.pct}%
                </span>
              </div>
              <div className="h-[6px] w-full rounded-full bg-[var(--lp-line)] overflow-hidden">
                <div
                  className="lp-bar-fill h-full rounded-full"
                  style={{ width: `${row.pct}%`, background: row.color }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Clean SVG Velocity Sparkline */}
        <div className="lg:col-span-6 space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
            Submission Activity Trend
          </p>
          <svg
            viewBox="0 0 436 104"
            className="w-full h-28 overflow-visible"
            role="img"
            aria-label={`Submission activity trend for ${data.label}`}
          >
            <defs>
              <linearGradient id="lp-spark-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--lp-brand)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--lp-brand)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line x1="8" y1="32" x2="428" y2="32" stroke="var(--lp-line)" strokeDasharray="3 6" />
            <line x1="8" y1="64" x2="428" y2="64" stroke="var(--lp-line)" strokeDasharray="3 6" />
            <path d={data.sparkFill} fill="url(#lp-spark-fill)" className="transition-all duration-500" />
            <path
              d={data.spark}
              fill="none"
              stroke="var(--lp-brand)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-all duration-500"
            />
            <circle cx="428" cy={windowKey === '30d' ? '18' : windowKey === '90d' ? '14' : '12'} r="4" fill="var(--lp-brand)" />
          </svg>
        </div>
      </div>
    </div>
  )
}

function StrategistView() {
  const [gates, setGates] = useState(() =>
    Object.fromEntries(STRATEGIST_GATES.map((g) => [g.id, g.defaultOn]))
  )
  const activeCount = Object.values(gates).filter(Boolean).length

  const toggle = (id) => {
    setGates((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--lp-line)]">
      {/* Left: Opt-in permission switches */}
      <div className="lg:col-span-6 p-5 sm:p-7 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--lp-line)] font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
          <span>Explicit Context Gates</span>
          <span style={{ color: activeCount > 0 ? 'var(--lp-green)' : 'var(--lp-ink-muted)' }}>
            {activeCount} / {STRATEGIST_GATES.length} Enabled
          </span>
        </div>

        <ul className="divide-y divide-[var(--lp-line)]">
          {STRATEGIST_GATES.map((gate) => {
            const on = Boolean(gates[gate.id])
            return (
              <li key={gate.id} className="py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-display text-[14.5px] font-semibold text-[var(--lp-ink)]">
                    {gate.title}
                  </p>
                  <p className="text-xs text-[var(--lp-ink-muted)] mt-0.5">{gate.desc}</p>
                </div>
                <ToggleSwitch
                  checked={on}
                  onChange={() => toggle(gate.id)}
                  size="sm"
                  ariaLabel={`Toggle ${gate.title}`}
                />
              </li>
            )
          })}
        </ul>
      </div>

      {/* Right: Live context response reflecting toggled gates */}
      <div className="lg:col-span-6 p-5 sm:p-7 flex flex-col justify-between gap-6 bg-[var(--lp-surface-subtle)]">
        <div className="space-y-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-brand)]">
            Grounded Strategy Preview
          </p>
          <p className="font-display text-lg font-semibold text-[var(--lp-ink)] leading-snug">
            {activeCount === 0
              ? 'No personal data shared — general advice mode.'
              : activeCount >= 3
              ? 'Ready to draft tailored interview prep from your shared context.'
              : 'Scoping recommendations strictly to your enabled sources.'}
          </p>

          <div className="space-y-2.5 pt-2 text-sm text-[var(--lp-ink-secondary)]">
            {gates.skills && (
              <p className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full mt-2 shrink-0" style={{ background: 'var(--lp-cyan)' }} />
                <span>Emphasize distributed caching and TypeScript state architecture in Northstar prep.</span>
              </p>
            )}
            {gates.pipeline && (
              <p className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full mt-2 shrink-0" style={{ background: 'var(--lp-brand)' }} />
                <span>Prioritize Northstar Thursday architecture screen ahead of new cold applications.</span>
              </p>
            )}
            {gates.history && (
              <p className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full mt-2 shrink-0" style={{ background: 'var(--lp-green)' }} />
                <span>Surface your latency-reduction project as your lead system design story.</span>
              </p>
            )}
            {gates.resume && (
              <p className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full mt-2 shrink-0" style={{ background: 'var(--lp-ink)' }} />
                <span>Cross-checking resume bullet metrics against the Meridian Platform JD.</span>
              </p>
            )}
            {activeCount === 0 && (
              <p className="text-[var(--lp-ink-muted)]">
                Toggle any data source on the left to watch how advice narrows immediately—zero hidden uploads.
              </p>
            )}
          </div>
        </div>

        <p className="pt-4 border-t border-[var(--lp-line)] font-mono text-[11px] text-[var(--lp-ink-muted)]">
          Defaults remain off until you grant access per session.
        </p>
      </div>
    </div>
  )
}

export default function WorkspaceShowcase() {
  const [activeView, setActiveView] = useState('pipeline')

  return (
    <section
      id="workspace"
      className="lp-reveal lp-band-alt relative py-28 lg:py-36"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-16 lg:space-y-24">
        {/* Evolexa-native Chapter Header + Narrative Context */}
        <SectionIntro
          index="01"
          eyebrow="Live Product Stage"
          heading="One workspace, built for"
          accent="momentum."
          description="Switch modules below to test the pipeline, discovery ledger, funnels, and permission gates live."
          docLink={{ to: '/docs/pipeline-and-dashboard', label: 'Pipeline docs' }}
          notes={WORKSPACE_NOTES}
        />

        {/* Full-Width Hardware-Grade Interactive App Bezel */}
        <div className="space-y-5">
          <div className="lp-hero-orbit-shell">
            <div aria-hidden="true" className="lp-hero-orbit-halo">
              <div className="lp-hero-orbit-spinner" />
            </div>
            <div aria-hidden="true" className="lp-hero-orbit-clip">
              <div className="lp-hero-orbit-spinner" />
            </div>

            <div className="lp-hero-orbit-inner">
              {/* Application Chrome Bar */}
              <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--lp-line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogo className="h-5 w-5 shrink-0" alt="" />
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)] truncate">
                    Evolexa Workspace · Sample Data
                  </span>
                </div>

                <div className="overflow-x-auto -mx-1 px-1">
                  <SlidingTabs
                    value={activeView}
                    onChange={setActiveView}
                    size="sm"
                    ariaLabel="Interactive workspace preview modules"
                    items={VIEW_TABS}
                  />
                </div>
              </div>

              {/* Live Module Body */}
              <div key={activeView} role="tabpanel" className="lp-panel-in">
                {activeView === 'pipeline' && <PipelineView />}
                {activeView === 'discovery' && <DiscoveryView />}
                {activeView === 'analytics' && <AnalyticsView />}
                {activeView === 'strategist' && <StrategistView />}
              </div>
            </div>
          </div>

          <p className="font-mono text-xs text-[var(--lp-ink-muted)]">
            Interactive preview using sample roles.
          </p>
        </div>
      </div>
    </section>
  )
}
