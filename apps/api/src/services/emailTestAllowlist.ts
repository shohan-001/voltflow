import {
  EmailContent,
  renderAlert,
  renderAnnouncement,
  renderDeviceOffline,
  renderJoinRequestDigest,
  renderMembershipApproved,
  renderMembershipRejected,
  renderMembershipRemoved,
  renderTestMessage,
} from './emailTemplates';

export function parseAllowlist(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function assertTestSendAllowed(params: {
  to: string;
  allowlistRaw?: string;
  nodeEnv?: string;
  allowProductionFlag?: boolean;
}): void {
  const normalizedTo = (params.to || '').trim().toLowerCase();
  if (!normalizedTo || !normalizedTo.includes('@')) {
    throw new Error('Invalid --to email address.');
  }

  if (params.nodeEnv === 'production' && !params.allowProductionFlag) {
    throw new Error(
      'Refusing to send test email in production without --allow-production flag.'
    );
  }

  const allowlist = parseAllowlist(params.allowlistRaw);
  if (allowlist.length === 0 || !allowlist.includes(normalizedTo)) {
    throw new Error(
      'Recipient address is not permitted by EMAIL_TEST_ALLOWLIST.'
    );
  }
}

export interface EmailSampleEntry {
  name: string;
  label: string;
  kind: string;
  render: (appBaseUrl: string) => EmailContent;
}

export const EMAIL_SAMPLES: EmailSampleEntry[] = [
  {
    name: 'join_request_owner',
    label: 'Join Request Digest (Owner)',
    kind: 'join_request_owner',
    render: (appBaseUrl) =>
      renderJoinRequestDigest({
        deviceName: 'Bench Smart Socket #1',
        waitingCount: 2,
        appBaseUrl,
      }),
  },
  {
    name: 'membership_approved',
    label: 'Membership Approved',
    kind: 'membership_approved',
    render: (appBaseUrl) =>
      renderMembershipApproved({
        deviceName: 'Bench Smart Socket #1',
        appBaseUrl,
      }),
  },
  {
    name: 'membership_rejected',
    label: 'Membership Rejected',
    kind: 'membership_rejected',
    render: (appBaseUrl) =>
      renderMembershipRejected({
        deviceName: 'High Voltage Lab #2',
        appBaseUrl,
      }),
  },
  {
    name: 'membership_removed',
    label: 'Membership Removed',
    kind: 'membership_removed',
    render: (appBaseUrl) =>
      renderMembershipRemoved({
        deviceName: 'High Voltage Lab #2',
        appBaseUrl,
      }),
  },
  {
    name: 'alert-critical',
    label: 'Alert (Critical)',
    kind: 'alert',
    render: (appBaseUrl) =>
      renderAlert({
        deviceName: 'Bench Smart Socket #1',
        kindTitle: 'Voltage Sag',
        severity: 'critical',
        valueWithUnit: '198.40 V',
        thresholdWithUnit: '< 207.00 V',
        message: 'Voltage sag detected: 198.40 V dropped below 207.00 V statutory limit.',
        startedAt: '2026-11-26T09:00:00.000Z',
        timeZone: 'Asia/Colombo',
        appBaseUrl,
      }),
  },
  {
    name: 'alert-warning',
    label: 'Alert (Warning)',
    kind: 'alert',
    render: (appBaseUrl) =>
      renderAlert({
        deviceName: 'Bench Smart Socket #1',
        kindTitle: 'Overload Warning',
        severity: 'warning',
        valueWithUnit: '3,680.0 W',
        thresholdWithUnit: '>= 3,600.0 W',
        message: 'Outlet power warning: 3,680.0 W reached 3,600.0 W threshold.',
        startedAt: '2026-11-26T09:05:00.000Z',
        timeZone: 'Asia/Colombo',
        appBaseUrl,
      }),
  },
  {
    name: 'device_offline',
    label: 'Device Offline',
    kind: 'device_offline',
    render: (appBaseUrl) =>
      renderDeviceOffline({
        deviceName: 'Bench Smart Socket #1',
        detectedAt: '2026-11-26T09:10:00.000Z',
        timeZone: 'Asia/Colombo',
        appBaseUrl,
      }),
  },
  {
    name: 'announcement-info',
    label: 'Announcement (Info)',
    kind: 'announcement',
    render: (appBaseUrl) =>
      renderAnnouncement({
        subject: 'Scheduled Sunday Maintenance',
        body:
          'We will perform a 15-minute database maintenance window on Sunday at 02:00 IST.\n\n' +
          'Local ESP32 relay trip protection continues operating normally during maintenance.',
        important: false,
        sentAt: '2026-11-26T09:15:00.000Z',
        timeZone: 'Asia/Colombo',
        appBaseUrl,
      }),
  },
  {
    name: 'announcement-important',
    label: 'Announcement (Important)',
    kind: 'announcement',
    render: (appBaseUrl) =>
      renderAnnouncement({
        subject: 'Lab Circuit Breaker Calibration',
        body:
          'Please unplug inductive motor test loads on Lab Bench A before 14:00 IST.\n\n' +
          'Engineering staff will verify 16 A trip thresholds.',
        important: true,
        sentAt: '2026-11-26T09:20:00.000Z',
        timeZone: 'Asia/Colombo',
        appBaseUrl,
      }),
  },
  {
    name: 'test',
    label: 'Test Message',
    kind: 'test',
    render: (appBaseUrl) =>
      renderTestMessage({
        sentAt: '2026-11-26T09:25:00.000Z',
        timeZone: 'Asia/Colombo',
        appBaseUrl,
      }),
  },
];
