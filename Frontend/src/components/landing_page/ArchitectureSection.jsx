import React, { useEffect, useRef, useState } from 'react'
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

const MODE_TABS = [
  { value: 'scoring', label: 'Fit Scoring' },
  { value: 'telemetry', label: 'Telemetry' },
  { value: 'privacy', label: 'Opt-In AI' },
]

// Clean stroke-consistent inline SVG icons (zero emojis, zero heavy icon deps)
function NodeIcon({ name, className = 'w-[18px] h-[18px]' }) {
  const props = {
    className,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.8',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
  }

  switch (name) {
    case 'bolt':
      return (
        <svg {...props}>
          <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
        </svg>
      )
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.35-4.35" />
        </svg>
      )
    case 'sparkles':
      return (
        <svg {...props}>
          <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z" />
          <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" />
        </svg>
      )
    case 'compass':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" />
        </svg>
      )
    case 'database':
      return (
        <svg {...props}>
          <ellipse cx="12" cy="6" rx="8" ry="3" />
          <path d="M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6" />
          <path d="M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
        </svg>
      )
    case 'chart':
      return (
        <svg {...props}>
          <path d="M4 20h16" />
          <path d="M7 16v-5" />
          <path d="M12 16V7" />
          <path d="M17 16v-8" />
        </svg>
      )
    case 'shield':
      return (
        <svg {...props}>
          <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" />
        </svg>
      )
    case 'sliders':
      return (
        <svg {...props}>
          <path d="M4 7h10M18 7h2" />
          <circle cx="16" cy="7" r="2" />
          <path d="M4 17h4M12 17h8" />
          <circle cx="10" cy="17" r="2" />
        </svg>
      )
    case 'message':
      return (
        <svg {...props}>
          <path d="M21 15a2 2 0 01-2 2H8l-5 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      )
    case 'check-square':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      )
    default:
      return null
  }
}

