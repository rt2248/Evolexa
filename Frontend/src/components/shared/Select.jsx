import React, { forwardRef, useId } from 'react';
import { cn } from '../../utils/cn';

const Select = forwardRef(
  (
    {
      label,
      error,
      helperText,
      options = [],
      children,
      className,
      id,
      disabled,
      placeholder,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const selectId = id || generatedId;
    const errorId = error ? `${selectId}-error` : undefined;
    const helperId = helperText ? `${selectId}-helper` : undefined;

    return (
      <div className="flex flex-col w-full gap-1.5">
        {label && (
          <label
            htmlFor={selectId}
            className="text-[13px] font-medium text-ink-secondary"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center w-full">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={errorId || helperId}
            className={cn(
              'evolexa-select w-full h-10 px-3 py-2 text-sm bg-surface-secondary/65 backdrop-blur-md text-ink rounded-lg border transition-all outline-none appearance-none pr-8 cursor-pointer',
              'border-border-primary focus:border-brand focus:ring-2 focus:ring-brand/30 focus:bg-surface-elevated/75',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              error && 'border-red focus:border-red focus:ring-red/30',
              className
            )}
            {...props}
          >
            {children ? (
              children
            ) : (
              <>
                {placeholder && (
                  <option value="" disabled>
                    {placeholder}
                  </option>
                )}
                {options.map((opt) => (
                  <option key={opt.value || opt} value={opt.value || opt}>
                    {opt.label || opt}
                  </option>
                ))}
              </>
            )}
          </select>
          <div className="absolute right-2.5 pointer-events-none text-muted flex items-center" aria-hidden="true">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
        {error ? (
          <p id={errorId} className="text-[13px] text-red font-medium">
            {error}
          </p>
        ) : helperText ? (
          <p id={helperId} className="text-[13px] text-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

Select.displayName = 'Select';

export default Select;
