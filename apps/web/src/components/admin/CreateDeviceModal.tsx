import React, { useState } from 'react';
import { api } from '../../lib/api';
import { isValidDeviceId, mapAdminError, normalizeDeviceId } from '../../lib/adminUtils';
import { Button } from '../ui/Button';
import { AdminRegisterDeviceResponse } from '@smartmeter/shared';
import { AlertCircle, Cpu, Loader2, Plus, X } from 'lucide-react';

interface CreateDeviceModalProps {
  onClose: () => void;
  onSuccess: (result: AdminRegisterDeviceResponse) => void;
}

export function CreateDeviceModal({ onClose, onSuccess }: CreateDeviceModalProps) {
  const [rawDeviceId, setRawDeviceId] = useState('');
  const [customName, setCustomName] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [tariffPerKwhLkr, setTariffPerKwhLkr] = useState<number>(42.0);
  const [maxMembers, setMaxMembers] = useState<number>(5);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedId = normalizeDeviceId(rawDeviceId);
  const isIdValid = isValidDeviceId(normalizedId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isIdValid) {
      setError('Device MAC ID must consist of exactly 12 hexadecimal characters (0-9, a-f).');
      return;
    }

    if (!customName.trim()) {
      setError('Socket name is required.');
      return;
    }

    if (maxMembers < 1 || maxMembers > 100) {
      setError('Maximum members must be between 1 and 100.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await api.admin.registerDevice({
        deviceId: normalizedId,
        customName: customName.trim(),
        locationTag: locationTag.trim() || undefined,
        tariffPerKwhLkr: Number(tariffPerKwhLkr) || 42.0,
        maxMembers: Number(maxMembers) || 5,
      });

      onSuccess(response);
    } catch (err: unknown) {
      setError(mapAdminError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface-elevated/50">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-primary/20 border border-primary/40 flex items-center justify-center text-primary">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Provision Smart Outlet</h2>
              <p className="text-xs text-muted-foreground">
                Register new ESP32 / PZEM-004T meter hardware in fleet
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-surface-elevated transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3.5 rounded-xl bg-crimson-alert/10 border border-crimson-alert/30 flex items-start gap-2.5 text-xs text-crimson-alert">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Device ID with forgiving input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">
                Physical Device ID (MAC Address) <span className="text-primary">*</span>
              </label>
              {rawDeviceId && (
                <span
                  className={`text-[11px] font-mono font-medium ${
                    isIdValid ? 'text-emerald-neon' : 'text-crimson-alert'
                  }`}
                >
                  {isIdValid ? `✓ Valid: ${normalizedId}` : `12 hex needed (${normalizedId.length}/12)`}
                </span>
              )}
            </div>
            <input
              type="text"
              value={rawDeviceId}
              onChange={(e) => setRawDeviceId(e.target.value)}
              placeholder="e.g. e8:3d:c1:94:1a:a4 or e83dc1941aa4"
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border text-xs font-mono text-foreground focus:outline-none focus:border-primary transition-colors"
              autoFocus
              required
            />
            <p className="text-[11px] text-muted-foreground">
              Accepts colons, dashes, spaces, and uppercase letters. Automatically normalises to 12 lowercase hex characters.
            </p>
          </div>

          {/* Socket Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Socket / Meter Name <span className="text-primary">*</span>
            </label>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. EE Department Bench Meter #1"
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border text-xs text-foreground focus:outline-none focus:border-primary transition-colors"
              required
            />
          </div>

          {/* Location Tag */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Physical Location Tag
            </label>
            <input
              type="text"
              value={locationTag}
              onChange={(e) => setLocationTag(e.target.value)}
              placeholder="e.g. Power Electronics Lab - Bench 4"
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border text-xs text-foreground focus:outline-none focus:border-primary transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            {/* Tariff */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Flat Tariff (LKR/kWh)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={tariffPerKwhLkr}
                onChange={(e) => setTariffPerKwhLkr(parseFloat(e.target.value) || 0)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border text-xs font-mono text-foreground focus:outline-none focus:border-primary transition-colors tabular-nums"
              />
            </div>

            {/* Max Members */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Max Approved Members
              </label>
              <input
                type="number"
                min="1"
                max="100"
                value={maxMembers}
                onChange={(e) => setMaxMembers(parseInt(e.target.value, 10) || 5)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border text-xs font-mono text-foreground focus:outline-none focus:border-primary transition-colors tabular-nums"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isSubmitting || !isIdValid || !customName.trim()}
              className="gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Provisioning...
                </>
              ) : (
                <>
                  <Cpu className="h-4 w-4" />
                  Provision Outlet
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
