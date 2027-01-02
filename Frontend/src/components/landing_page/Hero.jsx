import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import SpecularButton from '../shared/SpecularButton'

gsap.registerPlugin(ScrollTrigger)

const ARC_PATH =
  'M130 578 C305 528, 420 466, 585 474 C750 482, 865 368, 1075 336 C1185 320, 1255 254, 1340 202'

function buildCloudinarySrcSet(url, widths = [1280, 1920, 2560, 3840]) {
  if (!url || !url.includes('res.cloudinary.com') || !url.includes('/upload/')) {
    return null
  }
  return widths
    .map((w) => `${url.replace('/upload/', `/upload/f_auto,q_auto:best,w_${w}/`)} ${w}w`)
    .join(', ')
}

const HERO_BACKDROPS = {
  dark: {
    cloudinary: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798362443/hero_workspace_dark.jpg',
    jpg: '/images/hero_workspace_dark.jpg',
  },
  light: {
    cloudinary: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798362449/hero_workspace_light.jpg',
    jpg: '/images/hero_workspace_light.jpg',
  },
}

const HERO_PHRASES = [
  { id: 'saved', title: 'Every role.', accent: 'In motion.' },
  { id: 'applied', title: 'Every move.', accent: 'On record.' },
  { id: 'interview', title: 'Every call.', accent: 'Prepared.' },
  { id: 'offer', title: 'Every offer.', accent: 'Earned.' },
]

const SHARED_PREFIX = 'Every '
const HOLD_FULL_MS = 3100
const GAP_BETWEEN_LINES_MS = 140
const EXIT_CHAR_MS = 280
const EXIT_STAGGER_MS = 24
const GAP_AFTER_EXIT_MS = 90

function getTypeDelay(char, index) {
  if (index === 0) return 62
  if (char === '.') return 82
  if (char === ' ') return 48
  return 54 + ((index * 7) % 15)
}

const MILESTONES = [
  {
    id: 'saved',
    progress: 0,
    x: 130,
    y: 578,
    num: '01',
    label: 'SAVED',
    detail: 'Captured with role fit & notes',
    detailLines: ['Captured with', 'role fit & notes'],
    detailX: 96,
    detailY: 514,
    detailAnchor: 'start',
    tone: 'base',
  },
  {
    id: 'applied',
    progress: 0.3664,
    x: 585,
    y: 474,
    num: '02',
    label: 'APPLIED',
    detail: 'Resume version & date logged',
    detailLines: ['Resume version & date logged'],
    detailX: 585,
    detailY: 438,
    detailAnchor: 'middle',
    tone: 'cyan',
  },
  {
    id: 'interview',
    progress: 0.7661,
    x: 1075,
    y: 336,
    num: '03',
    label: 'INTERVIEW',
    detail: 'Prep brief & timeline logged',
    detailLines: ['Prep brief & timeline logged'],
    detailX: 1075,
    detailY: 292,
    detailAnchor: 'middle',
    tone: 'brand',
  },
  {
    id: 'offer',
    progress: 1,
    x: 1340,
    y: 202,
    num: '04',
    label: 'OFFER',
    detail: 'Decision timeline in focus',
    detailLines: ['Decision timeline in focus'],
    detailX: 1368,
    detailY: 166,
    detailAnchor: 'end',
    tone: 'green',
  },
]

