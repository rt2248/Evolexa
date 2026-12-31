import React, { useMemo, useState } from 'react'
import useAppTheme from '../../hooks/useAppTheme'
import SectionIntro from './SectionIntro'

const BENTO_NOTES = [
  {
    tag: 'Scoring',
    title: 'Four-dimension scoring rules',
    description:
      'Every role is weighted across skills, seniority, title, and location using deterministic rules—never black-box grades.',
  },
  {
    tag: 'History',
    title: 'Stage history & roadmap',
    description:
      'Every stage move writes an immutable timestamp right next to the role. Contact and referral linking is planned next.',
  },
  {
    tag: 'Surfaces',
    title: 'Two themes & focused views',
    description:
      'Switch cleanly between Obsidian Glass and Solar Frost, with dedicated Board, List, and Analytics views backed by full docs.',
  },
]

const SKILL_SIGNALS = [
  { id: 'skills', label: 'Skills Compatibility', note: 'Direct & transferable credit', weight: 50, defaultOn: true },
  { id: 'seniority', label: 'Seniority Alignment', note: '3×3 experience matrix', weight: 25, defaultOn: true },
  { id: 'title', label: 'Title Alignment', note: 'Canonical role taxonomy', weight: 20, defaultOn: true },
  { id: 'location', label: 'Location Compatibility', note: 'Excluded for remote roles', weight: 5, defaultOn: false },
]

const NETWORK_CONTACTS = [
  { name: 'Priya Menon', role: 'Staff Engineer · Northstar', state: 'Referral sent', color: 'var(--lp-green)' },
  { name: 'Daniel Ortiz', role: 'Tech Recruiter · Meridian', state: 'Follow up Fri', color: 'var(--lp-brand)' },
  { name: 'Ananya Rao', role: 'Engineering Lead · Fieldnote', state: 'Intro requested', color: 'var(--lp-cyan)' },
]

const HISTORY_EVENTS = [
  { stage: 'Offer Received', note: 'Terms PDF linked to role', time: 'Today', color: 'var(--lp-green)' },
  { stage: 'Final Interview', note: 'Architecture debrief logged', time: 'Tue', color: 'var(--lp-brand)' },
  { stage: 'Application Sent', note: 'Resume v3 attached', time: '12d ago', color: 'var(--lp-cyan)' },
  { stage: 'Role Saved', note: 'Added from Discovery', time: '14d ago', color: 'var(--lp-ink-secondary)' },
]