// Each mode uses its authentic Evolexa topology:
// - scoring:   [2 parallel inputs] -> engine -> output (4 nodes, merge)
// - telemetry: event -> ledger -> insights (3 nodes, linear)
// - privacy:   vault -> gate -> advisor -> [2 parallel outputs] (5 nodes, fork)
const TOPOLOGY_MODES = {
  scoring: {
    label: 'Fit Scoring',
    layout: 'merge',
    summary:
      'Profile criteria and live job requirements converge into deterministic weighted rules—producing the same 0–100 fit breakdown everywhere.',
    tone: 'cyan',
    defaultFocus: 'engine',
    schedule: [
      ['s0-run', 1300],
      ['e0-flow', 620],
      ['s1-run', 1350],
      ['e1-flow', 620],
      ['s2-run', 1300],
      ['complete', 1800],
      ['reset', 650],
    ],
    nodes: [
      {
        id: 'profile',
        tag: 'INPUT 01',
        title: 'Profile & skills',
        idleSub: 'Target role & stack',
        doneSub: 'React, Node · 2y',
        icon: 'bolt',
        detail:
          'Declared technical stack, target role, and experience horizon stored directly in your Evolexa account.',
      },
      {
        id: 'listing',
        tag: 'INPUT 02',
        title: 'Job listing',
        idleSub: 'Role requirements',
        doneSub: '12 criteria parsed',
        icon: 'search',
        detail:
          'Extracts required skills, work mode, compensation range, and seniority constraints for fair comparison.',
      },
      {
        id: 'engine',
        tag: 'ENGINE',
        title: 'Rule engine',
        idleSub: 'Weighted matching',
        doneSub: 'Deterministic pass',
        icon: 'sparkles',
        detail:
          'Repeatable scoring rules evaluate skill overlap, experience alignment, and domain fit without randomness.',
      },
      {
        id: 'score',
        tag: 'OUTPUT',
        title: '0–100 Fit score',
        idleSub: 'Ranked & synced',
        doneSub: '92 / 100 match',
        icon: 'compass',
        detail:
          'Transparent score breakdown surfaced consistently across Job Discovery and every tracked application card.',
      },
    ],
  },
  telemetry: {
    label: 'Telemetry',
    layout: 'linear',
    summary:
      'Every stage transition appends an immutable event timestamp, powering live conversion funnels and flagging roles quiet for 14+ days.',
    tone: 'brand',
    defaultFocus: 'ledger',
    schedule: [
      ['s0-run', 1300],
      ['e0-flow', 620],
      ['s1-run', 1300],
      ['e1-flow', 620],
      ['s2-run', 1300],
      ['complete', 1800],
      ['reset', 650],
    ],
    nodes: [
      {
        id: 'move',
        tag: 'EVENT',
        title: 'Stage move',
        idleSub: 'Applied → Interview',
        doneSub: 'Event logged',
        icon: 'bolt',
        detail:
          'Moving a role across Saved, Applied, OA, Interview, or Offer records a structured state transition.',
      },
      {
        id: 'ledger',
        tag: 'LEDGER',
        title: 'History ledger',
        idleSub: 'Immutable record',
        doneSub: 'Timestamp saved',
        icon: 'database',
        detail:
          'Preserves your full linear application timeline alongside resume versions, notes, and referral contacts.',
      },
      {
        id: 'insights',
        tag: 'ANALYTICS',
        title: 'Funnels & radar',
        idleSub: 'Rates & 14d check',
        doneSub: '2 follow-ups due',
        icon: 'chart',
        detail:
          'Computes 30/90-day conversion rates and flags quiet applications needing a follow-up automatically.',
      },
    ],
  },
  privacy: {
    label: 'Opt-In AI',
    layout: 'fork',
    summary:
      'Workspace data stays isolated by default. Career Strategist only runs once you explicitly approve which categories cross the toggle gate.',
    tone: 'green',
    defaultFocus: 'strategist',
    schedule: [
      ['s0-run', 1250],
      ['e0-flow', 600],
      ['s1-run', 1250],
      ['e1-flow', 600],
      ['s2-run', 1350],
      ['e2-flow', 640],
      ['s3-run', 1300],
      ['complete', 1800],
      ['reset', 650],
    ],
    nodes: [
      {
        id: 'vault',
        tag: 'PRIVATE',
        title: 'Workspace data',
        idleSub: 'Isolated session',
        doneSub: 'Private by default',
        icon: 'shield',
        detail:
          'Applications, notes, resume PDFs, and work history remain strictly scoped to your authenticated session.',
      },
      {
        id: 'gate',
        tag: 'GATE',
        title: 'Toggle gate',
        idleSub: '7 switches · off',
        doneSub: '2 enabled by user',
        icon: 'sliders',
        detail:
          'All seven context categories default to off. Enable only what the current coaching question requires.',
      },
      {
        id: 'strategist',
        tag: 'ADVISOR',
        title: 'Career Strategist',
        idleSub: 'Grounded context',
        doneSub: 'Plan generated',
        icon: 'sparkles',
        detail:
          'Combines strictly approved categories with role context—never pulling hidden notes or unshared history.',
      },
      {
        id: 'prep',
        tag: 'OUTPUT A',
        title: 'Interview brief',
        idleSub: 'Role-specific plan',
        doneSub: '3 rounds mapped',
        icon: 'message',
        detail:
          'Builds focused talking points, technical topics, and round-by-round prep directly tied to the role.',
      },
      {
        id: 'actions',
        tag: 'OUTPUT B',
        title: 'Next steps',
        idleSub: 'Follow-up draft',
        doneSub: 'Ready to review',
        icon: 'check-square',
        detail:
          'Surfaces concrete follow-up actions and draft notes that stay editable until you choose to apply them.',
      },
    ],
  },
}

function getStepRank(schedule, phase) {
  return schedule.findIndex(([name]) => name === phase)
}

