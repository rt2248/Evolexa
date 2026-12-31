import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import BrandLogo from '../shared/BrandLogo'
import HoverImageLinks from './HoverImageLinks'
import PreviewGateModal from './PreviewGateModal'

const PREVIEW_IMAGES = {
  dashboard: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722462/dashboard.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722799/dashboard_l.jpg',
  },
  jobsearch: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722463/jobsearch.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722802/jobsearch_l.jpg',
  },
  applications: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722462/applications.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722799/applications_l.jpg',
  },
  insights: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722462/insights.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722800/insights_l.jpg',
  },
  strategist: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722462/strategist.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722807/strategist_l.jpg',
  },
  network: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722465/network.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722801/network_l.jpg',
  },
  profile: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722463/profile.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722800/profile_l.jpg',
  },
  docs: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722463/docs.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722799/docs_l.jpg',
  },
  login: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722463/login.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722800/login_l.jpg',
  },
  signup: {
    dark: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722464/signup.jpg',
    light: 'https://res.cloudinary.com/sfgdruev/image/upload/v1798722803/signup_l.jpg',
  },
}

function hasValidSession() {
  try {
    const token = localStorage.getItem('token')
    if (!token) return false
    const parts = token.split('.')
    if (parts.length !== 3) return false
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    return Boolean(payload?.exp && payload.exp * 1000 > Date.now())
  } catch {
    return false
  }
}

const FOOTER_GROUPS = [
  {
    title: 'Workspace',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        to: '/dashboard',
        protected: true,
        images: PREVIEW_IMAGES.dashboard,
        ctaTitle: 'Your pipeline, always one glance away.',
        ctaBody: 'Sign up free to track every opportunity across seven stages with live priority signals.',
      },
      {
        id: 'jobsearch',
        label: 'Job Search',
        to: '/jobsearch',
        protected: true,
        images: PREVIEW_IMAGES.jobsearch,
        ctaTitle: 'Unlock personalized compatibility scores.',
        ctaBody: 'Create a free account and add your skills to reveal repeatable 0–100 match rankings across every listing.',
      },
      {
        id: 'applications',
        label: 'Applications',
        to: '/applications',
        protected: true,
        images: PREVIEW_IMAGES.applications,
        ctaTitle: 'Every application, on the record.',
        ctaBody: 'Keep stage changes, deadlines, notes, and attached resume context organized in one clean ledger.',
      },
      {
        id: 'insights',
        label: 'Insights',
        to: '/insights',
        protected: true,
        images: PREVIEW_IMAGES.insights,
        ctaTitle: 'See where applications convert—or stall.',
        ctaBody: 'Track 30-day, 90-day, and all-time funnels alongside automatic 14-day stale-role alerts.',
      },
    ],
  },
  {
    title: 'Platform',
    items: [
      {
        id: 'strategist',
        label: 'Strategist',
        to: '/career-strategist',
        protected: true,
        images: PREVIEW_IMAGES.strategist,
        ctaTitle: 'Coaching grounded strictly in your data.',
        ctaBody: 'Every data category defaults to off—approve only what you want Career Strategist to read.',
      },
      {
        id: 'network',
        label: 'Network',
        to: '/network',
        protected: true,
        images: PREVIEW_IMAGES.network,
        ctaTitle: 'Network workspace (coming soon).',
        ctaBody: 'Create your free account for pipeline tracking, fit scoring, and insights today—contact and referral linking is planned next.',
      },
      {
        id: 'profile',
        label: 'Profile',
        to: '/profile',
        protected: true,
        images: PREVIEW_IMAGES.profile,
        ctaTitle: 'Build your profile once. Score every role.',
        ctaBody: 'Store your skills, work history, and resume PDF to power matching and strategy.',
      },
      {
        id: 'docs',
        label: 'Documentation',
        to: '/docs',
        protected: false,
        images: PREVIEW_IMAGES.docs,
      },
    ],
  },
  {
    title: 'Account',
    items: [
      { id: 'login', label: 'Sign in', to: '/login', protected: false, images: PREVIEW_IMAGES.login },
      { id: 'signup', label: 'Create account', to: '/signup', protected: false, images: PREVIEW_IMAGES.signup },
    ],
  },
]

export default function Footer() {
  const year = new Date().getFullYear()
  const [previewId, setPreviewId] = useState(null)

  const previewableItems = useMemo(
    () => FOOTER_GROUPS.flatMap((g) => g.items).filter((item) => item.protected),
    []
  )

  const handleLinkClick = (item) => {
    if (item.protected && !hasValidSession()) {
      setPreviewId(item.id)
      return true
    }
    return false
  }

  return (
    <footer className="relative border-t border-[var(--lp-line)] pt-20 sm:pt-24 pb-12 sm:pb-14">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
        {/* Left Brand Column */}
        <div className="lg:col-span-3 space-y-4 max-w-xs">
          <Link to="/" aria-label="Evolexa Home" className="inline-flex items-center">
            <BrandLogo variant="wordmark" className="h-[23px]" />
          </Link>
          <p className="text-[15px] leading-[1.68] text-[var(--lp-ink-secondary)]">
            A calm workspace for job discovery, application tracking, and career strategy.
          </p>
          <p className="font-mono text-xs text-[var(--lp-ink-muted)] pt-1">
            {year} Evolexa
          </p>
        </div>

        {/* Right Horizontal 3-Column Interactive Hover Preview Directory */}
        <div className="lg:col-span-9">
          <HoverImageLinks
            groups={FOOTER_GROUPS}
            width={320}
            height={200}
            stiffness={160}
            damping={22}
            tilt={10}
            onItemClick={handleLinkClick}
          />
        </div>
      </div>

      {/* Quiet oversized editorial brand watermark */}
      <div
        aria-hidden="true"
        className="max-w-7xl mx-auto px-5 sm:px-8 mt-20 sm:mt-24 flex justify-center pointer-events-none select-none"
      >
        <BrandLogo
          variant="wordmark"
          alt=""
          className="h-16 sm:h-24 md:h-32 lg:h-36 opacity-[0.055]"
        />
      </div>

      {/* Interactive Workspace Preview Lightbox for logged-out visitors */}
      <PreviewGateModal
        items={previewableItems}
        activeId={previewId}
        onSelect={setPreviewId}
        onClose={() => setPreviewId(null)}
      />
    </footer>
  )
}