export default function CapabilitiesBento() {
  const { theme, toggleTheme } = useAppTheme()
  const isLight = theme === 'light'

  const [skills, setSkills] = useState(() =>
    Object.fromEntries(SKILL_SIGNALS.map((s) => [s.id, s.defaultOn]))
  )

  const score = useMemo(
    () => SKILL_SIGNALS.reduce((sum, s) => sum + (skills[s.id] ? s.weight : 0), 0),
    [skills]
  )

  const tier =
    score >= 75
      ? { label: 'Excellent', color: 'var(--lp-green)' }
      : score >= 50
      ? { label: 'Good', color: 'var(--lp-brand)' }
      : score >= 25
      ? { label: 'Potential', color: 'var(--lp-cyan)' }
      : { label: 'Low Match', color: 'var(--lp-ink-muted)' }

  const toggleSkill = (id) => {
    setSkills((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <section
      id="features"
      className="relative py-28 lg:py-36 border-t border-[var(--lp-line)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-20 lg:space-y-28">
        {/* Evolexa-native Chapter Header + Narrative Context */}
        <div className="lp-reveal">
          <SectionIntro
            index="02"
            eyebrow="Built as a System"
            heading="Every signal,"
            accent="accounted for."
            description="Each module owns a single clear job across your search—no crowded tables or vague AI grades."
            docLink={{ to: '/docs/job-search', label: 'Scoring docs' }}
            notes={BENTO_NOTES}
          />
        </div>

        {/* Row 1 — Deterministic Scoring centered symmetrically (cols 2..11); arrow callout floats independently */}
        <div className="lp-reveal grid grid-cols-1 lg:grid-cols-12">
          <article className="lp-bento-tile lg:col-start-2 lg:col-span-10 p-7 sm:p-10 flex flex-col justify-between gap-10">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
              <div className="space-y-3 max-w-lg">
                <p className="font-mono text-sm uppercase tracking-[0.16em] text-[var(--lp-brand)]">
                  Deterministic Scoring
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] leading-tight text-[var(--lp-ink)]">
                  Know exactly why a role ranks 95 — or 70.
                </h3>
                <p className="text-[15.5px] leading-relaxed text-[var(--lp-ink-secondary)]">
                  Toggle the four real scoring dimensions below to inspect the 100-point deterministic weighting.
                </p>
              </div>

              <div className="sm:text-right shrink-0">
                <p className="font-mono text-5xl sm:text-6xl font-bold tracking-tight leading-none" style={{ color: tier.color }}>
                  {score}
                </p>
                <p className="font-mono text-sm uppercase tracking-[0.14em] mt-2" style={{ color: tier.color }}>
                  {tier.label}
                </p>
              </div>
            </div>

            <div className="space-y-5">
              {/* Hairline live progress rail */}
              <div className="h-[5px] w-full rounded-full bg-[var(--lp-line)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${score}%`, background: tier.color }}
                />
              </div>

              {/* Clean underline skill toggles with spacious outside-left curved callout */}
              <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 pt-2">
                <div
                  aria-hidden="true"
                  className="hidden min-[1180px]:flex items-center gap-1.5 absolute top-[8px] right-[calc(100%+18px)] pointer-events-none select-none z-20"
                >
                  <span
                    className="font-editorial italic font-semibold text-[15px] leading-[1.15] text-right whitespace-nowrap -rotate-[8deg]"
                    style={{
                      color: 'var(--lp-brand)',
                      textShadow: isLight ? undefined : '0 0 14px rgba(253, 224, 71, 0.30)',
                    }}
                  >
                    <span className="block">click to</span>
                    <span className="block">add or remove</span>
                  </span>
                  <svg
                    viewBox="0 0 58 40"
                    fill="none"
                    className="w-12 h-9 shrink-0 -mt-1"
                    style={{
                      color: 'var(--lp-brand)',
                      filter: isLight ? undefined : 'drop-shadow(0 0 8px rgba(253, 224, 71, 0.34))',
                    }}
                  >
                    <path
                      d="M4 9 C18 2, 31 18, 25 27 C20 34, 13 28, 17 20 C22 11, 39 10, 52 21"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M45 21.5 L53 22 L49.5 14"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                {SKILL_SIGNALS.map((signal) => {
                  const active = Boolean(skills[signal.id])
                  return (
                    <button
                      key={signal.id}
                      type="button"
                      onClick={() => toggleSkill(signal.id)}
                      aria-pressed={active}
                      className="flex items-center justify-between py-3 border-b border-[var(--lp-line)] text-left transition-colors cursor-pointer group"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full shrink-0 transition-colors"
                          style={{
                            background: active ? 'var(--lp-brand)' : 'var(--lp-line-strong)',
                          }}
                        />
                        <span className="min-w-0">
                          <span
                            className={`block text-[15px] font-medium truncate transition-colors ${
                              active ? 'text-[var(--lp-ink)]' : 'text-[var(--lp-ink-muted)] group-hover:text-[var(--lp-ink)]'
                            }`}
                          >
                            {signal.label}
                          </span>
                          <span className="block text-[14px] text-[var(--lp-ink-muted)] truncate mt-0.5">
                            {signal.note}
                          </span>
                        </span>
                      </span>
                      <span className="font-mono text-sm text-[var(--lp-ink-muted)] shrink-0 ml-3">
                        +{signal.weight}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </article>
        </div>

        {/* Row 2 — Dedicated Network Graph Roadmap Band */}
        <div className="lp-reveal grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="font-mono text-sm font-semibold uppercase tracking-[0.18em] text-[var(--lp-cyan)]">
              Network Graph · Coming Soon
            </p>
            <h3 className="font-display text-4xl sm:text-[42px] lg:text-[46px] font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
              Referrals beside{' '}
              <span className="lp-italic-accent">the role.</span>
            </h3>
            <p className="text-[17px] sm:text-[18px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-md">
              Planned workspace for linking recruiters, hiring managers, and warm intros straight to active applications.
            </p>
          </div>

          <article className="lp-bento-tile lp-bento-alt lg:col-start-8 lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-8">
            <div className="space-y-2.5">
              <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--lp-cyan)]">
                Roadmap Preview
              </p>
              <h4 className="font-display text-2xl font-bold tracking-[-0.025em] leading-tight text-[var(--lp-ink)]">
                Planned contact linking for every interview loop.
              </h4>
              <p className="text-[15px] leading-relaxed text-[var(--lp-ink-secondary)]">
                Sample layout showing how recruiters, hiring managers, and warm intros will attach to tracked roles once shipped.
              </p>
            </div>

            <div className="divide-y divide-[var(--lp-line)] border-t border-[var(--lp-line)]">
              {NETWORK_CONTACTS.map((person) => (
                <div key={person.name} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-[15.5px] font-semibold text-[var(--lp-ink)] truncate">
                      {person.name}
                    </p>
                    <p className="text-[14px] text-[var(--lp-ink-muted)] truncate">{person.role}</p>
                  </div>
                  <span className="font-mono text-[13px] font-medium shrink-0" style={{ color: person.color }}>
                    {person.state}
                  </span>
                </div>
              ))}
            </div>
          </article>
        </div>

        {/* Row 3 — Stage History (5-col card left, big readable lead right) */}
        <div className="lp-reveal grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <article className="lp-bento-tile lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-7 order-2 lg:order-1">
            <div className="space-y-2">
              <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--lp-green)]">
                Stage History
              </p>
              <h4 className="font-display text-2xl font-bold tracking-tight text-[var(--lp-ink)]">
                Linear timestamps you never lose.
              </h4>
            </div>

            <ol className="relative space-y-5 pl-6 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-[1.5px] before:bg-[var(--lp-line-strong)]">
              {HISTORY_EVENTS.map((ev) => (
                <li key={ev.stage} className="relative flex items-baseline justify-between gap-4">
                  <span
                    aria-hidden="true"
                    className="absolute -left-6 top-1.5 w-[11px] h-[11px] rounded-full border-2 border-[var(--lp-tile-bg)]"
                    style={{ background: ev.color }}
                  />
                  <div className="min-w-0">
                    <p className="font-display text-[16px] font-semibold text-[var(--lp-ink)]">
                      {ev.stage}
                    </p>
                    <p className="text-[14px] text-[var(--lp-ink-muted)] truncate mt-0.5">{ev.note}</p>
                  </div>
                  <span className="font-mono text-[13px] text-[var(--lp-ink-muted)] shrink-0">
                    {ev.time}
                  </span>
                </li>
              ))}
            </ol>
          </article>

          <div className="lg:col-start-7 lg:col-span-6 space-y-5 lg:text-right order-1 lg:order-2">
            <p className="font-mono text-sm font-semibold uppercase tracking-[0.18em] text-[var(--lp-green)]">
              Stage History
            </p>
            <h3 className="font-display text-4xl sm:text-[42px] lg:text-[46px] font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
              Every turn, on{' '}
              <span className="lp-italic-accent">the record.</span>
            </h3>
            <p className="text-[17px] sm:text-[18px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-md lg:ml-auto">
              From first save to final offer, every transition writes a clean timestamp you can review anytime.
            </p>
          </div>
        </div>

        {/* Row 4 — Dual Native Themes (big readable lead left, compact interactive 5-col card right) */}
        <div className="lp-reveal grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="font-mono text-sm font-semibold uppercase tracking-[0.18em] text-[var(--lp-brand)]">
              Obsidian &amp; Solar Frost
            </p>
            <h3 className="font-display text-4xl sm:text-[42px] lg:text-[46px] font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
              Built for day{' '}
              <span className="lp-italic-accent">and night.</span>
            </h3>
            <p className="text-[17px] sm:text-[18px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-md">
              Two independently calibrated surfaces designed for high-contrast clarity at every hour.
            </p>
          </div>

          <article className="lp-bento-tile lp-bento-alt lg:col-start-8 lg:col-span-5 p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--lp-brand)]">
                Obsidian &amp; Solar Frost
              </p>
              <h4 className="font-display text-2xl font-bold tracking-tight text-[var(--lp-ink)]">
                Two native themes, zero eye fatigue.
              </h4>
            </div>

            {/* Interactive miniature theme surface selector (fills the card purposefully) */}
            <div className="grid grid-cols-2 gap-3">
              {[
                { id: 'dark', label: 'Obsidian', bg: '#0A0D12', bar: '#FDE047', line: 'rgba(255,255,255,0.16)', ink: '#F5F5F5' },
                { id: 'light', label: 'Solar Frost', bg: '#F5F6F8', bar: '#946B00', line: 'rgba(23,25,30,0.14)', ink: '#17191E' },
              ].map((swatch) => {
                const isActive = theme === swatch.id
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      if (!isActive) toggleTheme()
                    }}
                    className="rounded-xl p-3.5 text-left transition-all cursor-pointer border"
                    style={{
                      background: swatch.bg,
                      borderColor: isActive ? swatch.bar : swatch.line,
                      boxShadow: isActive ? `0 0 0 2px color-mix(in srgb, ${swatch.bar} 28%, transparent)` : undefined,
                    }}
                  >
                    <div className="space-y-2 mb-3">
                      <span className="block h-1.5 w-10 rounded-full" style={{ background: swatch.bar }} />
                      <span className="block h-1.5 w-full rounded-full" style={{ background: swatch.line }} />
                      <span className="block h-1.5 w-3/4 rounded-full" style={{ background: swatch.line }} />
                    </div>
                    <span className="font-mono text-[13px] font-semibold" style={{ color: swatch.ink }}>
                      {swatch.label}
                    </span>
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="group w-full flex items-center justify-between pt-5 border-t border-[var(--lp-line)] cursor-pointer text-left"
            >
              <div>
                <p className="font-mono text-[13px] uppercase tracking-[0.12em] text-[var(--lp-ink-muted)]">
                  Active Surface
                </p>
                <p className="font-display text-lg font-semibold text-[var(--lp-ink)] mt-0.5 group-hover:text-[var(--lp-brand)] transition-colors">
                  {isLight ? 'Solar Frost (Light)' : 'Obsidian Glass (Dark)'}
                </p>
              </div>
              <span className="font-mono text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--lp-brand)]">
                Switch
              </span>
            </button>
          </article>
        </div>
      </div>
    </section>
  )
}
