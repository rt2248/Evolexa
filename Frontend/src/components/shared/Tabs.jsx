import React from 'react';
import { cn } from '../../utils/cn';

function Tabs({ value, onChange, items = [], className }) {
  return (
    <div role="tablist" className={cn('glass-well flex items-center gap-1 p-1 rounded-xl', className)}>
      {items.map((tab) => {
        const isActive = value === tab.value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange?.(tab.value)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium transition-all outline-none cursor-pointer',
              isActive
                ? 'bg-surface-elevated/90 text-brand font-semibold shadow-sm border border-brand/35'
                : 'text-ink-secondary hover:text-ink hover:bg-surface-overlay/50'
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export default Tabs;
export { Tabs };
