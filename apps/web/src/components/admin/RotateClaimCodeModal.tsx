import React, { useState } from 'react';
import { api, RotateClaimCodeResponse } from '../../lib/api';
import { formatDeviceId, mapAdminError } from '../../lib/adminUtils';
import { Button } from '../ui/Button';
import { AdminDeviceSummary } from '@smartmeter/shared';
import { AlertCircle, KeyRound, Loader2, RefreshCw, ShieldAlert, X } from 'lucide-react';

interface RotateClaimCodeModalProps {
  device: AdminDeviceSummary;
  onClose: () => void;
  onSuccess: (result: RotateClaimCodeResponse) => void;
}

export function RotateClaimCodeModal({
  device,
  onClose,
  onSuccess,
}: RotateClaimCodeModalProps) {
  const [isRotating, setIsRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formattedId = formatDeviceId(device.deviceId);

  const handleRotate = async () => {
    setError(null);
    setIsRotating(true);
    try {
      const response = await api.admin.rotateClaimCode(device.deviceId);
      onSuccess(response);
    } catch (err: unknown) {
      setError(mapAdminError(err));
      setIsRotating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface-elevated/50">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-amber-warning/20 border border-amber-warning/40 flex items-center justify-center text-amber-warning">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Rotate Claim Code</h2>
              <p className="text-xs text-muted-foreground font-mono">
                {formattedId}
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

        {/* Content */}
        <div className="p-6 space-y-4">
          {error && (
            <div className="p-3.5 rounded-xl bg-crimson-alert/10 border border-crimson-alert/30 flex items-start gap-2.5 text-xs text-crimson-alert">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="p-4 rounded-xl bg-surface-elevated border border-border text-xs space-y-2">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <ShieldAlert className="h-4 w-4 text-amber-warning" />
              <span>Security Invalidation Notice</span>
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Generating a new claim code will <strong className="text-foreground">permanently invalidate</strong> any existing physical sticker or prior code for socket <span className="text-foreground font-medium">{device.customName}</span>.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              The new code will be presented <strong className="text-foreground">strictly once</strong> with print label generation. Already approved members will retain their access.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              disabled={isRotating}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleRotate}
              disabled={isRotating}
              className="gap-2 bg-amber-warning hover:bg-amber-warning/90 text-slate-950 font-bold"
            >
              {isRotating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Rotating...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Confirm & Rotate Code
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
