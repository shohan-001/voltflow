import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { AuthFrame } from '../components/ui/AuthFrame';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { supabase } from '../lib/supabase';
import { cn } from '../lib/utils';

type RecoveryState = 'checking' | 'ready' | 'invalid' | 'success';

function getPasswordStrength(password: string): {
  label: string;
  score: number;
  barClass: string;
} {
  if (!password) {
    return { label: 'Enter a password', score: 0, barClass: 'bg-border' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { label: 'Weak', score: 1, barClass: 'bg-danger' };
  if (score === 2) return { label: 'Fair', score: 2, barClass: 'bg-warning' };
  if (score === 3) return { label: 'Good', score: 3, barClass: 'bg-accent' };
  return { label: 'Strong', score: 4, barClass: 'bg-success' };
}

function getUrlAuthError(): string | null {
  if (typeof window === 'undefined') return null;
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);
  const error = hashParams.get('error') || searchParams.get('error');
  const errorCode = hashParams.get('error_code') || searchParams.get('error_code');
  const errorDesc = hashParams.get('error_description') || searchParams.get('error_description');

  if (errorCode === 'otp_expired') {
    return 'This password reset link has expired. Please request a new reset link.';
  }
  if (error || errorDesc) {
    return errorDesc
      ? decodeURIComponent(errorDesc.replace(/\+/g, ' '))
      : 'This password reset link is invalid or has expired.';
  }
  return null;
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [recoveryState, setRecoveryState] = useState<RecoveryState>('checking');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  useEffect(() => {
    let isCancelled = false;

    const urlError = getUrlAuthError();
    if (urlError) {
      setLinkError(urlError);
      setRecoveryState('invalid');
      return;
    }

    // Synchronous listener only — never invoke async supabase methods inside onAuthStateChange
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (isCancelled) return;
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setLinkError(null);
        setRecoveryState('ready');
      }
    });

    const searchParams = new URLSearchParams(window.location.search);
    const tokenHash = searchParams.get('token_hash');
    const otpType = searchParams.get('type');

    if (tokenHash && otpType === 'recovery') {
      supabase.auth
        .verifyOtp({
          token_hash: tokenHash,
          type: 'recovery',
        })
        .then(({ data, error }) => {
          if (isCancelled) return;
          if (error || !data.session) {
            setLinkError(
              error?.message ||
                'This password reset link is invalid, expired, or has already been used.'
            );
            setRecoveryState('invalid');
            return;
          }
          setLinkError(null);
          setRecoveryState('ready');
        })
        .catch(() => {
          if (isCancelled) return;
          setLinkError('Unable to verify recovery token. Please request a new reset link.');
          setRecoveryState('invalid');
        });

      return () => {
        isCancelled = true;
        subscription.unsubscribe();
      };
    }

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (isCancelled) return;
        if (error) {
          setLinkError('Unable to verify recovery session. Your reset link may have expired.');
          setRecoveryState('invalid');
          return;
        }
        if (data.session) {
          setRecoveryState('ready');
        } else {
          setRecoveryState((prev) => (prev === 'ready' ? 'ready' : 'invalid'));
          setLinkError((prev) =>
            prev ?? 'This password reset link is invalid, expired, or has already been used.'
          );
        }
      })
      .catch(() => {
        if (isCancelled) return;
        setLinkError('Unable to verify recovery session. Please request a new reset link.');
        setRecoveryState('invalid');
      });

    return () => {
      isCancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (recoveryState !== 'success') return;
    const timer = setTimeout(() => {
      navigate('/', { replace: true });
    }, 1500);
    return () => clearTimeout(timer);
  }, [recoveryState, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    const byteLength = new TextEncoder().encode(password).length;
    if (byteLength > 72) {
      setErrorMsg('Password cannot exceed 72 bytes.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        const lower = (error.message || '').toLowerCase();
        if (lower.includes('expired') || lower.includes('invalid') || lower.includes('session')) {
          setLinkError('Your recovery session has expired. Please request a new reset link.');
          setRecoveryState('invalid');
        } else {
          setErrorMsg(error.message || 'Unable to update password. Please try again.');
        }
        return;
      }

      try {
        await supabase.auth.signOut({ scope: 'others' });
      } catch {
        // Non-fatal if scope signOut is unavailable
      }

      setPassword('');
      setConfirmPassword('');
      setRecoveryState('success');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const mismatchError = errorMsg === 'Passwords do not match.' ? errorMsg : undefined;
  const lengthError = errorMsg?.startsWith('Password must') || errorMsg?.startsWith('Password cannot') ? errorMsg : undefined;

  if (recoveryState === 'checking') {
    return (
      <AuthFrame
        title="Verifying reset link"
        description="Validating your password recovery session."
      >
        <div className="flex items-center gap-3 py-4 text-sm text-muted-foreground">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          <span>Checking recovery token...</span>
        </div>
      </AuthFrame>
    );
  }

  if (recoveryState === 'invalid') {
    return (
      <AuthFrame
        title="Reset link unavailable"
        description="We could not verify your password recovery link."
      >
        <Banner tone="danger" role="alert">
          {linkError || 'This password reset link is invalid or has expired.'}
        </Banner>
        <div className="space-y-3 pt-2">
          <Link
            to="/forgot-password"
            className="inline-flex min-h-touch w-full items-center justify-center rounded-control bg-accent px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-accent/90"
          >
            Request a new reset link
          </Link>
          <Link
            to="/login"
            className="inline-flex min-h-touch w-full items-center justify-center rounded-control border border-border-control bg-surface px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-hover"
          >
            Back to sign in
          </Link>
        </div>
      </AuthFrame>
    );
  }

  if (recoveryState === 'success') {
    return (
      <AuthFrame
        title="Password updated"
        description="Your password has been changed and other sessions have been signed out."
      >
        <Banner tone="success" role="status">
          Password updated successfully. Redirecting to your dashboard...
        </Banner>
        <Button type="button" onClick={() => navigate('/', { replace: true })} className="w-full">
          Go to dashboard
        </Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title="Set new password"
      description="Choose a strong password for your VoltFlow account."
    >
      {errorMsg && !mismatchError && !lengthError && (
        <Banner tone="danger" role="alert">
          {errorMsg}
        </Banner>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <Field
          label="New password"
          error={lengthError}
          hint="At least 8 characters and at most 72 UTF-8 bytes."
        >
          {(props) => (
            <div className="space-y-2">
              <div className="relative flex items-center">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
                />
                <Input
                  {...props}
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="pl-9 pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Eye aria-hidden="true" className="h-4 w-4" />
                  )}
                </button>
              </div>
              {password.length > 0 && (
                <div className="space-y-1">
                  <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                    {[1, 2, 3, 4].map((segment) => (
                      <div
                        key={segment}
                        className={cn(
                          'h-1.5 rounded-full transition-colors',
                          segment <= strength.score ? strength.barClass : 'bg-border'
                        )}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Strength: <span className="font-medium text-foreground">{strength.label}</span>
                  </p>
                </div>
              )}
            </div>
          )}
        </Field>

        <Field label="Confirm new password" error={mismatchError}>
          {(props) => (
            <div className="relative flex items-center">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
              />
              <Input
                {...props}
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="••••••••"
                className="pl-9"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          )}
        </Field>

        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? 'Updating password...' : 'Update password'}
        </Button>
      </form>
    </AuthFrame>
  );
}
