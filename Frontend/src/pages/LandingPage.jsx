import React, { useEffect, useRef } from 'react'
import NavBar from '../components/landing_page/NavBar'
import Hero from '../components/landing_page/Hero'
import WorkspaceShowcase from '../components/landing_page/WorkspaceShowcase'
import CapabilitiesBento from '../components/landing_page/CapabilitiesBento'
import ArchitectureSection from '../components/landing_page/ArchitectureSection'
import PrinciplesSection from '../components/landing_page/PrinciplesSection'
import CreateApplicationCTA from '../components/landing_page/CreateApplicationCTA'
import Footer from '../components/landing_page/Footer'
import useAppTheme from '../hooks/useAppTheme'
import './landing-page.css'

export default function LandingPage() {
  const { theme } = useAppTheme()
  const rootRef = useRef(null)
  const progressRef = useRef(null)

  // Smooth scroll-triggered reveal across all landing chapters
  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined

    const items = root.querySelectorAll('.lp-reveal')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach((el) => el.classList.add('lp-in-view'))
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('lp-in-view')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.01, rootMargin: '0px 0px -16px 0px' }
    )

    items.forEach((el) => observer.observe(el))

    const revealHashTarget = () => {
      const id = window.location.hash.replace(/^#/, '')
      if (!id) return
      const target = root.querySelector(`#${CSS.escape(id)}`)
      if (!target) return
      target.querySelectorAll('.lp-reveal').forEach((el) => {
        el.classList.add('lp-in-view')
        observer.unobserve(el)
      })
    }

    revealHashTarget()
    window.addEventListener('hashchange', revealHashTarget)

    return () => {
      window.removeEventListener('hashchange', revealHashTarget)
      observer.disconnect()
    }
  }, [])

  // Whisper-thin reading progress hairline pinned to the top viewport edge
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    let raf = 0

    const update = () => {
      raf = 0
      const el = progressRef.current
      if (!el) return
      const doc = document.documentElement
      const max = doc.scrollHeight - window.innerHeight
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
      el.style.transform = `scaleX(${ratio})`
    }

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <div ref={rootRef} className="landing-page relative animate-route-enter" data-theme={theme}>
      <div
        ref={progressRef}
        aria-hidden="true"
        className="lp-scroll-rail fixed top-0 left-0 right-0 h-[2px] z-[60] pointer-events-none origin-left"
      />
      <NavBar />
      <main className="relative z-10">
        <Hero theme={theme} />
        <WorkspaceShowcase />
        <CapabilitiesBento />
        <ArchitectureSection theme={theme} />
        <PrinciplesSection />
        <CreateApplicationCTA />
      </main>
      <Footer />
    </div>
  )
}
