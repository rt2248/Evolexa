import React, { useState, useRef, useEffect } from 'react'
import gsap from 'gsap'
import applicationJourney from '../../assets/landing/application-journey.svg'
import applicationJourneyLight from '../../assets/landing/application-journey-light.svg'

const CAPABILITIES = [
  {
    id: 'kanban',
    code: 'CAP-01',
    title: 'A clear application pipeline',
    tagline: 'Application stages',
    desc: 'Organize applications by stage and keep an upcoming screen or follow-up easy to find.',
    metrics: 'Saved · Applied · Interview · Offer',
    demo: (
      <div className="glass-card p-5 rounded-xl space-y-3">
        <div className="flex items-center justify-between text-[13px] font-ui text-ink-muted pb-2 border-b border-white/[0.06]">
          <span>PIPELINE COLUMN: INTERVIEW</span>
          <span className="text-amber-400 font-semibold">INTERVIEW NOTES</span>
        </div>
        <div className="p-3.5 glass-well rounded-lg flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-white">Northstar Labs · Backend Engineer</p>
            <p className="text-sm text-white/60">Application notes and next step</p>
          </div>
          <span className="px-2.5 py-1 rounded bg-brand/15 text-brand font-ui text-[13px] border border-brand/30 inline-flex items-center gap-1 shrink-0">
            <span>Advance</span>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </span>
        </div>
        <div className="flex items-center justify-between text-[13px] font-ui text-white/50 pt-1">
          <span>INTERVIEW PREPARATION</span>
          <span>FOLLOW-UP NOTE</span>
        </div>
      </div>
    ),
  },
  {
    id: 'search',
    code: 'CAP-02',
    title: 'Search roles by skills and company',
    tagline: 'Job discovery',
    desc: 'Search the available role listings and compare details that matter to your next application.',
    metrics: 'Search roles by title · skills · company',
    demo: (
      <div className="glass-card p-5 rounded-xl space-y-3">
        <div className="flex items-center justify-between text-[13px] font-ui text-ink-muted pb-2 border-b border-white/[0.06]">
          <span>SAMPLE ROLE SEARCH</span>
          <span className="text-emerald-400 font-semibold">EXAMPLE RESULT</span>
        </div>
        <div className="p-3.5 glass-well rounded-lg space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-white">Meridian Systems · Platform Engineer</p>
            <span className="text-[13px] font-ui text-emerald-400 font-semibold">Location and role details</span>
          </div>
          <p className="text-sm text-white/60">Role details and location</p>
        </div>
        <div className="flex items-center justify-between text-[13px] font-ui text-white/50 pt-1">
          <span>SAMPLE ROLE DETAILS</span>
          <span>ILLUSTRATIVE EXAMPLE</span>
        </div>
      </div>
    ),
  },
  {
    id: 'vault',
    code: 'CAP-03',
    title: 'Keep resume details close at hand',
    tagline: 'Application context',
    desc: 'Keep the resume details and files you need close to the application you are preparing.',
    metrics: 'Keep resume files with application context',
    demo: (
      <div className="glass-card p-5 rounded-xl space-y-3">
        <div className="flex items-center justify-between text-[13px] font-ui text-ink-muted pb-2 border-b border-white/[0.06]">
          <span>DOCUMENT STORAGE PROTOCOL</span>
          <span className="text-cyan-400 font-semibold">RESUME FILE</span>
        </div>
        <div className="p-3.5 glass-well rounded-lg flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded bg-white/[0.08] text-white font-technical text-[13px] font-bold flex items-center justify-center shrink-0 border border-white/10">
              PDF
            </div>
            <div className="min-w-0 truncate">
              <p className="font-technical text-sm font-bold text-white truncate">Staff_Frontend_Lead_2026.pdf</p>
              <p className="text-[13px] font-ui text-white/50">Example resume file attached</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded bg-white/[0.06] text-white/80 font-ui text-[13px] border border-white/10 shrink-0">
            Linked
          </span>
        </div>
        <div className="flex items-center justify-between text-[13px] font-ui text-white/50 pt-1">
          <span>RESUME ATTACHED</span>
          <span>LINKED TO EXAMPLE</span>
        </div>
      </div>
    ),
  },
  {
    id: 'network',
    code: 'CAP-04',
    title: 'Keep contact and follow-up notes',
    tagline: 'Follow-up context',
    desc: 'Keep recruiter details, referral context, and follow-up notes alongside the relevant application.',
    metrics: 'Contact notes · Follow-up reminders',
    demo: (
      <div className="glass-card p-5 rounded-xl space-y-3">
        <div className="flex items-center justify-between text-[13px] font-ui text-ink-muted pb-2 border-b border-white/[0.06]">
          <span>THREAD: LINEAR CORE PLATFORM</span>
          <span className="text-white font-semibold">CONTACT LOGGED</span>
        </div>
        <div className="p-3.5 glass-well rounded-lg space-y-1.5">
          <p className="text-sm font-bold text-white">Recruiting contact · Example role</p>
          <p className="text-sm text-white/60">Follow-up confirmed for Mon 9:00 AM PST debrief</p>
        </div>
        <div className="flex items-center justify-between text-[13px] font-ui text-white/50 pt-1">
          <span>STATUS: RESPONSIVE</span>
          <span>REFERRAL: INTERNAL DEV REL</span>
        </div>
      </div>
    ),
  },
]

