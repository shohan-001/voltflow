import React from 'react';
import { NavLink } from 'react-router-dom';
import { Bell, FileText, Home, LineChart, Megaphone, Receipt, Settings, Users } from 'lucide-react';
import { Logo } from '../brand/Logo';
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

  const navItems = [
    { to: '/', label: 'Dashboard', icon: Home },
    { to: '/history', label: 'History', icon: LineChart },
    { to: '/energy', label: 'Energy and billing', icon: Receipt },
    { to: '/alerts', label: 'Alerts', icon: Bell, badge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : undefined },
    { to: '/devices', label: 'Devices', icon: Settings, badge: pendingRequestsCount > 0 ? String(pendingRequestsCount) : undefined },
    { to: '/reports', label: 'Reports', icon: FileText },
  ];

  return (
    <aside className="flex h-full min-h-0 w-full flex-col bg-surface text-foreground">
      {!expanded && <div className="flex h-14 shrink-0 items-center px-5">
        <Logo variant="horizontal" size={24} />
      </div>}
      <nav aria-label="Main navigation" className="min-w-0 flex-1 space-y-1 overflow-y-auto p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          return <NavLink key={item.to} to={item.to} onClick={onNavigate} title={item.badge ? `${item.label}: ${item.badge} pending requests` : item.label}
            className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-control border-l-2 py-2 text-sm font-medium transition-colors', 'px-3', isActive ? 'border-accent bg-surface-hover text-foreground dark:bg-surface' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">{item.label}</span>
            {item.badge && <span aria-label={`${item.badge} pending requests`} className={cn('rounded border border-border-control px-1.5 text-xs leading-5 text-muted-foreground tabular-nums', !expanded && 'hidden lg:inline')}>{item.badge}</span>}
          </NavLink>;
        })}
        {isAdmin && <div className="mt-4 border-t border-border pt-4">
          <p className="mb-2 px-3 text-xs font-medium text-muted-foreground">Administration</p>
          <NavLink to="/admin" end onClick={onNavigate} title="Fleet and outlets" className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-control border-l-2 py-2 text-sm font-medium', 'px-3', isActive ? 'border-accent bg-surface-hover text-foreground dark:bg-surface' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Users aria-hidden="true" className="h-4 w-4 shrink-0" /><span>Fleet and users</span>
          </NavLink>
          <NavLink to="/admin/announcements" onClick={onNavigate} title="Announcements" className={({ isActive }) => cn('vf-nav-item flex min-h-touch items-center gap-3 rounded-control border-l-2 py-2 text-sm font-medium', 'px-3', isActive ? 'border-accent bg-surface-hover text-foreground dark:bg-surface' : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground')}>
            <Megaphone aria-hidden="true" className="h-4 w-4 shrink-0" /><span>Announcements</span>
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
