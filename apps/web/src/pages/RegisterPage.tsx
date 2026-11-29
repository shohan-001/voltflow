import { AuthFrame } from '../components/ui/AuthFrame';
import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { Banner } from '../components/ui/Banner';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, getApiErrorCode } from '../lib/api';
import { User, Mail, Lock, Eye, EyeOff, Cpu, KeyRound } from 'lucide-react';

import { Button } from '../components/ui/Button';


export function RegisterPage() {
  const { signInWithPassword } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Form Fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

  // 1. Support prefill from URL: ?device=a0b7651234ab&code=XXXXX-XXXXX (e.g. from QR code or direct link)
  useEffect(() => {
    const prefillDevice = searchParams.get('device') || searchParams.get('deviceId');
    if (prefillDevice) {
      const normalized = prefillDevice.replace(/[-:\s]/g, '').toLowerCase();
      setDeviceIdInput(normalized);
      if (/^[0-9a-f]{12}$/.test(normalized)) {
        setDeviceIdError(null);
      }
    }

    const prefillCode = searchParams.get('code') || searchParams.get('claimCode');
    if (prefillCode) {
      const cleaned = prefillCode.replace(/[^23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz]/g, '').toUpperCase();
      if (cleaned.length <= 5) {
        setClaimCodeDisplay(cleaned);
      } else {
        setClaimCodeDisplay(`${cleaned.slice(0, 5)}-${cleaned.slice(5, 10)}`);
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

  const passwordError = errorMsg?.startsWith('Password must') || errorMsg?.startsWith('Password cannot') ? errorMsg : undefined;
  const codeError = errorMsg?.startsWith('Claim code must') ? errorMsg : undefined;

  // Pending approval remains the existing registration state.
  if (isPendingApproval) {
    return <AuthFrame title="Waiting for approval" description="The meter owner will review your request.">
      {signInFailedMessage && <Banner tone="warning" role="status">{signInFailedMessage}
        <Link to="/login" className="mt-2 flex min-h-touch items-center text-accent-foreground underline">Sign in to your account</Link>
      </Banner>}

      <div className="space-y-4">

        <p className="break-words text-sm" role="status">Request sent for <strong>{registeredEmail}</strong>.</p>

        <Button onClick={() => navigate('/')} className="w-full">Go to dashboard</Button>

        <Button variant="outline" onClick={() => navigate('/login')} className="w-full">Back to sign in</Button>

      </div>

    </AuthFrame>;
  }

  return <AuthFrame title="Create account" description="Register your profile and use the device label to claim or join an outlet.">
    {signInFailedMessage && <Banner tone="warning" role="status">{signInFailedMessage}
      <Link to="/login" className="mt-2 flex min-h-touch items-center text-accent-foreground underline">Proceed to login</Link>
    </Banner>}
    {errorMsg && !passwordError && !codeError && <Banner tone="danger" role="alert">{errorMsg}{offerSignIn && <Link to="/login" className="mt-2 flex min-h-touch items-center text-accent-foreground underline">Sign in to your existing account</Link>}</Banner>}

    <form onSubmit={handleSubmit} className="space-y-5">
      <Field label="Full name">
        {props => (
          <div className="relative flex items-center">
            <User aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
            <Input
              {...props}
              type="text"
              required
              autoComplete="name"
              placeholder="Kasun Perera"
              className="pl-9"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
            />
          </div>
        )}
      </Field>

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

      <Field error={passwordError} label="Password" hint="At least 8 characters and at most 72 UTF-8 bytes.">
        {props => (
          <div className="relative flex items-center">
            <Lock aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
            <Input
              {...props}
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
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

      <div className="space-y-5 border-t border-border pt-5">
        <h2 className="text-sm font-semibold">Device label</h2>
        <Field
          label="Device ID (MAC address)"
          hint={<span className="font-code">12 hex characters. Colons and dashes from the hardware label are accepted.</span>}
          error={deviceIdError}
        >
          {props => (
            <div className="relative flex items-center">
              <Cpu aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <Input
                {...props}
                type="text"
                inputMode="text"
                required
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="a0b7651234ab"
                value={deviceIdInput}
                onChange={e => {
                  setDeviceIdInput(e.target.value);
                  if (deviceIdError) setDeviceIdError(null);
                }}
                onBlur={handleDeviceIdBlur}
                className="pl-9 font-code"
              />
            </div>
          )}
        </Field>

        <Field
          label="Claim code"
          error={codeError}
          hint={<span className="font-code">10 letters and digits on the meter label. Codes do not contain O, I, L, 0 or 1.</span>}
        >
          {props => (
            <div className="relative flex items-center">
              <KeyRound aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <Input
                {...props}
                type="text"
                inputMode="text"
                required
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="ABCDE-FGHJK"
                value={claimCodeDisplay}
                onChange={handleClaimCodeChange}
                maxLength={11}
                className="pl-9 font-code tracking-wider"
              />
            </div>
          )}
        </Field>
      </div>

      <Button type="submit" disabled={submitting} className="w-full">{submitting ? 'Creating account…' : 'Create account'}</Button>

    </form>

    <p className="border-t border-border pt-5 text-sm text-muted-foreground">Already have an account?{' '}
      <Link to="/login" className="inline-flex min-h-touch min-w-touch items-center justify-center text-accent-foreground underline">Sign in</Link>
    </p>

  </AuthFrame>;
}
