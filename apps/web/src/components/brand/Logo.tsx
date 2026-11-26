import React, { useId } from 'react';
import { cn } from '../../lib/utils';

export interface LogoProps {
  variant?: 'mark' | 'horizontal' | 'stacked';
  size?: number;
  title?: string;
  decorative?: boolean;
  className?: string;
}

const WORDMARK_PATH =
  'M16.36 36L10.04 36L0.21 5.76L4.77 5.76L13.15 31.57L21.63 5.76L26.19 5.76L16.36 36M36.67 36.63Q33.26 36.63 30.77 35.10Q28.27 33.56 26.91 30.87Q25.56 28.17 25.56 24.64Q25.56 21.09 26.94 18.39Q28.33 15.69 30.83 14.19Q33.33 12.69 36.67 12.69Q40.07 12.69 42.57 14.22Q45.07 15.76 46.43 18.44Q47.80 21.13 47.80 24.64Q47.80 28.19 46.42 30.89Q45.05 33.59 42.55 35.11Q40.05 36.63 36.67 36.63M36.67 32.49Q39.92 32.49 41.53 30.30Q43.13 28.10 43.13 24.64Q43.13 21.09 41.51 18.96Q39.88 16.83 36.67 16.83Q34.46 16.83 33.03 17.82Q31.61 18.82 30.91 20.58Q30.22 22.33 30.22 24.64Q30.22 28.21 31.86 30.35Q33.50 32.49 36.67 32.49M57.23 36L52.84 36L52.84 5.13L57.23 5.13L57.23 36M76.50 32.28L76.50 36Q74.36 36.42 72.30 36.36Q70.25 36.29 68.63 35.56Q67.01 34.82 66.19 33.25Q65.46 31.84 65.40 30.38Q65.35 28.92 65.35 27.07L65.35 16.85L61.01 16.85L61.01 13.32L65.35 13.32L65.35 7.02L69.76 7.02L69.76 13.32L76.50 13.32L76.50 16.85L69.76 16.85L69.76 26.87Q69.76 28.23 69.79 29.24Q69.83 30.25 70.22 30.94Q70.98 32.24 72.63 32.42Q74.28 32.60 76.50 32.28M85.66 36L81.27 36L81.27 5.76L99.18 5.76L99.18 10.15L85.66 10.15L85.66 18.67L96.66 18.67L96.66 23.09L85.66 23.09L85.66 36M107.77 36L103.38 36L103.38 5.13L107.77 5.13L107.77 36M123.92 36.63Q120.52 36.63 118.02 35.10Q115.52 33.56 114.17 30.87Q112.81 28.17 112.81 24.64Q112.81 21.09 114.20 18.39Q115.58 15.69 118.08 14.19Q120.58 12.69 123.92 12.69Q127.32 12.69 129.82 14.22Q132.32 15.76 133.69 18.44Q135.05 21.13 135.05 24.64Q135.05 28.19 133.68 30.89Q132.30 33.59 129.80 35.11Q127.30 36.63 123.92 36.63M123.92 32.49Q127.18 32.49 128.78 30.30Q130.39 28.10 130.39 24.64Q130.39 21.09 128.76 18.96Q127.13 16.83 123.92 16.83Q121.72 16.83 120.29 17.82Q118.86 18.82 118.17 20.58Q117.47 22.33 117.47 24.64Q117.47 28.21 119.11 30.35Q120.75 32.49 123.92 32.49M147.19 36L143.66 36L136.73 13.30L141.08 13.32L145.82 28.88L150.61 13.32L154.39 13.32L159.18 28.88L163.93 13.32L168.25 13.32L161.32 36L157.79 36L152.50 19.58Z';

function MarkPaths() {
  return (
    <>
      <rect width="64" height="64" rx="16" fill="currentColor" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6">
        <path d="M13 18 L25 46 L37 18" stroke="rgb(var(--color-surface))" />
        <path d="M37 18 H51 M32 32 H47" stroke="#D9531E" />
      </g>
    </>
  );
}

/**
 * Accessible inline-SVG VoltFlow brand mark and lockup component.
 * Adapts to light and dark themes via currentColor and CSS variables.
 */
export function Logo({
  variant = 'horizontal',
  size = 24,
  title = 'VoltFlow',
  decorative = false,
  className,
}: LogoProps) {
  const titleId = useId();
  const a11yProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img' as const, 'aria-labelledby': titleId };

  if (variant === 'mark') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className={cn('shrink-0 text-foreground', className)}
        {...a11yProps}
      >
        {!decorative && <title id={titleId}>{title}</title>}
        <MarkPaths />
      </svg>
    );
  }

  if (variant === 'stacked') {
    const height = Math.round((size * 124) / 200);
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 200 124"
        width={size}
        height={height}
        className={cn('shrink-0 text-foreground', className)}
        {...a11yProps}
      >
        {!decorative && <title id={titleId}>{title}</title>}
        <g transform="translate(68 0)">
          <MarkPaths />
        </g>
        <g transform="translate(16 78)">
          <path fill="currentColor" d={WORDMARK_PATH} />
        </g>
      </svg>
    );
  }

  const width = Math.round((size * 268) / 64);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 268 64"
      width={width}
      height={size}
      className={cn('shrink-0 text-foreground', className)}
      {...a11yProps}
    >
      {!decorative && <title id={titleId}>{title}</title>}
      <MarkPaths />
      <g transform="translate(82 11)">
        <path fill="currentColor" d={WORDMARK_PATH} />
      </g>
    </svg>
  );
}
