import React, { useState } from 'react';
import { Check, Copy, KeyRound, ShieldAlert, X } from 'lucide-react';
import { Button } from '../ui/Button';

interface ClaimCodeModalProps {
  claimCode: string | null;
  onClose: () => void;
}

export function ClaimCodeModal({ claimCode, onClose }: ClaimCodeModalProps) {
  const [copied, setCopied] = useState(false);

  if (!claimCode) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(claimCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-code-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#141923] border border-[#263044] shadow-2xl p-6 text-foreground font-sans space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#263044]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 border border-primary/30 text-primary">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 id="claim-code-modal-title" className="text-base font-bold text-[#F1F5F9]">
                New Claim Code Generated
              </h2>
              <span className="font-mono text-[11px] text-[#9CA3AF]">
                One-Time Hardware Secret Access Key
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-[#9CA3AF] hover:text-foreground hover:bg-[#1C2333] transition-colors"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Security Warning Notice */}
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Critical Security Notice</span>
          </div>
          <p className="text-xs font-mono leading-relaxed text-[#F1F5F9]/90">
            This code cannot be shown again. It is stored only as a keyed hash in the database.
            Store it securely or give it to the authorized member.
          </p>
        </div>

        {/* Claim Code Display Box */}
        <div className="p-4 rounded-xl bg-[#1C2333] border border-[#263044] flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="text-[10px] font-mono text-[#9CA3AF] uppercase">
              Rotated Claim Code (Crockford Base32)
            </span>
            <div className="font-mono text-lg font-bold tracking-wider text-primary select-all">
              {claimCode}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopy}
            className="font-mono text-xs gap-1.5 border-[#263044] hover:bg-[#263044]/60"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-neon" />
                <span className="text-emerald-neon">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </Button>
        </div>

        {/* Done / Close Button */}
        <div className="flex justify-end pt-2">
          <Button
            variant="primary"
            onClick={onClose}
            className="font-mono text-xs px-5 py-2 font-semibold"
          >
            I have saved this code
          </Button>
        </div>
      </div>
    </div>
  );
}
