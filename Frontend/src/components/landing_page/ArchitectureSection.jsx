import React, { useState } from 'react'
import SlidingTabs from '../shared/SlidingTabs'

const TOPOLOGY_MODES = {
  scoring: {
    label: 'Fit Scoring',
    summary: 'Every job listing is evaluated locally against repeatable rules from your profile—zero opaque rankings.',
    pathColor: 'var(--lp-cyan)',
    nodes: [
      {
        id: 'profile',
        x: 150,
        y: 100,
        tag: 'INPUT 01',
        title: 'Profile & Skills',
        detail: 'Declared technical stack, target role, and experience horizon stored in your Evolexa account.',
        tone: 'base',
      },
      {
        id: 'rules',
        x: 500,
        y: 100,
        tag: 'ENGINE',
        title: 'Deterministic Rules',
        detail: 'Repeatable weighted matching scores skill overlap, experience alignment, and domain fit without randomness.',
        tone: 'cyan',
      },
      {
        id: 'score',
        x: 850,
        y: 100,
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
        x: 150,
        y: 100,
        tag: 'EVENT',
        title: 'Stage Transitions',
        detail: 'Moving a role from Saved to Applied, OA, Interview, or Offer records an exact event timestamp.',
        tone: 'cyan',
      },
      {
        id: 'ledger',
        x: 500,
        y: 100,
        tag: 'STORAGE',
        title: 'History Ledger',
        detail: 'Preserves full linear application history alongside prep notes, resumes, and referral contacts.',
        tone: 'brand',
      },
      {
        id: 'insights',
        x: 850,
        y: 100,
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
        x: 150,
        y: 100,
        tag: 'PRIVATE',
        title: 'Workspace Data',
        detail: 'Applications, notes, resume PDFs, and work history remain strictly scoped to your authenticated session.',
        tone: 'base',
      },
      {
        id: 'gate',
        x: 500,
        y: 100,
        tag: 'PERMISSION',
        title: 'Explicit Toggle Gate',
        detail: 'All four context categories default to off. Enable only what the current coaching question needs.',
        tone: 'green',
      },
      {
        id: 'strategist',
        x: 850,
        y: 100,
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

export default function ArchitectureSection({ theme = 'dark' }) {
  const isLight = theme === 'light'
  const [mode, setMode] = useState('privacy')
  const [focusedId, setFocusedId] = useState(null)

  const current = TOPOLOGY_MODES[mode]
  const activeNode =
    current.nodes.find((n) => n.id === focusedId) || current.nodes[1]

  const toneHex = {
    base: isLight ? '#3B424D' : '#D4D9E0',
    cyan: isLight ? '#087FAD' : '#76D9F5',
    brand: isLight ? '#946B00' : '#FDE047',
    green: isLight ? '#14875F' : '#22C55E',
  }

  const nodeFill = isLight ? '#FFFFFF' : '#0E1116'
  const inactiveStroke = isLight ? 'rgba(23, 25, 30, 0.16)' : 'rgba(255, 255, 255, 0.16)'
  const activeStroke = toneHex[activeNode.tone]

  const handleModeChange = (nextMode) => {
    setMode(nextMode)
    setFocusedId(null)
  }

  return (
    <section
      id="architecture"
      className="lp-reveal lp-band-alt relative py-20 lg:py-28 border-t border-[var(--lp-line)] overflow-hidden"
    >
      {/* Selective radial-masked architectural grid */}
      <div aria-hidden="true" className="lp-arch-grid pointer-events-none absolute inset-0" />

      <div className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-4">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-[var(--lp-brand)]">
              System Architecture
            </p>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
              How data moves —{' '}
              <span className="lp-italic-accent">transparently.</span>
            </h2>
          </div>

          <SlidingTabs
            value={mode}
            onChange={handleModeChange}
            size="sm"
            ariaLabel="Architecture flow mode"
            items={MODE_TABS}
          />
        </div>

        {/* Compact Interactive Topology Stage */}
        <div className="lp-bento-tile p-5 sm:p-7 lg:px-8 lg:py-6">
          {/* Transitioned content wrapper so every tab switch glides smoothly */}
          <div key={mode} className="lp-arch-stage-in space-y-5">
            <p className="text-[14.5px] sm:text-[15px] leading-relaxed text-[var(--lp-ink-secondary)] max-w-2xl">
              {current.summary}
            </p>

            {/* Desktop SVG Interactive Topology */}
            <div className="hidden md:block">
              <svg
                viewBox="0 0 1000 200"
                className="w-full h-auto"
                role="group"
                aria-label={`${current.label} architecture flow diagram`}
              >
                <defs>
                  {/* Clip moving arrow-packets cleanly between exact node borders */}
                  <clipPath id={`lp-arch-gap1-${theme}`}>
                    <rect x="258" y="80" width="134" height="40" />
                  </clipPath>
                  <clipPath id={`lp-arch-gap2-${theme}`}>
                    <rect x="608" y="80" width="134" height="40" />
                  </clipPath>
                  <linearGradient
                    id={`lp-arch-tail-${theme}`}
                    gradientUnits="userSpaceOnUse"
                    x1="-44"
                    y1="0"
                    x2="0"
                    y2="0"
                  >
                    <stop offset="0%" stopColor={current.pathColor} stopOpacity="0" />
                    <stop offset="45%" stopColor={current.pathColor} stopOpacity="0.6" />
                    <stop offset="100%" stopColor={current.pathColor} stopOpacity="1" />
                  </linearGradient>
                </defs>

                {/* Muted dashed guide rails */}
                <path
                  d="M258 100 L392 100"
                  stroke={inactiveStroke}
                  strokeWidth="1.35"
                  strokeDasharray="5 7"
                />
                <path
                  d="M608 100 L742 100"
                  stroke={inactiveStroke}
                  strokeWidth="1.35"
                  strokeDasharray="5 7"
                />

                {/* Moving line + attached arrowhead packet: Node 1 -> Node 2 */}
                <g clipPath={`url(#lp-arch-gap1-${theme})`}>
                  <g className="lp-arch-packet lp-arch-packet-1" transform="translate(258, 100)">
                    <line
                      x1="-44"
                      y1="0"
                      x2="-1"
                      y2="0"
                      stroke={`url(#lp-arch-tail-${theme})`}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M-8 -5.5 L0 0 L-8 5.5"
                      fill="none"
                      stroke={current.pathColor}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                </g>

                {/* Moving line + attached arrowhead packet: Node 2 -> Node 3 */}
                <g clipPath={`url(#lp-arch-gap2-${theme})`}>
                  <g className="lp-arch-packet lp-arch-packet-2" transform="translate(608, 100)">
                    <line
                      x1="-44"
                      y1="0"
                      x2="-1"
                      y2="0"
                      stroke={`url(#lp-arch-tail-${theme})`}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M-8 -5.5 L0 0 L-8 5.5"
                      fill="none"
                      stroke={current.pathColor}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                </g>

                {/* Interactive Nodes */}
                {current.nodes.map((node) => {
                  const isSelected = node.id === activeNode.id
                  const color = toneHex[node.tone]
                  return (
                    <g
                      key={node.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect ${node.title}`}
                      aria-pressed={isSelected}
                      onClick={() => setFocusedId(node.id)}
                      onMouseEnter={() => setFocusedId(node.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setFocusedId(node.id)
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {isSelected && (
                        <rect
                          x={node.x - 116}
                          y={node.y - 64}
                          width="232"
                          height="128"
                          rx="16"
                          fill={color}
                          fillOpacity={isLight ? '0.08' : '0.07'}
                        />
                      )}
                      <rect
                        x={node.x - 108}
                        y={node.y - 56}
                        width="216"
                        height="112"
                        rx="14"
                        fill={nodeFill}
                        stroke={isSelected ? color : inactiveStroke}
                        strokeWidth={isSelected ? '1.8' : '1.15'}
                        style={{ transition: 'stroke 240ms ease, stroke-width 240ms ease' }}
                      />
                      <circle cx={node.x - 82} cy={node.y - 26} r="4.5" fill={color} />
                      <text
                        x={node.x - 68}
                        y={node.y - 22}
                        fill={color}
                        fontFamily="Evolexa Mono, ui-monospace, monospace"
                        fontSize="11"
                        fontWeight="600"
                        letterSpacing="1.6"
                      >
                        {node.tag}
                      </text>
                      <text
                        x={node.x - 86}
                        y={node.y + 12}
                        fill={isLight ? '#17191E' : '#F5F5F5'}
                        fontFamily="Evolexa Bricolage, sans-serif"
                        fontSize="17.5"
                        fontWeight="700"
                      >
                        {node.title}
                      </text>
                      <text
                        x={node.x - 86}
                        y={node.y + 35}
                        fill={isLight ? '#68717D' : '#8A93A0'}
                        fontFamily="Evolexa Mono, ui-monospace, monospace"
                        fontSize="10.5"
                      >
                        {isSelected ? 'Inspecting below' : 'Hover or click'}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>

            {/* Mobile Vertical Node Selector */}
            <div className="md:hidden space-y-3">
              {current.nodes.map((node, idx) => {
                const isSelected = node.id === activeNode.id
                const color = toneHex[node.tone]
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setFocusedId(node.id)}
                    className="w-full text-left p-4 rounded-xl border transition-colors cursor-pointer"
                    style={{
                      background: nodeFill,
                      borderColor: isSelected ? color : 'var(--lp-line)',
                    }}
                  >
                    <div
                      className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.14em]"
                      style={{ color }}
                    >
                      <span>{node.tag}</span>
                      <span>0{idx + 1}</span>
                    </div>
                    <p className="font-display text-lg font-bold text-[var(--lp-ink)] mt-1">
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
              className="lp-panel-in pt-5 border-t border-[var(--lp-line)] grid grid-cols-1 md:grid-cols-12 gap-4 items-baseline"
            >
              <div className="md:col-span-4 flex items-center gap-2.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: activeStroke }}
                  aria-hidden="true"
                />
                <span
                  className="font-mono text-xs uppercase tracking-[0.14em]"
                  style={{ color: activeStroke }}
                >
                  {activeNode.tag}
                </span>
                <span className="font-display text-base font-bold text-[var(--lp-ink)]">
                  {activeNode.title}
                </span>
              </div>
              <p className="md:col-span-8 text-sm sm:text-[15px] leading-relaxed text-[var(--lp-ink-secondary)]">
                {activeNode.detail}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
