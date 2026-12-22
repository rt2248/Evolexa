import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import useAppTheme from '../../hooks/useAppTheme';
import './auth-page.css';

const OAuthCallback = () => {
    const navigate = useNavigate();
    const { theme } = useAppTheme();
    const handledRef = useRef(false);

    useEffect(() => {
        if (handledRef.current) return;
        handledRef.current = true;

        const hash = window.location.hash || '';
        const params = new URLSearchParams(hash.replace(/^#/, ''));
        const token = params.get('token');

        // Strip token fragment immediately from browser URL and history
        window.history.replaceState(null, '', window.location.pathname);

        if (token && token.split('.').length === 3) {
            localStorage.setItem('token', token);
            navigate('/dashboard', { replace: true });
            return;
        }

        navigate('/login?oauth_error=invalid_callback', { replace: true });
    }, [navigate]);

    return (
        <div
            className="auth-page bg-black min-h-screen text-ink font-body flex items-center justify-center p-4"
            data-theme={theme}
        >
            <div className="flex flex-col items-center max-w-sm w-full text-center">
                <div className="relative flex items-center justify-center mb-6">
                    <div className="w-16 h-16 rounded-full border-2 border-border-subtle border-t-brand animate-spin" />
                    <div className="absolute font-display font-bold text-sm text-brand select-none">
                        EX
                    </div>
                </div>
                <span className="font-display font-bold text-2xl text-ink tracking-tight select-none mb-2">
                    Evolexa
                </span>
                <p className="text-ink font-sans text-sm font-medium mb-1">
                    Completing Google sign-in...
                </p>
                <p className="text-ink-secondary text-xs font-mono">
                    Preparing your workspace
                </p>
            </div>
        </div>
    );
};

export default OAuthCallback;
