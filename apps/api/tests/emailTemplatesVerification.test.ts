import { describe, expect, it } from 'vitest';
import { renderDeviceOffline, renderMembershipRemoved } from '../src/services/emailTemplates';

describe('Item 3 Verification: API email templates Switch terminology', () => {
  it('renderMembershipRemoved and renderDeviceOffline use "switch" instead of "relay" in copy', () => {
    const removed = renderMembershipRemoved({
      deviceName: 'Lab Bench',
      appBaseUrl: 'https://voltflow.app',
    });
    const offline = renderDeviceOffline({
      deviceName: 'Lab Bench',
      appBaseUrl: 'https://voltflow.app',
      detectedAt: '2026-11-27T10:00:00.000Z',
    });

    expect(removed.html).not.toMatch(/\brelay\b/i);
    expect(removed.text).not.toMatch(/\brelay\b/i);
    expect(offline.html).not.toMatch(/\brelay\b/i);
    expect(offline.text).not.toMatch(/\brelay\b/i);
  });
});