export default function Hero({ theme = 'dark' }) {
  const isLight = theme === 'light'
  const heroRef = useRef(null)
  const baseArcRef = useRef(null)
  const progressMaskRef = useRef(null)
  const beadGroupRef = useRef(null)
  const arcProgressRef = useRef({ value: 0 })
  const [hoveredNode, setHoveredNode] = useState(null)
  const [fallbackModes, setFallbackModes] = useState({ dark: false, light: false })

  // Synchronized choreographed state machine driving headline, accent, and pipeline trajectory together
  const [reduceMotion, setReduceMotion] = useState(false)
  const [phraseIndex, setPhraseIndex] = useState(0)
  const [pipelineIndex, setPipelineIndex] = useState(0)
  const [titleLen, setTitleLen] = useState(0)
  const [accentLen, setAccentLen] = useState(0)
  // Phases: 'typing-title' -> 'typing-accent' -> 'pause' -> 'exiting'
  const [phase, setPhase] = useState('typing-title')

  const activePhrase = HERO_PHRASES[phraseIndex]
  const isExiting = !reduceMotion && phase === 'exiting'
  const displayTitle = reduceMotion ? HERO_PHRASES[0].title : activePhrase.title.slice(0, titleLen)
  const displayTitlePrefix = displayTitle.slice(0, SHARED_PREFIX.length)
  const displayTitleSuffix = displayTitle.slice(SHARED_PREFIX.length)
  const displayAccent = reduceMotion ? HERO_PHRASES[0].accent : activePhrase.accent.slice(0, accentLen)
  const activePipelineIdx = reduceMotion ? 0 : pipelineIndex
  const activePipelineNode = MILESTONES[activePipelineIdx]

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduceMotion(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (reduceMotion) return undefined

    let timer
    const wait = (ms, next) => {
      timer = setTimeout(next, ms)
    }

    const titleTarget = activePhrase.title.length
    const accentTarget = activePhrase.accent.length
    const prefixLen = activePhrase.title.startsWith(SHARED_PREFIX) ? SHARED_PREFIX.length : 0

    if (phase === 'typing-title') {
      if (titleLen === 0) {
        wait(200, () => setTitleLen(1))
      } else if (titleLen < titleTarget) {
        wait(getTypeDelay(activePhrase.title[titleLen], titleLen), () => setTitleLen((n) => n + 1))
      } else {
        wait(GAP_BETWEEN_LINES_MS, () => setPhase('typing-accent'))
      }
    } else if (phase === 'typing-accent') {
      if (accentLen < accentTarget) {
        wait(getTypeDelay(activePhrase.accent[accentLen], accentLen), () => setAccentLen((n) => n + 1))
      } else {
        wait(HOLD_FULL_MS, () => setPhase('pause'))
      }
    } else if (phase === 'pause') {
      const nextIdx = (phraseIndex + 1) % HERO_PHRASES.length
      // Advance the trajectory line & bead slightly ahead of the text dissolve so motion feels connected
      setPipelineIndex(nextIdx)
      setPhase('exiting')
    } else if (phase === 'exiting') {
      const suffixCount = Math.max(0, titleTarget - prefixLen)
      const maxChars = Math.max(suffixCount, accentTarget)
      const exitDuration = EXIT_CHAR_MS + Math.max(0, maxChars - 1) * EXIT_STAGGER_MS + GAP_AFTER_EXIT_MS
      const nextIdx = (phraseIndex + 1) % HERO_PHRASES.length
      wait(exitDuration, () => {
        setPhraseIndex(nextIdx)
        setTitleLen(prefixLen)
        setAccentLen(0)
        setPhase('typing-title')
      })
    }

    return () => clearTimeout(timer)
  }, [reduceMotion, phase, phraseIndex, titleLen, accentLen, activePhrase])

  const renderTypedChars = (text, keyPrefix, exiting = false) => {
    const chars = Array.from(text)
    return chars.map((char, i) => {
      const reverseDelay = exiting ? `${(chars.length - 1 - i) * EXIT_STAGGER_MS}ms` : undefined
      return (
        <span
          key={`${keyPrefix}-${i}`}
          className={exiting ? 'lp-char-exiting' : 'lp-char'}
          style={reverseDelay ? { animationDelay: reverseDelay } : undefined}
        >
          {char}
        </span>
      )
    })
  }

  const baseStrokeColor = isLight ? 'rgba(23, 25, 30, 0.20)' : 'rgba(255, 255, 255, 0.18)'
  const nodeCutout = isLight ? '#F2F0EC' : '#0E1013'
  const toneColors = {
    base: isLight ? '#3B424D' : '#D4D9E0',
    cyan: isLight ? '#066C92' : '#76D9F5',
    brand: isLight ? '#7D5900' : '#FDE047',
    green: isLight ? '#0E6D4C' : '#22C55E',
  }
  const activeBeadColor = toneColors[activePipelineNode.tone]

  // Smoothly animate the luminous gradient arc and traveling bead to the active pipeline stage
  useEffect(() => {
    const maskPath = progressMaskRef.current
    const baseArc = baseArcRef.current
    const bead = beadGroupRef.current
    if (!maskPath || !baseArc || !bead) return undefined

    const totalLen = baseArc.getTotalLength()
    const targetProgress = MILESTONES[activePipelineIdx]?.progress ?? 0

    const applyProgress = (v) => {
      const clamped = Math.max(0, Math.min(1, v))
      maskPath.setAttribute('stroke-dashoffset', String(1000 * (1 - clamped)))
      const pt = baseArc.getPointAtLength(clamped * totalLen)
      bead.setAttribute('transform', `translate(${pt.x}, ${pt.y})`)
    }

    if (reduceMotion) {
      arcProgressRef.current.value = targetProgress
      applyProgress(targetProgress)
      return undefined
    }

    const distance = Math.abs(targetProgress - arcProgressRef.current.value)
    if (distance < 0.001) {
      applyProgress(targetProgress)
      return undefined
    }

    const tween = gsap.to(arcProgressRef.current, {
      value: targetProgress,
      duration: targetProgress < arcProgressRef.current.value ? 0.88 : 0.96,
      ease: 'power2.inOut',
      onUpdate: () => applyProgress(arcProgressRef.current.value),
    })

    return () => tween.kill()
  }, [activePipelineIdx, reduceMotion])

  // Serene mount entrance + scroll-linked parallax
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.fromTo('.lp-poster-parallax', { opacity: 0.72 }, { opacity: 1, duration: 0.85 })
        .fromTo('.lp-poster-top', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.75 }, '-=0.62')
        .fromTo('.lp-poster-bottom', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.72 }, '-=0.58')

      gsap.fromTo(
        '.lp-hero-node',
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.5, stagger: 0.1, ease: 'power2.out', delay: 0.2 }
      )

      // Subtle architectural parallax depth on Hero studio photograph
      gsap.to('.lp-poster-parallax', {
        y: 72,
        ease: 'none',
        scrollTrigger: {
          trigger: heroRef.current,
          start: 'top top',
          end: 'bottom top',
          scrub: true,
        },
      })
    }, heroRef)

    return () => ctx.revert()
  }, [])

  return (
    <section
      ref={heroRef}
      id="top"
      aria-label="Evolexa Career Operating Environment"
      className="relative isolate min-h-[82svh] sm:min-h-[100svh] w-full flex flex-col justify-end sm:justify-between overflow-hidden"
    >
      {/* Dual-layer cross-fading 4K studio backdrop with local onError fallback (no blank flash on theme switch) */}
      <div className="lp-poster-parallax absolute inset-0 -z-30 overflow-hidden pointer-events-none select-none">
        {['dark', 'light'].map((mode) => {
          const entry = HERO_BACKDROPS[mode]
          const useLocal = fallbackModes[mode] || !entry.cloudinary
          const modeSrcSet = useLocal ? null : buildCloudinarySrcSet(entry.cloudinary)
          const modeSrc = useLocal
            ? entry.jpg
            : entry.cloudinary.replace('/upload/', '/upload/f_auto,q_auto:best,w_1920/')
          const active = (isLight ? 'light' : 'dark') === mode

          return (
            <img
              key={mode}
              src={modeSrc}
              srcSet={modeSrcSet || undefined}
              sizes={modeSrcSet ? '100vw' : undefined}
              alt=""
              aria-hidden="true"
              width={useLocal ? 3840 : undefined}
              height={useLocal ? 2160 : undefined}
              decoding={active ? 'sync' : 'async'}
              fetchPriority={active ? 'high' : 'low'}
              onError={() => {
                if (!useLocal) {
                  setFallbackModes((prev) => (prev[mode] ? prev : { ...prev, [mode]: true }))
                }
              }}
              className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-500 ease-out motion-reduce:transition-none ${
                active ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )
        })}
      </div>

      {/* Directional contrast vignette blending seamlessly into the page canvas below */}
      <div aria-hidden="true" className="lp-poster-scrim absolute inset-0 -z-20 pointer-events-none" />

      {/* Architectural S-arc trajectory — safe-framed with meet so all 4 nodes stay visible across tablet & desktop */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid meet"
        className="lp-poster-blueprint pointer-events-none absolute inset-x-3 sm:inset-x-5 lg:inset-0 inset-y-0 w-[calc(100%-1.5rem)] sm:w-[calc(100%-2.5rem)] lg:w-full h-full z-[5] hidden sm:block"
        aria-label="Application pipeline trajectory"
      >
        <defs>
          <linearGradient id={`lp-hero-arc-grad-${theme}`} x1="8%" y1="70%" x2="94%" y2="20%">
            <stop offset="0%" stopColor={toneColors.base} />
            <stop offset="38%" stopColor={toneColors.cyan} />
            <stop offset="76%" stopColor={toneColors.brand} />
            <stop offset="100%" stopColor={toneColors.green} />
          </linearGradient>
          <mask id={`lp-hero-arc-mask-${theme}`}>
            <path
              ref={progressMaskRef}
              className="lp-hero-arc-mask-path"
              d={ARC_PATH}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="18"
              strokeLinecap="round"
              pathLength="1000"
              strokeDasharray="1000"
              strokeDashoffset="1000"
            />
          </mask>
        </defs>

        {/* Muted baseline curve spanning all 4 stages */}
        <path
          ref={baseArcRef}
          d={ARC_PATH}
          fill="none"
          stroke={baseStrokeColor}
          strokeWidth="1.25"
          strokeDasharray="6 8"
          strokeLinecap="round"
        />

        {/* Soft luminous under-glow strictly along the reached portion of the trajectory */}
        <path
          d={ARC_PATH}
          fill="none"
          stroke={`url(#lp-hero-arc-grad-${theme})`}
          strokeWidth="7"
          strokeLinecap="round"
          strokeOpacity={isLight ? '0.18' : '0.24'}
          mask={`url(#lp-hero-arc-mask-${theme})`}
        />

        {/* Crisp illuminated gradient dashed curve advancing with the active headline */}
        <path
          d={ARC_PATH}
          fill="none"
          stroke={`url(#lp-hero-arc-grad-${theme})`}
          strokeWidth="2.4"
          strokeDasharray="6 8"
          strokeLinecap="round"
          strokeOpacity="0.96"
          mask={`url(#lp-hero-arc-mask-${theme})`}
        />

        {MILESTONES.map((node, idx) => {
          const color = toneColors[node.tone]
          const isHovered = hoveredNode === node.id
          const isSyncedActive = activePipelineIdx === idx
          const isActive = isHovered || (hoveredNode === null && isSyncedActive)
          const isReached = idx <= activePipelineIdx
          const showDetail = isHovered || (hoveredNode === null && isSyncedActive)

          return (
            <g
              key={node.id}
              onMouseEnter={() => setHoveredNode(node.id)}
              onMouseLeave={() => setHoveredNode(null)}
              onFocus={() => setHoveredNode(node.id)}
              onBlur={() => setHoveredNode(null)}
              tabIndex={0}
              role="img"
              aria-label={`${node.num} ${node.label}: ${node.detail}`}
              className="lp-hero-node pointer-events-auto cursor-default outline-none"
            >
              <circle cx={node.x} cy={node.y} r="30" fill="transparent" />

              {/* Soft ambient halo (always mounted so transitions glide cleanly) */}
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? '22' : '11'}
                fill={color}
                fillOpacity={isActive ? (isLight ? '0.17' : '0.22') : '0'}
                className="lp-hero-node-halo"
              />

              {/* Subtle pulsing ring strictly on the active milestone */}
              <circle
                cx={node.x}
                cy={node.y}
                r="12"
                fill="none"
                stroke={color}
                strokeWidth="1.5"
                className={`lp-hero-node-pulse ${isActive ? 'lp-hero-node-pulse--active' : ''}`}
              />

              {/* Knockout halo so dashed curve clears each node cleanly */}
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? '13.5' : '10.5'}
                fill={nodeCutout}
                fillOpacity="0.92"
                className="lp-hero-node-knockout"
              />
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? '12.5' : isReached ? '9.5' : '8.5'}
                fill="none"
                stroke={color}
                strokeOpacity={isActive ? '1' : isReached ? '0.72' : '0.32'}
                strokeWidth={isActive ? '2.2' : isReached ? '1.5' : '1.15'}
                className="lp-hero-node-ring"
              />
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? '5.6' : isReached ? '4.2' : '3.2'}
                fill={color}
                fillOpacity={isActive ? '1' : isReached ? '0.92' : '0.46'}
                className="lp-hero-node-core"
              />

              <text
                x={node.x}
                y={node.y + 42}
                textAnchor="middle"
                fill={color}
                fillOpacity={isActive ? '1' : isReached ? '0.84' : '0.42'}
                fontFamily="Evolexa Mono, ui-monospace, monospace"
                fontSize="14"
                fontWeight={isActive ? '700' : '600'}
                letterSpacing="1.4"
                className="lp-hero-node-label"
              >
                {node.num} {node.label}
              </text>

              {/* Architectural active underline indicator */}
              <line
                x1={node.x - 28}
                y1={node.y + 50}
                x2={node.x + 28}
                y2={node.y + 50}
                stroke={color}
                strokeWidth="2"
                strokeLinecap="round"
                className="lp-hero-node-underline"
                style={{
                  opacity: isActive ? 0.88 : 0,
                  transform: isActive ? 'scaleX(1)' : 'scaleX(0.25)',
                }}
              />

              {/* Smoothly revealed stage caption for active or hovered node */}
              <g
                className="lp-hero-node-detail"
                style={{
                  opacity: showDetail ? 0.96 : 0,
                  transform: showDetail ? 'translateY(0px)' : 'translateY(7px)',
                  pointerEvents: 'none',
                }}
              >
                <text
                  x={node.detailX}
                  y={node.detailY - 4}
                  textAnchor={node.detailAnchor}
                  fill={isLight ? '#17191E' : '#F5F5F5'}
                  stroke={nodeCutout}
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  fontFamily="Evolexa Andika, sans-serif"
                  fontSize="15"
                >
                  {node.detailLines.map((line, i) => (
                    <tspan key={line} x={node.detailX} dy={i === 0 ? 0 : 20}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            </g>
          )
        })}

        {/* Luminous traveling bead gliding along the exact trajectory curve */}
        <g ref={beadGroupRef} transform="translate(130, 578)" style={{ pointerEvents: 'none' }}>
          <circle
            r="14"
            fill={activeBeadColor}
            fillOpacity={isLight ? '0.20' : '0.28'}
            className="lp-hero-bead-dot"
          />
          <circle r="4.8" fill={activeBeadColor} className="lp-hero-bead-dot" />
          <circle r="2.1" fill={isLight ? '#FFFFFF' : '#FFFFFF'} fillOpacity="0.92" />
        </g>
      </svg>

      {/* Top Anchor — Unified Editorial Lockup on mobile (< sm), spacious corner-anchored poster on sm+/desktop */}
      <div className="lp-poster-top relative z-10 max-w-[1440px] w-full mx-auto px-6 sm:px-10 lg:px-14 pt-28 pb-10 sm:pb-0 sm:pt-32 lg:pt-32 pointer-events-none">
        <p className="font-mono text-sm sm:text-base font-semibold uppercase tracking-[0.2em] sm:tracking-[0.22em] text-[var(--lp-brand)] mb-4 sm:mb-5">
          Career Operating Environment
        </p>
        <h1 className="lp-poster-title text-[var(--lp-ink)] uppercase">
          <span className="sr-only">
            Every role. In motion. Every move. On record. Every call. Prepared. Every offer. Earned.
          </span>
          <span aria-hidden="true">
            {renderTypedChars(displayTitlePrefix, 't-prefix', false)}
            {renderTypedChars(displayTitleSuffix, `t-${phraseIndex}`, isExiting)}
          </span>
        </h1>
        <div className="block sm:hidden mt-2.5">
          <span
            aria-hidden="true"
            className={`lp-poster-title-accent-wrap block ${isExiting ? 'lp-poster-title-accent-wrap--exiting' : ''}`}
          >
            <span className="lp-poster-title-accent-fill">
              {renderTypedChars(displayAccent, `am-${phraseIndex}`, false)}
            </span>
          </span>
        </div>
      </div>

      {/* Bottom Anchor — Spacious Primary CTA Left, Monumental Italic Accent Right */}
      <div className="lp-poster-bottom relative z-10 max-w-[1440px] w-full mx-auto px-6 sm:px-10 lg:px-14 pb-10 sm:pb-11 flex flex-col gap-8 sm:gap-9 pointer-events-none">
        <div className="flex flex-col-reverse lg:flex-row lg:items-end justify-between gap-7 sm:gap-9 lg:gap-12">
          <div className="flex flex-wrap items-center gap-6 sm:gap-8 pointer-events-auto">
            <SpecularButton
              as={Link}
              to="/signup"
              size="lg"
              radius={18}
              tint={isLight ? '#7D5900' : '#FDE047'}
              tintOpacity={isLight ? 0.18 : 0.2}
              blur={16}
              textColor={isLight ? '#3B2900' : '#FEF9C3'}
              lineColor={isLight ? '#946B00' : '#FDE047'}
              baseColor={isLight ? '#7D5900' : '#9A7E18'}
              intensity={isLight ? 1.2 : 1.3}
              idleIntensity={0.85}
              shineSize={20}
              shineFade={46}
              thickness={1.65}
              glow={2.1}
              autoAnimate
              speed={0.42}
              followMouse
              proximity={250}
              style={{
                boxShadow: isLight
                  ? '0 0 24px -6px rgba(148, 107, 0, 0.28), 0 10px 24px -12px rgba(23, 25, 30, 0.18)'
                  : '0 0 30px -6px rgba(253, 224, 71, 0.34), 0 12px 28px -14px rgba(0, 0, 0, 0.65)',
              }}
              className="min-w-[192px] sm:min-w-[228px] font-display font-semibold tracking-tight"
            >
              Start free
            </SpecularButton>
            <Link
              to="/docs"
              className="lp-nav-link font-display text-base font-semibold"
            >
              Read docs
            </Link>
          </div>

          <div className="hidden sm:block lg:text-right pb-2 lg:pb-3">
            <span
              aria-hidden="true"
              className={`lp-poster-title-accent-wrap inline-block text-left ${isExiting ? 'lp-poster-title-accent-wrap--exiting' : ''}`}
            >
              <span className="lp-poster-title-accent-fill">
                {renderTypedChars(displayAccent, `ad-${phraseIndex}`, false)}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 min-h-[28px] font-mono text-[13px] sm:text-sm uppercase tracking-[0.14em] text-[var(--lp-ink-muted)] pointer-events-auto">
          <span className="hidden sm:inline">Hover nodes to inspect stages</span>
          <a href="#workspace" className="sm:ml-auto hover:text-[var(--lp-brand)] transition-colors shrink-0">
            Scroll to inspect
          </a>
        </div>
      </div>
    </section>
  )
}