export default function CapabilitiesSection({ theme = 'dark' }) {
  const [activeCapId, setActiveCapId] = useState('kanban')
  const sectionRef = useRef(null)
  const capListRef = useRef(null)
  const demoRef = useRef(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (capListRef.current) {
              gsap.fromTo(
                capListRef.current.children,
                { opacity: 0, y: 16 },
                { opacity: 1, y: 0, duration: 0.5, stagger: 0.1, ease: 'power2.out' }
              )
            }
            if (demoRef.current) {
              gsap.fromTo(
                demoRef.current,
                { opacity: 0, y: 18 },
                { opacity: 1, y: 0, duration: 0.55, ease: 'power2.out', delay: 0.15 }
              )
            }
            observer.disconnect()
          }
        })
      },
      { threshold: 0.15 }
    )

    if (sectionRef.current) {
      observer.observe(sectionRef.current)
    }

    return () => observer.disconnect()
  }, [])

  const activeCap = CAPABILITIES.find((c) => c.id === activeCapId) || CAPABILITIES[0]

  const handleSelectCap = (id) => {
    if (id === activeCapId) return
    setActiveCapId(id)

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && demoRef.current) {
      gsap.fromTo(
        demoRef.current,
        { opacity: 0.4, y: 8 },
        { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }
      )
    }
  }

  return (
    <section ref={sectionRef} id="capabilities" className="py-24 md:py-32 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Heading */}
        <div className="max-w-3xl mb-16">
          <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight mb-4 leading-tight">
            <span>Built for developer </span>
            <span className="text-metallic-silver">career management.</span>
          </h2>
          <p className="text-base sm:text-lg text-ink-secondary leading-relaxed font-sans max-w-xl">
            Practical tools for finding roles, keeping application context, and planning the next follow-up.
          </p>
        </div>

        {/* Dynamic Asymmetric Split Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          
          {/* Left Column: Interactive Capability Selector List */}
          <div ref={capListRef} data-ui className="lg:col-span-5 space-y-3">
            {CAPABILITIES.map((cap) => {
              const isActive = activeCapId === cap.id
              return (
                <button
                  key={cap.id}
                  type="button"
                  onClick={() => handleSelectCap(cap.id)}
                  className={`w-full text-left p-5 rounded-xl transition-all relative overflow-hidden ${
                    isActive
                      ? 'glass-elevated border-brand/35 shadow-xl'
                      : 'glass-primary opacity-80 hover:opacity-100 text-ink-secondary'
                  }`}
                >
                  {/* Active Indicator Bar */}
                  {isActive && (
                    <div className="absolute top-0 bottom-0 left-0 w-1 bg-gradient-to-b from-brand via-cyan to-green" />
                  )}

                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-ui text-[13px] text-white/50">
                      <span className="font-technical">{cap.code}</span> // {cap.tagline}
                    </span>
                    {isActive && (
                      <span className="font-ui text-[13px] text-emerald-400 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        SELECTED
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-base sm:text-lg font-bold text-white mb-1">
                    {cap.title}
                  </h3>
                  <p className="text-sm sm:text-base text-ink-secondary font-sans leading-relaxed">
                    {cap.desc}
                  </p>
                </button>
              )
            })}
          </div>

          {/* Right Column: Visual Telemetry Cockpit & Live Demonstration */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Telemetry Instrument Header Card */}
            <div data-ui className="glass-elevated rounded-2xl overflow-hidden relative">
              <div className="h-44 sm:h-52 w-full relative overflow-hidden bg-surface-secondary/50">
                <img
                  src={theme === 'light' ? applicationJourneyLight : applicationJourney}
                  alt="Illustrated application journey from saved role through interview and follow-up"
                  className="capability-journey-image w-full h-full object-cover opacity-75 mix-blend-screen scale-105"
                  loading="lazy"
                />
                <div className="capability-journey-overlay absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
                
                {/* Real-time Telemetry Tag */}
                <div className="capability-telemetry-tag absolute top-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-black/55 backdrop-blur-md border border-white/[0.10] text-[12px] sm:text-[13px] font-ui text-white/90 z-10 shadow-sm">
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand animate-pulse" />
                    <span>PREVIEW: <span className="font-technical font-medium">{activeCap.code}</span></span>
                  </div>
                  <span className="text-white/60 truncate">{activeCap.metrics}</span>
                </div>

                <div className="absolute bottom-3 left-4 right-4">
                  <h4 className="font-display text-lg font-bold text-white">
                    {activeCap.title}
                  </h4>
                  <p className="text-sm text-white/60 font-ui">
                    {activeCap.tagline}
                  </p>
                </div>
              </div>

              {/* Dynamic Interactive Demo Body */}
              <div ref={demoRef} className="p-6">
                {activeCap.demo}
              </div>

              {/* Card Footer Telemetry */}
              <div className="px-6 py-3.5 glass-well border-x-0 border-b-0 rounded-none flex items-center justify-between text-[13px] font-ui text-ink-secondary">
                <span>EXAMPLE PRODUCT PREVIEW</span>
                <span>EXPLORE THE APPLICATION</span>
              </div>
            </div>

          </div>

        </div>

      </div>
    </section>
  )
}




