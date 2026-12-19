import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RelayActivityPanel } from '../RelayActivityPanel';

const mocks = vi.hoisted(() => ({
  getRelayCommands: vi.fn(),
  listMembers: vi.fn(),
}));

vi.mock('../../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      devices: {
        ...actual.api.devices,
        getRelayCommands: mocks.getRelayCommands,
        listMembers: mocks.listMembers,
      },
    },
  };
});

function renderPanel(deviceId = 'e83dc1941aa4') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <RelayActivityPanel deviceId={deviceId} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('RelayActivityPanel actor display & safety', () => {
  it('renders "You" for caller commands and display names for other members without fetching the member list', async () => {
    mocks.getRelayCommands.mockResolvedValue({
      commands: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          deviceId: 'e83dc1941aa4',
          actor: { name: 'Caller Name', isYou: true, role: 'member' },
          target: 'ON',
          status: 'confirmed',
          createdAt: '2026-12-19T10:00:00.000Z',
          resolvedAt: '2026-12-19T10:00:01.000Z',
        },
        {
          id: '22222222-2222-2222-2222-222222222222',
          deviceId: 'e83dc1941aa4',
          actor: { name: 'Lab Owner', isYou: false, role: 'owner' },
          target: 'OFF',
          status: 'confirmed',
          createdAt: '2026-12-19T09:50:00.000Z',
          resolvedAt: '2026-12-19T09:50:01.000Z',
        },
      ],
    });

    renderPanel();

    expect(await screen.findByText('You')).toBeInTheDocument();
    expect(screen.getByText('Lab Owner')).toBeInTheDocument();
    expect(screen.queryByText('Caller Name')).not.toBeInTheDocument();
    expect(mocks.listMembers).not.toHaveBeenCalled();
  });

  it('keeps HTML and script tags in actor names completely inert and truncates safely', async () => {
    const maliciousName = '<script>window.__xss=1</script><img src=x onerror=alert(1)>';
    mocks.getRelayCommands.mockResolvedValue({
      commands: [
        {
          id: '33333333-3333-3333-3333-333333333333',
          deviceId: 'e83dc1941aa4',
          actor: { name: maliciousName, isYou: false, role: 'member' },
          target: 'ON',
          status: 'confirmed',
          createdAt: '2026-12-19T10:05:00.000Z',
          resolvedAt: '2026-12-19T10:05:01.000Z',
        },
      ],
    });

    const { container } = renderPanel();

    const cellText = await screen.findByText(maliciousName);
    expect(cellText).toBeInTheDocument();
    expect(cellText).toHaveClass('truncate');
    expect(container.querySelectorAll('script')).toHaveLength(0);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect((window as any).__xss).toBeUndefined();
  });
});
