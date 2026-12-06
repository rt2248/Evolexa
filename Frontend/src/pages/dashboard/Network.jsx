import React from "react"
import Card from "../../components/shared/Card"
import Button from "../../components/shared/Button"
import ThemeToggleButton from "../../components/shared/ThemeToggleButton"

const Network = () => {
  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 custom-scrollbar">
      <div className="max-w-5xl mx-auto">
        
        {/* Header Section */}
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl text-ink font-bold tracking-tight">
              Professional Network
            </h1>
            <p className="text-ink-secondary text-sm sm:text-base mt-1.5 font-sans leading-relaxed">
              Track contacts, referrals, and recruiters connected to your job search.
            </p>
          </div>
          <ThemeToggleButton className="hidden md:inline-flex" />
        </div>

        {/* Asymmetric Outreach Readiness Workspace (Zero lonely centered single box) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start mt-4">
          {/* Primary Glass Empty / Action Zone */}
          <Card className="lg:col-span-7 glass-elevated rounded-3xl p-8 sm:p-10 flex flex-col items-start text-left justify-between gap-6">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl glass-well border border-brand/40 flex items-center justify-center text-brand">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-ink font-display tracking-tight">
                  No Contacts Added Yet
                </h2>
                <p className="text-ink-secondary text-sm sm:text-base max-w-lg mt-2 leading-relaxed font-sans">
                  Connect interviewers, recruiters, and referral sponsors directly to applications in your pipeline so every follow-up stays contextual.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-border-subtle/60 w-full flex flex-wrap items-center justify-between gap-4">
              <span className="font-mono text-xs text-ink-secondary">
                0 tracked contacts
              </span>
              <Button variant="primary" size="md" className="network-action-btn rounded-xl text-sm sm:text-base px-5 py-2.5">
                + Add New Contact
              </Button>
            </div>
          </Card>

          {/* Supporting Outreach Structure Column */}
          <div className="lg:col-span-5 glass-primary rounded-3xl p-6 sm:p-7 divide-y divide-border-subtle/60">
            <div className="pb-4">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-brand block">
                Relationship Context
              </span>
              <h3 className="font-display font-bold text-lg text-ink mt-1">
                Organize outreach by hiring role
              </h3>
            </div>
            <div className="py-4 space-y-1">
              <p className="text-sm font-semibold text-ink font-display">Recruiters &amp; Sourcers</p>
              <p className="text-xs sm:text-sm text-ink-secondary">Keep screen schedules and recruiter notes attached to active roles.</p>
            </div>
            <div className="py-4 space-y-1">
              <p className="text-sm font-semibold text-ink font-display">Referral Champions</p>
              <p className="text-xs sm:text-sm text-ink-secondary">Record internal referrals and intro outreach timelines cleanly.</p>
            </div>
            <div className="pt-4 space-y-1">
              <p className="text-sm font-semibold text-ink font-display">Interview Panels</p>
              <p className="text-xs sm:text-sm text-ink-secondary">Log technical and hiring-manager contacts for thank-you follow-ups.</p>
            </div>
          </div>
        </div>

      </div>
    </main>
  )
}

export default Network
