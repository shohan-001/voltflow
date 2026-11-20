import React from 'react';
import { Dialog } from '../../apps/web/src/components/ui/Dialog';
import { Button } from '../../apps/web/src/components/ui/Button';

export function JoinDeviceModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void; onSuccess: () => void }) {
  return <Dialog open={isOpen} onClose={onClose} title="Join workflow preview" footer={<Button type="button" variant="secondary" onClick={onClose}>Close preview</Button>}>
    <p className="text-sm text-muted-foreground">The app's existing join workflow is unchanged. This isolated preview has no connected account.</p>
  </Dialog>;
}
