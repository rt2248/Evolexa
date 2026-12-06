import { useState } from 'react';
import visibilityIcon from '../../assets/icons/actions/visibility.svg';
import visibilityOffIcon from '../../assets/icons/actions/visibility-off.svg';
import FieldError from './FieldError';

const PasswordField = ({ label, placeholder, name, register, rules, error, width = 'w-full' }) => {
    const [showPassword, setShowPassword] = useState(false);

    return (
        <div className={`relative flex flex-col ${width}`}>
            <span className='font-mono m-1 text-[14px]'>{label}</span>
            <div className='relative w-full'>
                <input
                    {...register(name, rules)}
                    type={showPassword ? 'text' : 'password'}
                    placeholder={placeholder}
                    className={`p-3 h-11 w-full pr-10 border rounded-xl bg-surface-secondary/65 backdrop-blur-md placeholder:text-muted text-ink font-mono text-[14px] focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 transition-colors ${error ? 'border-red' : 'border-border-primary'}`}
                />
                <button
                    type='button'
                    tabIndex={-1}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className='auth-password-toggle absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center p-1'
                >
                    <img
                        src={showPassword ? visibilityOffIcon : visibilityIcon}
                        alt={showPassword ? 'Hide password' : 'Show password'}
                        className='h-4 w-4 opacity-70 hover:opacity-100 transition-opacity'
                    />
                </button>
            </div>
            <FieldError message={error?.message} />
        </div>
    );
};

export default PasswordField;
