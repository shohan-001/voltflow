import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../brand/Logo';
import { ConnectionText } from '../ui/LiveIndicator';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { APP_BUILD_COMMIT } from '../../lib/config';

export function Footer({ children }: { children?: React.ReactNode }) {
  return (
    <footer className="mt-8 border-t border-border py-3 text-xs text-muted-foreground">
      <div className="flex min-h-8 flex-wrap items-center gap-x-5 gap-y-2">
        <span className="inline-flex items-center gap-2 text-foreground">
          <Logo variant="mark" size={18} decorative />VoltFlow
        </span>
        {children}
      </div>
    </footer>
  );
}

export function AppFooter() {
  const { activeDeviceId } = useDevice();
  const { connectionStatus, reading, isDeviceOnline } = useWebSocket();
  const commit = APP_BUILD_COMMIT || 'unknown';
  return (
    <Footer>
      <Link className="inline-flex min-h-touch items-center underline underline-offset-4" to="/alerts">Alerts</Link>
      <span title={commit} className="font-mono tabular-nums">
        Build {commit === 'unknown' ? 'unknown' : commit.slice(0, 7)}
      </span>
      <ConnectionText className="ml-auto" status={connectionStatus} reading={reading} deviceId={activeDeviceId} isDeviceOnline={isDeviceOnline} />
    </Footer>
  );
}
