import React from 'react'
import { Link } from 'react-router-dom'
import { ReticleGroup, ReticleItem } from './DirectionReticle'

/**
 * SectionIntro — Evolexa-native editorial chapter header.
 * Spacious display typography, Solar -> Cyan italic accent, hairline rule,
 * and three crisp context notes introducing the interactive stage below.
 */
export default function SectionIntro({
  index,
  eyebrow,
  heading,
  accent,
  description,
  docLink,
  notes = [],
}) {
  return (
    <div className="space-y-12 lg:space-y-16">
      {/* Upper Header Row: Chapter Index + Monumental Heading + Lead Context */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-end">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-center gap-3.5 font-mono text-[13px] uppercase tracking-[0.18em]">
            {index && (
              <span className="text-[var(--lp-ink-muted)]">{index}</span>
            )}
            {index && eyebrow && (
              <span aria-hidden="true" className="w-7 h-px bg-[var(--lp-line-strong)]" />
            )}
            {eyebrow && (
              <span className="text-[var(--lp-brand)] font-medium">{eyebrow}</span>
            )}
          </div>

          <h2 className="font-display text-4xl sm:text-5xl lg:text-[58px] font-bold tracking-[-0.038em] leading-[1.06] text-[var(--lp-ink)]">
            {heading}{' '}
            {accent && (
              <span className="lp-italic-accent inline-block">{accent}</span>
            )}
          </h2>

          <div aria-hidden="true" className="lp-chapter-rule" />
        </div>

        {(description || docLink) && (
          <div className="lg:col-span-5 space-y-5 lg:pb-1.5">
            {description && (
              <p className="text-[17px] sm:text-[18.5px] leading-[1.68] text-[var(--lp-ink-secondary)] max-w-md lg:ml-auto lg:text-right">
                {description}
              </p>
            )}

            {docLink && (
              <div className="flex lg:justify-end">
                <Link
                  to={docLink.to}
                  className="font-mono text-[13px] uppercase tracking-[0.14em] text-[var(--lp-ink-muted)] hover:text-[var(--lp-brand)] transition-colors"
                >
                  {docLink.label}
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lower Context Strip: Spacious 3-column hairline notes with direction-aware reticle */}
      {notes.length > 0 && (
        <ReticleGroup
          padX={14}
          padY={12}
          labelPosition="bottom"
          className="pt-10 lg:pt-12 border-t border-[var(--lp-line)] grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-14"
        >
          {notes.map((note, idx) => (
            <ReticleItem
              key={note.title}
              label={note.tag ? `${index ? `${index}.${idx + 1}` : `0${idx + 1}`} · ${note.tag}` : `${index ? `${index}.${idx + 1}` : `0${idx + 1}`}`}
              tone={idx === 1 ? 'var(--lp-cyan)' : idx === 2 ? 'var(--lp-green)' : 'var(--lp-brand)'}
              className="pl-5 lg:pl-6 border-l border-[var(--lp-line-strong)] space-y-2.5"
            >
              <h3 className="font-display text-[17.5px] sm:text-[19px] font-semibold tracking-tight text-[var(--lp-ink)]">
                {note.title}
              </h3>
              <p className="text-[15.5px] sm:text-[16px] leading-[1.65] text-[var(--lp-ink-secondary)]">
                {note.description}
              </p>
            </ReticleItem>
          ))}
        </ReticleGroup>
      )}
    </div>
  )
}
