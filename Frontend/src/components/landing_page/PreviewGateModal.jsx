import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import useAppTheme from '../../hooks/useAppTheme'
import { renderFooterPreview } from './FooterPreviewCards'

/**
 * PreviewGateModal — High-craft interactive product preview lightbox.
 * When a logged-out visitor clicks any protected workspace link in the Footer,
 * instead of bouncing straight to /login, they inspect the real page preview,
 * step through all 7 workspace surfaces, and convert cleanly to /signup.
 */
export default function PreviewGateModal({ items = [], activeId, onSelect, onClose }) {
  const { theme } = useAppTheme()
  const isLight = theme === 'light'
  const [failedSrcs, setFailedSrcs] = useState(() => new Set())

  const index = items.findIndex((it) => it.id === activeId)
  const item = index >= 0 ? items[index] : null
  const isOpen = Boolean(item)

  useEffect(() => {
    if (!isOpen) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose?.()
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        const next = items[(index + 1) % items.length]
        onSelect?.(next.id)
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        const prev = items[(index - 1 + items.length) % items.length]
        onSelect?.(prev.id)
      }
    }

    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [isOpen, index, items, onClose, onSelect])

  if (!item) return null

  const imgSrc = item.images?.[theme] || item.image || null
  const showImage = Boolean(imgSrc && !failedSrcs.has(imgSrc))

  const goStep = (delta) => {
    const next = items[(index + delta + items.length) % items.length]
    onSelect?.(next.id)
  }

  const markFailed = (src) => {
    setFailedSrcs((prev) => {
      if (prev.has(src)) return prev
      const next = new Set(prev)
      next.add(src)
      return next
    })
  }

  const handleIntentNav = () => {
    try {
      sessionStorage.setItem('post_auth_redirect', item.to)
    } catch {
      // Ignore storage restrictions
    }
    onClose?.()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lp-preview-modal-title"
      className="lp-preview-modal-backdrop fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 lg:p-10"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div className="lp-preview-modal-panel glass-floating relative w-full max-w-5xl rounded-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Top Chrome Bar */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-[var(--lp-line)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: 'var(--lp-brand)' }}
            />
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-ink)] font-semibold truncate">
              {item.label} Preview
            </span>
            <span className="hidden sm:inline font-mono text-xs text-[var(--lp-ink-muted)] truncate">
              evolexa.app{item.to}
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {/* Compact tour stepper */}
            <div className="hidden sm:flex items-center gap-2 font-mono text-xs text-[var(--lp-ink-muted)]">
              <button
                type="button"
                onClick={() => goStep(-1)}
                aria-label="Previous workspace preview"
                className="p-1 bg-transparent text-[var(--lp-ink-secondary)] hover:text-[var(--lp-ink)] transition-transform duration-150 hover:scale-125 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <span>
                {String(index + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => goStep(1)}
                aria-label="Next workspace preview"
                className="p-1 bg-transparent text-[var(--lp-ink-secondary)] hover:text-[var(--lp-ink)] transition-transform duration-150 hover:scale-125 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* Borderless scale-up close control */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 -mr-1.5 bg-transparent text-[var(--lp-ink-secondary)] hover:text-[var(--lp-ink)] transition-transform duration-150 hover:scale-125 cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Unobstructed Real Screenshot Canvas */}
        <div
          className="relative flex-1 min-h-[260px] sm:min-h-[380px] overflow-hidden"
          style={{ background: isLight ? '#F5F6F8' : '#080A0D' }}
        >
          <div key={`${item.id}-${theme}`} className="lp-preview-swap w-full h-full flex items-center justify-center">
            {showImage ? (
              <img
                src={imgSrc}
                alt={`${item.label} preview inside Evolexa`}
                onError={() => markFailed(imgSrc)}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="w-full h-full min-h-[260px] sm:min-h-[380px]">
                {renderFooterPreview(item.id, theme)}
              </div>
            )}
          </div>

          {/* Soft bottom gradient fade into the signup bar */}
          <div aria-hidden="true" className="lp-preview-scrim pointer-events-none absolute inset-x-0 bottom-0 h-28" />
        </div>

        {/* Compelling Bottom Conversion Bar */}
        <div className="shrink-0 px-5 sm:px-8 py-5 sm:py-6 border-t border-[var(--lp-line)] flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-xl">
            <h3
              id="lp-preview-modal-title"
              className="font-display text-xl sm:text-2xl font-bold tracking-[-0.025em] text-[var(--lp-ink)]"
            >
              {item.ctaTitle}
            </h3>
            <p className="text-[14.5px] sm:text-[15px] leading-relaxed text-[var(--lp-ink-secondary)]">
              {item.ctaBody}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 shrink-0">
            <Link
              to="/login"
              onClick={handleIntentNav}
              className="lp-nav-link font-display text-[15px] font-semibold"
            >
              Sign in
            </Link>
            <Link
              to="/signup"
              onClick={handleIntentNav}
              className="lp-btn-primary inline-flex items-center justify-center h-11 px-7 rounded-xl text-[15px] font-semibold whitespace-nowrap"
            >
              Create free account
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
