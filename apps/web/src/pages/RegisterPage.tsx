import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Gauge, Lock, Mail, User, UserPlus } from 'lucide-react';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await register(email, password, fullName, role);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-primary to-primary-hover flex items-center justify-center text-white shadow-glow">
            <Gauge className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground font-sans">
            VOLT<span className="text-primary font-mono">FLOW</span>
          </h1>
          <p className="text-xs text-muted-foreground font-mono">
            New Account Registration
          </p>
        </div>

        <Card glow="orange" className="p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-base font-bold text-foreground">Create User Profile</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Set up your profile to manage and claim wall outlet meters
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert font-mono text-xs">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 font-mono text-xs">
            <div>
              <label className="block text-muted-foreground mb-1">Full Name</label>
              <div className="relative">
                <User className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="text"
                  required
                  placeholder="Kasun Perera"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground font-sans text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-muted-foreground mb-1">Email Address</label>
              <div className="relative">
                <Mail className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="email"
                  required
                  placeholder="student@university.ac.lk"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-muted-foreground mb-1">Password (min 8 chars)</label>
              <div className="relative">
                <Lock className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-muted-foreground mb-1">Role Privileges</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('user')}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    role === 'user'
                      ? 'bg-primary/10 border-primary text-primary font-bold'
                      : 'bg-surface-elevated border-border text-muted-foreground'
                  }`}
                >
                  Student User
                </button>
                <button
                  type="button"
                  onClick={() => setRole('admin')}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    role === 'admin'
                      ? 'bg-emerald-neon/10 border-emerald-neon text-emerald-neon font-bold'
                      : 'bg-surface-elevated border-border text-muted-foreground'
                  }`}
                >
                  Admin Engineer
                </button>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="w-full font-mono text-xs gap-2 py-2.5 mt-2"
            >
              <UserPlus className="h-4 w-4" />
              {submitting ? 'Creating Profile...' : 'Complete Registration'}
            </Button>
          </form>

          <div className="text-center text-xs text-muted-foreground font-mono pt-2 border-t border-border">
            Already have an account?{' '}
            <Link to="/login" className="text-primary hover:underline font-semibold">
              Sign In
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
