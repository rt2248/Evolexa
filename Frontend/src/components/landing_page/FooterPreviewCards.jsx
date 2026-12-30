import React from 'react'

/**
 * Miniature, theme-aware UI previews mirroring each real Evolexa route.
 * Shown inside Footer's floating spring preview card by default, and
 * automatically replaced whenever a real screenshot URL is set via `image`.
 */
function MiniShell({ theme, activeIndex = 0, children }) {
  const isLight = theme === 'light'
  const bg = isLight ? '#F5F6F8' : '#090B0F'
  const sidebar = isLight ? '#ECEFF3' : '#101319'
  const line = isLight ? 'rgba(23,25,30,0.09)' : 'rgba(255,255,255,0.08)'
  const accent = isLight ? '#946B00' : '#FDE047'
  const muted = isLight ? 'rgba(23,25,30,0.18)' : 'rgba(255,255,255,0.18)'

  return (
    <div
      className="w-full h-full flex overflow-hidden font-sans select-none"
      style={{ background: bg, color: isLight ? '#17191E' : '#F5F5F5' }}
    >
      {/* Compact Sidebar Rail */}
      <div
        className="w-8 shrink-0 py-2.5 flex flex-col items-center gap-2 border-r"
        style={{ background: sidebar, borderColor: line }}
      >
        <span className="w-3.5 h-3.5 rounded-[4px]" style={{ background: accent }} />
        <div className="mt-1.5 flex flex-col gap-1.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="w-3.5 h-3.5 rounded-[5px]"
              style={{
                background: i === activeIndex ? accent : muted,
                opacity: i === activeIndex ? 1 : 0.45,
              }}
            />
          ))}
        </div>
      </div>

      {/* Content Canvas */}
      <div className="flex-1 min-w-0 p-3 flex flex-col gap-2.5 overflow-hidden">
        {children}
      </div>
    </div>
  )
}

function getPalette(theme) {
  const isLight = theme === 'light'
  return {
    isLight,
    surface: isLight ? '#FFFFFF' : '#13171E',
    subtle: isLight ? '#ECEFF3' : '#181D26',
    line: isLight ? 'rgba(23,25,30,0.10)' : 'rgba(255,255,255,0.09)',
    ink: isLight ? '#17191E' : '#F5F5F5',
    sec: isLight ? '#545D68' : '#9AA3AF',
    brand: isLight ? '#946B00' : '#FDE047',
    cyan: isLight ? '#087FAD' : '#76D9F5',
    green: isLight ? '#14875F' : '#22C55E',
    coral: isLight ? '#C93A43' : '#F05B61',
  }
}

