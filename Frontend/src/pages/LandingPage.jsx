import React, { useEffect, useRef } from 'react'
import NavBar from '../components/landing_page/NavBar'
import Hero from '../components/landing_page/Hero'
import HeroProductPreview from '../components/landing_page/HeroProductPreview'
import LiveSearchShowcase from '../components/landing_page/LiveSearchShowcase'
import WorkflowStageSection from '../components/landing_page/WorkflowStageSection'
import ArchitectureVisualSection from '../components/landing_page/ArchitectureVisualSection'
import CreateApplicationCTA from '../components/landing_page/CreateApplicationCTA'
import Footer from '../components/landing_page/Footer'
import AmbientBackdrop from '../components/shared/AmbientBackdrop'
import useAppTheme from '../hooks/useAppTheme'
import './landing-page.css'

export default function LandingPage() {
  const { theme } = useAppTheme()
  const rootRef = useRef(null)

  // Smooth scroll-triggered reveal across all landing bands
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
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    )

    items.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={rootRef} className="landing-page relative animate-route-enter" data-theme={theme}>
      <AmbientBackdrop variant="landing" />
      <NavBar />
      <main className="relative z-10">
        <Hero theme={theme} />
        <HeroProductPreview />
        <LiveSearchShowcase />
        <WorkflowStageSection />
        <ArchitectureVisualSection theme={theme} />
        <CreateApplicationCTA />
      </main>
      <Footer />
    </div>
  )
}
