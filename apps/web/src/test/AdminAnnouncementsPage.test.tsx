import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminAnnouncementsPage } from '../pages/AdminAnnouncementsPage';

const apiMocks = vi.hoisted(() => ({
  listDevices: vi.fn(),
  listAnnouncements: vi.fn(),
  createAnnouncement: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  getApiErrorCode: (err: any) => err?.error?.code ?? err?.code ?? null,
  api: {
    admin: {
      listDevices: apiMocks.listDevices,
      listAnnouncements: apiMocks.listAnnouncements,
      createAnnouncement: apiMocks.createAnnouncement,
    },
  },
}));

const mockAnnouncements = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    createdBy: '22222222-2222-2222-2222-222222222222',
    subject: 'Planned substation maintenance',
    body: 'Power will be cycled for 10 minutes on Sunday.',
    audience: 'all' as const,
    deviceId: null,
    important: true,
    createdAt: '2026-11-24T08:00:00.000Z',
    recipientCount: 40,
    deliveredCount: 30,
    failedCount: 2,
    pendingCount: 8,
  },
];

const mockDevices = [
  {
    deviceId: 'e83dc1941aa4',
    customName: 'Lab Bench #1',
    locationTag: 'Room 204',
    tariffPerKwhLkr: 42,
    maxMembers: 5,
    memberCount: 2,
    ownerId: 'u1',
    ownerEmail: 'owner@univ.lk',
    ownerName: 'Owner',
    online: true,
    relayState: 'ON' as const,
    lastSeenAt: null,
    claimedAt: null,
  },
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAnnouncementsPage />
    </QueryClientProvider>
  );
}

describe('AdminAnnouncementsPage (/admin/announcements)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.listDevices.mockResolvedValue(mockDevices);
    apiMocks.listAnnouncements.mockResolvedValue({ announcements: mockAnnouncements });
  });

  afterEach(cleanup);

  it('renders character counters, history list, and delivery progress', async () => {
    renderPage();

    expect(screen.getByText('0 / 120')).toBeInTheDocument();
    expect(screen.getByText('0 / 2000')).toBeInTheDocument();

    expect(await screen.findByText('Planned substation maintenance')).toBeInTheDocument();
    expect(screen.getByText('Delivered 30 / 40 (75%)')).toBeInTheDocument();
    expect(screen.getByText('Pending: 8')).toBeInTheDocument();
    expect(screen.getByText('Failed: 2')).toBeInTheDocument();
  });

  it('shows warning when Important switch is enabled and loads device picker for one-device audience', async () => {
    renderPage();

    fireEvent.click(screen.getByRole('switch', { name: /Important \(ignores opt-out\)/i }));
    expect(
      screen.getByText(/Warning: This announcement ignores user opt-out settings/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Audience'), { target: { value: 'device' } });
    expect(await screen.findByText(/Lab Bench #1/i)).toBeInTheDocument();
  });

  it('runs dry-run, shows recipient/day estimate, opens confirmation dialog, and dispatches announcement', async () => {
    apiMocks.createAnnouncement
      .mockResolvedValueOnce({
        dryRun: true,
        recipientCount: 120,
        estimatedDaysToDeliver: 2,
      })
      .mockResolvedValueOnce({
        announcementId: '33333333-3333-3333-3333-333333333333',
        recipientCount: 120,
        status: 'queued',
      });

    renderPage();

    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: 'Grid Firmware Update' },
    });
    fireEvent.change(screen.getByLabelText(/Plain-text body/i), {
      target: { value: 'Meters will reboot tonight at 23:00.' },
    });

    expect(screen.getByText('20 / 120')).toBeInTheDocument();
    expect(screen.getByText('36 / 2000')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Run dry-run/i }));

    await waitFor(() => {
      expect(apiMocks.createAnnouncement).toHaveBeenCalledWith({
        subject: 'Grid Firmware Update',
        body: 'Meters will reboot tonight at 23:00.',
        audience: 'all',
        deviceId: null,
        important: false,
        confirm: false,
      });
    });

    const dryRunSummary = await screen.findByText(
      (_content, element) =>
        element?.tagName === 'P' &&
        /Will be sent to 120 people, about 2 days to deliver at the daily limit\./i.test(
          element.textContent || ''
        )
    );
    expect(dryRunSummary).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Send announcement/i }));
    expect(screen.getByText('Confirm announcement broadcast')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm & send/i }));

    await waitFor(() => {
      expect(apiMocks.createAnnouncement).toHaveBeenCalledWith({
        subject: 'Grid Firmware Update',
        body: 'Meters will reboot tonight at 23:00.',
        audience: 'all',
        deviceId: null,
        important: false,
        confirm: true,
      });
    });

    expect(await screen.findByText('Announcement queued for 120 recipients.')).toBeInTheDocument();
  });
});
