import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Dialog } from '../components/ui/Dialog';
import { RelayConfirmationModal } from '../components/monitoring/RelayConfirmationModal';
import { JoinDeviceModal } from '../components/devices/JoinDeviceModal';
import { NotificationSettingsPage } from '../pages/NotificationSettingsPage';

vi.mock('../lib/api', () => ({
  ApiError: class ApiError extends Error {},
  api: {
    devices: {
      join: vi.fn(),
    },
    me: {
      getNotificationPrefs: vi.fn().mockResolvedValue({
        joinRequests: true,
        membershipDecisions: true,
        alertsCritical: true,
        alertsWarning: false,
        offlineAlerts: true,
        announcements: true,
      }),
      updateNotificationPrefs: vi.fn(),
    },
  },
}));

describe('Accessibility & Mobile Ergonomics Contracts', () => {
  afterEach(cleanup);

  it('Dialog sets aria-modal, mobile bottom-sheet classes, and closes on Escape (cancel event)', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Mobile sheet" footer={<button type="button">OK</button>}>
        <p>Body content</p>
      </Dialog>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('max-sm:mt-auto');
    expect(dialog.className).toContain('max-sm:w-full');

    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('RelayConfirmationModal renders status live region and accessible Cancel/Confirm buttons', () => {
    render(
      <RelayConfirmationModal
        isOpen
        targetState="OFF"
        deviceName="Bench Socket"
        deviceId="e83dc1941aa4"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'The switch will continue to show the device-reported state.'
    );
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    const confirmBtn = screen.getByRole('button', { name: 'Confirm switch off' });
    expect(cancelBtn.className).toContain('min-h-touch');
    expect(confirmBtn.className).toContain('min-h-touch');
  });

  it('JoinDeviceModal configures phone-friendly keyboard attributes on Device ID and Claim code', () => {
    render(<JoinDeviceModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);

    const deviceIdInput = screen.getByLabelText(/Device ID \(MAC\)/i);
    const claimCodeInput = screen.getByLabelText(/Claim code/i);

    expect(deviceIdInput).toHaveAttribute('autocomplete', 'off');
    expect(deviceIdInput).toHaveAttribute('autocapitalize', 'none');
    expect(deviceIdInput).toHaveAttribute('autocorrect', 'off');
    expect(deviceIdInput).toHaveAttribute('spellcheck', 'false');

    expect(claimCodeInput).toHaveAttribute('autocomplete', 'off');
    expect(claimCodeInput).toHaveAttribute('autocapitalize', 'characters');
    expect(claimCodeInput).toHaveAttribute('autocorrect', 'off');
    expect(claimCodeInput).toHaveAttribute('spellcheck', 'false');
  });

  it('NotificationSettingsPage switches expose role="switch", aria-checked, and >=44px touch targets', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <NotificationSettingsPage />
      </QueryClientProvider>
    );

    const switches = await screen.findAllByRole('switch');
    expect(switches).toHaveLength(6);
    for (const sw of switches) {
      expect(sw).toHaveAttribute('aria-checked');
      expect(sw.className).toContain('min-h-touch');
      expect(sw.className).toContain('min-w-touch');
    }
  });
});
