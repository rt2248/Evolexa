import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';

import StarField from '../../components/signup_page/StarField';
import WelcomeLine from '../../components/signup_page/WelcomeLine';
import FieldError from '../../components/signup_page/FieldError';
import PasswordField from '../../components/signup_page/PasswordField';
import useAppTheme from '../../hooks/useAppTheme';
import ThemeToggleButton from '../../components/shared/ThemeToggleButton';
import AmbientBackdrop from '../../components/shared/AmbientBackdrop';
import './auth-page.css';
import googleIcon from '../../assets/logos/platforms/google.svg';
import githubIcon from '../../assets/logos/platforms/github.svg';
import arrowBack from '../../assets/icons/navigation/arrow-back.svg';
import { getApiUrl } from '../../utils/config';

const SignUp = () => {
    const navigate = useNavigate();
    const { theme } = useAppTheme();
    const [apiError, setApiError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const {
        register,
        handleSubmit,
        watch,
        reset,
        formState: { errors },
    } = useForm();

    const handleGoogleLogin = () => {
        setApiError('');
        setIsLoading(true);
        window.location.assign(getApiUrl('/api/auth/google'));
    };

    const onSubmit = async (data) => {
        setApiError('');
        setIsSubmitting(true);
        setIsLoading(true);
        try {
            const response = await fetch(getApiUrl('/api/auth/signup'), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            });
            const result = await response.json();

            if (!response.ok) {
                setApiError(result.message || 'Signup failed. Please try again.');
                setIsLoading(false);
                return;
            }
            console.log("Signup successful: ", result);
            localStorage.setItem('token', result.token);
            navigate('/dashboard');
        }
        catch (error) {
            console.error("Network error: ", error);
            setApiError('Unable to connect to server. Please verify your internet connection or try again later.');
            setIsLoading(false);
        }
        finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="auth-page bg-black min-h-screen text-ink font-body flex flex-col lg:flex-row w-full overflow-x-hidden relative" data-theme={theme}>
            {/* Fullscreen Loading Screen Overlay */}
            {isLoading && (
                <div className="auth-loading-overlay fixed inset-0 z-50 flex flex-col items-center justify-center p-4 animate-modal-backdrop">
                    <div className="flex flex-col items-center max-w-sm w-full text-center animate-modal-content">
                        {/* Spinning indicator with brand initials */}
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
                            Creating your account...
                        </p>
                        <p className="text-ink-secondary text-xs font-mono">
                            Setting up your workspace
                        </p>
                    </div>
                </div>
            )}

            {/* Left Column - Desktop branding sidebar */}
            <div className="hidden lg:flex lg:w-[38vw] xl:w-[35vw] shrink-0 auth-sidebar-bg min-h-screen flex-col justify-between p-8 xl:p-12 border-r border-border-subtle">
                <Link to="/" className="auth-home-link inline-flex items-center gap-2 max-w-fit px-3 py-1.5 font-display text-base text-ink-secondary hover:text-ink rounded-xl transition-all">
                    <img src={arrowBack} className="auth-back-icon h-4 w-4" alt="Back" /> Home
                </Link>
                <div className="my-auto py-12">
                    <div className="flex flex-col gap-3">
                        <div className="flex items-center gap-3">
                            <span className="w-9 h-9 rounded-lg bg-brand text-brand-foreground flex items-center justify-center font-display font-bold text-sm tracking-tight select-none shadow-sm">
                                EX
                            </span>
                            <span className="text-ink font-bold tracking-tight font-display text-4xl xl:text-5xl select-none">
                                Evolexa
                            </span>
                        </div>
                        <span className="text-ink font-display font-bold text-2xl xl:text-3xl tracking-tight leading-snug mt-2">
                            <WelcomeLine />
                        </span>
                    </div>
                    <div className="mt-8 text-ink-secondary text-base xl:text-lg leading-relaxed max-w-md">
                        Turns job-hunt chaos into something that looks actually manageable.
                    </div>
                </div>
                <div className="text-ink-secondary text-sm">
                    <p className="font-semibold text-ink mb-1">Trusted by job seekers applying to</p>
                    <p className="font-mono text-xs text-ink-secondary">Google · Stripe · Vercel · Meta</p>
                </div>
            </div>

            {/* Right Column - Form Container */}
            <div className="flex-1 min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-8 auth-form-bg relative overflow-y-auto overflow-x-hidden">
                <AmbientBackdrop variant="auth" />
                <StarField />

                <div className="hidden lg:block absolute top-6 right-6 z-20">
                    <ThemeToggleButton />
                </div>

                {/* Mobile header */}
                <div className="lg:hidden w-full max-w-md flex items-center justify-between mb-6 z-10">
                    <Link to="/" className="auth-home-link inline-flex items-center gap-1.5 px-2.5 py-1 text-sm font-display text-ink-secondary hover:text-ink rounded-xl transition-colors">
                        <img src={arrowBack} className="auth-back-icon h-4 w-4" alt="Back" /> Home
                    </Link>
                    <div className="flex items-center gap-2">
                        <span className="text-ink font-bold font-display text-xl">Evolexa</span>
                        <ThemeToggleButton />
                    </div>
                </div>

                <div className="w-full max-w-md sm:max-w-lg z-10 glass-floating rounded-3xl p-7 sm:p-9 flex flex-col items-center">
                    <h1 className="heading mb-6 font-display font-bold text-center text-3xl sm:text-4xl text-ink tracking-tight">
                        Create new account
                    </h1>

                    <form onSubmit={handleSubmit(onSubmit)} className="w-full flex flex-col items-center">
                        {apiError && (
                            <div className="w-full mb-4 p-3 rounded-xl bg-red/10 border border-red/30 text-red text-xs font-mono text-center">
                                {apiError}
                            </div>
                        )}
                        {/* Name fields row */}
                        <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 items-start">
                            <div className="flex flex-col relative">
                                <span className="font-mono m-1 text-[13px] text-ink">First name</span>
                                <input {...register('firstname', {
                                    required: "First name is required",
                                    pattern: {
                                        value: /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/,
                                        message: "Enter a valid name"
                                    }
                                })} type="text" placeholder="Monkey" className={`p-2.5 h-11 w-full border rounded-xl bg-surface-secondary/65 backdrop-blur-md placeholder:text-muted text-ink font-mono text-[14px] focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors ${errors.firstname ? 'border-red' : 'border-border-primary'}`} />
                                <FieldError message={errors.firstname?.message} />
                            </div>
                            <div className="flex flex-col">
                                <span className="font-mono m-1 text-[13px] text-ink">Middle name</span>
                                <input {...register('midname')} type="text" placeholder="D." className="p-2.5 h-11 w-full border border-border-primary rounded-xl bg-surface-secondary/65 backdrop-blur-md placeholder:text-muted text-ink font-mono text-[14px] focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors" />
                            </div>
                            <div className="flex flex-col relative">
                                <span className="font-mono m-1 text-[13px] text-ink">Last name</span>
                                <input {...register('lastname', {
                                    required: "Last name is required",
                                    pattern: {
                                        value: /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/,
                                        message: "Enter a valid name"
                                    }
                                })} type="text" placeholder="Luffy" className={`p-2.5 h-11 w-full border rounded-xl bg-surface-secondary/65 backdrop-blur-md placeholder:text-muted text-ink font-mono text-[14px] focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors ${errors.lastname ? 'border-red' : 'border-border-primary'}`} />
                                <FieldError message={errors.lastname?.message} />
                            </div>
                        </div>

                        {/* Email & Username */}
                        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 items-start">
                            <div className="relative flex flex-col">
                                <span className="font-mono m-1 text-[13px] text-ink">Email</span>
                                <input {...register('email', {
                                    required: "Email is required",
                                    pattern: {
                                        value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                                        message: "Enter a valid email"
                                    }
                                })} type="text" placeholder="example123@xyz.com" className={`p-2.5 h-11 w-full border rounded-xl bg-surface-secondary/65 backdrop-blur-md placeholder:text-muted text-ink font-mono text-[14px] focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors ${errors.email ? 'border-red' : 'border-border-primary'}`} />
                                <FieldError message={errors.email?.message} />
                            </div>
                            <div className="relative flex flex-col">
                                <span className="font-mono m-1 text-[13px] text-ink">Username</span>
                                <input {...register('username', {
                                    required: "Username is required",
                                    pattern: {
                                        value: /^[a-z][a-z0-9_.\-]*$/,
                                        message: "Enter a valid username"
                                    }
                                })} type="text" placeholder="username_123" className={`p-2.5 h-11 w-full border rounded-xl bg-surface-secondary/65 backdrop-blur-md placeholder:text-muted text-ink font-mono text-[14px] focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors ${errors.username ? 'border-red' : 'border-border-primary'}`} />
                                <FieldError message={errors.username?.message} />
                            </div>
                        </div>

                        {/* Passwords */}
                        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 items-start">
                            <PasswordField
                                label="Password"
                                placeholder="Enter password"
                                name="password"
                                register={register}
                                error={errors.password}
                                width="w-full"
                                rules={{
                                    required: "Password is required",
                                    minLength: {
                                        value: 8,
                                        message: "Password must have at least 8 characters"
                                    },
                                    pattern: {
                                        value: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/,
                                        message: 'Needs 1 uppercase, lowercase, number, symbol'
                                    }
                                }}
                            />
                            <PasswordField
                                label="Confirm password"
                                placeholder="Confirm password"
                                name="confirmPassword"
                                register={register}
                                error={errors.confirmPassword}
                                width="w-full"
                                rules={{
                                    required: "Please confirm your password",
                                    validate: (value) => value === watch("password") || "Passwords do not match"
                                }}
                            />
                        </div>

                        {/* Buttons & OAuth Links */}
                        <div className="mt-6 w-full flex flex-col items-center gap-3.5">
                            <div className="flex items-center justify-between gap-3 w-full">
                                <button
                                    type="button"
                                    onClick={() => { reset() }}
                                    className="flex-1 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-surface-secondary/70 hover:bg-surface-elevated border border-border-primary text-ink cursor-pointer transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                                >
                                    Clear
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || isLoading}
                                    className="flex-1 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-brand text-brand-foreground hover:opacity-90 cursor-pointer shadow-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-50 disabled:pointer-events-none"
                                >
                                    {isLoading ? 'Creating...' : 'Submit'}
                                </button>
                            </div>

                            <div className="w-full flex items-center my-1">
                                <div className="flex-1 h-px bg-border-subtle" />
                                <span className="px-3 text-xs text-ink-secondary font-mono uppercase">or</span>
                                <div className="flex-1 h-px bg-border-subtle" />
                            </div>

                            <button
                                type="button"
                                onClick={handleGoogleLogin}
                                disabled={isSubmitting || isLoading}
                                className="w-full flex items-center justify-center py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold bg-surface-secondary/70 hover:bg-surface-elevated border border-border-primary text-ink cursor-pointer transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-50 disabled:pointer-events-none"
                            >
                                <img src={googleIcon} alt="" className="mr-2 h-4 w-4" /> Continue with Google
                            </button>

                            <button
                                type="button"
                                disabled
                                title="GitHub sign-in coming soon"
                                className="w-full flex items-center justify-center py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold bg-surface-secondary/70 border border-border-primary text-ink opacity-70 cursor-not-allowed transition-all"
                            >
                                <img src={githubIcon} alt="" className="mr-2 h-4 w-4 sidebar-icon" /> Continue with GitHub
                            </button>

                            <Link to="/login" className="mt-1 text-sm text-ink-secondary hover:text-brand hover:underline font-mono transition-colors">
                                Already a user?
                            </Link>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    )
}

export default SignUp
