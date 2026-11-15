import React, { useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { Button } from '../ui/Button';
import { Check, Clock, Cpu, KeyRound, ShieldAlert, X } from 'lucide-react';

interface JoinDeviceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function JoinDeviceModal({ isOpen, onClose, onSuccess }: JoinDeviceModalProps) {
  const [deviceIdInput, setDeviceIdInput] = useState('');
  const [claimCodeDisplay, setClaimCodeDisplay] = useState('');
  const [deviceIdError, setDeviceIdError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPendingApproval, setIsPendingApproval] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  // Forgiving Claim Code Formatter: Show as XXXXX-XXXXX
  const handleClaimCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Strip dashes, spaces, and invalid characters, convert to uppercase Crockford Base32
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

  const handleReset = () => {
    setDeviceIdInput('');
    setClaimCodeDisplay('');
    setDeviceIdError(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsPendingApproval(false);
    setSubmitting(false);
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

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

    setSubmitting(true);
    try {
      const res = await api.devices.join({
        deviceId: normalizedDeviceId,
        claimCode: normalizedClaimCode,
      });

      if (res.status === 'approved') {
        setSuccessMsg(res.message || 'Device successfully claimed');
        setTimeout(() => {
          handleClose();
          onSuccess();
        }, 1200);
      } else if (res.status === 'pending') {
        setIsPendingApproval(true);
        setSuccessMsg(res.message || 'Join request submitted and pending owner approval');
        setTimeout(() => {
          handleClose();
          onSuccess();
        }, 2200);
      } else {
        handleClose();
        onSuccess();
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.statusCode === 401) {
          // Generic message: never hint which credential failed
          setErrorMsg('Invalid device ID or claim code');
        } else if (err.statusCode === 429) {
          setErrorMsg('Too many attempts, try again later');
        } else if (err.statusCode === 409) {
          if (err.error === 'ALREADY_MEMBER') {
            setErrorMsg('You are already a member or applicant for this device.');
          } else if (err.error === 'PENDING_LIMIT_REACHED') {
            setErrorMsg('This device has reached its limit of pending requests.');
          } else {
            setErrorMsg(err.message || 'Device join request could not be processed.');
          }
        } else if (err.statusCode === 403) {
          if (err.error === 'MEMBERSHIP_REJECTED') {
            setErrorMsg('Your membership application was rejected by the owner.');
          } else {
            setErrorMsg(err.message || 'Access to this device was forbidden.');
          }
        } else {
          setErrorMsg(err.message || 'Failed to join device. Please verify your credentials.');
        }
      } else if (err instanceof Error) {
        if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
          setErrorMsg('Network connection failure. Please check your internet connection and try again.');
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg('An unexpected error occurred. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">Join Smart Outlet</h3>
              <p className="text-xs text-muted-foreground">Claim or join with Device ID and Claim Code</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-surface-elevated transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert text-xs flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className={`p-3 rounded-xl text-xs flex items-start gap-2.5 ${
            isPendingApproval
              ? 'bg-amber-500/15 border border-amber-500/30 text-amber-400'
              : 'bg-emerald-neon/15 border border-emerald-neon/30 text-emerald-neon'
          }`}>
            {isPendingApproval ? (
              <Clock className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <Check className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold">{successMsg}</p>
              {isPendingApproval && (
                <p className="text-[11px] opacity-80 mt-1">
                  The outlet owner must approve your membership before data is accessible.
                </p>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 font-mono text-xs">
          <div>
            <label className="block text-muted-foreground mb-1.5 font-sans">
              Device ID (MAC)
            </label>
            <div className="relative">
              <input
                type="text"
                maxLength={17}
                placeholder="e.g. a0b7651234ab"
                value={deviceIdInput}
                onChange={(e) => {
                  setDeviceIdInput(e.target.value);
                  if (deviceIdError) setDeviceIdError(null);
                }}
                onBlur={handleDeviceIdBlur}
                className={`w-full p-2.5 rounded-xl bg-surface-elevated border text-foreground tracking-wider font-mono text-xs focus:outline-none transition-colors ${
                  deviceIdError
                    ? 'border-crimson-alert text-crimson-alert'
                    : 'border-border focus:border-primary'
                }`}
                required
                disabled={submitting}
              />
            </div>
            {deviceIdError && (
              <p className="mt-1 text-[11px] text-crimson-alert font-sans">{deviceIdError}</p>
            )}
          </div>

          <div>
            <label className="block text-muted-foreground mb-1.5 font-sans">
              Claim Code
            </label>
            <div className="relative">
              <input
                type="text"
                maxLength={11}
                placeholder="XXXXX-XXXXX"
                value={claimCodeDisplay}
                onChange={handleClaimCodeChange}
                className="w-full p-2.5 rounded-xl bg-surface-elevated border border-border text-foreground tracking-widest font-mono text-xs focus:outline-none focus:border-primary uppercase"
                required
                disabled={submitting}
              />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground font-sans">
              10-character code printed on the meter label
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitting || Boolean(successMsg)}
              className="gap-1.5"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {submitting ? 'Submitting...' : 'Join Outlet'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