export function renderFooterPreview(id, theme = 'dark') {
  const p = getPalette(theme)

  switch (id) {
    case 'dashboard':
      return (
        <MiniShell theme={theme} activeIndex={0}>
          {/* KPI Row */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { k: 'Active', v: '12', c: p.cyan },
              { k: 'Interviews', v: '04', c: p.brand },
              { k: 'Offers', v: '02', c: p.green },
            ].map((m) => (
              <div
                key={m.k}
                className="rounded-md px-2 py-1.5 border"
                style={{ background: p.surface, borderColor: p.line }}
              >
                <div className="text-[7px] font-mono uppercase" style={{ color: p.sec }}>
                  {m.k}
                </div>
                <div className="text-[12px] font-display font-bold leading-tight" style={{ color: m.c }}>
                  {m.v}
                </div>
              </div>
            ))}
          </div>
          {/* Mini Kanban Columns */}
          <div className="flex-1 grid grid-cols-3 gap-1.5 min-h-0">
            {[
              { h: 'Applied', c: p.cyan, n: 3 },
              { h: 'Interview', c: p.brand, n: 2 },
              { h: 'Offer', c: p.green, n: 1 },
            ].map((col) => (
              <div
                key={col.h}
                className="rounded-md p-1.5 flex flex-col gap-1 border"
                style={{ background: p.subtle, borderColor: p.line }}
              >
                <div className="flex items-center gap-1 text-[7px] font-mono uppercase" style={{ color: p.sec }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: col.c }} />
                  {col.h}
                </div>
                {Array.from({ length: col.n }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-[4px] p-1.5 border space-y-1"
                    style={{ background: p.surface, borderColor: p.line }}
                  >
                    <div className="h-1.5 w-3/4 rounded-full" style={{ background: p.ink, opacity: 0.72 }} />
                    <div className="h-1 w-1/2 rounded-full" style={{ background: col.c, opacity: 0.75 }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </MiniShell>
      )

    case 'jobsearch':
      return (
        <MiniShell theme={theme} activeIndex={1}>
          {/* Search Input */}
          <div
            className="h-6 rounded-md px-2 flex items-center justify-between border text-[8px] font-mono"
            style={{ background: p.surface, borderColor: p.line, color: p.sec }}
          >
            <span>Search roles, stack...</span>
            <span className="px-1.5 py-0.5 rounded text-[7px]" style={{ background: p.brand, color: p.isLight ? '#FFF' : '#000' }}>
              Fit
            </span>
          </div>
          {/* Scored Listings */}
          <div className="flex-1 flex flex-col gap-1.5">
            {[
              { role: 'Staff Infra Eng', co: 'Kestrel', score: '94%', c: p.brand, w: '94%' },
              { role: 'Sr Frontend Eng', co: 'Northstar', score: '91%', c: p.brand, w: '91%' },
              { role: 'Platform Eng', co: 'Meridian', score: '86%', c: p.cyan, w: '86%' },
              { role: 'Product Eng', co: 'Fieldnote', score: '79%', c: p.cyan, w: '79%' },
            ].map((row) => (
              <div
                key={row.role}
                className="rounded-md px-2 py-1.5 flex items-center justify-between gap-2 border"
                style={{ background: p.surface, borderColor: p.line }}
              >
                <div className="min-w-0">
                  <div className="text-[8.5px] font-display font-bold truncate" style={{ color: p.ink }}>
                    {row.role}
                  </div>
                  <div className="text-[7px] font-mono" style={{ color: p.sec }}>
                    {row.co}
                  </div>
                </div>
                <div className="w-12 shrink-0 space-y-0.5 text-right">
                  <div className="text-[7.5px] font-mono font-bold" style={{ color: row.c }}>
                    {row.score}
                  </div>
                  <div className="h-1 rounded-full overflow-hidden" style={{ background: p.line }}>
                    <div className="h-full rounded-full" style={{ width: row.w, background: row.c }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </MiniShell>
      )

    case 'applications':
      return (
        <MiniShell theme={theme} activeIndex={2}>
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-display font-bold" style={{ color: p.ink }}>
              Applications
            </span>
            <span className="text-[7px] font-mono uppercase px-1.5 py-0.5 rounded" style={{ background: p.subtle, color: p.sec }}>
              List · 07 Stages
            </span>
          </div>
          <div
            className="flex-1 rounded-md border overflow-hidden divide-y"
            style={{ background: p.surface, borderColor: p.line }}
          >
            {[
              { co: 'Northstar Labs', st: 'Interview', c: p.brand, d: 'Thu' },
              { co: 'Kestrel Cloud', st: 'Offer', c: p.green, d: 'Today' },
              { co: 'Meridian Sys', st: 'OA', c: p.cyan, d: '2d' },
              { co: 'Fieldnote', st: 'Applied', c: p.cyan, d: '5d' },
              { co: 'Alder Health', st: 'Saved', c: p.sec, d: '1w' },
            ].map((item) => (
              <div
                key={item.co}
                className="px-2.5 py-2 flex items-center justify-between text-[8px]"
                style={{ borderColor: p.line }}
              >
                <span className="font-display font-semibold truncate" style={{ color: p.ink }}>
                  {item.co}
                </span>
                <div className="flex items-center gap-2 shrink-0 font-mono">
                  <span className="font-semibold" style={{ color: item.c }}>
                    {item.st}
                  </span>
                  <span style={{ color: p.sec }}>{item.d}</span>
                </div>
              </div>
            ))}
          </div>
        </MiniShell>
      )

    case 'insights':
      return (
        <MiniShell theme={theme} activeIndex={3}>
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-display font-bold" style={{ color: p.ink }}>
              Insights
            </span>
            <div className="flex gap-1 text-[6.5px] font-mono">
              <span className="px-1.5 py-0.5 rounded" style={{ background: p.brand, color: p.isLight ? '#FFF' : '#000' }}>90d</span>
              <span className="px-1.5 py-0.5 rounded" style={{ background: p.subtle, color: p.sec }}>All</span>
            </div>
          </div>
          {/* Funnel Bars */}
          <div className="rounded-md p-2.5 border space-y-1.5" style={{ background: p.surface, borderColor: p.line }}>
            {[
              { l: 'Tracked', w: '100%', c: p.sec },
              { l: 'Applied', w: '74%', c: p.cyan },
              { l: 'Interview', w: '36%', c: p.brand },
              { l: 'Offer', w: '16%', c: p.green },
            ].map((b) => (
              <div key={b.l} className="flex items-center gap-2">
                <span className="w-11 text-[7px] font-mono" style={{ color: p.sec }}>{b.l}</span>
                <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: p.line }}>
                  <div className="h-full rounded-full" style={{ width: b.w, background: b.c }} />
                </div>
              </div>
            ))}
          </div>
          {/* Trend Line */}
          <div className="flex-1 rounded-md p-2 border flex items-end" style={{ background: p.surface, borderColor: p.line }}>
            <svg viewBox="0 0 220 44" className="w-full h-10" aria-hidden="true">
              <path
                d="M4 36 L40 28 L76 31 L112 20 L148 22 L184 12 L216 8"
                fill="none"
                stroke={p.brand}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="216" cy="8" r="3" fill={p.brand} />
            </svg>
          </div>
        </MiniShell>
      )

    case 'strategist':
      return (
        <MiniShell theme={theme} activeIndex={4}>
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-display font-bold" style={{ color: p.ink }}>
              Career Strategist
            </span>
            <span className="text-[6.5px] font-mono uppercase" style={{ color: p.green }}>
              Opt-In · 2 On
            </span>
          </div>
          {/* Chat preview */}
          <div className="flex-1 space-y-1.5">
            <div className="ml-auto max-w-[78%] rounded-lg px-2 py-1.5 text-[7.5px]" style={{ background: p.subtle, color: p.ink }}>
              Prep me for Northstar round 2.
            </div>
            <div
              className="mr-auto max-w-[88%] rounded-lg px-2 py-1.5 border space-y-1 text-[7px]"
              style={{ background: p.surface, borderColor: p.line, color: p.sec }}
            >
              <div className="font-mono text-[6.5px]" style={{ color: p.brand }}>GROUNDED PLAN</div>
              <div className="h-1.5 w-full rounded-full" style={{ background: p.line }} />
              <div className="h-1.5 w-4/5 rounded-full" style={{ background: p.line }} />
            </div>
          </div>
          {/* Toggle Chips */}
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { n: 'Skills', on: true },
              { n: 'Resume', on: false },
            ].map((t) => (
              <div
                key={t.n}
                className="rounded-md px-2 py-1 border flex items-center justify-between text-[7px] font-mono"
                style={{ background: p.surface, borderColor: p.line, color: p.sec }}
              >
                <span>{t.n}</span>
                <span
                  className="w-4 h-2 rounded-full relative inline-block"
                  style={{ background: t.on ? p.brand : p.line }}
                >
                  <span
                    className="absolute top-[1px] w-1.5 h-1.5 rounded-full"
                    style={{
                      background: t.on ? (p.isLight ? '#FFF' : '#000') : '#FFF',
                      left: t.on ? '9px' : '1px',
                    }}
                  />
                </span>
              </div>
            ))}
          </div>
        </MiniShell>
      )

    case 'network':
      return (
        <MiniShell theme={theme} activeIndex={4}>
          <span className="text-[9.5px] font-display font-bold" style={{ color: p.ink }}>
            Network
          </span>
          <div className="flex-1 flex flex-col gap-1.5">
            {[
              { n: 'Priya Menon', r: 'Northstar · Staff Eng', s: 'Referral', c: p.green },
              { n: 'Daniel Ortiz', r: 'Meridian · Recruiter', s: 'Follow up', c: p.brand },
              { n: 'Ananya Rao', r: 'Fieldnote · Lead', s: 'Intro', c: p.cyan },
            ].map((c) => (
              <div
                key={c.n}
                className="rounded-md px-2 py-2 border flex items-center justify-between gap-2"
                style={{ background: p.surface, borderColor: p.line }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center font-mono text-[7px] font-bold"
                    style={{ background: p.subtle, color: c.c }}
                  >
                    {c.n[0]}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[8px] font-display font-bold truncate" style={{ color: p.ink }}>{c.n}</div>
                    <div className="text-[6.5px] font-mono truncate" style={{ color: p.sec }}>{c.r}</div>
                  </div>
                </div>
                <span className="text-[7px] font-mono font-semibold shrink-0" style={{ color: c.c }}>{c.s}</span>
              </div>
            ))}
          </div>
        </MiniShell>
      )

    case 'profile':
      return (
        <MiniShell theme={theme} activeIndex={4}>
          <div
            className="rounded-md p-2.5 border flex items-center gap-2.5"
            style={{ background: p.surface, borderColor: p.line }}
          >
            <div className="w-8 h-8 rounded-full shrink-0" style={{ background: p.brand, opacity: 0.9 }} />
            <div className="min-w-0 space-y-1 flex-1">
              <div className="h-2 w-24 rounded-full" style={{ background: p.ink, opacity: 0.85 }} />
              <div className="h-1.5 w-16 rounded-full" style={{ background: p.sec, opacity: 0.55 }} />
            </div>
            <span className="font-mono text-[8px] font-bold" style={{ color: p.green }}>88%</span>
          </div>
          <div className="flex-1 grid grid-cols-2 gap-1.5">
            <div className="rounded-md p-2 border space-y-1.5" style={{ background: p.surface, borderColor: p.line }}>
              <div className="text-[6.5px] font-mono uppercase" style={{ color: p.sec }}>Resume PDF</div>
              <div className="h-1.5 w-4/5 rounded-full" style={{ background: p.cyan }} />
              <div className="h-1.5 w-2/3 rounded-full" style={{ background: p.line }} />
            </div>
            <div className="rounded-md p-2 border space-y-1.5" style={{ background: p.surface, borderColor: p.line }}>
              <div className="text-[6.5px] font-mono uppercase" style={{ color: p.sec }}>Surface</div>
              <div className="flex gap-1 pt-0.5">
                <span className="h-4 flex-1 rounded bg-[#0B0D11] border" style={{ borderColor: p.brand }} />
                <span className="h-4 flex-1 rounded bg-[#F5F6F8] border" style={{ borderColor: p.line }} />
              </div>
            </div>
          </div>
        </MiniShell>
      )

    case 'docs':
      return (
        <div
          className="w-full h-full flex overflow-hidden select-none"
          style={{ background: p.isLight ? '#F5F6F8' : '#080A0D', color: p.ink }}
        >
          <div className="w-16 shrink-0 p-2.5 border-r space-y-1.5" style={{ borderColor: p.line, background: p.subtle }}>
            <div className="text-[7px] font-mono uppercase font-bold" style={{ color: p.brand }}>Docs</div>
            {['Start', 'Search', 'Pipeline', 'Insights', 'AI'].map((s, i) => (
              <div
                key={s}
                className="text-[7px] font-sans py-0.5"
                style={{ color: i === 2 ? p.ink : p.sec, fontWeight: i === 2 ? 700 : 400 }}
              >
                {s}
              </div>
            ))}
          </div>
          <div className="flex-1 p-3 space-y-2">
            <div className="text-[6.5px] font-mono uppercase" style={{ color: p.brand }}>Reference · 06 Guides</div>
            <div className="text-[11px] font-display font-bold leading-tight">Evolexa Docs</div>
            <div className="space-y-1 pt-1">
              <div className="h-1.5 w-full rounded-full" style={{ background: p.line }} />
              <div className="h-1.5 w-11/12 rounded-full" style={{ background: p.line }} />
              <div className="h-1.5 w-4/5 rounded-full" style={{ background: p.line }} />
            </div>
            <div className="rounded-md p-2 border mt-2 space-y-1" style={{ background: p.surface, borderColor: p.line }}>
              <div className="h-1.5 w-1/3 rounded-full" style={{ background: p.cyan }} />
              <div className="h-1.5 w-2/3 rounded-full" style={{ background: p.line }} />
            </div>
          </div>
        </div>
      )

    case 'login':
    case 'signup':
      return (
        <div
          className="w-full h-full grid grid-cols-12 overflow-hidden select-none"
          style={{ background: p.isLight ? '#F5F6F8' : '#050608', color: p.ink }}
        >
          <div
            className="col-span-5 p-3 flex flex-col justify-between border-r"
            style={{
              background: p.isLight ? '#ECEFF3' : '#0B0E13',
              borderColor: p.line,
            }}
          >
            <span className="w-4 h-4 rounded-[4px]" style={{ background: p.brand }} />
            <div className="space-y-1">
              <div className="text-[9px] font-display font-bold leading-tight">
                {id === 'login' ? 'Welcome back.' : 'Start free.'}
              </div>
              <div className="h-1 w-10 rounded-full" style={{ background: p.brand }} />
            </div>
          </div>
          <div className="col-span-7 p-3.5 flex flex-col justify-center gap-2">
            <div className="h-5 rounded border px-2 flex items-center text-[7px] font-mono" style={{ background: p.surface, borderColor: p.line, color: p.sec }}>
              you@domain.com
            </div>
            <div className="h-5 rounded border px-2 flex items-center text-[7px] font-mono" style={{ background: p.surface, borderColor: p.line, color: p.sec }}>
              ••••••••
            </div>
            {id === 'signup' && (
              <div className="h-5 rounded border px-2 flex items-center text-[7px] font-mono" style={{ background: p.surface, borderColor: p.line, color: p.sec }}>
                Target role
              </div>
            )}
            <div
              className="h-5 rounded flex items-center justify-center text-[7.5px] font-display font-bold mt-0.5"
              style={{ background: p.brand, color: p.isLight ? '#FFF' : '#000' }}
            >
              {id === 'login' ? 'Sign in' : 'Create account'}
            </div>
          </div>
        </div>
      )

    default:
      return (
        <div
          className="w-full h-full flex items-center justify-center font-mono text-[9px]"
          style={{ background: p.surface, color: p.sec }}
        >
          Preview
        </div>
      )
  }
}
