import React, { createContext, useState, useCallback, useEffect, useRef } from "react";
import Button from "../components/shared/Button";
import { cn } from "../utils/cn";

const ToastContext = createContext(null);

let toastCount = 0;

const BAR_COLORS = {
    success: "bg-green",
    info: "bg-cyan",
    error: "bg-red",
};

function ToastItem({ toast, onDismiss }) {
    const [isPaused, setIsPaused] = useState(false);
    const remainingRef = useRef(toast.duration);
    const startedAtRef = useRef(null);
    const timerRef = useRef(null);

    useEffect(() => {
        if (!toast.duration || toast.duration <= 0) return;
        if (isPaused) {
            if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
            }
            if (startedAtRef.current !== null) {
                const elapsed = Date.now() - startedAtRef.current;
                remainingRef.current = Math.max(0, remainingRef.current - elapsed);
                startedAtRef.current = null;
            }
            return;
        }

        startedAtRef.current = Date.now();
        timerRef.current = setTimeout(() => {
            onDismiss(toast.id);
        }, remainingRef.current);

        return () => {
            if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
            }
        };
    }, [isPaused, toast.duration, toast.id, onDismiss]);

    return (
        <div
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            className="pointer-events-auto relative overflow-hidden glass-floating flex items-center justify-between gap-3 p-3.5 sm:p-4 pb-4 rounded-xl transition-all duration-200 animate-slide-in-up"
        >
            <div className="flex items-center gap-3 min-w-0">
                {toast.variant === "success" && (
                    <span className="w-6 h-6 rounded-lg bg-green/15 text-green flex items-center justify-center shrink-0 border border-green/45">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
                        </svg>
                    </span>
                )}
                {toast.variant === "info" && (
                    <span className="w-6 h-6 rounded-lg bg-cyan/15 text-cyan flex items-center justify-center shrink-0 border border-cyan/45">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </span>
                )}
                {toast.variant === "error" && (
                    <span className="w-6 h-6 rounded-lg bg-red/15 text-red flex items-center justify-center shrink-0 border border-red/45">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </span>
                )}
                <p className="text-[13px] sm:text-sm font-sans text-ink leading-snug">
                    {toast.message}
                </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
                {toast.action && (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                            toast.action.onClick?.();
                            onDismiss(toast.id);
                        }}
                        className="text-[13px] font-medium px-2.5 py-1 text-brand hover:text-brand/80"
                    >
                        {toast.action.label}
                    </Button>
                )}
                <button
                    type="button"
                    onClick={() => onDismiss(toast.id)}
                    className="bg-transparent text-ink-secondary hover:text-ink p-1 rounded-lg transition-all duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                    aria-label="Dismiss notification"
                >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>

            {/* LeetCode-style bottom countdown bar (pauses cleanly on hover) */}
            {toast.duration > 0 && (
                <div
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-border-subtle/50 overflow-hidden"
                >
                    <div
                        className={cn(
                            "toast-timeout-bar h-full w-full",
                            BAR_COLORS[toast.variant] || "bg-brand"
                        )}
                        style={{
                            animationDuration: `${toast.duration}ms`,
                            animationPlayState: isPaused ? "paused" : "running",
                        }}
                    />
                </div>
            )}
        </div>
    );
}

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);

    const removeToast = useCallback((id) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const showToast = useCallback(({ message, variant = "info", action = null, duration = null }) => {
        const id = `toast-${++toastCount}`;
        const autoDuration = duration !== null ? duration : (action ? 7500 : 5000);

        setToasts((prev) => [...prev, { id, message, variant, action, duration: autoDuration }]);
        return id;
    }, []);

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
                    <ToastItem key={t.id} toast={t} onDismiss={removeToast} />
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export { ToastContext };
