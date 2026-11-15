import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Gauge, KeyRound, Lock, Mail, User } from 'lucide-react';

export function LoginPage() {
  const { signInWithPassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || (typeof location.state?.from === 'string' ? location.state.from : '/');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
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
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-primary to-primary-hover flex items-center justify-center text-white shadow-glow">
            <Gauge className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground font-sans">
            VOLT<span className="text-primary font-mono">FLOW</span>
          </h1>
          <p className="text-xs text-muted-foreground font-mono">
            Smart Energy Meter Portal · 230 V / 50 Hz CEB Grid
          </p>
        </div>

        {/* Login Card */}
        <Card glow="orange" className="p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-base font-bold text-foreground">Sign In to Energy Console</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Enter your credentials to access live outlet telemetry
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert font-mono text-xs">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-mono text-muted-foreground mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  placeholder="student@university.ac.lk"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs font-mono focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-muted-foreground mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs font-mono focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="w-full font-mono text-xs gap-2 py-2.5"
            >
              <KeyRound className="h-4 w-4" />
              {submitting ? 'Authenticating...' : 'Sign In'}
            </Button>
          </form>

          {/* Demo Quick Fill Buttons */}
          <div className="pt-2 border-t border-border">
            <span className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground block mb-2 text-center">
              Demo / Mock Accounts (Development Only)
            </span>
            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              <button
                type="button"
                onClick={() => handleQuickFill('student@university.ac.lk')}
                className="p-2 rounded bg-surface-elevated hover:bg-border text-foreground flex items-center justify-center gap-1.5 transition-colors border border-border"
              >
                <User className="h-3.5 w-3.5 text-primary" />
                <span>Student User</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickFill('admin@smartmeter.ceb.lk')}
                className="p-2 rounded bg-surface-elevated hover:bg-border text-foreground flex items-center justify-center gap-1.5 transition-colors border border-border"
              >
                <User className="h-3.5 w-3.5 text-primary" />
                <span>CEB Admin</span>
              </button>
            </div>
          </div>

          <div className="text-center pt-2 border-t border-border">
            <span className="text-xs text-muted-foreground">Don't have an account? </span>
            <Link to="/register" className="text-xs text-primary font-semibold hover:underline">
              Claim or Join a Meter
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
