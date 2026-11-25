import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { AuthFrame } from '../components/ui/AuthFrame';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { supabase } from '../lib/supabase';

const COOLDOWN_SECONDS = 60;
const GENERIC_CONFIRMATION = 'If an account exists for that email, a reset link has been sent.';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldown > 0) return;

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return;

    setSubmitting(true);
    try {
      const result = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (result?.error) {
        console.error('Supabase resetPasswordForEmail error:', result.error);
      }
    } catch (err) {
      // Anti-enumeration: intentionally ignore errors in UI so we never reveal whether the email exists
      console.error('Supabase resetPasswordForEmail error:', err);
    } finally {
      setSubmitting(false);
      setSubmitted(true);
      setCooldown(COOLDOWN_SECONDS);
    }
  };

  return (
    <AuthFrame
      title="Reset password"
      description="Enter your account email address and we will send a password recovery link."
    >
      {submitted && (
        <Banner tone="success" role="status">
          {GENERIC_CONFIRMATION}
        </Banner>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <Field label="Email address">
          {(props) => (
            <div className="relative flex items-center">
              <Mail
                aria-hidden="true"
                className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
              />
              <Input
                {...props}
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                placeholder="student@university.ac.lk"
                className="pl-9"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}
        </Field>

        <Button
          type="submit"
          disabled={submitting || cooldown > 0}
          className="w-full"
        >
          {submitting ? (
            'Sending reset link...'
          ) : cooldown > 0 ? (
            <span className="tabular-nums">Resend available in {cooldown}s</span>
          ) : (
            'Send reset link'
          )}
        </Button>
      </form>

      <p className="border-t border-border pt-5 text-sm text-muted-foreground">
        Remembered your password?{' '}
        <Link
          to="/login"
          className="inline-flex min-h-touch items-center text-accent-foreground underline"
        >
          Back to sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
