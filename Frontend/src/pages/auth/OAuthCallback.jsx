import BrandLogo from "../../components/shared/BrandLogo";
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import useAppTheme from '../../hooks/useAppTheme';
import Loader from '../../components/shared/Loader';
import { resolvePostAuthDestination } from '../../utils/authRedirect';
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
            resolvePostAuthDestination(token).then((destination) => {
                navigate(destination, { replace: true });
            });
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
                <Loader size="xl" branded className="mb-6" ariaLabel="Completing sign-in" />
                <BrandLogo variant="wordmark" className="mb-3 h-[22px]" />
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