function getNodeStatusForLayout(layout, index, phase, schedule, reduceMotion) {
  if (reduceMotion) return 'done'
  if (phase === 'reset') return 'waiting'
  const r = getStepRank(schedule, phase)

  if (layout === 'merge') {
    if (index === 0 || index === 1) return r === 0 ? 'running' : r >= 1 ? 'done' : 'waiting'
    if (index === 2) return r === 2 ? 'running' : r >= 3 ? 'done' : 'waiting'
    if (index === 3) return r === 4 ? 'running' : r >= 5 ? 'done' : 'waiting'
  }

  if (layout === 'linear') {
    if (index === 0) return r === 0 ? 'running' : r >= 1 ? 'done' : 'waiting'
    if (index === 1) return r === 2 ? 'running' : r >= 3 ? 'done' : 'waiting'
    if (index === 2) return r === 4 ? 'running' : r >= 5 ? 'done' : 'waiting'
  }

  // fork layout
  if (index === 0) return r === 0 ? 'running' : r >= 1 ? 'done' : 'waiting'
  if (index === 1) return r === 2 ? 'running' : r >= 3 ? 'done' : 'waiting'
  if (index === 2) return r === 4 ? 'running' : r >= 5 ? 'done' : 'waiting'
  if (index === 3 || index === 4) return r === 6 ? 'running' : r >= 7 ? 'done' : 'waiting'
  return 'waiting'
}

function getEdgeState(edgeIndex, phase, schedule, reduceMotion) {
  if (reduceMotion) return { filled: true, pulsing: false, resetting: false }
  if (phase === 'reset') return { filled: false, pulsing: false, resetting: true }
  const r = getStepRank(schedule, phase)
  if (edgeIndex === 0) return { filled: r >= 1, pulsing: r === 1, resetting: false }
  if (edgeIndex === 1) return { filled: r >= 3, pulsing: r === 3, resetting: false }
  return { filled: r >= 5, pulsing: r === 5, resetting: false }
}

