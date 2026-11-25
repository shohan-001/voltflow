import { Dialog } from '../ui/Dialog';


import { Banner } from '../ui/Banner';

import React, { useState } from 'react';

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
    } catch { }
  };

  return <Dialog
    open={Boolean(claimCode)}
    onClose={onClose}
    title="New claim code generated"
    description="Save this code before closing."
    footer={<Button onClick={onClose}>I have saved this code</Button>}>

    <Banner tone="warning" title="Shown once">This code cannot be shown again. Store it securely or give it to the authorized member.</Banner>

    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded border border-border p-4">
      <div>
        <p className="mb-2 text-xs text-muted-foreground">Claim code</p>
        <p className="select-all break-all font-code text-lg tracking-wider">{claimCode}</p>
      </div>
      <Button variant="outline" onClick={handleCopy}>{copied ? 'Copied' : 'Copy'}</Button>
    </div>
    <p role="status" className="sr-only">{copied ? 'Claim code copied' : ''}</p>

  </Dialog>;
}
