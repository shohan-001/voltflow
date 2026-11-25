import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NotificationPrefs } from '@smartmeter/shared';
import { NotificationSettingsPage } from '../pages/NotificationSettingsPage';

const apiMocks = vi.hoisted(() => ({
  getNotificationPrefs: vi.fn(),
  updateNotificationPrefs: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    me: {
      getNotificationPrefs: apiMocks.getNotificationPrefs,
      updateNotificationPrefs: apiMocks.updateNotificationPrefs,
    },
  },
}));

const defaultPrefs: NotificationPrefs = {
  joinRequests: true,
  membershipDecisions: true,
  alertsCritical: true,
  alertsWarning: false,
  offlineAlerts: true,
  announcements: true,
  updatedAt: '2026-11-25T10:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NotificationSettingsPage />
    </QueryClientProvider>
  );
}

describe('NotificationSettingsPage (/settings/notifications)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getNotificationPrefs.mockResolvedValue(defaultPrefs);
  });

  afterEach(cleanup);

  it('loads and renders all six notification preference toggles', async () => {
    renderPage();

    const alertsWarningSwitch = await screen.findByRole('switch', { name: 'Warning alerts' });
    expect(alertsWarningSwitch).toHaveAttribute('aria-checked', 'false');

    expect(screen.getByRole('switch', { name: 'Join requests' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Membership decisions' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Critical alerts' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Offline alerts' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Announcements' })).toHaveAttribute('aria-checked', 'true');
  });

  it('saves toggled preference and shows success state', async () => {
    apiMocks.updateNotificationPrefs.mockResolvedValueOnce({
      ...defaultPrefs,
      alertsWarning: true,
    });

    renderPage();

    const warningSwitch = await screen.findByRole('switch', { name: 'Warning alerts' });
    fireEvent.click(warningSwitch);

    await waitFor(() => {
      expect(apiMocks.updateNotificationPrefs).toHaveBeenCalledWith({ alertsWarning: true });
    });
    expect(await screen.findByText('Notification preferences saved.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Warning alerts' })).toHaveAttribute('aria-checked', 'true');
  });

  it('rolls back toggle state and displays error banner when update fails', async () => {
    apiMocks.updateNotificationPrefs.mockRejectedValueOnce(new Error('Server rejected update'));

    renderPage();

    const criticalSwitch = await screen.findByRole('switch', { name: 'Critical alerts' });
    expect(criticalSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(criticalSwitch);

    expect(await screen.findByText('Server rejected update')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Critical alerts' })).toHaveAttribute('aria-checked', 'true');
  });

  it('shows error banner with retry button when initial load fails', async () => {
    apiMocks.getNotificationPrefs.mockRejectedValueOnce(new Error('Network timeout'));

    renderPage();

    expect(await screen.findByText('Network timeout')).toBeInTheDocument();

    apiMocks.getNotificationPrefs.mockResolvedValueOnce(defaultPrefs);
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByRole('switch', { name: 'Join requests' })).toBeInTheDocument();
  });
});