function PipelineNode({
  node,
  status,
  isSelected,
  accent,
  isLight,
  checkInk,
  cardCutout,
  onInspect,
}) {
  const isRunning = status === 'running'
  const isDone = status === 'done'
  const subtitle = isRunning ? 'Running' : isDone ? node.doneSub : node.idleSub

  // Evolexa-themed completed surface tint so finished steps unmistakably transform
  const doneBackground = isLight
    ? `linear-gradient(135deg, color-mix(in srgb, ${accent} 12%, #FFFFFF) 0%, color-mix(in srgb, ${accent} 4%, #FFFFFF) 100%)`
    : `linear-gradient(135deg, color-mix(in srgb, ${accent} 16%, #14161C) 0%, color-mix(in srgb, ${accent} 6%, #14161C) 100%)`

  const doneBorder = `color-mix(in srgb, ${accent} ${isLight ? '48%' : '46%'}, transparent)`

  return (
    <button
      type="button"
      onClick={onInspect}
      onMouseEnter={onInspect}
      onFocus={onInspect}
      aria-pressed={isSelected}
      aria-label={`${node.title}: ${subtitle}`}
      className="lp-pipe-node group relative w-full h-[84px] rounded-[14px] px-4 flex items-center gap-3.5 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
      style={{
        background: isDone ? doneBackground : undefined,
        borderColor: isDone
          ? doneBorder
          : isSelected && !isRunning
          ? `color-mix(in srgb, ${accent} 34%, transparent)`
          : undefined,
        boxShadow: isRunning
          ? isLight
            ? `0 12px 30px -14px color-mix(in srgb, ${accent} 34%, rgba(23,25,30,0.22))`
            : `0 0 28px -10px color-mix(in srgb, ${accent} 44%, transparent), 0 12px 28px -12px rgba(0, 0, 0, 0.8)`
          : isDone
          ? isLight
            ? `inset 0 1px 0 rgba(255,255,255,0.92), 0 10px 26px -14px color-mix(in srgb, ${accent} 28%, rgba(23,25,30,0.12))`
            : `inset 0 1px 0 color-mix(in srgb, ${accent} 26%, rgba(255,255,255,0.08)), 0 10px 26px -14px color-mix(in srgb, ${accent} 34%, rgba(0,0,0,0.75))`
          : undefined,
      }}
    >
      {/* Revolving feathered specular border comet aligned to the leading tip while running */}
      <svg
        aria-hidden="true"
        className="lp-pipe-border-overlay pointer-events-none absolute -inset-[1px] w-[calc(100%+2px)] h-[calc(100%+2px)] overflow-visible"
        style={{
          opacity: isRunning ? 1 : 0,
          filter: isLight ? undefined : `drop-shadow(0 0 4px color-mix(in srgb, ${accent} 65%, transparent))`,
        }}
      >
        <rect
          x="1"
          y="1"
          rx="13.5"
          ry="13.5"
          pathLength="100"
          fill="none"
          stroke={accent}
          strokeWidth="3.2"
          strokeOpacity={isLight ? '0.2' : '0.28'}
          strokeDasharray="24 76"
          strokeLinecap="round"
          className="lp-pipe-comet-24"
          style={{ width: 'calc(100% - 2px)', height: 'calc(100% - 2px)' }}
        />
        <rect
          x="1"
          y="1"
          rx="13.5"
          ry="13.5"
          pathLength="100"
          fill="none"
          stroke={accent}
          strokeWidth="1.6"
          strokeOpacity={isLight ? '0.68' : '0.78'}
          strokeDasharray="14 86"
          strokeLinecap="round"
          className="lp-pipe-comet-14"
          style={{ width: 'calc(100% - 2px)', height: 'calc(100% - 2px)' }}
        />
        <rect
          x="1"
          y="1"
          rx="13.5"
          ry="13.5"
          pathLength="100"
          fill="none"
          stroke={accent}
          strokeWidth="1.8"
          strokeOpacity="1"
          strokeDasharray="6 94"
          strokeLinecap="round"
          className="lp-pipe-comet-6"
          style={{ width: 'calc(100% - 2px)', height: 'calc(100% - 2px)' }}
        />
        <rect
          x="1"
          y="1"
          rx="13.5"
          ry="13.5"
          pathLength="100"
          fill="none"
          stroke={isLight ? accent : '#FFFFFF'}
          strokeWidth="2"
          strokeOpacity={isLight ? '1' : '0.96'}
          strokeDasharray="2.5 97.5"
          strokeLinecap="round"
          className="lp-pipe-comet-tip"
          style={{ width: 'calc(100% - 2px)', height: 'calc(100% - 2px)' }}
        />
      </svg>

      {/* Left rounded icon tile + theme-matched completion check badge */}
      <span
        className="relative shrink-0 w-10 h-10 rounded-[10px] grid place-items-center transition-colors duration-[420ms]"
        style={{
          background:
            isRunning || isDone
              ? `color-mix(in srgb, ${accent} ${isDone ? (isLight ? '18%' : '24%') : isLight ? '14%' : '20%'}, transparent)`
              : isLight
              ? 'rgba(23, 25, 30, 0.055)'
              : 'rgba(255, 255, 255, 0.065)',
          color:
            isRunning || isDone
              ? accent
              : isLight
              ? '#565F6C'
              : '#A1A7B0',
        }}
      >
        <NodeIcon name={node.icon} />
        <span
          aria-hidden="true"
          className="lp-pipe-check absolute -bottom-1 -right-1 w-[17px] h-[17px] rounded-full grid place-items-center"
          style={{
            background: accent,
            color: checkInk,
            boxShadow: `0 0 0 2px ${cardCutout}`,
            opacity: isDone ? 1 : 0,
            transform: isDone ? 'scale(1)' : 'scale(0.35)',
          }}
        >
          <svg
            className="w-2.5 h-2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            viewBox="0 0 24 24"
          >
            <path d="M5 13l4 4L19 7" />
          </svg>
        </span>
      </span>

      {/* Title + reactive status subtitle */}
      <span className="min-w-0 flex-1 flex flex-col justify-center">
        <span className="font-display text-[15px] font-semibold tracking-tight text-[var(--lp-ink)] leading-tight truncate">
          {node.title}
        </span>
        <span
          className="text-[13px] font-sans leading-tight mt-1 truncate transition-colors duration-300"
          style={{
            color: isDone
              ? accent
              : isRunning
              ? accent
              : isLight
              ? '#68717D'
              : '#8F96A1',
            fontWeight: isDone ? 600 : 400,
          }}
        >
          {subtitle}
        </span>
      </span>
    </button>
  )
}

