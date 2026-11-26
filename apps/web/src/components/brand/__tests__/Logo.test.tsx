import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Logo } from '../Logo';

describe('VoltFlow Brand Logo Component', () => {
  afterEach(cleanup);

  it('renders accessible role="img" with title by default', () => {
    render(<Logo variant="horizontal" size={24} />);
    const svg = screen.getByRole('img', { name: 'VoltFlow' });
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('height', '24');
  });

  it('supports mark and stacked variants with custom title', () => {
    const { rerender } = render(<Logo variant="mark" size={32} title="VoltFlow mark" />);
    expect(screen.getByRole('img', { name: 'VoltFlow mark' })).toHaveAttribute('width', '32');

    rerender(<Logo variant="stacked" size={100} title="VoltFlow stacked" />);
    const stacked = screen.getByRole('img', { name: 'VoltFlow stacked' });
    expect(stacked).toHaveAttribute('width', '100');
    expect(stacked).toHaveAttribute('height', '62');
  });

  it('marks SVG aria-hidden and omits role="img" when decorative is true', () => {
    const { container } = render(<Logo variant="mark" decorative />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
  });
});
