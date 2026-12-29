import React, { useEffect, useRef } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import BrandLogo from "../shared/BrandLogo";
import StarField from "../signup_page/StarField";
import WelcomeLine from "../signup_page/WelcomeLine";
import ThemeToggleButton from "../shared/ThemeToggleButton";
import AmbientBackdrop from "../shared/AmbientBackdrop";
import useAppTheme from "../../hooks/useAppTheme";
import arrowBack from "../../assets/icons/navigation/arrow-back.svg";
import "../../pages/auth/auth-page.css";

const AUTH_ORDER = {
  "/login": 0,
  "/signup": 1,
};

/**
 * Persistent split-screen shell shared across /login and /signup.
 * Keeps the branding column, StarField, and AmbientBackdrop stationary while
 * the right-hand auth card slides directionally between Login and Signup.
 */
export default function AuthLayout() {
  const { theme } = useAppTheme();
  const location = useLocation();
  const prevPathRef = useRef(null);

  const prevIdx =
    prevPathRef.current !== null && prevPathRef.current in AUTH_ORDER
      ? AUTH_ORDER[prevPathRef.current]
      : null;
  const currIdx = location.pathname in AUTH_ORDER ? AUTH_ORDER[location.pathname] : 0;

  let motionClass = "auth-card-enter-fresh";
  if (prevIdx !== null && prevIdx !== currIdx) {
    motionClass = currIdx > prevIdx ? "auth-card-enter-forward" : "auth-card-enter-backward";
  }

  useEffect(() => {
    prevPathRef.current = location.pathname;
  }, [location.pathname]);

  return (
    <div
      className="auth-page bg-black min-h-screen text-ink font-body flex flex-col lg:flex-row w-full overflow-x-hidden relative animate-route-enter"
      data-theme={theme}
    >
      {/* Left Column — Persistent Desktop Branding Sidebar */}
      <aside className="hidden lg:flex lg:w-[38vw] xl:w-[35vw] shrink-0 auth-sidebar-bg min-h-screen flex-col justify-between p-8 xl:p-12 border-r border-border-subtle">
        <Link
          to="/"
          className="auth-home-link inline-flex items-center gap-2 max-w-fit py-1 font-display font-medium text-base text-ink-secondary"
        >
          <img src={arrowBack} className="auth-back-icon h-4 w-4" alt="" aria-hidden="true" /> Home
        </Link>
        <div className="my-auto py-12">
          <div className="flex flex-col gap-3">
            <div className="flex items-center">
              <BrandLogo variant="wordmark" className="h-8 xl:h-9" />
            </div>
            <span className="text-ink font-display font-bold text-2xl xl:text-3xl tracking-tight leading-snug mt-2">
              <WelcomeLine />
            </span>
          </div>
          <div className="mt-8 text-ink-secondary text-base xl:text-lg leading-relaxed max-w-md">
            A calm workspace for your applications, interviews, and next steps.
          </div>
        </div>
        <div className="border-t border-border-subtle pt-5 flex flex-col gap-3">
          <Link
            to="/docs"
            className="max-w-fit font-display font-semibold text-sm text-ink hover:text-brand transition-colors focus-visible:outline-none focus-visible:underline"
          >
            Documentation
          </Link>
          <nav
            aria-label="Documentation links"
            className="grid grid-cols-2 gap-x-6 gap-y-2 font-mono text-[13px] text-ink-secondary"
          >
            <Link
              to="/docs/getting-started"
              className="max-w-fit hover:text-brand transition-colors focus-visible:outline-none focus-visible:underline"
            >
              Quick Start
            </Link>
            <Link
              to="/docs/job-search/matching-engine"
              className="max-w-fit hover:text-brand transition-colors focus-visible:outline-none focus-visible:underline"
            >
              Match Scoring
            </Link>
            <Link
              to="/docs/career-strategist/privacy-and-consent"
              className="max-w-fit hover:text-brand transition-colors focus-visible:outline-none focus-visible:underline"
            >
              Privacy &amp; Consent
            </Link>
            <Link
              to="/docs/profile-and-security/resume-and-security"
              className="max-w-fit hover:text-brand transition-colors focus-visible:outline-none focus-visible:underline"
            >
              Account Security
            </Link>
          </nav>
        </div>
      </aside>

      {/* Right Column — Persistent Backdrop + Directional Auth Card Stage */}
      <main className="flex-1 min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-8 auth-form-bg relative overflow-y-auto overflow-x-hidden custom-scrollbar">
        <AmbientBackdrop variant="auth" />
        <StarField />

        <div className="hidden lg:block absolute top-6 right-6 z-20">
          <ThemeToggleButton />
        </div>

        {/* Mobile header */}
        <div className="lg:hidden w-full max-w-md flex items-center justify-between mb-6 z-10">
          <Link
            to="/"
            className="auth-home-link inline-flex items-center gap-1.5 py-1 text-sm font-display font-medium text-ink-secondary"
          >
            <img src={arrowBack} className="auth-back-icon h-4 w-4" alt="" aria-hidden="true" /> Home
          </Link>
          <div className="flex items-center gap-2">
            <BrandLogo variant="wordmark" className="h-[18px]" />
            <ThemeToggleButton />
          </div>
        </div>

        {/* Subtle directional transition wrapper (no loader on Login <-> Signup) */}
        <div
          key={location.pathname}
          className={`w-full flex flex-col items-center z-10 ${motionClass}`}
        >
          <Outlet />
        </div>
      </main>
    </div>
  );
}
