import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, getApiErrorCode } from '../lib/api';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Clock, Cpu, Gauge, KeyRound, Lock, Mail, ShieldAlert, User, UserPlus } from 'lucide-react';

export function RegisterPage() {
  const { signInWithPassword } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Form Fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [deviceIdInput, setDeviceIdInput] = useState('');
  const [claimCodeDisplay, setClaimCodeDisplay] = useState('');

  // Validation & Error States
  const [deviceIdError, setDeviceIdError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offerSignIn, setOfferSignIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signInFailedMessage, setSignInFailedMessage] = useState<string | null>(null);

  // Success Pending State View
  const [isPendingApproval, setIsPendingApproval] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');

  // 1. Support prefill from URL: ?device=a0b7651234ab (e.g. from QR code on physical meter)
  useEffect(() => {
    const prefillDevice = searchParams.get('device') || searchParams.get('deviceId');
    if (prefillDevice) {
      const normalized = prefillDevice.replace(/[-:\s]/g, '').toLowerCase();
      setDeviceIdInput(normalized);
      if (/^[0-9a-f]{12}$/.test(normalized)) {
        setDeviceIdError(null);
      }
    }
  }, [searchParams]);

  // Forgiving Claim Code Formatter: Show as XXXXX-XXXXX
  const handleClaimCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Strip dashes, spaces, and invalid Crockford Base32 characters, convert to uppercase
    const cleaned = raw.replace(/[^23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz]/g, '').toUpperCase();
    if (cleaned.length <= 5) {
      setClaimCodeDisplay(cleaned);
    } else {
      setClaimCodeDisplay(`${cleaned.slice(0, 5)}-${cleaned.slice(5, 10)}`);
    }
  };

  // Device ID Validation on Blur
  const handleDeviceIdBlur = () => {
    const normalized = deviceIdInput.replace(/[-:\s]/g, '').toLowerCase();
    if (normalized.length > 0 && !/^[0-9a-f]{12}$/.test(normalized)) {
      setDeviceIdError('Device ID must be 12 hex characters (e.g. a0b7651234ab)');
    } else {
      setDeviceIdError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setOfferSignIn(false);
    setSignInFailedMessage(null);

    // 1. Normalise Device ID
    const normalizedDeviceId = deviceIdInput.replace(/[-:\s]/g, '').toLowerCase();
    if (!/^[0-9a-f]{12}$/.test(normalizedDeviceId)) {
      setDeviceIdError('Device ID must be 12 hex characters (e.g. a0b7651234ab)');
      return;
    }

    // 2. Normalise Claim Code
    const normalizedClaimCode = claimCodeDisplay.replace(/[-\s]/g, '').toUpperCase();
    if (normalizedClaimCode.length !== 10) {
      setErrorMsg('Claim code must be 10 characters (e.g. XXXXX-XXXXX)');
      return;
    }

    // 3. Password Length & Byte check
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    const byteLength = new TextEncoder().encode(password).length;
    if (byteLength > 72) {
      setErrorMsg('Password cannot exceed 72 bytes.');
      return;
    }

    // Capture values for registration and sign-in
    const submittedEmail = email.trim().toLowerCase();
    const submittedPassword = password;
    const submittedFullName = fullName.trim();

    setSubmitting(true);
    try {
      // POST { email, password, fullName, deviceId, claimCode } through raw unauthenticated client
      const res = await api.auth.register({
        email: submittedEmail,
        password: submittedPassword,
        fullName: submittedFullName,
        deviceId: normalizedDeviceId,
        claimCode: normalizedClaimCode,
      });

      // Clear everything on SUCCESS
      setFullName('');
      setEmail('');
      setPassword('');
      setDeviceIdInput('');
      setClaimCodeDisplay('');

      // Handle response
      if (res.status === 'owner') {
        const { error: signInError } = await signInWithPassword(submittedEmail, submittedPassword);
        if (signInError) {
          setSignInFailedMessage(
            'Registration was successful, but automatic sign-in failed. Please sign in with your email and password at the login page.'
          );
        } else {
          navigate('/', { replace: true });
        }
      } else if (res.status === 'pending') {
        const { error: signInError } = await signInWithPassword(submittedEmail, submittedPassword);
        setRegisteredEmail(submittedEmail);
        setIsPendingApproval(true);
        if (signInError) {
          setSignInFailedMessage(
            'Registration was submitted, but automatic sign-in failed. Please sign in with your email and password at the login page.'
          );
        }
      }
    } catch (err: unknown) {
      // On FAILED attempt: keep fullName, email, and password in the form!
      const code = getApiErrorCode(err);
      const status = (err as any)?.statusCode || (err as any)?.status;

      if (code === 'INVALID_CREDENTIALS' || status === 401) {
        // Clear claim code on 401 only
        setClaimCodeDisplay('');
        setErrorMsg('Invalid device ID or claim code');
      } else if (code === 'USER_ALREADY_EXISTS') {
        setErrorMsg('A user with this email address is already registered.');
        setOfferSignIn(true);
      } else if (code === 'PENDING_LIMIT_REACHED') {
        setErrorMsg('The device owner has too many pending requests.');
      } else if (
        code === 'RATE_LIMIT_EXCEEDED' ||
        code === 'DEVICE_RATE_LIMIT_EXCEEDED' ||
        status === 429
      ) {
        setErrorMsg('Too many attempts, try again later');
      } else if (
        err instanceof Error &&
        (err.message.includes('Failed to fetch') || err.message.includes('NetworkError'))
      ) {
        setErrorMsg('Network connection failure. Please check your internet connection and try again.');
      } else {
        setErrorMsg((err as any)?.message || 'Registration failed. Please check your details.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // Pending Approval View (When registered as member pending owner approval)
  // -------------------------------------------------------------
  if (isPendingApproval) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center p-4 bg-background">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="h-12 w-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-500 shadow-[0_0_15px_rgba(255,179,0,0.25)]">
              <Clock className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground font-sans">
              Request Pending Approval
            </h1>
            <p className="text-xs text-muted-foreground font-mono">
              Smart Energy Meter Portal · Sri Lanka CEB Grid
            </p>
          </div>

          <Card glow="orange" className="p-6 sm:p-8 space-y-5 text-center">
            {signInFailedMessage ? (
              <div className="p-3.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-xs space-y-2 text-left">
                <p>{signInFailedMessage}</p>
                <div className="pt-1">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 text-primary hover:underline font-bold"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Sign in to your account
                  </Link>
                </div>
              </div>
            ) : null}

            <div className="space-y-3">
              <div className="h-10 w-10 mx-auto rounded-full bg-surface-elevated border border-border flex items-center justify-center text-amber-400">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <h2 className="text-base font-bold text-foreground">
                Waiting for Device Owner Confirmation
              </h2>
              <p className="text-xs text-muted-foreground font-mono leading-relaxed text-left">
                Your account (<strong className="text-foreground">{registeredEmail}</strong>) has been created and your request to join outlet <strong className="text-foreground">{deviceIdInput}</strong> was submitted.
              </p>
              <div className="p-3.5 rounded-xl bg-surface-elevated/60 border border-border text-xs font-mono text-muted-foreground text-left space-y-2">
                <div className="flex items-center gap-2 text-foreground font-semibold">
                  <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                  Status: PENDING
                </div>
                <p className="text-[11px] leading-relaxed">
                  The meter owner must review and approve your membership application in their Devices portal before live voltage and telemetry data can be streamed to your dashboard.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-border flex flex-col gap-2">
              <Button
                variant="primary"
                onClick={() => navigate('/')}
                className="w-full font-mono text-xs py-2.5"
              >
                Go to Dashboard
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate('/login')}
                className="w-full font-mono text-xs py-2.5"
              >
                Return to Sign In
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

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

        <Card glow="orange" className="p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-base font-bold text-foreground">Create Account & Register Meter</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Enter your meter credentials from the device label to claim or join
            </p>
          </div>

          {signInFailedMessage && (
            <div className="p-3.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-xs space-y-2">
              <p>{signInFailedMessage}</p>
              <div className="pt-1">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline font-bold"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Proceed to Login
                </Link>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert font-mono text-xs space-y-2">
              <p>{errorMsg}</p>
              {offerSignIn && (
                <div className="pt-1">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 text-primary hover:underline font-bold"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Sign in to your existing account
                  </Link>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 font-mono text-xs">
            {/* Full Name */}
            <div>
              <label className="block text-muted-foreground mb-1">Full Name</label>
              <div className="relative">
                <User className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Kasun Perera"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground font-sans text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            {/* Email Address */}
            <div>
              <label className="block text-muted-foreground mb-1">Email Address</label>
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
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-muted-foreground">Password</label>
                <span className="text-[10px] text-muted-foreground/80">8 to 72 bytes</span>
              </div>
              <div className="relative">
                <Lock className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs focus:outline-none focus:border-primary"
                />
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                Must be at least 8 characters and at most 72 UTF-8 bytes.
              </p>
            </div>

            {/* Device ID (12 Hex Characters) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-muted-foreground">Device ID (MAC Address)</label>
                <span className="text-[10px] text-muted-foreground/80">12 hex characters</span>
              </div>
              <div className="relative">
                <Cpu className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="text"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="a0b7651234ab"
                  value={deviceIdInput}
                  onChange={(e) => {
                    setDeviceIdInput(e.target.value);
                    if (deviceIdError) setDeviceIdError(null);
                  }}
                  onBlur={handleDeviceIdBlur}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs uppercase tracking-wider focus:outline-none focus:border-primary font-mono"
                />
              </div>
              {deviceIdError ? (
                <p className="text-[10px] text-crimson-alert mt-1">{deviceIdError}</p>
              ) : (
                <p className="text-[10px] text-muted-foreground mt-1">
                  Accepts colons, dashes, or plain text from hardware label.
                </p>
              )}
            </div>

            {/* Claim Code (XXXXX-XXXXX) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-muted-foreground">Claim Code</label>
                <span className="text-[10px] text-muted-foreground/80">Base32 Code</span>
              </div>
              <div className="relative">
                <KeyRound className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <input
                  type="text"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="ABCDE-FGHJK"
                  value={claimCodeDisplay}
                  onChange={handleClaimCodeChange}
                  maxLength={11}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-elevated border border-border text-foreground text-xs uppercase tracking-widest font-mono focus:outline-none focus:border-primary"
                />
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                Found on the physical smart meter tamper label (10 letters & digits). Claim codes use Crockford Base32 and never contain the letters O, I, L or the digits 0, 1.
              </p>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="w-full font-mono text-xs gap-2 py-2.5 mt-2"
            >
              <UserPlus className="h-4 w-4" />
              {submitting ? 'Registering Meter...' : 'Complete Registration'}
            </Button>
          </form>

          <div className="text-center pt-2 border-t border-border">
            <span className="text-xs text-muted-foreground">Already have an account? </span>
            <Link to="/login" className="text-xs text-primary font-semibold hover:underline">
              Sign In
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
