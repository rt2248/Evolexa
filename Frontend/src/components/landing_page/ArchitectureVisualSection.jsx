import React from 'react'
import applicationJourney from '../../assets/landing/application-journey.svg'
import applicationJourneyLight from '../../assets/landing/application-journey-light.svg'
import followUpNotes from '../../assets/landing/follow-up-notes.svg'
import followUpNotesLight from '../../assets/landing/follow-up-notes-light.svg'

export default function ArchitectureVisualSection({ theme = 'dark' }) {
  const isLight = theme === 'light'
  const journeySrc = isLight ? applicationJourneyLight : applicationJourney
  const notesSrc = isLight ? followUpNotesLight : followUpNotes
  const frameStyle = {
    background: isLight
      ? 'linear-gradient(180deg, #FFFFFF 0%, #F2F4F7 100%)'
      : 'linear-gradient(180deg, #141820 0%, #080A0D 100%)',
  }

  return (
    <section
      id="story"
      className="lp-reveal py-24 lg:py-32 border-t border-[var(--lp-line)] relative"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-xl space-y-4">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[var(--lp-brand)]">
              Context That Sticks
            </p>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
              Never lose the <span className="lp-italic-accent">thread.</span>
            </h2>
          </div>
          <p className="text-[15.5px] leading-relaxed text-[var(--lp-ink-secondary)] max-w-sm md:text-right">
            Every interview note, resume version, and recruiter follow-up stays attached to the opportunity it belongs to.
          </p>
        </div>

        {/* Open Asymmetric Diptych — Recolored Theme-Native Product Diagrams */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <figure className="md:col-span-7 flex flex-col gap-5">
            <div
              className="rounded-xl overflow-hidden border border-[var(--lp-line)] flex-1 flex items-center justify-center"
              style={frameStyle}
            >
              <img
                src={journeySrc}
                alt="Illustrated application path showing Saved, Applied, Interview, Follow-up, and Decision stages"
                className="w-full h-full object-contain"
                loading="lazy"
              />
            </div>
            <figcaption className="pt-4 border-t border-[var(--lp-line)] flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-[var(--lp-ink)]">
                End-to-end stage continuity
              </h3>
              <p className="text-sm text-[var(--lp-ink-secondary)] sm:text-right">
                Saved, applied, interviewed, and decided in one linear history.
              </p>
            </figcaption>
          </figure>

          <figure className="md:col-span-5 flex flex-col gap-5">
            <div
              className="rounded-xl overflow-hidden border border-[var(--lp-line)] flex-1 flex items-center justify-center"
              style={frameStyle}
            >
              <img
                src={notesSrc}
                alt="Application notes timeline showing today's interview prep, saved role details, and follow-up reminder"
                className="w-full h-full object-contain"
                loading="lazy"
              />
            </div>
            <figcaption className="pt-4 border-t border-[var(--lp-line)] flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-[var(--lp-ink)]">
                Notes beside the role
              </h3>
              <p className="text-sm text-[var(--lp-ink-secondary)] sm:text-right">
                Prep notes &amp; reminders attached.
              </p>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  )
}
