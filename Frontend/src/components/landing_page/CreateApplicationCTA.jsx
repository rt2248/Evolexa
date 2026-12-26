import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'

const QUICK_COMPANIES = [
  { name: 'Northstar Labs', role: 'Backend Engineer', status: 'interview' },
  { name: 'Fieldnote', role: 'Product Engineer', status: 'applied' },
  { name: 'Meridian Systems', role: 'Platform Engineer', status: 'saved' },
]

export default function CreateApplicationCTA() {
  const navigate = useNavigate()
  const [company, setCompany] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('applied')

  const handleSubmit = (e) => {
    e.preventDefault()
    sessionStorage.setItem('pending_intent', JSON.stringify({ company, role, status }))
    navigate('/signup')
  }

  const handleQuickPick = (item) => {
    setCompany(item.name)
    setRole(item.role)
    setStatus(item.status)
  }

  return (
    <section className="lp-reveal py-24 lg:py-32 border-t border-[var(--lp-line)] relative">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        {/* Left: Direct Editorial Prompt */}
        <div className="lg:col-span-6 space-y-6">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[var(--lp-brand)]">
            Get Started
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
            Start with one real <span className="lp-italic-accent">application.</span>
          </h2>
          <p className="text-[16px] leading-[1.7] text-[var(--lp-ink-secondary)] max-w-md">
            Enter a company, role, and stage. Evolexa carries your starting entry straight into signup.
          </p>

          <div className="pt-2 space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
              Prefill an example
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {QUICK_COMPANIES.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => handleQuickPick(item)}
                  className="text-sm font-display font-medium text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors cursor-pointer"
                >
                  + {item.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Single Clean Conversion Form */}
        <div className="lg:col-span-6">
          <form
            onSubmit={handleSubmit}
            className="lp-instrument-panel w-full max-w-lg lg:ml-auto rounded-2xl p-6 sm:p-8 space-y-5"
          >
            <div className="pb-4 border-b border-[var(--lp-line)]">
              <h3 className="font-display text-lg font-semibold text-[var(--lp-ink)]">
                First application
              </h3>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cta-company" className="block font-mono text-xs text-[var(--lp-ink-secondary)]">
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
              <label htmlFor="cta-role" className="block font-mono text-xs text-[var(--lp-ink-secondary)]">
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
              <label htmlFor="cta-status" className="block font-mono text-xs text-[var(--lp-ink-secondary)]">
                Current Stage
              </label>
              <select
                id="cta-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="lp-field w-full px-4 py-2.5 rounded-lg text-[15px] font-sans"
              >
                <option value="saved">Saved</option>
                <option value="applied">Applied</option>
                <option value="oa">Online Assessment</option>
                <option value="interview">Interview</option>
                <option value="offer">Offer</option>
              </select>
            </div>

            <button
              type="submit"
              className="lp-btn-primary w-full h-11 rounded-lg text-[15px] inline-flex items-center justify-center gap-2 cursor-pointer mt-1"
            >
              <span>Continue to signup</span>
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
