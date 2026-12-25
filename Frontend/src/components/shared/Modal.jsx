import React, { useCallback, useEffect } from 'react';
import { cn } from '../../utils/cn';

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[95vw]',
};

function useModalLock(isOpen, onClose) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);
}

function Modal({
  isOpen,
  onClose,
  children,
  className,
  size = 'md',
  closeOnOverlayClick = true,
}) {
  useModalLock(isOpen, onClose);

  const handleOverlayClick = useCallback(
    (e) => {
      if (closeOnOverlayClick && e.target === e.currentTarget) {
        onClose?.();
      }
    },
    [closeOnOverlayClick, onClose]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-canvas/75 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-modal-backdrop"
      onClick={handleOverlayClick}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'glass-floating rounded-2xl w-full max-h-[85vh] overflow-y-auto custom-scrollbar p-5 sm:p-6 animate-modal-content',
          sizeClasses[size] || sizeClasses.md,
          className
        )}
      >
        {children}
      </div>
    </div>
  );
}

function ModalHeader({ className, children, onClose }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 pb-4 border-b border-border-subtle mb-4', className)}>
      <div className={cn('flex flex-col gap-1', onClose ? 'min-w-0' : 'w-full items-center text-center')}>
        {children}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="bg-transparent text-ink-secondary hover:text-ink p-1.5 rounded-lg transition-all duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none hover:cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          aria-label="Close dialog"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}

function ModalTitle({ className, children }) {
  return (
    <h2 className={cn('font-display text-ink text-lg sm:text-xl font-semibold', className)}>
      {children}
    </h2>
  );
}

function ModalContent({ className, children }) {
  return <div className={cn('py-2', className)}>{children}</div>;
}

function ModalFooter({ className, children }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 pt-4 border-t border-border-subtle mt-6', className)}>
      {children}
    </div>
  );
}

export default Modal;
export { Modal, ModalHeader, ModalTitle, ModalContent, ModalFooter };
