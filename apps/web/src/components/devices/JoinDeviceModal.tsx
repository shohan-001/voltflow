import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Input } from '../ui/Input';
import { Banner } from '../ui/Banner';

import React, { useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { Button } from '../ui/Button';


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

  return <Dialog open={isOpen} onClose={handleClose} title="Join smart outlet" description="Claim or join using the device ID and claim code.">

    <div className="space-y-5">
      {errorMsg && <Banner tone="danger" role="alert">{errorMsg}</Banner>}
      {successMsg && <Banner tone={isPendingApproval ? 'warning' : 'success'} role="status">
        <p>{successMsg}</p>{isPendingApproval && <p className="mt-1 text-sm text-muted-foreground">The outlet owner must approve your membership before data is accessible.</p>}
      </Banner>}

      <form onSubmit={handleSubmit} className="space-y-5">

        <Field label="Device ID (MAC)" error={deviceIdError}>{props => <Input
          {...props}
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={17}
          placeholder="e.g. a0b7651234ab"
          value={deviceIdInput}
          onChange={e => { setDeviceIdInput(e.target.value); if (deviceIdError) setDeviceIdError(null); }}
          onBlur={handleDeviceIdBlur}
          required
          disabled={submitting}
          className="font-code" />}</Field>

        <Field label="Claim code" hint="10-character code printed on the meter label.">{props => <Input
          {...props}
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={11}
          placeholder="XXXXX-XXXXX"
          value={claimCodeDisplay}
          onChange={handleClaimCodeChange}
          required
          disabled={submitting}
          className="font-code tracking-wider" />}</Field>

        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
          <Button type="button" variant="outline" onClick={handleClose} disabled={submitting}>Cancel</Button>
          <Button type="submit" disabled={submitting || Boolean(successMsg)}>{submitting ? 'Submitting...' : 'Join outlet'}</Button>
        </div>

      </form>

    </div>

  </Dialog>;
}
