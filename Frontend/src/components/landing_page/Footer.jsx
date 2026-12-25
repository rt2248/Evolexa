import BrandLogo from "../shared/BrandLogo";
import React from 'react'
import { Link } from 'react-router-dom'

export default function Footer() {
  const year = new Date().getFullYear()

  return (
    <footer className="border-t border-border-subtle/70 py-16 text-sm text-ink-secondary relative z-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Unified Open Asymmetric Glass Footer Deck (Eliminates 4-tile grid boxiness) */}
        <div className="glass-primary rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-border-subtle/60">
          {/* Column 1: Brand Statement */}
          <div className="md:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center mb-4">
                <BrandLogo variant="wordmark" className="h-[22px]" />
              </div>
              <p className="text-sm text-ink-secondary leading-relaxed font-sans max-w-sm">
                A calm, structured environment to manage job applications, technical fit, and outreach context.
              </p>
            </div>
            <p className="text-xs font-mono text-ink-secondary/80">
              {year} Evolexa · Career Operating Environment
            </p>
          </div>

          {/* Column 2: Application Modules */}
          <div className="md:col-span-4 p-6 sm:p-8">
            <h4 className="font-mono text-xs uppercase tracking-wider text-ink-secondary font-semibold mb-4">
              Application Modules
            </h4>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Link to="/dashboard" className="text-ink-secondary hover:text-brand transition-colors">
                Dashboard
              </Link>
              <Link to="/jobsearch" className="text-ink-secondary hover:text-brand transition-colors">
                Search Jobs
              </Link>
              <Link to="/applications" className="text-ink-secondary hover:text-brand transition-colors">
                Applications
              </Link>
              <Link to="/insights" className="text-ink-secondary hover:text-brand transition-colors">
                Insights
              </Link>
              <Link to="/career-strategist" className="text-ink-secondary hover:text-brand transition-colors">
                Strategist
              </Link>
              <Link to="/profile" className="text-ink-secondary hover:text-brand transition-colors">
                Profile
              </Link>
              <Link to="/docs" className="text-ink-secondary hover:text-brand transition-colors">
                Docs
              </Link>
            </div>
          </div>

          {/* Column 3: Account & Access */}
          <div className="md:col-span-3 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <h4 className="font-mono text-xs uppercase tracking-wider text-ink-secondary font-semibold mb-4">
                Account &amp; Access
              </h4>
              <div className="flex flex-col gap-3 text-sm">
                <Link to="/login" className="text-ink-secondary hover:text-brand transition-colors">
                  Sign In to Dashboard
                </Link>
                <Link to="/signup" className="text-ink-secondary hover:text-brand transition-colors">
                  Create New Account
                </Link>
              </div>
            </div>

            <div className="text-xs font-mono text-green font-semibold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green shrink-0" aria-hidden="true" />
              <span>Workspace Ready</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  )
}

