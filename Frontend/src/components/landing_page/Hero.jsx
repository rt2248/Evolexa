import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const ARC_PATH =
  'M120 622 C310 562, 420 472, 590 486 C755 500, 865 362, 1080 330 C1190 314, 1255 245, 1345 190'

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

const MILESTONES = [
  {
    id: 'saved',
    x: 120,
    y: 622,
    num: '01',
    label: 'SAVED',
    detail: 'Captured with role fit & notes',
    detailLines: ['Captured with', 'role fit & notes'],
    detailX: 86,
    detailY: 556,
    detailAnchor: 'start',
    tone: 'base',
  },
  {
    id: 'applied',
    x: 590,
    y: 486,
    num: '02',
    label: 'APPLIED',
    detail: 'Resume version & date logged',
    detailLines: ['Resume version & date logged'],
    detailX: 590,
    detailY: 454,
    detailAnchor: 'middle',
    tone: 'cyan',
  },
  {
    id: 'interview',
    x: 1080,
    y: 330,
    num: '03',
    label: 'INTERVIEW',
    detail: 'Prep brief & timeline logged',
    detailLines: ['Prep brief & timeline logged'],
    detailX: 1080,
    detailY: 288,
    detailAnchor: 'middle',
    tone: 'brand',
  },
  {
    id: 'offer',
    x: 1345,
    y: 190,
    num: '04',
    label: 'OFFER',
    detail: 'Decision timeline in focus',
    detailLines: ['Decision timeline in focus'],
    detailX: 1377,
    detailY: 158,
    detailAnchor: 'end',
    tone: 'green',
  },
]

