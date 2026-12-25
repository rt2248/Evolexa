import React, { useEffect, useState } from "react";
import Loader from "./Loader";
import BrandLogo from "./BrandLogo";
import AmbientBackdrop from "./AmbientBackdrop";
import useAppTheme from "../../hooks/useAppTheme";
import { cn } from "../../utils/cn";

/**
 * Delayed route-level Suspense fallback loader (shows only if loading takes > delayMs
 * so fast or cached route switches never flash a spinner).
 * - fullscreen: Cold route load / Landing / Docs / Auth / 404
 * - workspace:  Inside DashboardLayout's <Outlet /> (keeps SideBar mounted)
 * - docs:       Inside DocsPage's reading column (keeps Header & DocsSidebar mounted)
 */
export default function RouteLoader({
  variant = "fullscreen",
  label,
  sublabel,
  delayMs = 150,
  className,
}) {
  const { theme } = useAppTheme();
  const [show, setShow] = useState(delayMs <= 0);

  useEffect(() => {
    if (delayMs <= 0) return;
    const timer = setTimeout(() => setShow(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  if (!show) return null;

  if (variant === "docs") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "w-full min-h-[52vh] flex flex-col items-center justify-center px-6 py-16 text-center animate-page-enter",
          className
        )}
      >
        <Loader
          size="lg"
          label={label || "Loading documentation..."}
          sublabel={sublabel || "Preparing chapter reference"}
        />
      </div>
    );
  }

  if (variant === "workspace") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "flex-1 w-full h-full min-h-[60vh] flex flex-col items-center justify-center px-6 py-12 text-center animate-page-enter",
          className
        )}
      >
        <Loader
          size="lg"
          label={label || "Loading workspace..."}
          sublabel={sublabel}
        />
      </div>
    );
  }

  return (
    <div
      data-theme={theme}
      role="status"
      aria-live="polite"
      className={cn(
        "relative min-h-screen w-full flex flex-col items-center justify-center px-6 overflow-hidden obsidian-ambient-canvas text-ink",
        className
      )}
    >
      <AmbientBackdrop variant="workspace" />
      <div className="relative z-10 flex flex-col items-center text-center animate-page-enter">
        <Loader size="xl" branded className="mb-6" ariaLabel={label || "Loading Evolexa"} />
        <BrandLogo variant="wordmark" className="h-[22px] mb-3" />
        {label && (
          <p className="font-display font-medium text-sm sm:text-base text-ink mb-1">
            {label}
          </p>
        )}
        <p className="font-mono text-xs text-ink-secondary tracking-wide">
          {sublabel || "Initializing environment"}
        </p>
      </div>
    </div>
  );
}
