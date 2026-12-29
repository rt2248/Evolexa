import React from 'react'

const PRINCIPLES = [
  {
    value: '07',
    label: 'Pipeline stages',
    note: 'Saved through Offer, Accepted, or Rejected with linear history.',
    color: 'var(--lp-brand)',
  },
  {
    value: '0–100',
    label: 'Deterministic fit',
    note: 'Repeatable weighted scoring you can audit on every role.',
    color: 'var(--lp-cyan)',
  },
  {
    value: '0',
    label: 'Default AI shares',
    note: 'Context switches stay off until you grant access per prompt.',
    color: 'var(--lp-green)',
  },
  {
    value: '2',
    label: 'Native surfaces',
    note: 'Obsidian Glass and Solar Frost engineered with equal contrast.',
    color: 'var(--lp-ink)',
  },
]

export default function PrinciplesSection() {
  return (
    <section
      aria-label="Core engineering principles"
      className="lp-reveal relative py-20 lg:py-24 border-t border-[var(--lp-line)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-0 lg:divide-x divide-[var(--lp-line)]">
          {PRINCIPLES.map((item, idx) => (
            <div
              key={item.label}
              className={
                idx === 0
                  ? 'lg:pr-8 space-y-2'
                  : idx === PRINCIPLES.length - 1
                  ? 'lg:pl-8 space-y-2'
                  : 'lg:px-8 space-y-2'
              }
            >
              <p
                className="font-display text-4xl sm:text-5xl font-bold tracking-[-0.04em] leading-none"
                style={{ color: item.color }}
              >
                {item.value}
              </p>
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-ink)] pt-2">
                {item.label}
              </p>
              <p className="text-sm leading-relaxed text-[var(--lp-ink-secondary)]">
                {item.note}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
