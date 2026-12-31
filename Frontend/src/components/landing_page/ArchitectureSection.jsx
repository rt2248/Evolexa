import React, { useState } from 'react'
import SlidingTabs from '../shared/SlidingTabs'
import SectionIntro from './SectionIntro'

const ARCH_NOTES = [
  {
    tag: 'Rules',
    title: 'Repeatable evaluation rules',
    description:
      'Profile skills, experience level, and role criteria produce identical 0–100 compatibility outputs without randomness.',
  },
  {
    tag: 'Telemetry',
    title: '14-day stale-role telemetry',
    description:
      'Every stage change writes an immutable timestamp, powering conversion funnels and flagging applications untouched for 14 days.',
  },
  {
    tag: 'Privacy',
    title: 'Strict opt-in AI boundary',
    description:
      'Workspace records stay isolated by default. Career Strategist only reads categories you explicitly switch on.',
  },
]

const TOPOLOGY_MODES = {
  scoring: {
    label: 'Fit Scoring',
    summary: 'Every job listing is evaluated deterministically against repeatable rules from your profile—zero opaque rankings.',
    pathColor: 'var(--lp-cyan)',
    nodes: [
      {
        id: 'profile',
        tag: 'INPUT 01',
        title: 'Profile & Skills',
        detail: 'Declared technical stack, target role, and experience horizon stored in your Evolexa account.',
        tone: 'base',
      },
      {
        id: 'rules',
        tag: 'ENGINE',
        title: 'Deterministic Rules',
        detail: 'Repeatable weighted matching scores skill overlap, experience alignment, and domain fit without randomness.',
        tone: 'cyan',
      },
      {
        id: 'score',
        tag: 'OUTPUT',
        title: '0–100 Fit Score',
        detail: 'Transparent breakdown surfaced across Job Discovery and every tracked application card.',
        tone: 'brand',
      },
    ],
  },
  telemetry: {
    label: 'Telemetry',
    summary: 'Every stage move writes an immutable timestamp, powering funnels, velocity charts, and inactivity radar.',
    pathColor: 'var(--lp-brand)',
    nodes: [
      {
        id: 'stages',
        tag: 'EVENT',
        title: 'Stage Transitions',
        detail: 'Moving a role from Saved to Applied, OA, Interview, or Offer records an exact event timestamp.',
        tone: 'cyan',
      },
      {
        id: 'ledger',
        tag: 'STORAGE',
        title: 'History Ledger',
        detail: 'Preserves full linear application history alongside prep notes, resumes, and referral contacts.',
        tone: 'brand',
      },
      {
        id: 'insights',
        tag: 'ANALYTICS',
        title: 'Funnels & Radar',
        detail: 'Computes 30/90-day conversion rates and flags quiet applications needing a follow-up.',
        tone: 'green',
      },
    ],
  },
  privacy: {
    label: 'Opt-In AI',
    summary: 'Personal workspace data stays isolated by default. Nothing enters Career Strategist until you flip the switch.',
    pathColor: 'var(--lp-green)',
    nodes: [
      {
        id: 'vault',
        tag: 'PRIVATE',
        title: 'Workspace Data',
        detail: 'Applications, notes, resume PDFs, and work history remain strictly scoped to your authenticated session.',
        tone: 'base',
      },
      {
        id: 'gate',
        tag: 'PERMISSION',
        title: 'Explicit Toggle Gate',
        detail: 'All seven context categories default to off. Enable only what the current coaching question needs.',
        tone: 'green',
      },
      {
        id: 'strategist',
        tag: 'ADVISOR',
        title: 'Career Strategist',
        detail: 'Generates grounded interview prep and next-step plans strictly from the categories you approved.',
        tone: 'brand',
      },
    ],
  },
}

const MODE_TABS = [
  { value: 'scoring', label: 'Fit Scoring' },
  { value: 'telemetry', label: 'Telemetry' },
  { value: 'privacy', label: 'Opt-In AI' },
]