function StraightConnector({ state, accent, inactiveStroke, isLight, vertical = false }) {
  const path = vertical ? 'M16 0 L16 32' : 'M0 42 L60 42'
  const viewBox = vertical ? '0 0 32 32' : '0 0 60 84'

  return (
    <svg
      aria-hidden="true"
      viewBox={viewBox}
      preserveAspectRatio={vertical ? 'xMidYMid meet' : 'none'}
      className={vertical ? 'w-8 h-8 mx-auto block overflow-visible' : 'w-full h-[84px] block overflow-visible'}
    >
      <path d={path} fill="none" stroke={inactiveStroke} strokeWidth="1.6" />
      <path
        d={path}
        pathLength="100"
        fill="none"
        stroke={accent}
        strokeWidth="1.9"
        strokeDasharray="100"
        strokeDashoffset={state.filled ? 0 : 100}
        className="lp-pipe-edge-fill"
        style={{ opacity: state.resetting ? 0 : state.filled ? 0.94 : 0 }}
      />
      {state.pulsing && (
        <path
          d={path}
          pathLength="100"
          fill="none"
          stroke={isLight ? accent : '#FFFFFF'}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeDasharray="24 100"
          className="lp-pipe-edge-spark"
        />
      )}
    </svg>
  )
}

function BranchConnector({ state, accent, inactiveStroke, isLight, variant = 'fork' }) {
  // Exact vertical geometry: 84px top + 16px gap + 84px bottom = 184px (centers at 42, 92, 142)
  const paths =
    variant === 'fork'
      ? [
          'M0 92 L18 92 Q34 92 34 76 L34 58 Q34 42 50 42 L68 42',
          'M0 92 L18 92 Q34 92 34 108 L34 126 Q34 142 50 142 L68 142',
        ]
      : [
          'M0 42 L18 42 Q34 42 34 58 L34 76 Q34 92 50 92 L68 92',
          'M0 142 L18 142 Q34 142 34 126 L34 108 Q34 92 50 92 L68 92',
        ]

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 68 184"
      preserveAspectRatio="none"
      className="w-full h-[184px] block overflow-visible"
    >
      {paths.map((d, idx) => (
        <React.Fragment key={idx}>
          <path d={d} fill="none" stroke={inactiveStroke} strokeWidth="1.6" strokeLinejoin="round" />
          <path
            d={d}
            pathLength="100"
            fill="none"
            stroke={accent}
            strokeWidth="1.9"
            strokeLinejoin="round"
            strokeDasharray="100"
            strokeDashoffset={state.filled ? 0 : 100}
            className="lp-pipe-edge-fill"
            style={{ opacity: state.resetting ? 0 : state.filled ? 0.94 : 0 }}
          />
          {state.pulsing && (
            <path
              d={d}
              pathLength="100"
              fill="none"
              stroke={isLight ? accent : '#FFFFFF'}
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeDasharray="24 100"
              className="lp-pipe-edge-spark"
            />
          )}
        </React.Fragment>
      ))}
    </svg>
  )
}

