import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const ARC_PATH = 'M120 622 C310 562, 420 472, 590 486 C755 500, 865 362, 1080 330 C1190 314, 1255 245, 1345 190'

/**
 * Builds responsive Cloudinary URLs (f_auto,q_auto:best,w_<width>) automatically
 * once a Cloudinary URL is provided. Returns null for local static assets.
 */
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

const CHAPTERS = [
  {
    id: 'saved',
    x: 120,
    y: 622,
    num: '01',
    label: 'Saved',
    labelUpper: 'SAVED',
    tone: 'base',
    arcOffset: 1000.0,
    title: 'Every role.',
    accent: 'In motion.',
    camera: 'scale(1.04) translate3d(0%, 0%, 0)',
  },
  {
    id: 'applied',
    x: 590,
    y: 486,
    num: '02',
    label: 'Applied',
    labelUpper: 'APPLIED',
    tone: 'cyan',
    arcOffset: 624.6,
    title: 'Every move.',
    accent: 'On record.',
    camera: 'scale(1.075) translate3d(-1.2%, -0.6%, 0)',
  },
  {
    id: 'interview',
    x: 1080,
    y: 330,
    num: '03',
    label: 'Interview',
    labelUpper: 'INTERVIEW',
    tone: 'brand',
    arcOffset: 230.0,
    title: 'Every call.',
    accent: 'Prepared.',
    camera: 'scale(1.09) translate3d(-2.0%, -1.2%, 0)',
  },
  {
    id: 'offer',
    x: 1345,
    y: 190,
    num: '04',
    label: 'Offer',
    labelUpper: 'OFFER',
    tone: 'green',
    arcOffset: 0.0,
    title: 'Every offer.',
    accent: 'Earned.',
    camera: 'scale(1.065) translate3d(-1.0%, -1.6%, 0)',
  },
]

const preloaded = new Set()

