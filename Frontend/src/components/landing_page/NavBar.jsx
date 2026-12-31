import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import BrandLogo from '../shared/BrandLogo'
import ThemeToggleButton from '../shared/ThemeToggleButton'

const NAV_LINKS = [
  { label: 'Workspace', href: '#workspace', external: false },
  { label: 'Features', href: '#features', external: false },
  { label: 'Architecture', href: '#architecture', external: false },
  { label: 'Docs', href: '/docs', external: true },
]

export default function NavBar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY
      setScrolled((prev) => (prev ? y > 16 : y > 36))
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  const isFloating = scrolled && !mobileMenuOpen

  const handleAnchorClick = (e, href) => {
    const targetId = href.replace(/^#/, '')
    const target = document.getElementById(targetId)
    if (!target) return
    e.preventDefault()
    target.querySelectorAll('.lp-reveal').forEach((el) => el.classList.add('lp-in-view'))
    window.history.replaceState(null, '', href)
    target.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  return (
    <header
      className={`lp-nav-shell fixed top-0 inset-x-0 z-50 pointer-events-none ${
        isFloating ? 'is-floating' : ''
      }`}
    >
      <nav
        aria-label="Main Navigation"
        className={`lp-nav pointer-events-auto mx-auto ${
          isFloating ? 'lp-nav-floating' : mobileMenuOpen ? 'lp-nav-scrolled' : ''
        }`}
      >
        <div className="lp-nav-inner mx-auto flex items-center justify-between gap-6">
          {/* Brand Wordmark */}
          <Link
            to="/"
            aria-label="Evolexa Home"
            className="inline-flex items-center shrink-0 rounded-sm"
          >
            <BrandLogo variant="wordmark" className="h-5 sm:h-[21px]" />
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-5 lg:gap-8 text-[14px] lg:text-[14.5px] font-medium whitespace-nowrap">
            {NAV_LINKS.map((item) =>
              item.external ? (
                <Link key={item.label} to={item.href} className="lp-nav-link">
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={(e) => handleAnchorClick(e, item.href)}
                  className="lp-nav-link"
                >
                  {item.label}
                </a>
              )
            )}
          </div>

          {/* Desktop Actions */}
          <div className="hidden md:flex items-center gap-3 lg:gap-5 shrink-0 whitespace-nowrap">
            <ThemeToggleButton className="w-9 h-9" />
            <Link to="/login" className="lp-nav-link text-[14px] lg:text-[14.5px] font-medium whitespace-nowrap">
              Sign in
            </Link>
            <Link
              to="/signup"
              className="lp-btn-primary lp-nav-cta inline-flex items-center h-9 px-3.5 lg:px-4 text-[13.5px] lg:text-[14px] whitespace-nowrap"
            >
              Start free
            </Link>
          </div>

          {/* Mobile Controls */}
          <div className="flex md:hidden items-center gap-2">
            <ThemeToggleButton className="w-9 h-9" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="p-2 -mr-2 bg-transparent text-[var(--lp-ink)] transition-transform duration-200 hover:scale-115 cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7h16M4 12h16M4 17h11" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[var(--lp-line)] px-5 py-6 flex flex-col gap-5 bg-[var(--lp-bg)]">
            <div className="flex flex-col gap-4">
              {NAV_LINKS.map((item) =>
                item.external ? (
                  <Link
                    key={item.label}
                    to={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="font-display text-lg font-medium text-[var(--lp-ink-secondary)] hover:text-[var(--lp-ink)]"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.label}
                    href={item.href}
                    onClick={(e) => {
                      setMobileMenuOpen(false)
                      handleAnchorClick(e, item.href)
                    }}
                    className="font-display text-lg font-medium text-[var(--lp-ink-secondary)] hover:text-[var(--lp-ink)]"
                  >
                    {item.label}
                  </a>
                )
              )}
            </div>

            <div className="pt-4 border-t border-[var(--lp-line)] flex items-center gap-3">
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="lp-btn-ghost flex-1 h-11 rounded-lg inline-flex items-center justify-center text-sm"
              >
                Sign in
              </Link>
              <Link
                to="/signup"
                onClick={() => setMobileMenuOpen(false)}
                className="lp-btn-primary flex-1 h-11 rounded-lg inline-flex items-center justify-center text-sm"
              >
                Start free
              </Link>
            </div>
          </div>
        )}
      </nav>
    </header>
  )
}
