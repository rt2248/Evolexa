import BrandLogo from "./BrandLogo";
import React from "react";
import { cn } from "../../utils/cn";

/**
 * Evolexa Custom Loader Suite
 * - xs / sm: 3-bar kinetic momentum equalizer (inherits currentColor — crisp inside buttons)
 * - md / lg: Dual harmonic orbital diamond + solar/cyan counter-rotating arcs
 * - xl:      Signature fullscreen branded orbital loader with centered "EX" monogram
 */
export default function Loader({
  size = "md",
  label,
  sublabel,
  branded = false,
  className,
  ariaLabel = "Loading",
}) {
  // Compact inline momentum bars for buttons & compact inline states
  if (size === "xs" || size === "sm") {
    const barSize =
      size === "xs"
        ? { wrap: "w-3.5 h-3.5 gap-[2px]", bar: "w-[2.5px] rounded-[1px]" }
        : { wrap: "w-4 h-4 gap-[2.5px]", bar: "w-[3px] rounded-[1.5px]" };

    return (
      <span
        role="status"
        aria-label={ariaLabel}
        className={cn(
          "inline-flex items-end justify-center shrink-0 pb-[1px]",
          barSize.wrap,
          className
        )}
      >
        <span
          aria-hidden="true"
          className={cn("evolexa-loader-bar h-full bg-current", barSize.bar)}
          style={{ "--bar-delay": "0ms" }}
        />
        <span
          aria-hidden="true"
          className={cn("evolexa-loader-bar h-full bg-current", barSize.bar)}
          style={{ "--bar-delay": "140ms" }}
        />
        <span
          aria-hidden="true"
          className={cn("evolexa-loader-bar h-full bg-current", barSize.bar)}
          style={{ "--bar-delay": "280ms" }}
        />
      </span>
    );
  }

  const isBrandCore = branded || size === "xl";
  const dim =
    size === "xl"
      ? "w-[76px] h-[76px]"
      : size === "lg"
      ? "w-14 h-14"
      : "w-11 h-11";

  const visual = (
    <div
      role={label ? undefined : "status"}
      aria-label={label ? undefined : ariaLabel}
      className={cn(
        "relative inline-flex items-center justify-center shrink-0 select-none",
        dim,
        !label && className
      )}
    >
      {/* Subtle ambient core glow */}
      <div
        aria-hidden="true"
        className="evolexa-loader-aura absolute inset-1 rounded-full pointer-events-none"
      />

      <svg
        viewBox="0 0 80 80"
        fill="none"
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        {/* Outer precision track ring */}
        <circle
          cx="40"
          cy="40"
          r="35"
          stroke="hsl(var(--border-primary))"
          strokeOpacity="0.45"
          strokeWidth="1.25"
        />

        {/* Cardinal tick marks */}
        <g stroke="hsl(var(--text-muted))" strokeOpacity="0.55" strokeWidth="1.25" strokeLinecap="round">
          <line x1="40" y1="2" x2="40" y2="6" />
          <line x1="40" y1="74" x2="40" y2="78" />
          <line x1="2" y1="40" x2="6" y2="40" />
          <line x1="74" y1="40" x2="78" y2="40" />
        </g>

        {/* Primary solar yellow velocity arc (variable dash + smooth spin) */}
        <g className="evolexa-loader-orbit-cw" style={{ transformOrigin: "40px 40px" }}>
          <circle
            cx="40"
            cy="40"
            r="35"
            stroke="hsl(var(--brand-primary))"
            strokeWidth="2.6"
            strokeLinecap="round"
            className="evolexa-loader-arc"
          />
        </g>

        {/* Secondary counter-rotating info cyan harmonic arc */}
        <g className="evolexa-loader-orbit-ccw" style={{ transformOrigin: "40px 40px" }}>
          <circle
            cx="40"
            cy="40"
            r="26"
            stroke="hsl(var(--brand-info))"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="34 130"
            strokeOpacity="0.88"
          />
        </g>

        {/* Inner diamond stage frame (non-branded core) */}
        {!isBrandCore && (
          <g className="evolexa-loader-core" style={{ transformOrigin: "40px 40px" }}>
            <rect
              x="31"
              y="31"
              width="18"
              height="18"
              rx="4"
              transform="rotate(45 40 40)"
              fill="hsl(var(--surface-elevated))"
              stroke="hsl(var(--brand-primary))"
              strokeWidth="1.75"
            />
            <circle cx="40" cy="40" r="3.2" fill="hsl(var(--brand-primary))" />
          </g>
        )}
      </svg>

      {/* Optional centered Evolexa monogram for fullscreen/branded loaders */}
      {isBrandCore && (
        <BrandLogo className="evolexa-loader-monogram absolute h-5 w-5" />
      )}
    </div>
  );

  if (!label && !sublabel) return visual;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("flex flex-col items-center justify-center text-center gap-3.5", className)}
    >
      {visual}
      <div className="space-y-1">
        {label && (
          <p className="font-display font-semibold text-base sm:text-lg text-ink tracking-tight">
            {label}
          </p>
        )}
        {sublabel && (
          <p className="text-xs sm:text-sm text-ink-secondary font-sans">
            {sublabel}
          </p>
        )}
      </div>
    </div>
  );
}
