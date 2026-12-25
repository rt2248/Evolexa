import React, { createContext, useState, useCallback } from "react";
import Button from "../components/shared/Button";

const ToastContext = createContext(null);

let toastCount = 0;

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);

    const removeToast = useCallback((id) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const showToast = useCallback(({ message, variant = "info", action = null, duration = null }) => {
        const id = `toast-${++toastCount}`;
        const autoDuration = duration !== null ? duration : (action ? 7500 : 5000);

        setToasts((prev) => [...prev, { id, message, variant, action }]);

        if (autoDuration > 0) {
            setTimeout(() => {
                removeToast(id);
            }, autoDuration);
        }

        return id;
    }, [removeToast]);

    const success = useCallback((message, options = {}) => {
        return showToast({ message, variant: "success", ...options });
    }, [showToast]);

    const info = useCallback((message, options = {}) => {
        return showToast({ message, variant: "info", ...options });
    }, [showToast]);

    const error = useCallback((message, options = {}) => {
        return showToast({ message, variant: "error", ...options });
    }, [showToast]);

    const value = {
        showToast,
        removeToast,
        success,
        info,
        error,
    };

    return (
        <ToastContext.Provider value={value}>
            {children}

            {/* Accessible Toast Container */}
            <div
                className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm sm:max-w-md w-full pointer-events-none px-4 sm:px-0"
                role="status"
                aria-live="polite"
            >
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className="pointer-events-auto glass-floating flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl transition-all duration-200 animate-slide-in-up"
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            {t.variant === "success" && (
                                <span className="w-6 h-6 rounded-lg bg-green/15 text-green flex items-center justify-center shrink-0 border border-green/45">
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
                                    </svg>
                                </span>
                            )}
                            {t.variant === "info" && (
                                <span className="w-6 h-6 rounded-lg bg-cyan/15 text-cyan flex items-center justify-center shrink-0 border border-cyan/45">
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                </span>
                            )}
                            {t.variant === "error" && (
                                <span className="w-6 h-6 rounded-lg bg-red/15 text-red flex items-center justify-center shrink-0 border border-red/45">
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </span>
                            )}
                            <p className="text-xs sm:text-sm font-sans text-ink leading-snug">
                                {t.message}
                            </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            {t.action && (
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                        t.action.onClick?.();
                                        removeToast(t.id);
                                    }}
                                    className="text-xs font-medium px-2.5 py-1 text-brand hover:text-brand/80"
                                >
                                    {t.action.label}
                                </Button>
                            )}
                            <button
                                type="button"
                                onClick={() => removeToast(t.id)}
                                className="bg-transparent text-ink-secondary hover:text-ink p-1 rounded-lg transition-all duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                                aria-label="Dismiss notification"
                            >
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export { ToastContext };
