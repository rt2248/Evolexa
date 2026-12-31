import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { STATUS_META, STATUS_ORDER } from '../../constants/jobStatus'
import { savePendingIntent } from '../../utils/authRedirect'
import { ReticleGroup, ReticleItem } from './DirectionReticle'

const QUICK_COMPANIES = [
  { name: 'Northstar Labs', role: 'Backend Engineer', status: 'interview', tag: 'Interview', tone: 'var(--lp-brand)' },
  { name: 'Fieldnote', role: 'Product Engineer', status: 'applied', tag: 'Applied', tone: 'var(--lp-cyan)' },
  { name: 'Meridian Systems', role: 'Platform Engineer', status: 'saved', tag: 'Saved', tone: 'var(--lp-ink)' },
]

const STAGE_COLOR_BY_STATUS = {
  saved: 'var(--lp-ink-secondary)',
  applied: 'var(--lp-cyan)',
  oa: 'var(--lp-brand)',
  interview: 'var(--lp-brand)',
  offer: 'var(--lp-green)',
  accepted: 'var(--lp-green)',
  rejected: 'var(--lp-ink-muted)',
}

const STAGE_OPTIONS = STATUS_ORDER.map((value) => ({
  value,
  label: STATUS_META[value]?.label || value,
  color: STAGE_COLOR_BY_STATUS[value] || 'var(--lp-ink-secondary)',
}))

