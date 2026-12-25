import BrandLogo from "../components/shared/BrandLogo";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AmbientBackdrop from "../components/shared/AmbientBackdrop";
import Button from "../components/shared/Button";
import ThemeToggleButton from "../components/shared/ThemeToggleButton";
import useAppTheme from "../hooks/useAppTheme";

function hasActiveSession() {
  try {
    const token = localStorage.getItem("token");
    if (!token) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1]));
    return Boolean(payload?.exp && payload.exp * 1000 > Date.now());
  } catch {
    return false;
  }
}

const SIGNED_IN_LINKS = [
  { label: "Applications", to: "/applications" },
  { label: "Search Jobs", to: "/jobsearch" },
  { label: "Insights", to: "/insights" },
  { label: "Career Strategist", to: "/career-strategist" },
];

const SIGNED_OUT_LINKS = [
  { label: "Landing", to: "/" },
  { label: "Sign In", to: "/login" },
  { label: "Create Account", to: "/signup" },
];

export default function NotFound() {
  const { theme } = useAppTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const compassRef = useRef(null);
  const needleRef = useRef(null);
  const hasPointerMovedRef = useRef(false);
  const [hasPointerMoved, setHasPointerMoved] = useState(false);

  const isAuthenticated = useMemo(() => hasActiveSession(), []);
  const quickLinks = isAuthenticated ? SIGNED_IN_LINKS : SIGNED_OUT_LINKS;
  const primaryHref = isAuthenticated ? "/dashboard" : "/";
  const attemptedPath = location.pathname + (location.search || "");

  // Track cursor smoothly so the compass needle hunts for the missing route
  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) return;

    let rafId = null;
    let currentAngle = -38;
    let targetAngle = -38;

    const tick = () => {
      // Shortest angular interpolation so needle never spins 350deg across 0/360 seam
      let diff = ((targetAngle - currentAngle + 540) % 360) - 180;
      currentAngle += diff * 0.14;
      if (needleRef.current) {
        needleRef.current.style.transform = `rotate(${currentAngle.toFixed(2)}deg)`;
      }
      if (Math.abs(diff) > 0.15) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const handlePointerMove = (e) => {
      if (!compassRef.current) return;
      const rect = compassRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const rad = Math.atan2(e.clientY - cy, e.clientX - cx);
      // Offset +90deg because SVG needle points straight up (north) at 0deg
      targetAngle = (rad * 180) / Math.PI + 90;
      if (!hasPointerMovedRef.current) {
        hasPointerMovedRef.current = true;
        setHasPointerMoved(true);
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(primaryHref);
    }
  };

  return (
    <div
      data-theme={theme}
      className="relative min-h-screen w-full overflow-hidden obsidian-ambient-canvas text-ink font-sans flex flex-col"
    >
      <AmbientBackdrop variant="workspace" />

      {/* Radial-masked technical drafting grid */}
      <div
        aria-hidden="true"
        className="notfound-grid pointer-events-none absolute inset-0 z-0"
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 h-20 flex items-center justify-between shrink-0">
        <Link
          to={primaryHref}
          className="inline-flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded-lg"
          aria-label="Return to Evolexa"
        >
          <BrandLogo variant="wordmark" className="h-5 sm:h-[21px]" />
        </Link>

        <ThemeToggleButton />
      </header>

      {/* Main Open-Canvas Composition */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-10 sm:py-14 text-center animate-workspace-enter">
        {/* Telemetry Path Readout */}
        <div className="mb-8 sm:mb-10 inline-flex items-center gap-3 font-mono text-xs sm:text-sm text-ink-secondary max-w-full">
          <span className="inline-block w-2 h-2 rounded-full bg-brand animate-pulse shrink-0" aria-hidden="true" />
          <span className="text-brand font-semibold shrink-0">404</span>
          <span className="text-border-primary shrink-0">/</span>
          <span
            className="truncate max-w-[220px] sm:max-w-[380px] text-ink-secondary"
            title={attemptedPath}
          >
            {attemptedPath || "/unknown"}
          </span>
        </div>

        {/* Giant 4 [Interactive Compass Radar] 4 */}
        <div
          className="relative flex items-center justify-center gap-3 sm:gap-6 md:gap-8 select-none mb-8 sm:mb-10"
          aria-label="Error 404"
        >
          <span
            aria-hidden="true"
            className="font-display font-extrabold text-[96px] sm:text-[148px] md:text-[192px] leading-none tracking-tighter text-ink"
          >
            4
          </span>

          {/* Interactive Optical Radar Dial replacing the "0" */}
          <div
            ref={compassRef}
            aria-hidden="true"
            className="relative w-[112px] h-[112px] sm:w-[164px] sm:h-[164px] md:w-[208px] md:h-[208px] shrink-0 flex items-center justify-center"
          >
            {/* Outer subtle glow */}
            <div className="notfound-radar-glow absolute inset-3 rounded-full pointer-events-none" />

            <svg
              viewBox="0 0 200 200"
              className="w-full h-full overflow-visible"
              fill="none"
            >
              {/* Outer hairline ring */}
              <circle
                cx="100"
                cy="100"
                r="88"
                stroke="hsl(var(--border-primary))"
                strokeWidth="1.25"
              />

              {/* Rotating dashed radar ring */}
              <g className="notfound-orbit-slow" style={{ transformOrigin: "100px 100px" }}>
                <circle
                  cx="100"
                  cy="100"
                  r="72"
                  stroke="hsl(var(--text-muted))"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                  strokeDasharray="4 7"
                />
                {/* Orbiting pipeline stage nodes */}
                <circle cx="100" cy="28" r="3.5" fill="hsl(var(--brand-info))" />
                <circle cx="172" cy="100" r="3" fill="hsl(var(--brand-success))" />
                <circle cx="100" cy="172" r="3" fill="hsl(var(--brand-danger))" />
              </g>

              {/* Inner ring */}
              <circle
                cx="100"
                cy="100"
                r="48"
                stroke="hsl(var(--border-subtle))"
                strokeWidth="1"
              />

              {/* Cardinal crosshair ticks */}
              <line x1="100" y1="6" x2="100" y2="20" stroke="hsl(var(--text-secondary))" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="100" y1="180" x2="100" y2="194" stroke="hsl(var(--text-secondary))" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="6" y1="100" x2="20" y2="100" stroke="hsl(var(--text-secondary))" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="180" y1="100" x2="194" y2="100" stroke="hsl(var(--text-secondary))" strokeWidth="1.5" strokeLinecap="round" />

              {/* Sweeping radar arc */}
              <g className="notfound-radar-sweep" style={{ transformOrigin: "100px 100px" }}>
                <path
                  d="M 100 100 L 100 14 A 86 86 0 0 1 161 39 Z"
                  fill="url(#notfoundSweepGrad)"
                />
              </g>

              {/* Cursor-tracking compass needle */}
              <g
                ref={needleRef}
                style={{
                  transformOrigin: "100px 100px",
                  transform: "rotate(-38deg)",
                  willChange: "transform",
                }}
              >
                {/* North solar pointer */}
                <polygon
                  points="100,26 108,100 100,88 92,100"
                  fill="hsl(var(--brand-primary))"
                />
                {/* South muted counterweight */}
                <polygon
                  points="100,158 106,100 100,110 94,100"
                  fill="hsl(var(--text-muted))"
                  fillOpacity="0.45"
                />
              </g>

              {/* Center pivot cap */}
              <circle
                cx="100"
                cy="100"
                r="8"
                fill="hsl(var(--canvas))"
                stroke="hsl(var(--brand-primary))"
                strokeWidth="2.5"
              />
              <circle cx="100" cy="100" r="2.5" fill="hsl(var(--brand-primary))" />

              <defs>
                <linearGradient id="notfoundSweepGrad" x1="100" y1="14" x2="155" y2="65" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="hsl(var(--brand-primary))" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="hsl(var(--brand-primary))" stopOpacity="0" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          <span
            aria-hidden="true"
            className="font-display font-extrabold text-[96px] sm:text-[148px] md:text-[192px] leading-none tracking-tighter text-ink"
          >
            4
          </span>
        </div>

        {/* Direct Editorial Heading */}
        <h1 className="font-display font-bold text-3xl sm:text-5xl text-ink tracking-tight leading-tight">
          Off the{" "}
          <span className="font-editorial italic font-semibold text-brand">
            pipeline.
          </span>
        </h1>

        <p className="mt-4 text-base sm:text-lg text-ink-secondary font-sans max-w-md leading-relaxed">
          That route does not exist or moved to another stage.
        </p>

        {/* Actions */}
        <div className="mt-8 sm:mt-10 flex flex-wrap items-center justify-center gap-3 sm:gap-4">
          <Button
            variant="primary"
            size="lg"
            onClick={() => navigate(primaryHref)}
            className="px-6"
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l9-9 9 9M5 10v10a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V10" />
            </svg>
            <span>{isAuthenticated ? "Back to Dashboard" : "Return Home"}</span>
          </Button>

          <Button
            variant="ghost"
            size="lg"
            onClick={handleGoBack}
            className="px-5 text-ink-secondary hover:text-ink"
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M19 12H5m6-6l-6 6 6 6" />
            </svg>
            <span>Go Back</span>
          </Button>
        </div>
      </main>

      {/* Quiet Bottom Quick-Route Strip */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 py-6 border-t border-border-subtle/60 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm shrink-0">
        <span className="font-mono text-xs text-ink-secondary tracking-wide">
          {hasPointerMoved ? "SIGNAL_LOCK · TRACKING CURSOR" : "SIGNAL_LOST · MOVE CURSOR TO SCAN"}
        </span>

        <nav aria-label="Quick navigation links" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          {quickLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="font-display font-medium text-ink-secondary hover:text-brand transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 rounded"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