function VerticalBranchConnector({ state, accent, inactiveStroke, isLight, variant = 'fork' }) {
  const paths =
    variant === 'fork'
      ? [
          'M100 0 L100 10 Q100 18 92 18 L58 18 Q50 18 50 26 L50 36',
          'M100 0 L100 10 Q100 18 108 18 L142 18 Q150 18 150 26 L150 36',
        ]
      : [
          'M50 0 L50 10 Q50 18 58 18 L92 18 Q100 18 100 26 L100 36',
          'M150 0 L150 10 Q150 18 142 18 L108 18 Q100 18 100 26 L100 36',
        ]

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 36"
      preserveAspectRatio="none"
      className="hidden sm:block w-full max-w-[540px] mx-auto h-9 overflow-visible"
    >
      {paths.map((d, idx) => (
        <React.Fragment key={idx}>
          <path d={d} fill="none" stroke={inactiveStroke} strokeWidth="1.6" strokeLinejoin="round" />
          <path
            d={d}
            pathLength="100"
            fill="none"
            stroke={accent}
            strokeWidth="1.9"
            strokeLinejoin="round"
            strokeDasharray="100"
            strokeDashoffset={state.filled ? 0 : 100}
            className="lp-pipe-edge-fill"
            style={{ opacity: state.resetting ? 0 : state.filled ? 0.94 : 0 }}
          />
          {state.pulsing && (
            <path
              d={d}
              pathLength="100"
              fill="none"
              stroke={isLight ? accent : '#FFFFFF'}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeDasharray="26 100"
              className="lp-pipe-edge-spark"
            />
          )}
        </React.Fragment>
      ))}
    </svg>
  )
}

