import React from 'react';
import { OutletIcon } from './OutletIcon';

/** A decorative brand illustration, not a device reading or hardware diagram. */
export function BrandSchematic() {
  return <div className="vf-schematic" aria-hidden="true">
    <div className="vf-schematic-stack">
      <div className="vf-schematic-base" />
      <div className="vf-schematic-middle" />
      <div className="vf-schematic-face">
        <span className="vf-schematic-marker" />
        <OutletIcon size={116} className="h-28 w-28 text-foreground" />
      </div>
    </div>
    <p className="vf-schematic-label text-xs text-muted-foreground">One outlet. A clearer picture.</p>
  </div>;
}
