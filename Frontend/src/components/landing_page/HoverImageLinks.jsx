import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import useAppTheme from '../../hooks/useAppTheme'
import { renderFooterPreview } from './FooterPreviewCards'

/**
 * HoverImageLinks — Horizontal multi-column editorial link directory where
 * hovering any link reveals a floating preview card trailing on a damped spring
 * and tilting dynamically with horizontal pointer velocity.
 *
 * Loads real screenshots from `item.images[theme]` (or `item.image`), with a
 * clean fallback to theme-aware miniature previews until screenshots exist.
 */
export default function HoverImageLinks({
  groups = [],
  width = 320,
  height = 200,
  stiffness = 160,
  damping = 22,
  tilt = 10,
  onItemClick,
}) {
  const { theme } = useAppTheme()
  const containerRef = useRef(null)
  const cardRef = useRef(null)
  const rafRef = useRef(0)

  const [activeId, setActiveId] = useState(null)
  const [failedSrcs, setFailedSrcs] = useState(() => new Set())

  const physicsRef = useRef({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rot: 0,
    vrot: 0,
    tx: 0,
    ty: 0,
    active: false,
    initialized: false,
    lastTime: 0,
  })

  const flatItems = groups.flatMap((g) => g.items)
  const activeItem = flatItems.find((item) => item.id === activeId) || null
  const activeSrc = activeItem
    ? activeItem.images?.[theme] || activeItem.image || null
    : null
  const showImage = Boolean(activeSrc && !failedSrcs.has(activeSrc))

  const startLoop = () => {
    if (rafRef.current) return
    physicsRef.current.lastTime = performance.now()

    const tick = (now) => {
      const p = physicsRef.current
      const card = cardRef.current
      const dt = Math.min(0.032, Math.max(0.001, (now - p.lastTime) / 1000))
      p.lastTime = now

      const ax = stiffness * (p.tx - p.x) - damping * p.vx
      const ay = stiffness * (p.ty - p.y) - damping * p.vy
      p.vx += ax * dt
      p.vy += ay * dt
      p.x += p.vx * dt
      p.y += p.vy * dt

      const targetRot = Math.max(-tilt, Math.min(tilt, (p.vx / 850) * tilt))
      const arot = stiffness * 0.9 * (targetRot - p.rot) - damping * 1.15 * p.vrot
      p.vrot += arot * dt
      p.rot += p.vrot * dt

      if (card) {
        card.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) rotate(${p.rot.toFixed(2)}deg)`
      }

      const settled =
        Math.abs(p.tx - p.x) < 0.2 &&
        Math.abs(p.ty - p.y) < 0.2 &&
        Math.abs(p.vx) < 0.2 &&
        Math.abs(p.vy) < 0.2 &&
        Math.abs(p.rot) < 0.08 &&
        Math.abs(p.vrot) < 0.08

      if (settled && !p.active) {
        rafRef.current = 0
        return
      }

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
  }

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const updateTarget = (clientX, clientY, snap = false) => {
    const container = containerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()

    // Float cleanly ABOVE the hovered row so links underneath stay readable and never dip off-screen
    const rawX = clientX - rect.left - width * 0.5
    const rawY = clientY - rect.top - height - 24

    // Clamp horizontally within the 3-column directory so right-edge links never clip
    const clampedX = Math.max(0, Math.min(Math.max(0, rect.width - width), rawX))
    const clampedY = rawY

    const p = physicsRef.current
    p.tx = clampedX
    p.ty = clampedY

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (snap || !p.initialized || prefersReduced) {
      p.x = clampedX
      p.y = clampedY
      p.vx = 0
      p.vy = 0
      p.rot = 0
      p.vrot = 0
      p.initialized = true
      if (cardRef.current) {
        cardRef.current.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) rotate(0deg)`
      }
    }

    if (!prefersReduced) {
      startLoop()
    }
  }

  const handleRowEnter = (item, e) => {
    const wasInactive = !physicsRef.current.active
    physicsRef.current.active = true
    setActiveId(item.id)
    if (e && typeof e.clientX === 'number') {
      updateTarget(e.clientX, e.clientY, wasInactive)
    }
  }

  const handleRowFocus = (item, e) => {
    const rowRect = e.currentTarget.getBoundingClientRect()
    const wasInactive = !physicsRef.current.active
    physicsRef.current.active = true
    setActiveId(item.id)
    updateTarget(rowRect.left + rowRect.width * 0.5, rowRect.top, wasInactive)
  }

  const handleContainerMove = (e) => {
    if (!physicsRef.current.active) return
    updateTarget(e.clientX, e.clientY, false)
  }

  const handleLeave = () => {
    physicsRef.current.active = false
    setActiveId(null)
  }

  const handleBlur = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      handleLeave()
    }
  }

  const markSrcFailed = (src) => {
    setFailedSrcs((prev) => {
      if (prev.has(src)) return prev
      const next = new Set(prev)
      next.add(src)
      return next
    })
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={handleContainerMove}
      onMouseLeave={handleLeave}
      onBlur={handleBlur}
      className="relative"
    >
      {/* Floating Spring-Trailing Preview Card */}
      <div
        ref={cardRef}
        aria-hidden="true"
        className={`lp-hover-preview hidden md:block pointer-events-none absolute top-0 left-0 z-30 ${
          activeItem ? 'is-visible' : ''
        }`}
        style={{
          width: `${width}px`,
          height: `${height}px`,
        }}
      >
        <div className="lp-hover-preview-inner w-full h-full rounded-2xl overflow-hidden border border-[var(--lp-line-strong)] bg-[var(--lp-bg)]">
          {activeItem && (
            <div key={`${activeItem.id}-${theme}`} className="lp-preview-swap w-full h-full">
              {showImage ? (
                <img
                  src={activeSrc}
                  alt=""
                  onError={() => markSrcFailed(activeSrc)}
                  className="w-full h-full object-contain"
                />
              ) : (
                renderFooterPreview(activeItem.id, theme)
              )}
            </div>
          )}
        </div>
      </div>

      {/* Horizontal 3-Column Aligned Link Directory */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-10 lg:gap-12 items-start">
        {groups.map((group) => (
          <div key={group.title} className="min-w-0">
            <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.16em] text-[var(--lp-ink-muted)] pb-3 border-b border-[var(--lp-line-strong)]">
              {group.title}
            </p>
            <ul className="divide-y divide-[var(--lp-line)]">
              {group.items.map((item) => {
                const isActive = activeId === item.id
                const isDimmed = activeId !== null && !isActive
                return (
                  <li key={item.id}>
                    <Link
                      to={item.to}
                      onMouseEnter={(e) => handleRowEnter(item, e)}
                      onFocus={(e) => handleRowFocus(item, e)}
                      onClick={(e) => {
                        if (onItemClick?.(item, e)) {
                          e.preventDefault()
                          handleLeave()
                        }
                      }}
                      className={`group flex items-center justify-between gap-3 py-3.5 transition-opacity duration-200 ${
                        isDimmed ? 'opacity-35' : 'opacity-100'
                      }`}
                    >
                      <span
                        className={`font-display text-[17px] sm:text-[18px] font-semibold tracking-[-0.015em] transition-all duration-200 truncate ${
                          isActive
                            ? 'text-[var(--lp-brand)] translate-x-1'
                            : 'text-[var(--lp-ink)]'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full shrink-0 transition-all duration-200 ${
                          isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-50'
                        }`}
                        style={{ background: 'var(--lp-brand)' }}
                      />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}
