import React from 'react'
import { ReticleGroup, ReticleItem } from './DirectionReticle'

const PRINCIPLES = [
  {
    value: '07',
    tag: 'Pipeline',
    label: 'Pipeline stages',
    note: 'Saved through Offer, Accepted, or Rejected with linear history.',
    color: 'var(--lp-brand)',
  },
  {
    value: '0–100',
    tag: 'Scoring',
    label: 'Deterministic fit',
    note: 'Repeatable weighted scoring you can audit on every role.',
    color: 'var(--lp-cyan)',
  },
  {
    value: '0',
    tag: 'Privacy',
    label: 'Default AI shares',
    note: 'Context switches stay off until you grant access per prompt.',
    color: 'var(--lp-green)',
  },
  {
    value: '2',
    tag: 'Themes',
    label: 'Native surfaces',
    note: 'Obsidian Glass and Solar Frost engineered with equal contrast.',
    color: 'var(--lp-ink)',
  },
]

export default function PrinciplesSection() {
  return (
    <section
      id="principles"
      aria-label="Core engineering principles"
      className="relative py-28 lg:py-36 border-t border-[var(--lp-line)]"
    >
      <div className="lp-reveal max-w-7xl mx-auto px-5 sm:px-8 space-y-14 lg:space-y-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
          <div className="space-y-5">
            <div className="flex items-center gap-3.5 font-mono text-[13px] uppercase tracking-[0.18em]">
              <span className="text-[var(--lp-ink-muted)]">04</span>
              <span aria-hidden="true" className="w-7 h-px bg-[var(--lp-line-strong)]" />
              <span className="text-[var(--lp-brand)] font-medium">Design Restraint</span>
            </div>
            <h2 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-[-0.038em] leading-[1.06] text-[var(--lp-ink)]">
              Quiet software, built for{' '}
              <span className="lp-italic-accent">clarity.</span>
            </h2>
            <div aria-hidden="true" className="lp-chapter-rule" />
          </div>
          <p className="text-[17px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-sm md:text-right">
            Four structural choices that keep Evolexa readable after your fortieth application.
          </p>
        </div>

        <ReticleGroup
          padX={14}
          padY={14}
          labelPosition="bottom"
          className="pt-12 border-t border-[var(--lp-line)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-0 lg:divide-x divide-[var(--lp-line)]"
        >
          {PRINCIPLES.map((item, idx) => (
            <ReticleItem
              key={item.label}
              label={item.tag}
              tone={item.color}
              className={
                idx === 0
                  ? 'lg:pr-8 space-y-3'
                  : idx === PRINCIPLES.length - 1
                  ? 'lg:pl-8 space-y-3'
                  : 'lg:px-8 space-y-3'
              }
            >
              <p
                className="font-display text-4xl sm:text-5xl font-bold tracking-[-0.04em] leading-none"
                style={{ color: item.color }}
              >
                {item.value}
              </p>
              <p className="font-mono text-[13px] uppercase tracking-[0.14em] text-[var(--lp-ink)] pt-2">
                {item.label}
              </p>
              <p className="text-[15.5px] leading-[1.62] text-[var(--lp-ink-secondary)]">
                {item.note}
              </p>
            </ReticleItem>
          ))}
        </ReticleGroup>
      </div>
    </section>
  )
}
