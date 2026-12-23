import React from "react"
import { cn } from "../../utils/cn"
import ToggleSwitch from "../shared/ToggleSwitch"

const OpportunityPreferencesCard = ({ returnPromptsEnabled, onToggleReturnPrompts, className }) => {
  return (
    <section
      aria-label="Opportunity Preferences"
      className={cn(
        "glass-primary rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5",
        className
      )}
    >
      <div className="flex items-center gap-3 pb-3 border-b border-border-subtle">
        <div className="w-8 h-8 rounded-lg glass-well flex items-center justify-center text-brand shrink-0">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
          </svg>
        </div>
        <div>
          <h3 className="text-lg font-bold font-display text-ink tracking-tight">Opportunity Preferences</h3>
          <p className="text-xs text-ink-secondary font-sans mt-0.5">Automated prompt triggers and capture behavior</p>
        </div>
      </div>

      <div className="p-4 rounded-xl glass-well flex items-center justify-between gap-4">
        <div className="min-w-0">
          <span className="text-ink font-semibold text-sm sm:text-base block">Return Prompts</span>
          <span className="text-ink-secondary text-xs sm:text-sm font-sans mt-0.5 block leading-relaxed">
            Prompt to track external opportunities when refocusing the Evolexa window.
          </span>
        </div>

        <ToggleSwitch
          checked={returnPromptsEnabled}
          onClick={onToggleReturnPrompts}
          ariaLabel="Toggle return-triggered prompts"
        />
      </div>
    </section>
  )
}

export default OpportunityPreferencesCard
