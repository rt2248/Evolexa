import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import useAppTheme from '../../hooks/useAppTheme'
import { renderFooterPreview } from './FooterPreviewCards'

const MAX_SPARKLES = 24
const SPARKLE_STEP_PX = 18
const SPARKLE_COOLDOWN_MS = 28
const MAX_STACK_LAYERS = 4
const CROSSFADE_MS = 380
const HIDE_CLEAR_MS = 300
const SVG_NS = 'http://www.w3.org/2000/svg'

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
  const sparklesLayerRef = useRef(null)
  const sparkleTimersRef = useRef(new Set())
  const pruneTimerRef = useRef(0)
  const clearTimerRef = useRef(0)
  const layerSeqRef = useRef(0)
  const layersRef = useRef([])
  const activeIdRef = useRef(null)
  const themeRef = useRef(theme)
  const loadedSrcsRef = useRef(new Set())
  const failedSrcsRef = useRef(new Set())
  const inflightSrcsRef = useRef(new Map())
  const rafRef = useRef(0)

  const [activeId, setActiveId] = useState(null)
  const [layers, setLayers] = useState([])
  const [preloadEnabled, setPreloadEnabled] = useState(false)

  const flatItems = groups.flatMap((g) => g.items)
  const flatItemsRef = useRef(flatItems)

  useEffect(() => {
    themeRef.current = theme
    flatItemsRef.current = flatItems
  })

  const getItemSrc = (item, targetTheme) => item?.images?.[targetTheme] || item?.image || null

  const schedulePrune = (keepSeq) => {
    if (pruneTimerRef.current) window.clearTimeout(pruneTimerRef.current)
    pruneTimerRef.current = window.setTimeout(() => {
      pruneTimerRef.current = 0
      setLayers((prev) => {
        const idx = prev.findIndex((entry) => entry.seq === keepSeq)
        const next = idx >= 0 ? [prev[idx]] : prev.slice(-1)
        layersRef.current = next
        return next
      })
    }, CROSSFADE_MS + 60)
  }

  const commitLayer = (item, targetTheme) => {
    if (!item) return
    const src = getItemSrc(item, targetTheme)
    const useFallback = !src || failedSrcsRef.current.has(src)
    const effectiveSrc = useFallback ? null : src

    const existing = layersRef.current
    const top = existing[existing.length - 1]
    if (top && top.id === item.id && top.theme === targetTheme && top.src === effectiveSrc) {
      return
    }

    const animate = existing.length > 0
    const seq = (layerSeqRef.current += 1)
    const entry = {
      id: item.id,
      theme: targetTheme,
      src: effectiveSrc,
      seq,
      animate,
    }

    setLayers((prev) => {
      const next = [...prev, entry].slice(-MAX_STACK_LAYERS)
      layersRef.current = next
      return next
    })

    if (animate) {
      schedulePrune(seq)
    } else if (pruneTimerRef.current) {
      window.clearTimeout(pruneTimerRef.current)
      pruneTimerRef.current = 0
    }
  }

  const ensureImageLoaded = (src) => {
    if (!src) return Promise.resolve('missing')
    if (loadedSrcsRef.current.has(src)) return Promise.resolve('loaded')
    if (failedSrcsRef.current.has(src)) return Promise.resolve('failed')
    if (inflightSrcsRef.current.has(src)) return inflightSrcsRef.current.get(src)

    const promise = new Promise((resolve) => {
      const img = new Image()
      img.decoding = 'async'
      const finish = (status) => {
        inflightSrcsRef.current.delete(src)
        if (status === 'loaded') {
          loadedSrcsRef.current.add(src)
        } else {
          failedSrcsRef.current.add(src)
        }
        resolve(status)
      }
      img.onload = () => finish('loaded')
      img.onerror = () => finish('failed')
      img.src = src
      if (img.complete && img.naturalWidth > 0) {
        finish('loaded')
      }
    })

    inflightSrcsRef.current.set(src, promise)
    return promise
  }

  const activatePreview = (item) => {
    if (!item) return
    const currentTheme = themeRef.current
    const src = getItemSrc(item, currentTheme)

    if (!src || loadedSrcsRef.current.has(src) || failedSrcsRef.current.has(src)) {
      commitLayer(item, currentTheme)
      return
    }

    // Keep the previous screenshot visible while the incoming one loads so there's never a dark flash
    ensureImageLoaded(src).then(() => {
      if (activeIdRef.current === item.id && themeRef.current === currentTheme) {
        commitLayer(item, currentTheme)
      }
    })
  }

  // Begin quiet preloading shortly before the footer scrolls into view
  useEffect(() => {
    const node = containerRef.current
    if (!node || preloadEnabled) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      const id = window.setTimeout(() => setPreloadEnabled(true), 0)
      return () => window.clearTimeout(id)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPreloadEnabled(true)
          observer.disconnect()
        }
      },
      { rootMargin: '400px 0px' }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [preloadEnabled])

  // Preload all previews for the active theme once near viewport (or interacted with)
  useEffect(() => {
    if (!preloadEnabled) return
    const currentTheme = theme
    flatItemsRef.current.forEach((item) => {
      const src = getItemSrc(item, currentTheme)
      if (!src) return
      ensureImageLoaded(src).then(() => {
        if (activeIdRef.current === item.id && themeRef.current === currentTheme) {
          commitLayer(item, currentTheme)
        }
      })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preloadEnabled, theme])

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
    lastSparkleX: 0,
    lastSparkleY: 0,
    lastSparkleTime: 0,
    hasSparkleAnchor: false,
  })

  const spawnSparkle = (cardX, cardY, vx, vy) => {
    const layer = sparklesLayerRef.current
    if (!layer || layer.childElementCount >= MAX_SPARKLES) return

    const speed = Math.hypot(vx, vy)
    const nx = speed > 1 ? vx / speed : 1
    const ny = speed > 1 ? vy / speed : 0

    // Bias spawn along the trailing edge with occasional side-corner glints so the trail frames the card
    let cx
    let cy
    const useSidePerimeter = Math.random() < 0.35
    if (Math.abs(vx) >= Math.abs(vy)) {
      if (useSidePerimeter) {
        cx = cardX + Math.random() * width
        cy = Math.random() < 0.5 ? cardY - 6 + Math.random() * 18 : cardY + height - 12 + Math.random() * 18
      } else {
        cx = vx >= 0 ? cardX - 8 + Math.random() * 32 : cardX + width - 24 + Math.random() * 32
        cy = cardY + 6 + Math.random() * Math.max(8, height - 12)
      }
    } else if (useSidePerimeter) {
      cx = Math.random() < 0.5 ? cardX - 6 + Math.random() * 18 : cardX + width - 12 + Math.random() * 18
      cy = cardY + Math.random() * height
    } else {
      cx = cardX + 6 + Math.random() * Math.max(8, width - 12)
      cy = vy >= 0 ? cardY - 8 + Math.random() * 32 : cardY + height - 24 + Math.random() * 32
    }

    const isStar = Math.random() < 0.72
    const size = isStar ? 6 + Math.random() * 5.5 : 3.5 + Math.random() * 2
    const drift = 12 + Math.random() * 14
    const dx = -nx * drift + (Math.random() - 0.5) * 14
    const dy = -ny * drift + (Math.random() - 0.5) * 14 - 5
    const rot = (Math.random() > 0.5 ? 1 : -1) * (24 + Math.random() * 36)
    const duration = 520 + Math.round(Math.random() * 260)

    const node = document.createElement('span')
    node.className = 'lp-preview-sparkle'
    node.dataset.tone = Math.random() < 0.72 ? 'primary' : 'alt'
    node.style.width = `${size.toFixed(1)}px`
    node.style.height = `${size.toFixed(1)}px`
    node.style.setProperty('--sx', `${(cx - size * 0.5).toFixed(1)}px`)
    node.style.setProperty('--sy', `${(cy - size * 0.5).toFixed(1)}px`)
    node.style.setProperty('--dx', `${dx.toFixed(1)}px`)
    node.style.setProperty('--dy', `${dy.toFixed(1)}px`)
    node.style.setProperty('--sr', `${rot.toFixed(1)}deg`)
    node.style.setProperty('--sd', `${duration}ms`)

    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', '100%')
    svg.setAttribute('height', '100%')
    svg.setAttribute('aria-hidden', 'true')
    svg.style.display = 'block'

    if (isStar) {
      const path = document.createElementNS(SVG_NS, 'path')
      path.setAttribute('d', 'M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5Z')
      path.setAttribute('fill', 'currentColor')
      svg.appendChild(path)
    } else {
      const circle = document.createElementNS(SVG_NS, 'circle')
      circle.setAttribute('cx', '12')
      circle.setAttribute('cy', '12')
      circle.setAttribute('r', '9')
      circle.setAttribute('fill', 'currentColor')
      svg.appendChild(circle)
    }

    node.appendChild(svg)
    layer.appendChild(node)

    let timeoutId = 0
    const cleanup = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId)
        sparkleTimersRef.current.delete(timeoutId)
        timeoutId = 0
      }
      node.remove()
    }

    node.addEventListener('animationend', cleanup, { once: true })
    timeoutId = window.setTimeout(cleanup, duration + 100)
    sparkleTimersRef.current.add(timeoutId)
  }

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

      if (
        p.active &&
        !(
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        )
      ) {
        if (!p.hasSparkleAnchor) {
          p.lastSparkleX = p.x
          p.lastSparkleY = p.y
          p.hasSparkleAnchor = true
        } else {
          const moved = Math.hypot(p.x - p.lastSparkleX, p.y - p.lastSparkleY)
          if (moved >= SPARKLE_STEP_PX && now - p.lastSparkleTime >= SPARKLE_COOLDOWN_MS) {
            const speed = Math.hypot(p.vx, p.vy)
            const burst = speed > 220 ? 2 : 1
            for (let i = 0; i < burst; i += 1) {
              spawnSparkle(p.x, p.y, p.vx, p.vy)
            }
            p.lastSparkleX = p.x
            p.lastSparkleY = p.y
            p.lastSparkleTime = now
          }
        }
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
    const timers = sparkleTimersRef.current
    const layer = sparklesLayerRef.current
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (pruneTimerRef.current) window.clearTimeout(pruneTimerRef.current)
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current)
      timers.forEach((id) => window.clearTimeout(id))
      timers.clear()
      layer?.replaceChildren()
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
      p.lastSparkleX = clampedX
      p.lastSparkleY = clampedY
      p.hasSparkleAnchor = true
      if (cardRef.current) {
        cardRef.current.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) rotate(0deg)`
      }
    }

    if (!prefersReduced) {
      startLoop()
    }
  }

  const handleRowEnter = (item, e) => {
    if (clearTimerRef.current) {
      window.clearTimeout(clearTimerRef.current)
      clearTimerRef.current = 0
    }
    if (!preloadEnabled) setPreloadEnabled(true)
    const wasInactive = !physicsRef.current.active
    physicsRef.current.active = true
    activeIdRef.current = item.id
    setActiveId(item.id)
    activatePreview(item)
    if (e && typeof e.clientX === 'number') {
      updateTarget(e.clientX, e.clientY, wasInactive)
    }
  }

  const handleRowFocus = (item, e) => {
    if (clearTimerRef.current) {
      window.clearTimeout(clearTimerRef.current)
      clearTimerRef.current = 0
    }
    if (!preloadEnabled) setPreloadEnabled(true)
    const rowRect = e.currentTarget.getBoundingClientRect()
    const wasInactive = !physicsRef.current.active
    physicsRef.current.active = true
    activeIdRef.current = item.id
    setActiveId(item.id)
    activatePreview(item)
    updateTarget(rowRect.left + rowRect.width * 0.5, rowRect.top, wasInactive)
  }

  const handleContainerMove = (e) => {
    if (!physicsRef.current.active) return
    updateTarget(e.clientX, e.clientY, false)
  }

  const handleLeave = () => {
    physicsRef.current.active = false
    physicsRef.current.hasSparkleAnchor = false
    activeIdRef.current = null
    setActiveId(null)

    if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current)
    clearTimerRef.current = window.setTimeout(() => {
      clearTimerRef.current = 0
      if (!activeIdRef.current) {
        layersRef.current = []
        setLayers([])
      }
    }, HIDE_CLEAR_MS)
  }

  const handleBlur = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      handleLeave()
    }
  }

  const handleLayerError = (layer) => {
    if (!layer.src) return
    failedSrcsRef.current.add(layer.src)
    setLayers((prev) => {
      const next = prev.map((entry) =>
        entry.seq === layer.seq ? { ...entry, src: null } : entry
      )
      layersRef.current = next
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
          activeId && layers.length > 0 ? 'is-visible' : ''
        }`}
        style={{
          width: `${width}px`,
          height: `${height}px`,
        }}
      >
        <div className="lp-hover-preview-inner w-full h-full rounded-2xl overflow-hidden border border-[var(--lp-line-strong)] bg-[var(--lp-bg)]">
          {layers.map((layer) => (
            <div
              key={layer.seq}
              className={`lp-preview-layer${layer.animate ? ' is-entering' : ''}`}
            >
              {layer.src ? (
                <img
                  src={layer.src}
                  alt=""
                  onError={() => handleLayerError(layer)}
                  className="w-full h-full object-contain"
                />
              ) : (
                renderFooterPreview(layer.id, layer.theme)
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Subtle White Sparkle Trail Layer */}
      <div
        ref={sparklesLayerRef}
        aria-hidden="true"
        className="lp-preview-sparkles hidden md:block pointer-events-none absolute inset-0 z-40 overflow-visible"
      />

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
                      className={`group flex items-center gap-3 py-3.5 transition-opacity duration-200 ${
                        isDimmed ? 'opacity-70' : 'opacity-100'
                      }`}
                    >
                      <span
                        className={`font-display text-[17px] sm:text-[18px] font-semibold tracking-[-0.015em] transition-all duration-200 truncate ${
                          isActive
                            ? 'text-[var(--lp-hover-link)] translate-x-1'
                            : 'text-[var(--lp-ink)]'
                        }`}
                      >
                        {item.label}
                      </span>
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
