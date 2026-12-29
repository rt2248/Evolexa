import React from 'react'
import { Link } from 'react-router-dom'
import BrandLogo from '../shared/BrandLogo'

export default function Footer() {
  const year = new Date().getFullYear()

  return (
    <footer className="relative z-10 border-t border-[var(--lp-line)] pt-14 sm:pt-16 pb-10 sm:pb-12">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-col md:flex-row items-start justify-between gap-12">
        {/* Brand */}
        <div className="space-y-4 max-w-xs">
          <Link to="/" aria-label="Evolexa Home" className="inline-flex items-center">
            <BrandLogo variant="wordmark" className="h-[22px]" />
          </Link>
          <p className="text-sm leading-relaxed text-[var(--lp-ink-secondary)]">
            A calm workspace for job discovery, application tracking, and career strategy.
          </p>
          <p className="font-mono text-xs text-[var(--lp-ink-muted)]">
            {year} Evolexa
          </p>
        </div>

        {/* Navigation Columns */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-10 sm:gap-14 text-sm">
          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
              Workspace
            </p>
            <ul className="space-y-2.5">
              <li><Link to="/dashboard" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Dashboard</Link></li>
              <li><Link to="/jobsearch" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Job Search</Link></li>
              <li><Link to="/applications" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Applications</Link></li>
              <li><Link to="/insights" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Insights</Link></li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
              Platform
            </p>
            <ul className="space-y-2.5">
              <li><Link to="/career-strategist" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Strategist</Link></li>
              <li><Link to="/network" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Network</Link></li>
              <li><Link to="/profile" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Profile</Link></li>
              <li><Link to="/docs" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Documentation</Link></li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
              Account
            </p>
            <ul className="space-y-2.5">
              <li><Link to="/login" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Sign in</Link></li>
              <li><Link to="/signup" className="text-[var(--lp-ink-secondary)] hover:text-[var(--lp-brand)] transition-colors">Create account</Link></li>
            </ul>
          </div>
        </div>
      </div>

      {/* Quiet oversized editorial brand watermark */}
      <div
        aria-hidden="true"
        className="max-w-7xl mx-auto px-5 sm:px-8 mt-14 sm:mt-16 flex justify-center pointer-events-none select-none"
      >
        <BrandLogo
          variant="wordmark"
          alt=""
          className="h-16 sm:h-24 md:h-32 lg:h-36 opacity-[0.055]"
        />
      </div>
    </footer>
  )
}
