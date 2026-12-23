import React, { forwardRef } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../../utils/cn';
import Loader from './Loader';

const buttonVariants = cva(
  'inline-flex items-center justify-center rounded-lg font-medium transition-all duration-150 outline-none select-none focus-visible:ring-2 focus-visible:ring-brand/50 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 shrink-0 hover:cursor-pointer',
  {
    variants: {
      variant: {
        primary: 'bg-brand hover:bg-brand/90 text-brand-foreground font-semibold shadow-sm border border-transparent',
        secondary: 'bg-surface-secondary/75 hover:bg-surface-overlay/85 backdrop-blur-md text-ink border border-border-primary',
        ghost: 'bg-transparent hover:bg-surface-secondary/65 text-ink border border-transparent',
        outline: 'bg-surface/40 hover:bg-surface-secondary/75 text-ink border border-border-primary',
        destructive: 'bg-red/15 hover:bg-red/25 text-red border border-red/50',
      },
      size: {
        sm: 'h-8 px-3 text-xs gap-1.5',
        md: 'h-10 px-4 text-sm gap-2',
        lg: 'h-12 px-6 text-base gap-2.5',
        icon: 'h-10 w-10 p-0 flex items-center justify-center',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

const Button = forwardRef(
  (
    {
      className,
      variant,
      size,
      isLoading = false,
      disabled,
      children,
      type = 'button',
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {isLoading && (
          <Loader size="sm" className="-ml-0.5 mr-1.5" ariaLabel="Loading" />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

export default Button;
export { buttonVariants };