export default function Hero({ theme = 'dark' }) {
  const isLight = theme === 'light'
  const heroRef = useRef(null)
  const pointerStartRef = useRef(null)

  const [activeIndex, setActiveIndex] = useState(0)
  const [prevIndex, setPrevIndex] = useState(null)
  const [direction, setDirection] = useState('next')
  const [cycleKey, setCycleKey] = useState(0)
  const [isRailHovered, setIsRailHovered] = useState(false)
  const [inViewport, setInViewport] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)

  const bg = HERO_BACKDROPS[isLight ? 'light' : 'dark']
  const activeChapter = CHAPTERS[activeIndex]
  const baseStrokeColor = isLight ? 'rgba(23, 25, 30, 0.24)' : 'rgba(255, 255, 255, 0.20)'
  const nodeCutout = isLight ? '#F2F0EC' : '#0E1013'
  const toneColors = {
    base: isLight ? '#3B424D' : '#D4D9E0',
    cyan: isLight ? '#087FAD' : '#76D9F5',
    brand: isLight ? '#946B00' : '#FDE047',
    green: isLight ? '#14875F' : '#22C55E',
  }

  const goToChapter = useCallback((nextIndex, forcedDir) => {
    setActiveIndex((prev) => {
      const target = ((nextIndex % CHAPTERS.length) + CHAPTERS.length) % CHAPTERS.length
      if (target === prev) return prev
      setPrevIndex(prev)
      if (forcedDir) {
        setDirection(forcedDir)
      } else {
        setDirection(target > prev || (prev === CHAPTERS.length - 1 && target === 0) ? 'next' : 'prev')
      }
      setCycleKey((k) => k + 1)
      return target
    })
  }, [])

  const handleRestartCurrent = useCallback((idx) => {
    if (idx === activeIndex) {
      setCycleKey((k) => k + 1)
    } else {
      goToChapter(idx)
    }
  }, [activeIndex, goToChapter])

  // Track reduced-motion preference
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  // Pause auto-advance whenever Hero leaves viewport
  useEffect(() => {
    const el = heroRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      ([entry]) => setInViewport(entry.isIntersecting),
      { threshold: 0.2 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Preload alternate theme hero photograph once
  useEffect(() => {
    const other = HERO_BACKDROPS[isLight ? 'dark' : 'light']
    const preloadUrl = other.cloudinary
      ? other.cloudinary.replace('/upload/', '/upload/f_auto,q_auto:best,w_1920/')
      : other.jpg
    if (!preloaded.has(preloadUrl) && typeof Image !== 'undefined') {
      preloaded.add(preloadUrl)
      const img = new Image()
      img.src = preloadUrl
    }
  }, [isLight])

  // Initial mount entrance + scroll-linked parallax on the outer wrapper
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.fromTo('.lp-poster-parallax', { opacity: 0.68 }, { opacity: 1, duration: 0.78 })
        .fromTo('.lp-poster-top', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.72 }, '-=0.58')
        .fromTo('.lp-poster-bottom', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.68 }, '-=0.52')

      gsap.fromTo(
        '.lp-hero-node',
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.45, stagger: 0.11, ease: 'power2.out', delay: 0.22 }
      )

      // Outer parallax wrapper stays separate from inner camera drift transform
      gsap.to('.lp-poster-parallax', {
        y: 68,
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

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      goToChapter(activeIndex + 1, 'next')
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      goToChapter(activeIndex - 1, 'prev')
    }
  }

  const handlePointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    pointerStartRef.current = { x: e.clientX, y: e.clientY }
  }

  const handlePointerUp = (e) => {
    const start = pointerStartRef.current
    pointerStartRef.current = null
    if (!start) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      goToChapter(dx < 0 ? activeIndex + 1 : activeIndex - 1, dx < 0 ? 'next' : 'prev')
    }
  }

  const cloudSrcSet = buildCloudinarySrcSet(bg.cloudinary)
  const cloudFallback = bg.cloudinary
    ? bg.cloudinary.replace('/upload/', '/upload/f_auto,q_auto:best,w_1920/')
    : null
  const textAnimClass = direction === 'prev' ? 'lp-slide-text-prev' : 'lp-slide-text-next'
  const textExitClass = direction === 'prev' ? 'lp-slide-exit-prev' : 'lp-slide-exit-next'
  const prevChapter = prevIndex !== null ? CHAPTERS[prevIndex] : null
  const progressPaused = isRailHovered || !inViewport || reducedMotion
  const activeAccentColor = toneColors[activeChapter.tone]

  return (
    <section
      ref={heroRef}
      id="pipeline"
      tabIndex={-1}
      aria-roledescription="carousel"
      aria-label="Evolexa career pipeline stages"
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className="relative isolate min-h-[100svh] w-full flex flex-col justify-between overflow-hidden outline-none select-none sm:select-auto"
    >
      {/* Full-bleed studio backdrop: outer scroll parallax + inner subtle camera pan */}
      <div className="lp-poster-parallax absolute inset-0 -z-30 overflow-hidden pointer-events-none select-none">
        <img
          src={cloudFallback || bg.jpg}
          srcSet={cloudSrcSet || undefined}
          sizes={cloudSrcSet ? '100vw' : undefined}
          alt=""
          aria-hidden="true"
          width={cloudSrcSet ? undefined : 3840}
          height={cloudSrcSet ? undefined : 2160}
          decoding="async"
          fetchPriority="high"
          className="lp-poster-camera w-full h-full object-cover object-center"
          style={{ transform: reducedMotion ? 'none' : activeChapter.camera }}
        />
      </div>

      {/* Directional vignette for effortless text contrast */}
      <div aria-hidden="true" className="lp-poster-scrim absolute inset-0 -z-20 pointer-events-none" />

      {/* Interactive trajectory arc & clickable milestone nodes */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="lp-poster-blueprint pointer-events-none absolute inset-0 w-full h-full z-[5] hidden sm:block"
        aria-label="Pipeline stage trajectory"
      >
        <defs>
          <linearGradient id={`lp-hero-arc-grad-${theme}`} x1="8%" y1="70%" x2="94%" y2="20%">
            <stop offset="0%" stopColor={toneColors.base} />
            <stop offset="38%" stopColor={toneColors.cyan} />
            <stop offset="76%" stopColor={toneColors.brand} />
            <stop offset="100%" stopColor={toneColors.green} />
          </linearGradient>
          <mask id={`lp-hero-arc-progress-mask-${theme}`}>
            <path
              className="lp-hero-arc-progress"
              d={ARC_PATH}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="10"
              strokeLinecap="round"
              pathLength="1000"
              strokeDasharray="1000"
              strokeDashoffset={activeChapter.arcOffset}
            />
          </mask>
        </defs>

        {/* Full muted blueprint arc */}
        <path
          d={ARC_PATH}
          fill="none"
          stroke={baseStrokeColor}
          strokeWidth="1.25"
          strokeDasharray="6 8"
          strokeLinecap="round"
        />

        {/* Illuminated progress arc ending precisely on the active milestone */}
        <path
          d={ARC_PATH}
          fill="none"
          stroke={`url(#lp-hero-arc-grad-${theme})`}
          strokeWidth="1.85"
          strokeDasharray="6 8"
          strokeLinecap="round"
          mask={`url(#lp-hero-arc-progress-mask-${theme})`}
        />

        {CHAPTERS.map((node, idx) => {
          const color = toneColors[node.tone]
          const isActive = idx === activeIndex
          const isReached = idx <= activeIndex
          return (
            <g
              key={node.id}
              role="button"
              tabIndex={0}
              aria-label={`Show stage ${node.num}: ${node.label}`}
              aria-pressed={isActive}
              onClick={() => handleRestartCurrent(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  handleRestartCurrent(idx)
                }
              }}
              className="lp-hero-node pointer-events-auto"
            >
              {/* Generous invisible hit area for effortless clicking */}
              <circle cx={node.x} cy={node.y} r="28" fill="transparent" />

              {/* Accessible focus ring */}
              <circle
                cx={node.x}
                cy={node.y}
                r="17"
                fill="none"
                stroke={color}
                strokeWidth="1.5"
                opacity="0"
                className="lp-hero-node-focus"
              />

              {/* Subtle pulsing halo on active node */}
              {isActive && !reducedMotion && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r="11"
                  fill="none"
                  stroke={color}
                  strokeWidth="1.4"
                  className="lp-hero-node-pulse"
                />
              )}

              {/* Outer knockout halo so dashed path terminates cleanly around each node */}
              <circle cx={node.x} cy={node.y} r="10.5" fill={nodeCutout} fillOpacity="0.9" />
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? '10.5' : '9.5'}
                fill="none"
                stroke={color}
                strokeOpacity={isActive ? '0.82' : isReached ? '0.50' : '0.36'}
                strokeWidth={isActive ? '1.6' : '1.25'}
                className="lp-hero-node-ring"
              />
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? '5.2' : '4.2'}
                fill={color}
                fillOpacity={isReached ? '1' : '0.72'}
              />
              <text
                x={node.x}
                y={node.y + 33}
                textAnchor="middle"
                fill={color}
                fillOpacity={isActive ? '1' : isReached ? '0.90' : '0.74'}
                fontFamily="Evolexa Mono, ui-monospace, monospace"
                fontSize="11.5"
                fontWeight={isActive ? '700' : '600'}
                letterSpacing="1.6"
                className="lp-hero-node-label"
              >
                {node.num} {node.labelUpper}
              </text>
            </g>
          )
        })}
      </svg>

      {/* Top Diagonal Anchor — Fixed Eyebrow & Cross-Sliding Masked Headline */}
      <div className="lp-poster-top relative z-10 max-w-[1440px] w-full mx-auto px-5 sm:px-8 lg:px-12 pt-28 sm:pt-32 lg:pt-36 pointer-events-none">
        <p className="font-mono text-sm sm:text-base font-semibold uppercase tracking-[0.22em] text-[var(--lp-brand)] mb-4">
          Career Operating Environment
        </p>
        <div className="grid overflow-hidden pt-1 pb-[0.14em] -mt-1 -mb-[0.14em]">
          {prevChapter && !reducedMotion && (
            <span
              key={`title-exit-${prevChapter.id}-${cycleKey}`}
              aria-hidden="true"
              className={`col-start-1 row-start-1 lp-poster-title text-[var(--lp-ink)] uppercase ${textExitClass}`}
            >
              {prevChapter.title}
            </span>
          )}
          <h1
            key={`title-${activeChapter.id}-${cycleKey}`}
            aria-live="polite"
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget && prevIndex !== null) {
                setPrevIndex(null)
              }
            }}
            className={`col-start-1 row-start-1 lp-poster-title text-[var(--lp-ink)] uppercase ${cycleKey > 0 && !reducedMotion ? textAnimClass : ''
              }`}
          >
            {activeChapter.title}
          </h1>
        </div>
      </div>

      {/* Bottom Diagonal Anchor — Static CTA Left, Cross-Sliding Italic Gradient Right, Minimal Chapter Rail */}
      <div className="lp-poster-bottom relative z-10 max-w-[1440px] w-full mx-auto px-5 sm:px-8 lg:px-12 pb-6 sm:pb-8 flex flex-col gap-7 pointer-events-none">
        <div className="flex flex-col-reverse lg:flex-row lg:items-end justify-between gap-8 lg:gap-10">
          {/* Bottom-Left: Anchored Start free CTA (never shifts across slides) */}
          <div className="flex items-center pointer-events-auto">
            <Link
              to="/signup"
              className="lp-btn-primary inline-flex items-center justify-center h-12 px-14 sm:px-16 rounded-xl text-lg sm:text-[19px] font-semibold tracking-tight"
            >
              Start free
            </Link>
          </div>

          {/* Bottom-Right: Cross-Sliding Monumental Gradient Serif with full descender clearance */}
          <div className="grid lg:text-right overflow-hidden pt-3 pb-6 pr-6 -mt-3 -mb-4 -mr-6">
            {prevChapter && !reducedMotion && (
              <span
                key={`accent-exit-${prevChapter.id}-${cycleKey}`}
                aria-hidden="true"
                className={`col-start-1 row-start-1 lp-poster-title-accent block ${textExitClass}`}
              >
                {prevChapter.accent}
              </span>
            )}
            <span
              key={`accent-${activeChapter.id}-${cycleKey}`}
              className={`col-start-1 row-start-1 lp-poster-title-accent block ${cycleKey > 0 && !reducedMotion ? textAnimClass : ''
                }`}
            >
              {activeChapter.accent}
            </span>
          </div>
        </div>

        {/* Hairline interactive chapter rail + right-aligned scroll anchor */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pointer-events-auto">
          <div
            role="tablist"
            aria-label="Pipeline chapters"
            onMouseEnter={() => setIsRailHovered(true)}
            onMouseLeave={() => setIsRailHovered(false)}
            className="grid grid-cols-4 gap-3 sm:gap-6 w-full sm:w-auto sm:min-w-[440px] lg:min-w-[480px]"
          >
            {CHAPTERS.map((chapter, idx) => {
              const isActive = idx === activeIndex
              const isComplete = idx < activeIndex
              return (
                <button
                  key={chapter.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleRestartCurrent(idx)}
                  className="lp-chapter-btn text-left cursor-pointer bg-transparent border-0 px-0 pt-0 pb-1 focus-visible:outline-offset-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-1.5 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.06em] sm:tracking-[0.14em] mb-2">
                    <span
                      style={{ color: isActive ? activeAccentColor : undefined }}
                      className={isActive ? 'font-semibold' : 'opacity-65'}
                    >
                      {chapter.num}
                    </span>
                    <span className="whitespace-nowrap">{chapter.label}</span>
                  </div>
                  <div className="lp-chapter-track">
                    <span
                      key={isActive ? `fill-${chapter.id}-${cycleKey}` : `idle-${chapter.id}`}
                      onAnimationEnd={isActive && !reducedMotion ? () => goToChapter(activeIndex + 1, 'next') : undefined}
                      className={`lp-chapter-fill ${isActive
                        ? `is-active ${progressPaused ? 'is-paused' : ''}`
                        : isComplete
                          ? 'is-complete'
                          : ''
                        }`}
                      style={{
                        background: isActive || isComplete ? toneColors[chapter.tone] : undefined,
                      }}
                    />
                  </div>
                </button>
              )
            })}
          </div>

          <a
            href="#preview"
            className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors hidden sm:inline shrink-0"
          >
            Scroll to inspect
          </a>
        </div>
      </div>
    </section>
  )
}
