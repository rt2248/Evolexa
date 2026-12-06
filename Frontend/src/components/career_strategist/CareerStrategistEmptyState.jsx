import React, { useState } from "react";
import Button from "../shared/Button";
import { cn } from "../../utils/cn";

/**
 * CareerStrategistEmptyState - Entry view allowing candidate to configure
 * optional assessment parameters or run an assessment using their existing profile.
 *
 * @param {Object} props
 * @param {Function} props.onGenerate - Callback when candidate triggers generation
 * @param {boolean} props.isLoading - Whether request is in flight
 * @param {string} [props.className]
 */
export default function CareerStrategistEmptyState({
  onGenerate,
  isLoading,
  className,
}) {
  const [showOptions, setShowOptions] = useState(false);
  const [targetRolesInput, setTargetRolesInput] = useState("");
  const [yearsOfExperienceInput, setYearsOfExperienceInput] = useState("");
  const [userNotesInput, setUserNotesInput] = useState("");

  const handleGenerate = () => {
    const params = {};

    if (targetRolesInput.trim()) {
      params.targetRoles = targetRolesInput
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean);
    }

    if (yearsOfExperienceInput !== "") {
      const parsedYears = Number(yearsOfExperienceInput);
      if (!Number.isNaN(parsedYears) && parsedYears >= 0 && parsedYears <= 70) {
        params.yearsOfExperience = parsedYears;
      }
    }

    if (userNotesInput.trim()) {
      params.userNotes = userNotesInput.trim().slice(0, 1000);
    }

    onGenerate(params);
  };

  return (
    <div
      className={cn(
        "grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start py-2",
        className
      )}
    >
      {/* Left 5 Cols: Open Editorial Context & Capabilities (Zero enclosing card box) */}
      <div className="lg:col-span-5 space-y-6 lg:pt-2">
        <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full glass-well text-xs font-mono font-semibold text-brand">
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
          </svg>
          <span>STRATEGIC DIAGNOSIS ENGINE</span>
        </div>

        <div className="space-y-3">
          <h2 className="font-display font-bold text-ink text-2xl sm:text-3xl tracking-tight leading-tight">
            Career Pipeline &amp; Skill Assessment{" "}
            <span className="font-editorial italic font-semibold text-brand block mt-1">
              grounded in your real telemetry.
            </span>
          </h2>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            Evaluates tracked application velocity alongside declared profile skills and target roles to produce verifiable, prioritized next actions.
          </p>
        </div>

        {/* Clean Divided Capability List (No nested boxed grid) */}
        <div className="divide-y divide-border-subtle/60 border-t border-border-subtle/60 pt-2">
          <div className="py-4 space-y-1">
            <h4 className="text-xs font-mono font-bold text-brand uppercase tracking-wider">
              01 · Pipeline Velocity
            </h4>
            <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
              Identifies stage bottlenecks, conversion drop-offs, and stale submissions.
            </p>
          </div>

          <div className="py-4 space-y-1">
            <h4 className="text-xs font-mono font-bold text-cyan uppercase tracking-wider">
              02 · Skill Alignment
            </h4>
            <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
              Cross-checks declared competencies against your target engineering roles.
            </p>
          </div>

          <div className="py-4 space-y-1">
            <h4 className="text-xs font-mono font-bold text-green uppercase tracking-wider">
              03 · Evidence Audit
            </h4>
            <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
              Verifies every cited metric and skill claim against deterministic validators.
            </p>
          </div>
        </div>
      </div>

      {/* Right 7 Cols: Floating Glass Assessment Composer */}
      <div className="lg:col-span-7 rounded-3xl glass-floating p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-border-subtle/60">
          <div>
            <h3 className="font-display font-bold text-lg sm:text-xl text-ink tracking-tight">
              Configure Strategic Run
            </h3>
            <p className="text-xs sm:text-sm text-ink-secondary mt-0.5">
              Uses your profile &amp; pipeline automatically; customize scope below if desired.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowOptions((prev) => !prev)}
            className="text-xs text-brand hover:underline font-medium flex items-center gap-1 shrink-0 cursor-pointer"
            aria-expanded={showOptions}
          >
            <span>{showOptions ? "Compact" : "Parameters"}</span>
            <svg
              className={cn("w-3.5 h-3.5 transition-transform duration-200", showOptions && "rotate-180")}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>

        <div className={cn("space-y-4 text-left", !showOptions && "hidden sm:block")}>
          <div>
            <label htmlFor="cs-target-roles" className="block text-xs font-semibold text-ink mb-1.5">
              Target Roles (comma-separated, optional)
            </label>
            <input
              id="cs-target-roles"
              type="text"
              placeholder="e.g. Senior Backend Engineer, Full-Stack Lead"
              value={targetRolesInput}
              onChange={(e) => setTargetRolesInput(e.target.value)}
              className="w-full text-xs sm:text-sm px-3.5 py-2.5 rounded-xl glass-well text-ink placeholder:text-muted focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cs-yoe" className="block text-xs font-semibold text-ink mb-1.5">
                Years Experience
              </label>
              <input
                id="cs-yoe"
                type="number"
                min="0"
                max="70"
                placeholder="e.g. 5"
                value={yearsOfExperienceInput}
                onChange={(e) => setYearsOfExperienceInput(e.target.value)}
                className="w-full text-xs sm:text-sm px-3.5 py-2.5 rounded-xl glass-well text-ink placeholder:text-muted focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cs-notes" className="block text-xs font-semibold text-ink mb-1.5">
                Strategic Focus / Notes (Max 1,000 chars)
              </label>
              <textarea
                id="cs-notes"
                rows="3"
                maxLength={1000}
                placeholder="e.g. Prioritizing cloud-native backend roles; where is my biggest conversion gap?"
                value={userNotesInput}
                onChange={(e) => setUserNotesInput(e.target.value)}
                className="w-full text-xs sm:text-sm px-3.5 py-2.5 rounded-xl glass-well text-ink placeholder:text-muted focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors resize-none"
              />
              <span className="text-[11px] font-mono text-ink-secondary mt-1 block text-right">
                {userNotesInput.length}/1000
              </span>
            </div>
          </div>
        </div>

        {/* Main Action Trigger */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-border-subtle/60">
          <p className="text-xs text-ink-secondary">
            Uses privacy-minimized profile attributes and pipeline telemetry only.
          </p>
          <Button
            variant="primary"
            size="lg"
            onClick={handleGenerate}
            isLoading={isLoading}
            className="w-full sm:w-auto px-7 rounded-xl font-semibold shrink-0"
          >
            {isLoading ? "Analyzing Profile & Pipeline..." : "Generate Career Assessment"}
          </Button>
        </div>
      </div>
    </div>
  );
}