function FlowConnector({ color, slot, theme, inactiveStroke }) {
  const clipId = `lp-arch-link-clip-${slot}-${theme}`
  const gradId = `lp-arch-link-grad-${slot}-${theme}`

  return (
    <div aria-hidden="true" className="w-full h-8 flex items-center">
      <svg viewBox="0 0 84 32" className="w-full h-8 overflow-hidden">
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="84" height="32" />
          </clipPath>
          <linearGradient
            id={gradId}
            gradientUnits="userSpaceOnUse"
            x1="-38"
            y1="0"
            x2="0"
            y2="0"
          >
            <stop offset="0%" stopColor={color} stopOpacity="0" />
            <stop offset="45%" stopColor={color} stopOpacity="0.65" />
            <stop offset="100%" stopColor={color} stopOpacity="1" />
          </linearGradient>
        </defs>

        {/* Subtle dashed guide rail connecting adjacent glass nodes */}
        <path
          d="M0 16 L84 16"
          stroke={inactiveStroke}
          strokeWidth="1.35"
          strokeDasharray="5 7"
        />

        {/* Moving line + attached arrowhead packet */}
        <g clipPath={`url(#${clipId})`}>
          <g
            className={`lp-arch-packet ${
              slot === 1 ? 'lp-arch-link-packet-1' : 'lp-arch-link-packet-2'
            }`}
          >
            <line
              x1="-38"
              y1="0"
              x2="-1"
              y2="0"
              stroke={`url(#${gradId})`}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d="M-7.5 -5 L0 0 L-7.5 5"
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </g>
      </svg>
    </div>
  )
}

