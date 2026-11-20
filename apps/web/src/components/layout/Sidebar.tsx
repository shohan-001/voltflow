import React from 'react';
import { NavLink } from 'react-router-dom';
import { Bell, FileText, Home, LineChart, Receipt, Settings, Users, Zap } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuth } from '../../context/AuthContext';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { usePendingOwnerRequests } from '../../hooks/usePendingOwnerRequests';
import { useAlerts } from '../../context/AlertContext';
import { LiveIndicator } from '../ui/LiveIndicator';

interface SidebarProps { onNavigate?: () => void; }

export function Sidebar({ onNavigate }: SidebarProps) {
  const { isAdmin } = useAuth();
  const { activeDeviceId } = useDevice();
  const { connectionStatus, reading, isDeviceOnline } = useWebSocket();
  const pendingRequestsCount = usePendingOwnerRequests();
  const { unreadCount } = useAlerts();
  const expanded = Boolean(onNavigate);
  const labelClass = expanded ? '' : 'sr-only lg:not-sr-only';
  const navItems = [
    { to: '/', label: 'Dashboard', icon: Home },
    { to: '/history', label: 'History', icon: LineChart },
    { to: '/energy', label: 'Energy and billing', icon: Receipt },
    { to: '/alerts', label: 'Alerts', icon: Bell, badge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : undefined },
    { to: '/devices', label: 'Devices', icon: Settings, badge: pendingRequestsCount > 0 ? String(pendingRequestsCount) : undefined },
    { to: '/reports', label: 'Reports', icon: FileText },
  ];

  return (
    <aside className={cn('flex h-full min-h-0 flex-col border-r border-border bg-surface text-foreground', expanded ? 'w-full border-r-0' : 'w-rail lg:w-sidebar')}>
      {!expanded && <div className="flex h-16 shrink-0 items-center justify-center gap-3 border-b border-border px-2 lg:justify-start lg:px-5">
        <Zap aria-hidden="true" className="h-5 w-5 shrink-0 text-accent-foreground" />
        <div className={labelClass}><span className="vf-wordmark block">VoltFlow</span><span className="block text-xs text-muted-foreground">Energy monitor</span></div>
      </div>}
      <nav aria-label="Main navigation" className={cn('min-h-0 flex-1 space-y-1 overflow-y-auto py-4', expanded ? 'px-3' : 'px-2 lg:px-3')}>
        {navItems.map((item) => {
          const Icon = item.icon;
          return <NavLink key={item.to} to={item.to} onClick={onNavigate} title={item.badge ? `${item.label}: ${item.badge} pending requests` : item.label}
            className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-md border-l-2 py-2 text-sm font-medium transition-colors', expanded ? 'px-3' : 'justify-center px-2 lg:justify-start lg:px-3', isActive ? 'border-accent bg-surface-hover text-foreground' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
            <span className={cn('min-w-0 flex-1', labelClass)}>{item.label}</span>
            {item.badge && <span aria-label={`${item.badge} pending requests`} className={cn('rounded border border-border-control px-1.5 text-xs leading-5 text-muted-foreground tabular-nums', !expanded && 'hidden lg:inline')}>{item.badge}</span>}
          </NavLink>;
        })}
        {isAdmin && <div className="!mt-4 border-t border-border pt-4">
          <p className={cn('mb-2 px-3 text-xs font-medium text-muted-foreground', labelClass)}>Administration</p>
          <NavLink to="/admin" onClick={onNavigate} title="Fleet and outlets" className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-md border-l-2 py-2 text-sm font-medium', expanded ? 'px-3' : 'justify-center px-2 lg:justify-start lg:px-3', isActive ? 'border-accent bg-surface-hover text-foreground' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Users aria-hidden="true" className="h-5 w-5 shrink-0" /><span className={labelClass}>Fleet and users</span>
          </NavLink>
        </div>}
      </nav>
      <div className={cn('shrink-0 border-t border-border px-4 py-5', !expanded && 'hidden lg:block')}>
        <p className="mb-2 text-xs font-medium text-muted-foreground">Device telemetry</p>
        <LiveIndicator status={connectionStatus} reading={reading} deviceId={activeDeviceId} isDeviceOnline={isDeviceOnline} />
      </div>
    </aside>
  );
}
