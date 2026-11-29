import { AuthFrame } from '../components/ui/AuthFrame';
import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { Banner } from '../components/ui/Banner';
import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { consumeSessionExpiredNotice } from '../lib/api';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';

import { Button } from '../components/ui/Button';


export function LoginPage() {
  const { signInWithPassword, loginAsPreview } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom =
    location.state?.from?.pathname ||
    (typeof location.state?.from === 'string' ? location.state.from : '/');
  // Prevent protocol-relative or backslash open-redirect bypasses (GHSA-wrjc-x8rr-h8h6)
  const from = typeof rawFrom === 'string' && /^\/(?!\/|\\)/.test(rawFrom) ? rawFrom : '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(() => consumeSessionExpiredNotice());
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSessionNotice(null);
    setSubmitting(true);
    try {
      const { error } = await signInWithPassword(email.trim(), password);
      if (error) {
        const msg = error.message || '';
        const lower = msg.toLowerCase();
        if (
          lower.includes('failed to fetch') ||
          lower.includes('networkerror') ||
          lower.includes('network error')
        ) {
          setErrorMsg('Network error: Unable to connect to authentication server. Please check your connection.');
        } else if (
          lower.includes('too many requests') ||
          lower.includes('rate limit') ||
          lower.includes('rate_limit')
        ) {
          setErrorMsg('Too many failed sign-in attempts. Please wait a moment and try again.');
        } else if (lower.includes('email not confirmed')) {
          setErrorMsg('Your email address has not been confirmed yet. Please verify your email.');
        } else if (lower.includes('invalid') || lower.includes('credentials')) {
          setErrorMsg('Incorrect email or password');
        } else {
          setErrorMsg('Incorrect email or password');
        }
        return;
      }
      navigate(from, { replace: true });
    } catch (err: unknown) {
      if (err instanceof Error) {
        const lower = err.message.toLowerCase();
        if (
          lower.includes('failed to fetch') ||
          lower.includes('networkerror') ||
          lower.includes('network error')
        ) {
          setErrorMsg('Network error: Unable to connect to authentication server. Please check your connection.');
          return;
        }
      }
      setErrorMsg('Incorrect email or password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickFill = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('Pass1234!');
  };

  return (
    <AuthFrame title="Sign in" description="Access your outlets, live readings and energy history.">
      {sessionNotice && <Banner tone="warning" role="status">{sessionNotice}</Banner>}
      {errorMsg && <Banner tone="danger" role="alert">{errorMsg}</Banner>}

      <form onSubmit={handleSubmit} className="space-y-5">
        <Field label="Email address">
          {props => (
            <div className="relative flex items-center">
              <Mail aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <Input
                {...props}
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                placeholder="student@university.ac.lk"
                className="pl-9"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
          )}
        </Field>

        <Field label="Password">
          {props => (
            <div className="relative flex items-center">
              <Lock aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <Input
                {...props}
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                className="pl-9 pr-10"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 p-1 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus rounded"
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Eye aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
            </div>
          )}
        </Field>

        <div className="flex items-center justify-end -mt-2">
          <Link
            to="/forgot-password"
            className="text-xs text-muted-foreground hover:text-accent underline min-h-touch inline-flex items-center"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? 'Authenticating...' : 'Sign in'}
        </Button>
      </form>

      {import.meta.env.DEV && (
      <div className="space-y-3 border-t border-border pt-5">

        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">Demo accounts · Development only</p>
          <span className="font-mono text-[10px] text-accent font-semibold tracking-wider uppercase">Dev Only</span>
        </div>

        <div className="grid grid-cols-2 gap-3">

          <Button type="button" variant="outline" onClick={() => handleQuickFill('student@university.ac.lk')}>Student user</Button>

          <Button type="button" variant="outline" onClick={() => handleQuickFill('admin@smartmeter.ceb.lk')}>CEB admin</Button>

        </div>

        {import.meta.env.DEV && import.meta.env.VITE_DEV_PREVIEW === 'true' && (
          <div className="pt-1">
            <Button
              type="button"
              variant="outline"
              className="w-full border-accent/60 bg-accent/10 text-accent hover:border-accent hover:bg-accent/20"
              onClick={() => loginAsPreview?.(true)}
            >
              Enter Dev Preview (CEB Admin · Sample Data)
            </Button>
          </div>
        )}

      </div>
      )}

      <p className="border-t border-border pt-5 text-sm text-muted-foreground">Don't have an account?{' '}
        <Link to="/register" className="inline-flex min-h-touch items-center text-accent-foreground underline">Create account</Link>
      </p>

    </AuthFrame>
  );
}