export default function ArchitectureSection({ theme = 'dark' }) {
  const isLight = theme === 'light'
  const [mode, setMode] = useState('privacy')
  const [focusedId, setFocusedId] = useState(null)

  const current = TOPOLOGY_MODES[mode]
  const activeNode =
    current.nodes.find((n) => n.id === focusedId) || current.nodes[1]

  const toneHex = {
    base: isLight ? '#3B424D' : '#D4D9E0',
    cyan: isLight ? '#066C92' : '#76D9F5',
    brand: isLight ? '#7D5900' : '#FDE047',
    green: isLight ? '#0E6D4C' : '#22C55E',
  }

  const inactiveStroke = isLight ? 'rgba(23, 25, 30, 0.16)' : 'rgba(255, 255, 255, 0.16)'
  const activeStroke = toneHex[activeNode.tone]

  const handleModeChange = (nextMode) => {
    setMode(nextMode)
    setFocusedId(null)
  }

  return (
    <section
      id="architecture"
      className="lp-band-alt relative py-28 lg:py-36 border-t border-[var(--lp-line)] overflow-hidden"
    >
      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 space-y-16 lg:space-y-24">
        {/* Evolexa-native Chapter Header + Narrative Context */}
        <div className="lp-reveal">
          <SectionIntro
            index="03"
            eyebrow="System Architecture"
            heading="How data moves —"
            accent="transparently."
            description="Trace how scoring rules, application history, and opt-in AI permissions stay separated across the platform."
            docLink={{ to: '/docs/career-strategist', label: 'Privacy docs' }}
            notes={ARCH_NOTES}
          />
        </div>

        {/* Compact Interactive Topology Window + Mode Switcher */}
        <div className="lp-reveal max-w-6xl mx-auto space-y-6">
          <div className="flex sm:justify-end">
            <SlidingTabs
              value={mode}
              onChange={handleModeChange}
              size="sm"
              ariaLabel="Architecture flow mode"
              items={MODE_TABS}
            />
          </div>

          <div className="lp-bento-tile relative overflow-hidden p-7 sm:p-10 lg:px-11 lg:py-12">
            {/* Restrained Dashboard-style ambient light orbs behind glassmorphic nodes */}
            <div
              aria-hidden="true"
              className="ambient-orb-solar pointer-events-none absolute -top-24 left-[8%] w-72 h-72 rounded-full blur-[90px] opacity-90"
            />
            <div
              aria-hidden="true"
              className="ambient-orb-info pointer-events-none absolute -bottom-24 right-[10%] w-72 h-72 rounded-full blur-[95px] opacity-90"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-40 rounded-full blur-[85px] transition-colors duration-500"
              style={{
                background: activeStroke,
                opacity: isLight ? 0.14 : 0.16,
              }}
            />

            {/* Transitioned content wrapper so every tab switch glides smoothly */}
            <div key={mode} className="relative z-10 lp-arch-stage-in space-y-12 lg:space-y-14">
              <p className="text-[15.5px] sm:text-[16px] leading-relaxed text-[var(--lp-ink-secondary)] max-w-2xl">
                {current.summary}
              </p>

              {/* Desktop Glassmorphic Topology Nodes (exact Dashboard glass-primary / glass-elevated system) */}
              <div
                role="group"
                aria-label={`${current.label} architecture flow diagram`}
                className="hidden md:grid md:grid-cols-[minmax(0,1fr)_84px_minmax(0,1fr)_84px_minmax(0,1fr)] items-center py-8 lg:py-10"
              >
                {current.nodes.map((node, idx) => {
                  const isSelected = node.id === activeNode.id
                  const color = toneHex[node.tone]
                  return (
                    <React.Fragment key={node.id}>
                      <button
                        type="button"
                        aria-label={`Inspect ${node.title}`}
                        aria-pressed={isSelected}
                        onClick={() => setFocusedId(node.id)}
                        onMouseEnter={() => setFocusedId(node.id)}
                        className={`group relative text-left rounded-2xl px-7 py-8 transition-all duration-300 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand/60 ${
                          isSelected
                            ? 'glass-elevated -translate-y-0.5'
                            : 'glass-primary glass-interactive'
                        }`}
                        style={{
                          borderColor: isSelected ? color : undefined,
                          boxShadow: isSelected
                            ? isLight
                              ? `var(--glass-highlight), 0 0 0 3px color-mix(in srgb, ${color} 14%, transparent), var(--glass-elevated-shadow)`
                              : `var(--glass-highlight), 0 0 0 3px color-mix(in srgb, ${color} 16%, transparent), 0 18px 42px -16px color-mix(in srgb, ${color} 28%, rgba(0,0,0,0.85))`
                            : undefined,
                        }}
                      >
                        <div className="flex items-center gap-2 font-mono text-[13px] font-semibold uppercase tracking-[0.14em]">
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: color }}
                          />
                          <span style={{ color }}>{node.tag}</span>
                        </div>

                        <p className="font-display text-[19px] font-bold tracking-tight text-[var(--lp-ink)] mt-3.5 leading-snug">
                          {node.title}
                        </p>

                        <p className="font-mono text-[13px] text-[var(--lp-ink-muted)] mt-2">
                          {isSelected ? 'Inspecting below' : 'Hover or click'}
                        </p>
                      </button>

                      {idx < current.nodes.length - 1 && (
                        <FlowConnector
                          key={`conn-${mode}-${idx}`}
                          color={current.pathColor}
                          slot={idx + 1}
                          theme={theme}
                          inactiveStroke={inactiveStroke}
                        />
                      )}
                    </React.Fragment>
                  )
                })}
              </div>

              {/* Mobile Vertical Glassmorphic Node Selector */}
              <div className="md:hidden space-y-3">
                {current.nodes.map((node, idx) => {
                  const isSelected = node.id === activeNode.id
                  const color = toneHex[node.tone]
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setFocusedId(node.id)}
                      className={`w-full text-left p-5 rounded-xl transition-all cursor-pointer ${
                        isSelected ? 'glass-elevated' : 'glass-primary'
                      }`}
                      style={{
                        borderColor: isSelected ? color : undefined,
                      }}
                    >
                      <div
                        className="flex items-center justify-between font-mono text-[13px] uppercase tracking-[0.14em]"
                        style={{ color }}
                      >
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ background: color }}
                          />
                          {node.tag}
                        </span>
                        <span>0{idx + 1}</span>
                      </div>
                      <p className="font-display text-lg font-bold text-[var(--lp-ink)] mt-1.5">
                        {node.title}
                      </p>
                    </button>
                  )
                })}
              </div>

              {/* Hairline Node Inspector Strip */}
              <div
                key={`${mode}-${activeNode.id}`}
                aria-live="polite"
                className="lp-panel-in pt-7 border-t border-[var(--lp-line)] grid grid-cols-1 md:grid-cols-12 gap-4 items-baseline"
              >
                <div className="md:col-span-4 flex items-center gap-2.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: activeStroke }}
                    aria-hidden="true"
                  />
                  <span
                    className="font-mono text-[13px] uppercase tracking-[0.14em]"
                    style={{ color: activeStroke }}
                  >
                    {activeNode.tag}
                  </span>
                  <span className="font-display text-base font-bold text-[var(--lp-ink)]">
                    {activeNode.title}
                  </span>
                </div>
                <p className="md:col-span-8 text-[15px] leading-relaxed text-[var(--lp-ink-secondary)]">
                  {activeNode.detail}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
