import React from "react";

/**
 * AmbientBackdrop — Material A foundation layer providing restrained
 * Solar & Cyan ambient orbs behind translucent Evolexa Glass surfaces.
 * Keeps pure #000000 (Dark) / #F5F6F8 (Light) root background intact while
 * supplying real atmospheric depth for backdrop-filter refraction.
 */
export default function AmbientBackdrop({ variant = "workspace" }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Subtle Solar Yellow / Gold Ambient Sphere */}
      <div
        className={
          variant === "auth"
            ? "ambient-orb-solar absolute -top-28 -left-24 w-[460px] h-[460px] rounded-full blur-[110px] opacity-75"
            : variant === "landing"
            ? "ambient-orb-solar absolute top-16 left-[10%] w-[520px] h-[520px] rounded-full blur-[120px] opacity-80"
            : "ambient-orb-solar absolute -top-24 left-[14%] w-[420px] h-[420px] rounded-full blur-[115px] opacity-75"
        }
      />

      {/* Subtle Info Cyan Ambient Sphere */}
      <div
        className={
          variant === "auth"
            ? "ambient-orb-info absolute bottom-[-10rem] right-[-6rem] w-[480px] h-[480px] rounded-full blur-[120px] opacity-75"
            : variant === "landing"
            ? "ambient-orb-info absolute top-[34rem] right-[6%] w-[480px] h-[480px] rounded-full blur-[130px] opacity-75"
            : "ambient-orb-info absolute bottom-[-8rem] right-[8%] w-[460px] h-[460px] rounded-full blur-[125px] opacity-70"
        }
      />

      {/* Secondary Quiet Deep Highlight */}
      <div className="ambient-orb-soft hidden sm:block absolute top-[46%] left-[44%] w-[360px] h-[360px] rounded-full blur-[130px] opacity-55" />
    </div>
  );
}
