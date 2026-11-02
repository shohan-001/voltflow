import React from 'react';

interface OutletIconProps {
  className?: string;
  size?: number;
}

export function OutletIcon({ className = 'h-5 w-5', size = 24 }: OutletIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Outer socket bezel with rounded corners */}
      <rect x="3" y="3" width="18" height="18" rx="4" />
      {/* Earth pin (top vertical slot) */}
      <line x1="12" y1="7" x2="12" y2="10.5" strokeWidth="2.5" />
      {/* Neutral & Live pins (bottom horizontal slots / dots) */}
      <circle cx="8" cy="15" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="16" cy="15" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}
