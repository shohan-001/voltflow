import React from 'react';
import { NavLink } from 'react-router-dom';
import { Bell, FileText, Home, LineChart, Megaphone, Receipt, Settings, Users, Zap } from 'lucide-react';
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
  const labelClass = expanded ? '' : 'sr-only xl:not-sr-only';
  const navItems = [
    { to: '/', label: 'Dashboard', icon: Home },
    { to: '/history', label: 'History', icon: LineChart },
    { to: '/energy', label: 'Energy and billing', icon: Receipt },
    { to: '/alerts', label: 'Alerts', icon: Bell, badge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : undefined },
    { to: '/devices', label: 'Devices', icon: Settings, badge: pendingRequestsCount > 0 ? String(pendingRequestsCount) : undefined },
    { to: '/reports', label: 'Reports', icon: FileText },
  ];

  return (
    <aside className={cn('flex min-h-0 text-foreground', expanded ? 'w-full flex-col bg-surface' : 'items-center gap-2 border-b border-border px-4 py-2')}>
      {!expanded && <div className="flex shrink-0 items-center gap-2 pr-4">
        <Zap aria-hidden="true" className="h-4 w-4 shrink-0 text-accent-foreground" />
        <span className="vf-wordmark">VoltFlow</span>
      </div>}
      <nav aria-label="Main navigation" className={cn('min-w-0 flex-1', expanded ? 'space-y-1 overflow-y-auto p-3' : 'flex flex-wrap items-center gap-1')}>
        {navItems.map((item) => {
          const Icon = item.icon;
          return <NavLink key={item.to} to={item.to} onClick={onNavigate} title={item.badge ? `${item.label}: ${item.badge} pending requests` : item.label}
            className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-control border-l-2 py-2 text-sm font-medium transition-colors', expanded ? 'px-3' : 'justify-center px-3', isActive ? 'border-accent bg-surface-hover text-foreground dark:bg-surface' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className={cn('min-w-0 flex-1', labelClass)}>{item.label}</span>
            {item.badge && <span aria-label={`${item.badge} pending requests`} className={cn('rounded border border-border-control px-1.5 text-xs leading-5 text-muted-foreground tabular-nums', !expanded && 'hidden lg:inline')}>{item.badge}</span>}
          </NavLink>;
        })}
        {isAdmin && <div className={cn('border-border', expanded ? 'mt-4 border-t pt-4' : 'border-l pl-1')}>
          <p className={cn('mb-2 px-3 text-xs font-medium text-muted-foreground', !expanded && 'sr-only')}>Administration</p>
          <NavLink to="/admin" end onClick={onNavigate} title="Fleet and outlets" className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-control border-l-2 py-2 text-sm font-medium', expanded ? 'px-3' : 'justify-center px-3', isActive ? 'border-accent bg-surface-hover text-foreground dark:bg-surface' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Users aria-hidden="true" className="h-4 w-4 shrink-0" /><span className={labelClass}>Fleet and users</span>
          </NavLink>
          <NavLink to="/admin/announcements" onClick={onNavigate} title="Announcements" className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-control border-l-2 py-2 text-sm font-medium', expanded ? 'px-3' : 'justify-center px-3', isActive ? 'border-accent bg-surface-hover text-foreground dark:bg-surface' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Megaphone aria-hidden="true" className="h-4 w-4 shrink-0" /><span className={labelClass}>Announcements</span>
          </NavLink>
        </div>}
      </nav>
      <div className={cn('shrink-0', expanded ? 'border-t border-border p-4' : 'hidden lg:block')}>
        {expanded && <p className="mb-2 text-xs font-medium text-muted-foreground">Device telemetry</p>}
        <LiveIndicator status={connectionStatus} reading={reading} deviceId={activeDeviceId} isDeviceOnline={isDeviceOnline} />
      </div>
    </aside>
  );
}
