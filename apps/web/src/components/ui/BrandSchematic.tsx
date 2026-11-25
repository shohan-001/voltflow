import React from 'react';

/** Decorative concept illustration of the outlet meter. */
export function BrandSchematic() {
  return (
    <svg className="h-full w-full text-muted-foreground" aria-hidden="true" viewBox="0 0 240 160" fill="none" stroke="currentColor" strokeLinejoin="round">
      <g opacity=".32" strokeDasharray="3 5">
        <path d="m8 119 112-64 112 64M22 138l112-64 100 58M4 99l112-64 115 65"/>
      </g>
      <g strokeWidth="1.7">
        <path fill="rgb(var(--color-surface-hover))" d="m39 82 99-57q5-3 11 0l54 31q6 4 6 9v18q0 5-6 8l-99 58q-6 3-12 0l-53-31q-5-3-5-9V91q0-6 5-9Z"/>
        <path fill="rgb(var(--color-surface))" d="m39 82 99-57q5-3 11 0l54 31q8 5 0 10l-100 58q-5 3-11 0L39 93q-9-5 0-11Z"/>
        <path d="M99 126v23M48 98v15m8-10v14m8-10v14m8-9v14"/>
        <g transform="matrix(.94,-.54,.96,.55,51,88)">
          <rect x="0" y="0" width="76" height="43" rx="7"/>
          <path strokeWidth="4" d="M18 22v8m20-20v8m16 4v8"/>
          <rect x="86" y="5" width="18" height="34" rx="5"/>
          <path d="M91 12h8m-8 5h8m-8 5h8m-8 5h8"/>
        </g>
      </g>
    </svg>
  );
}