export default function Hero({ theme = 'dark' }) {
  const isLight = theme === 'light'
  const heroRef = useRef(null)
  const [hoveredNode, setHoveredNode] = useState(null)
  const [fallbackModes, setFallbackModes] = useState({ dark: false, light: false })

  const baseStrokeColor = isLight ? 'rgba(23, 25, 30, 0.24)' : 'rgba(255, 255, 255, 0.22)'
  const nodeCutout = isLight ? '#F2F0EC' : '#0E1013'
  const toneColors = {
    base: isLight ? '#3B424D' : '#D4D9E0',
    cyan: isLight ? '#066C92' : '#76D9F5',
    brand: isLight ? '#7D5900' : '#FDE047',
    green: isLight ? '#0E6D4C' : '#22C55E',
  }

  // Serene mount entrance + scroll-linked parallax + scroll-scrubbed trajectory highlight
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const ctx = gsap.context(() => {
      const arcMask = heroRef.current?.querySelector('.lp-hero-arc-mask-path')

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.fromTo('.lp-poster-parallax', { opacity: 0.72 }, { opacity: 1, duration: 0.85 })
        .fromTo('.lp-poster-top', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.75 }, '-=0.62')
        .fromTo('.lp-poster-bottom', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.72 }, '-=0.58')

      if (arcMask) {
        gsap.fromTo(
          arcMask,
          { strokeDashoffset: 1000 },
          { strokeDashoffset: 0, duration: 1.6, ease: 'power2.out', delay: 0.16 }
        )
      }

      gsap.fromTo(
        '.lp-hero-node',
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.48, stagger: 0.11, ease: 'power2.out', delay: 0.28 }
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
      className="relative isolate min-h-[88svh] sm:min-h-[100svh] w-full flex flex-col justify-end sm:justify-between overflow-hidden"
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
              className="lp-hero-arc-mask-path"
              d={ARC_PATH}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="10"
              strokeLinecap="round"
              pathLength="1000"
              strokeDasharray="1000"
              strokeDashoffset="0"
            />
          </mask>
        </defs>

        {/* Muted baseline curve */}
        <path
          d={ARC_PATH}
          fill="none"
          stroke={baseStrokeColor}
          strokeWidth="1.25"
          strokeDasharray="6 8"
          strokeLinecap="round"
        />

        {/* Luminous gradient curve */}
        <path
          d={ARC_PATH}
          fill="none"
          stroke={`url(#lp-hero-arc-grad-${theme})`}
          strokeWidth="1.6"
          strokeDasharray="6 8"
          strokeLinecap="round"
          strokeOpacity="0.88"
          mask={`url(#lp-hero-arc-mask-${theme})`}
        />

        {MILESTONES.map((node) => {
          const color = toneColors[node.tone]
          const isHovered = hoveredNode === node.id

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
              <circle cx={node.x} cy={node.y} r="28" fill="transparent" />

              {isHovered && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r="15"
                  fill={color}
                  fillOpacity="0.14"
                />
              )}

              {/* Knockout halo so dashed curve ends cleanly around each node */}
              <circle cx={node.x} cy={node.y} r="10.5" fill={nodeCutout} fillOpacity="0.9" />
              <circle
                cx={node.x}
                cy={node.y}
                r={isHovered ? '11' : '9.5'}
                fill="none"
                stroke={color}
                strokeOpacity={isHovered ? '0.9' : '0.48'}
                strokeWidth={isHovered ? '1.6' : '1.25'}
                className="lp-hero-node-ring"
              />
              <circle cx={node.x} cy={node.y} r={isHovered ? '5' : '4.2'} fill={color} />

              <text
                x={node.x}
                y={node.y + 36}
                textAnchor="middle"
                fill={color}
                fillOpacity={isHovered ? '1' : '0.92'}
                fontFamily="Evolexa Mono, ui-monospace, monospace"
                fontSize="14"
                fontWeight={isHovered ? '700' : '600'}
                letterSpacing="1.4"
              >
                {node.num} {node.label}
              </text>

              {/* Properly aligned hover caption anchored clear of the dashed arc */}
              <text
                x={node.detailX}
                y={node.detailY - 4}
                textAnchor={node.detailAnchor}
                fill={isLight ? '#17191E' : '#F5F5F5'}
                fillOpacity={isHovered ? '0.96' : '0'}
                fontFamily="Evolexa Andika, sans-serif"
                fontSize="15"
                style={{ transition: 'fill-opacity 240ms ease', pointerEvents: 'none' }}
              >
                {node.detailLines.map((line, i) => (
                  <tspan key={line} x={node.detailX} dy={i === 0 ? 0 : 20}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          )
        })}
      </svg>

      {/* Top Anchor — Unified Editorial Lockup on mobile (< sm), original corner-anchored poster on sm+/desktop */}
      <div className="lp-poster-top relative z-10 max-w-[1440px] w-full mx-auto px-5 sm:px-8 lg:px-12 pt-24 pb-7 sm:pb-0 sm:pt-32 lg:pt-36 pointer-events-none">
        <p className="font-mono text-sm sm:text-base font-semibold uppercase tracking-[0.2em] sm:tracking-[0.22em] text-[var(--lp-brand)] mb-3 sm:mb-4">
          Career Operating Environment
        </p>
        <h1 className="lp-poster-title text-[var(--lp-ink)] uppercase">
          Every role.
        </h1>
        <span className="lp-poster-title-accent block sm:hidden -mt-0.5">
          In motion.
        </span>
        <p className="mt-4 sm:mt-5 max-w-md text-base sm:text-[17px] leading-[1.65] text-[var(--lp-ink-secondary)]">
          Fit scoring, tracking, and opt-in strategy.
        </p>
      </div>

      {/* Bottom Anchor — Static Primary CTA Left, Monumental Italic Accent Right (sm+/desktop untouched) */}
      <div className="lp-poster-bottom relative z-10 max-w-[1440px] w-full mx-auto px-5 sm:px-8 lg:px-12 pb-8 sm:pb-10 flex flex-col gap-5 sm:gap-6 pointer-events-none">
        <div className="flex flex-col-reverse lg:flex-row lg:items-end justify-between gap-6 sm:gap-8 lg:gap-10">
          <div className="flex flex-wrap items-center gap-5 sm:gap-6 pointer-events-auto">
            <Link
              to="/signup"
              className="lp-btn-primary inline-flex items-center justify-center h-12 px-12 sm:px-16 rounded-xl text-lg sm:text-[19px] font-semibold tracking-tight"
            >
              Start free
            </Link>
            <Link
              to="/docs"
              className="lp-nav-link font-display text-base font-semibold"
            >
              Read docs
            </Link>
          </div>

          <div className="hidden sm:block lg:text-right pb-2">
            <span className="lp-poster-title-accent block">
              In motion.
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 min-h-[28px] font-mono text-[13px] sm:text-sm uppercase tracking-[0.14em] text-[var(--lp-ink-muted)] pointer-events-auto">
          <span className="hidden sm:inline">Hover nodes to inspect stages</span>
          <a href="#workspace" className="sm:ml-auto hover:text-[var(--lp-brand)] transition-colors shrink-0">
            Scroll to inspect
          </a>
        </div>
      </div>
    </section>
  )
}