export default function ArchitectureSection({ theme = 'dark' }) {
  const isLight = theme === 'light'
  const sectionRef = useRef(null)
  const [mode, setMode] = useState('privacy')
  const [focusedId, setFocusedId] = useState(null)
  const [phaseIdx, setPhaseIdx] = useState(0)
  const [inView, setInView] = useState(true)
  const [reduceMotion, setReduceMotion] = useState(false)

  const current = TOPOLOGY_MODES[mode]
  const schedule = current.schedule
  const safePhaseIdx = phaseIdx % schedule.length
  const phase = reduceMotion ? 'complete' : schedule[safePhaseIdx][0]
  const activeNode =
    current.nodes.find((n) => n.id === focusedId) ||
    current.nodes.find((n) => n.id === current.defaultFocus) ||
    current.nodes[0]

  const toneHex = {
    cyan: isLight ? '#066C92' : '#76D9F5',
    brand: isLight ? '#8A6300' : '#FDE047',
    green: isLight ? '#0E6D4C' : '#22C55E',
  }
  const accent = toneHex[current.tone]
  const checkInk = isLight ? '#FFFFFF' : '#0A0D12'
  const cardCutout = isLight ? '#FFFFFF' : '#14161C'
  const inactiveStroke = isLight ? 'rgba(23, 25, 30, 0.16)' : 'rgba(255, 255, 255, 0.14)'

  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return undefined
    const sync = () => setReduceMotion(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  // Pause animation gracefully when scrolled off-screen
  useEffect(() => {
    const el = sectionRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      (entries) => setInView(entries.some((entry) => entry.isIntersecting)),
      { threshold: 0.12 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Relaxed, deliberate workflow runner with 1.8s completed hold & smooth reset
  useEffect(() => {
    if (reduceMotion || !inView) return undefined
    const duration = schedule[safePhaseIdx]?.[1] ?? 1300
    const timer = setTimeout(() => {
      setPhaseIdx((prev) => (prev + 1) % schedule.length)
    }, duration)
    return () => clearTimeout(timer)
  }, [safePhaseIdx, schedule, mode, inView, reduceMotion])

  const handleModeChange = (nextMode) => {
    setMode(nextMode)
    setFocusedId(null)
    setPhaseIdx(0)
  }

  const nodeStatus = (idx) => getNodeStatusForLayout(current.layout, idx, phase, schedule, reduceMotion)
  const edge0 = getEdgeState(0, phase, schedule, reduceMotion)
  const edge1 = getEdgeState(1, phase, schedule, reduceMotion)
  const edge2 = getEdgeState(2, phase, schedule, reduceMotion)
  const isResetting = phase === 'reset'

  const renderNode = (idx) => (
    <PipelineNode
      node={current.nodes[idx]}
      status={nodeStatus(idx)}
      isSelected={activeNode.id === current.nodes[idx].id}
      accent={accent}
      isLight={isLight}
      checkInk={checkInk}
      cardCutout={cardCutout}
      onInspect={() => setFocusedId(current.nodes[idx].id)}
    />
  )

  return (
    <section
      ref={sectionRef}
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

        {/* Interactive Pipeline Graph + Mode Switcher */}
        <div className="lp-reveal max-w-[1220px] mx-auto space-y-6">
          <div className="flex sm:justify-end">
            <SlidingTabs
              value={mode}
              onChange={handleModeChange}
              size="sm"
              ariaLabel="Architecture flow mode"
              items={MODE_TABS}
            />
          </div>

          <div
            className={`lp-bento-tile relative overflow-hidden p-6 sm:p-10 lg:px-10 lg:py-12 ${
              isResetting ? 'lp-pipe-resetting' : ''
            }`}
          >
            {/* Subtle ambient depth orbs harmonized with the active flow tone */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-[12%] w-72 h-72 rounded-full blur-[95px] transition-colors duration-500"
              style={{ background: accent, opacity: isLight ? 0.08 : 0.1 }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 right-[8%] w-72 h-72 rounded-full blur-[95px] transition-colors duration-500"
              style={{ background: accent, opacity: isLight ? 0.07 : 0.08 }}
            />

            <div key={mode} className="relative z-10 lp-arch-stage-in space-y-10 lg:space-y-12">
              <p className="text-[15.5px] sm:text-[16px] leading-relaxed text-[var(--lp-ink-secondary)] max-w-2xl">
                {current.summary}
              </p>

              {/* FIT SCORING — 4-node converging merge: [0, 1] -> 2 -> 3 */}
              {current.layout === 'merge' && (
                <>
                  <div
                    role="group"
                    aria-label="Fit Scoring workflow pipeline diagram"
                    className="hidden lg:grid max-w-[980px] mx-auto lg:grid-cols-[minmax(0,1fr)_68px_minmax(0,1fr)_60px_minmax(0,1fr)] items-center py-6"
                  >
                    <div className="flex flex-col gap-4">
                      {renderNode(0)}
                      {renderNode(1)}
                    </div>
                    <BranchConnector state={edge0} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} variant="merge" />
                    {renderNode(2)}
                    <StraightConnector state={edge1} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} />
                    {renderNode(3)}
                  </div>

                  {/* Portrait / Narrow View (< lg) — compact centered cards (never stretched or truncated) */}
                  <div
                    role="group"
                    aria-label="Fit Scoring workflow pipeline diagram"
                    className="lg:hidden flex flex-col items-center py-2"
                  >
                    <div className="w-full max-w-[320px] sm:max-w-[540px] grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {renderNode(0)}
                      {renderNode(1)}
                    </div>
                    <VerticalBranchConnector state={edge0} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} variant="merge" />
                    <div className="sm:hidden">
                      <StraightConnector state={edge0} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} vertical />
                    </div>
                    <div className="w-full max-w-[320px]">{renderNode(2)}</div>
                    <StraightConnector state={edge1} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} vertical />
                    <div className="w-full max-w-[320px]">{renderNode(3)}</div>
                  </div>
                </>
              )}

              {/* TELEMETRY — 3-node clean linear flow: 0 -> 1 -> 2 */}
              {current.layout === 'linear' && (
                <>
                  <div
                    role="group"
                    aria-label="Telemetry workflow pipeline diagram"
                    className="hidden lg:grid max-w-[920px] mx-auto lg:grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)_64px_minmax(0,1fr)] items-center py-8"
                  >
                    {renderNode(0)}
                    <StraightConnector state={edge0} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} />
                    {renderNode(1)}
                    <StraightConnector state={edge1} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} />
                    {renderNode(2)}
                  </div>

                  {/* Portrait / Narrow View (< lg) — compact centered column */}
                  <div
                    role="group"
                    aria-label="Telemetry workflow pipeline diagram"
                    className="lg:hidden flex flex-col items-center py-2"
                  >
                    <div className="w-full max-w-[320px]">{renderNode(0)}</div>
                    <StraightConnector state={edge0} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} vertical />
                    <div className="w-full max-w-[320px]">{renderNode(1)}</div>
                    <StraightConnector state={edge1} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} vertical />
                    <div className="w-full max-w-[320px]">{renderNode(2)}</div>
                  </div>
                </>
              )}

              {/* OPT-IN AI — 5-node branching fork: 0 -> 1 -> 2 -> [3, 4] */}
              {current.layout === 'fork' && (
                <>
                  <div
                    role="group"
                    aria-label="Opt-In AI workflow pipeline diagram"
                    className="hidden lg:grid max-w-[1160px] mx-auto lg:grid-cols-[minmax(0,1fr)_48px_minmax(0,1fr)_48px_minmax(0,1fr)_68px_minmax(0,1.06fr)] xl:grid-cols-[minmax(0,1fr)_56px_minmax(0,1fr)_56px_minmax(0,1fr)_68px_minmax(0,1.06fr)] items-center py-6"
                  >
                    {renderNode(0)}
                    <StraightConnector state={edge0} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} />
                    {renderNode(1)}
                    <StraightConnector state={edge1} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} />
                    {renderNode(2)}
                    <BranchConnector state={edge2} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} variant="fork" />
                    <div className="flex flex-col gap-4">
                      {renderNode(3)}
                      {renderNode(4)}
                    </div>
                  </div>

                  {/* Portrait / Compact Window (< lg) — compact centered cards (never stretched wide) */}
                  <div
                    role="group"
                    aria-label="Opt-In AI workflow pipeline diagram"
                    className="lg:hidden flex flex-col items-center py-2"
                  >
                    <div className="w-full max-w-[320px]">{renderNode(0)}</div>
                    <StraightConnector state={edge0} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} vertical />
                    <div className="w-full max-w-[320px]">{renderNode(1)}</div>
                    <StraightConnector state={edge1} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} vertical />
                    <div className="w-full max-w-[320px]">{renderNode(2)}</div>
                    <VerticalBranchConnector state={edge2} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} variant="fork" />
                    <div className="sm:hidden">
                      <StraightConnector state={edge2} accent={accent} inactiveStroke={inactiveStroke} isLight={isLight} vertical />
                    </div>
                    <div className="w-full max-w-[320px] sm:max-w-[540px] grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {renderNode(3)}
                      {renderNode(4)}
                    </div>
                  </div>
                </>
              )}

              {/* Hairline Node Inspector Strip */}
              <div
                key={`${mode}-${activeNode.id}`}
                aria-live="polite"
                className="lp-panel-in pt-7 border-t border-[var(--lp-line)] grid grid-cols-1 md:grid-cols-12 gap-4 items-baseline"
              >
                <div className="md:col-span-5 flex items-center gap-2.5 whitespace-nowrap">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: accent }}
                    aria-hidden="true"
                  />
                  <span
                    className="font-mono text-[13px] uppercase tracking-[0.14em]"
                    style={{ color: accent }}
                  >
                    {activeNode.tag}
                  </span>
                  <span className="font-display text-base font-bold text-[var(--lp-ink)]">
                    {activeNode.title}
                  </span>
                </div>
                <p className="md:col-span-7 text-[15px] leading-relaxed text-[var(--lp-ink-secondary)]">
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
