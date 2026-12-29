import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import useAppTheme from '../../hooks/useAppTheme'

const SKILL_SIGNALS = [
  { id: 'react', label: 'React / TypeScript', weight: 32, defaultOn: true },
  { id: 'go', label: 'Go / APIs', weight: 26, defaultOn: true },
  { id: 'system', label: 'Distributed Systems', weight: 22, defaultOn: true },
  { id: 'k8s', label: 'Kubernetes', weight: 20, defaultOn: false },
]

const HISTORY_EVENTS = [
  { stage: 'Offer Received', note: 'Terms PDF linked to role', time: 'Today', color: 'var(--lp-green)' },
  { stage: 'Final Interview', note: 'Architecture debrief logged', time: 'Tue', color: 'var(--lp-brand)' },
  { stage: 'Application Sent', note: 'Resume v3 attached', time: '12d ago', color: 'var(--lp-cyan)' },
  { stage: 'Role Saved', note: 'Added from Discovery', time: '14d ago', color: 'var(--lp-ink-secondary)' },
]

const SHORTCUTS = [
  { action: 'Global search', keys: ['/', 'or', 'Cmd K'] },
  { action: 'Jump to pipeline', keys: ['G', 'P'] },
  { action: 'Switch theme', keys: ['T'] },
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
    score >= 80
      ? { label: 'Strong Fit', color: 'var(--lp-green)' }
      : score >= 52
      ? { label: 'Good Fit', color: 'var(--lp-brand)' }
      : { label: 'Stretch Role', color: 'var(--lp-cyan)' }

  const toggleSkill = (id) => {
    setSkills((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <section
      id="features"
      className="lp-reveal relative py-24 lg:py-32 border-t border-[var(--lp-line)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-14">
        {/* Heading */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-xl space-y-4">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-[var(--lp-brand)]">
              Built as a System
            </p>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] leading-[1.06] text-[var(--lp-ink)]">
              Every signal, <span className="lp-italic-accent">accounted for.</span>
            </h2>
          </div>
          <p className="text-[15.5px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-sm md:text-right">
            No black-box AI scores or buried spreadsheets. Each module plays a single clear role across your search.
          </p>
        </div>

        {/* Asymmetric 12-Col Bento (Apple / Linear rhythm — varied proportions & surfaces) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
          {/* Tile 1 (7-col Anchor): Live Deterministic 0-100 Score Calculator */}
          <article className="lp-bento-tile lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-8">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
              <div className="space-y-2.5 max-w-md">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-brand)]">
                  Deterministic Scoring
                </p>
                <h3 className="font-display text-2xl sm:text-[26px] font-bold tracking-[-0.025em] leading-tight text-[var(--lp-ink)]">
                  Know exactly why a role ranks 80 — or 54.
                </h3>
                <p className="text-sm leading-relaxed text-[var(--lp-ink-secondary)]">
                  Toggle matching skills below to see the weighted compatibility rule recalculate in real time.
                </p>
              </div>

              <div className="sm:text-right shrink-0">
                <p className="font-mono text-5xl sm:text-6xl font-bold tracking-tight leading-none" style={{ color: tier.color }}>
                  {score}
                </p>
                <p className="font-mono text-xs uppercase tracking-[0.12em] mt-2" style={{ color: tier.color }}>
                  {tier.label}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {/* Hairline live progress rail */}
              <div className="h-[5px] w-full rounded-full bg-[var(--lp-line)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${score}%`, background: tier.color }}
                />
              </div>

              {/* Clean underline skill toggles (zero chunky pill clouds) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 pt-2">
                {SKILL_SIGNALS.map((signal) => {
                  const active = Boolean(skills[signal.id])
                  return (
                    <button
                      key={signal.id}
                      type="button"
                      onClick={() => toggleSkill(signal.id)}
                      aria-pressed={active}
                      className="flex items-center justify-between py-2.5 border-b border-[var(--lp-line)] text-left transition-colors cursor-pointer group"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full shrink-0 transition-colors"
                          style={{
                            background: active ? 'var(--lp-brand)' : 'var(--lp-line-strong)',
                          }}
                        />
                        <span
                          className={`text-sm font-medium truncate transition-colors ${
                            active ? 'text-[var(--lp-ink)]' : 'text-[var(--lp-ink-muted)] group-hover:text-[var(--lp-ink)]'
                          }`}
                        >
                          {signal.label}
                        </span>
                      </span>
                      <span className="font-mono text-xs text-[var(--lp-ink-muted)] shrink-0 ml-2">
                        +{signal.weight}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </article>

          {/* Tile 2 (5-col): Network & Referral Context */}
          <article className="lp-bento-tile lp-bento-alt lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-8">
            <div className="space-y-2.5">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-cyan)]">
                Network Graph
              </p>
              <h3 className="font-display text-2xl font-bold tracking-[-0.025em] leading-tight text-[var(--lp-ink)]">
                Keep referrals next to every opportunity.
              </h3>
              <p className="text-sm leading-relaxed text-[var(--lp-ink-secondary)]">
                Log recruiters, hiring managers, and warm intros once—linked directly to the company and active interview stage.
              </p>
            </div>

            <div className="divide-y divide-[var(--lp-line)] border-t border-[var(--lp-line)]">
              {[
                { name: 'Priya Menon', role: 'Staff Engineer · Northstar', state: 'Referral sent', color: 'var(--lp-green)' },
                { name: 'Daniel Ortiz', role: 'Tech Recruiter · Meridian', state: 'Follow up Fri', color: 'var(--lp-brand)' },
                { name: 'Ananya Rao', role: 'Engineering Lead · Fieldnote', state: 'Intro requested', color: 'var(--lp-cyan)' },
              ].map((person) => (
                <div key={person.name} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-[var(--lp-ink)] truncate">
                      {person.name}
                    </p>
                    <p className="text-xs text-[var(--lp-ink-muted)] truncate">{person.role}</p>
                  </div>
                  <span className="font-mono text-[11px] shrink-0" style={{ color: person.color }}>
                    {person.state}
                  </span>
                </div>
              ))}
            </div>
          </article>

          {/* Tile 3 (4-col): Immutable Stage History */}
          <article className="lp-bento-tile lg:col-span-4 p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
                Stage History
              </p>
              <h3 className="font-display text-xl font-bold tracking-tight text-[var(--lp-ink)]">
                Linear timestamps you never lose.
              </h3>
            </div>

            <ol className="relative space-y-4 pl-5 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-[1.5px] before:bg-[var(--lp-line-strong)]">
              {HISTORY_EVENTS.map((ev) => (
                <li key={ev.stage} className="relative flex items-baseline justify-between gap-3">
                  <span
                    aria-hidden="true"
                    className="absolute -left-5 top-1.5 w-[11px] h-[11px] rounded-full border-2 border-[var(--lp-surface)]"
                    style={{ background: ev.color }}
                  />
                  <div className="min-w-0">
                    <p className="font-display text-[13.5px] font-semibold text-[var(--lp-ink)]">
                      {ev.stage}
                    </p>
                    <p className="text-xs text-[var(--lp-ink-muted)] truncate">{ev.note}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--lp-ink-muted)] shrink-0">
                    {ev.time}
                  </span>
                </li>
              ))}
            </ol>
          </article>

          {/* Tile 4 (4-col): Live Dual-Theme Glass Preview */}
          <article className="lp-bento-tile lg:col-span-4 p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
                Obsidian &amp; Solar Frost
              </p>
              <h3 className="font-display text-xl font-bold tracking-tight text-[var(--lp-ink)]">
                Two native themes, zero eye fatigue.
              </h3>
              <p className="text-sm leading-relaxed text-[var(--lp-ink-secondary)]">
                Designed independently for late-night obsidian clarity and sunlit daylight legibility.
              </p>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="group w-full flex items-center justify-between pt-4 border-t border-[var(--lp-line)] cursor-pointer text-left"
            >
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--lp-ink-muted)]">
                  Active Surface
                </p>
                <p className="font-display text-base font-semibold text-[var(--lp-ink)] mt-0.5 group-hover:text-[var(--lp-brand)] transition-colors">
                  {isLight ? 'Solar Frost (Light)' : 'Obsidian Glass (Dark)'}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[var(--lp-brand)]">
                Switch
              </span>
            </button>
          </article>

          {/* Tile 5 (4-col): Quiet Craft & Reference Docs */}
          <article className="lp-bento-tile lg:col-span-4 p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)]">
                Product Craft
              </p>
              <h3 className="font-display text-xl font-bold tracking-tight text-[var(--lp-ink)]">
                Fast, keyboard-friendly, documented.
              </h3>
            </div>

            <ul className="divide-y divide-[var(--lp-line)] border-t border-[var(--lp-line)]">
              {SHORTCUTS.map((sc) => (
                <li key={sc.action} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <span className="text-[var(--lp-ink-secondary)]">{sc.action}</span>
                  <span className="flex items-center gap-1 font-mono text-[11px] text-[var(--lp-ink)]">
                    {sc.keys.map((k) =>
                      k === 'or' ? (
                        <span key={k} className="text-[var(--lp-ink-muted)] px-0.5">
                          or
                        </span>
                      ) : (
                        <kbd
                          key={k}
                          className="px-1.5 py-0.5 rounded bg-[var(--lp-surface-subtle)] border border-[var(--lp-line-strong)]"
                        >
                          {k}
                        </kbd>
                      )
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <Link
              to="/docs"
              className="font-display text-sm font-semibold text-[var(--lp-ink)] hover:text-[var(--lp-brand)] transition-colors"
            >
              Read technical documentation
            </Link>
          </article>
        </div>
      </div>
    </section>
  )
}