function StageDropdown({ id, value, onChange }) {
  const [open, setOpen] = useState(false)
  const [highlightIdx, setHighlightIdx] = useState(() =>
    Math.max(0, STAGE_OPTIONS.findIndex((o) => o.value === value))
  )
  const wrapperRef = useRef(null)
  const triggerRef = useRef(null)

  const selected = STAGE_OPTIONS.find((o) => o.value === value) || STAGE_OPTIONS[0]

  useEffect(() => {
    if (!open) return undefined
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [open])

  const openMenu = () => {
    const idx = STAGE_OPTIONS.findIndex((o) => o.value === value)
    setHighlightIdx(idx >= 0 ? idx : 0)
    setOpen(true)
  }

  const selectOption = (opt) => {
    onChange(opt.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) openMenu()
      else setHighlightIdx((prev) => (prev + 1) % STAGE_OPTIONS.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) openMenu()
      else setHighlightIdx((prev) => (prev - 1 + STAGE_OPTIONS.length) % STAGE_OPTIONS.length)
    } else if (e.key === 'Home' && open) {
      e.preventDefault()
      setHighlightIdx(0)
    } else if (e.key === 'End' && open) {
      e.preventDefault()
      setHighlightIdx(STAGE_OPTIONS.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (open) {
        selectOption(STAGE_OPTIONS[highlightIdx] || selected)
      } else {
        openMenu()
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      setOpen(false)
    } else if (e.key === 'Tab' && open) {
      setOpen(false)
    }
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="cta-status-label cta-status"
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`lp-field lp-select-trigger w-full h-[46px] pl-4 pr-4 rounded-lg text-[15px] font-sans flex items-center justify-between gap-3 cursor-pointer text-left ${
          open ? 'border-[var(--lp-brand)]' : ''
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: selected.color }}
          />
          <span className="truncate text-[var(--lp-ink)]">{selected.label}</span>
        </span>
        <svg
          className={`w-4 h-4 shrink-0 text-[var(--lp-ink-secondary)] transition-transform duration-200 ${
            open ? 'rotate-180 text-[var(--lp-brand)]' : ''
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <ul
          role="listbox"
          aria-labelledby="cta-status-label"
          className="lp-panel-in glass-floating absolute z-30 left-0 right-0 mt-2 py-1.5 rounded-xl overflow-hidden"
        >
          {STAGE_OPTIONS.map((opt, idx) => {
            const isSelected = opt.value === value
            const isHighlighted = idx === highlightIdx
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightIdx(idx)}
                onMouseDown={(e) => {
                  // Prevent focus blur before selection fires
                  e.preventDefault()
                  selectOption(opt)
                }}
                className={`mx-1.5 px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-[14.5px] font-sans cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[var(--lp-surface-active)] text-[var(--lp-ink)] font-semibold'
                    : isHighlighted
                    ? 'bg-[var(--lp-line)] text-[var(--lp-ink)]'
                    : 'text-[var(--lp-ink-secondary)]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: opt.color }}
                  />
                  <span className="truncate">{opt.label}</span>
                </span>
                {isSelected && (
                  <svg
                    className="w-4 h-4 shrink-0 text-[var(--lp-brand)]"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default function CreateApplicationCTA() {
  const navigate = useNavigate()
  const [company, setCompany] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('applied')

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!savePendingIntent({ company, role, status })) return
    navigate('/signup')
  }

  const handleQuickPick = (item) => {
    setCompany(item.name)
    setRole(item.role)
    setStatus(item.status)
  }

  return (
    <section
      id="get-started"
      className="lp-cta-section relative py-28 lg:py-36 border-t border-[var(--lp-line)] overflow-x-clip"
    >
      <div aria-hidden="true" className="lp-cta-glow pointer-events-none absolute inset-0" />
      <div className="lp-reveal relative z-10 max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-20 items-center">
        {/* Left: Direct Editorial Prompt */}
        <div className="lg:col-span-6 space-y-7">
          <p className="font-mono text-[13px] font-medium uppercase tracking-[0.18em] text-[var(--lp-brand)]">
            Get Started
          </p>
          <h2 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-[-0.038em] leading-[1.06] text-[var(--lp-ink)]">
            Start with one real{' '}
            <span className="lp-italic-accent">application.</span>
          </h2>
          <div aria-hidden="true" className="lp-chapter-rule" />
          <p className="text-[17px] sm:text-[18px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-md">
            Enter a company, role, and stage to carry it straight into signup.
          </p>

          <div className="pt-2 space-y-2">
            <p className="font-mono text-[13px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
              Prefill an example
            </p>
            <ReticleGroup
              padX={9}
              padY={5}
              labelPosition="bottom"
              className="inline-flex flex-wrap items-center gap-x-5 gap-y-2"
            >
              {QUICK_COMPANIES.map((item) => (
                <ReticleItem
                  key={item.name}
                  as="button"
                  type="button"
                  label={item.tag}
                  tone={item.tone}
                  onClick={() => handleQuickPick(item)}
                  className="text-sm font-display font-medium text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors cursor-pointer"
                >
                  + {item.name}
                </ReticleItem>
              ))}
            </ReticleGroup>
          </div>
        </div>

        {/* Right: Single Clean Conversion Form */}
        <div className="lg:col-span-6">
          <form
            onSubmit={handleSubmit}
            className="lp-bento-tile w-full max-w-lg lg:ml-auto p-6 sm:p-8 space-y-5"
          >
            <div className="pb-4 border-b border-[var(--lp-line)]">
              <h3 className="font-display text-lg font-semibold text-[var(--lp-ink)]">
                First application
              </h3>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cta-company" className="block font-mono text-[13.5px] text-[var(--lp-ink-secondary)]">
                Company
              </label>
              <input
                id="cta-company"
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                required
                placeholder="Northstar Labs"
                className="lp-field w-full px-4 py-2.5 rounded-lg text-[15px] font-sans"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cta-role" className="block font-mono text-[13.5px] text-[var(--lp-ink-secondary)]">
                Role Title
              </label>
              <input
                id="cta-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                required
                placeholder="Senior Software Engineer"
                className="lp-field w-full px-4 py-2.5 rounded-lg text-[15px] font-sans"
              />
            </div>

            <div className="space-y-1.5">
              <label
                id="cta-status-label"
                htmlFor="cta-status"
                className="block font-mono text-[13.5px] text-[var(--lp-ink-secondary)]"
              >
                Current Stage
              </label>
              <StageDropdown id="cta-status" value={status} onChange={setStatus} />
            </div>

            <button
              type="submit"
              className="lp-btn-primary w-full h-11 rounded-lg text-[15px] inline-flex items-center justify-center cursor-pointer mt-1"
            >
              Continue to signup
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
