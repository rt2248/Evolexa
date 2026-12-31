import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

const ReticleContext = createContext(null)

/**
 * ReticleGroup — Evolexa-themed direction-aware selection reticle.
 * A precision hairline bounding frame with subtle corner anchors and an optional
 * mono readout tag that spawns from the pointer entry direction and smoothly
 * glides/morphs across peer items on hover or keyboard focus.
 */
export function ReticleGroup({
  children,
  className = '',
  padX = 12,
  padY = 10,
  showLabel = true,
  labelPosition = 'bottom',
}) {
  const containerRef = useRef(null)
  const rafRef = useRef(0)
  const visibleRef = useRef(false)
  const [rect, setRect] = useState({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    visible: false,
    instant: false,
    label: '',
    tone: 'var(--lp-brand)',
  })

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const activate = useCallback(
    (el, event, { label = '', tone = 'var(--lp-brand)' } = {}) => {
      const container = containerRef.current
      if (!container || !el) return

      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }

      const cRect = container.getBoundingClientRect()
      const eRect = el.getBoundingClientRect()
      const targetX = eRect.left - cRect.left - padX
      const targetY = eRect.top - cRect.top - padY
      const targetW = eRect.width + padX * 2
      const targetH = eRect.height + padY * 2

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      if (!visibleRef.current && event && typeof event.clientX === 'number' && !prefersReduced) {
        // Compute cursor entry vector so reticle drifts in from the pointer's side
        const cx = eRect.left + eRect.width / 2
        const cy = eRect.top + eRect.height / 2
        const nx = Math.max(-1, Math.min(1, (event.clientX - cx) / Math.max(1, eRect.width / 2)))
        const ny = Math.max(-1, Math.min(1, (event.clientY - cy) / Math.max(1, eRect.height / 2)))
        const spawnX = targetX + nx * 16
        const spawnY = targetY + ny * 10

        setRect({
          x: spawnX,
          y: spawnY,
          w: targetW,
          h: targetH,
          visible: false,
          instant: true,
          label,
          tone,
        })

        visibleRef.current = true
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = requestAnimationFrame(() => {
            setRect({
              x: targetX,
              y: targetY,
              w: targetW,
              h: targetH,
              visible: true,
              instant: false,
              label,
              tone,
            })
          })
        })
        return
      }

      visibleRef.current = true
      setRect({
        x: targetX,
        y: targetY,
        w: targetW,
        h: targetH,
        visible: true,
        instant: prefersReduced,
        label,
        tone,
      })
    },
    [padX, padY]
  )

  const deactivate = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    visibleRef.current = false
    setRect((prev) => ({ ...prev, visible: false, instant: false }))
  }, [])

  const handleBlur = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      deactivate()
    }
  }

  return (
    <ReticleContext.Provider value={{ activate }}>
      <div
        ref={containerRef}
        onMouseLeave={deactivate}
        onBlur={handleBlur}
        className={`relative ${className}`}
      >
        {/* Floating direction-aware selection reticle */}
        <div
          aria-hidden="true"
          className={`lp-reticle-frame pointer-events-none absolute top-0 left-0 z-20 rounded-[6px] ${
            rect.instant ? 'is-instant' : ''
          } ${rect.visible ? 'is-visible' : ''}`}
          style={{
            width: `${rect.w}px`,
            height: `${rect.h}px`,
            transform: `translate3d(${rect.x}px, ${rect.y}px, 0) scale(${
              rect.visible ? 1 : 0.96
            })`,
            '--reticle-tone': rect.tone,
          }}
        >
          {/* Precision corner anchors */}
          <span className="lp-reticle-corner is-tl" />
          <span className="lp-reticle-corner is-tr" />
          <span className="lp-reticle-corner is-bl" />
          <span className="lp-reticle-corner is-br" />

          {/* Optional compact mono context readout */}
          {showLabel && rect.label && (
            <span
              className={`lp-reticle-chip font-mono text-[13px] font-semibold uppercase tracking-[0.12em] whitespace-nowrap ${
                labelPosition === 'top' ? 'is-top' : 'is-bottom'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: rect.tone }}
              />
              <span>{rect.label}</span>
            </span>
          )}
        </div>

        {children}
      </div>
    </ReticleContext.Provider>
  )
}

/**
 * ReticleItem — Peer target tracked by its nearest ReticleGroup.
 */
export function ReticleItem({
  as: Tag = 'div',
  label = '',
  tone = 'var(--lp-brand)',
  className = '',
  onMouseEnter,
  onFocus,
  children,
  ...props
}) {
  const ctx = useContext(ReticleContext)

  return (
    <Tag
      onMouseEnter={(e) => {
        ctx?.activate(e.currentTarget, e, { label, tone })
        onMouseEnter?.(e)
      }}
      onFocus={(e) => {
        ctx?.activate(e.currentTarget, null, { label, tone })
        onFocus?.(e)
      }}
      className={className}
      {...props}
    >
      {children}
    </Tag>
  )
}
