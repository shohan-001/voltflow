import React, { useId, useRef, useState } from 'react';
import { DeviceSwitcher } from './DeviceSwitcher';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { useTheme, type ThemePreference } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useAlerts } from '../../context/AlertContext';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { IS_MOCK_MODE } from '../../lib/config';
import { getAlertTitle } from '../../lib/alertUtils';
import { Link, useLocation } from 'react-router-dom';
import { Activity, Bell, Check, ChevronDown, LogOut, Menu, Monitor, Moon, Sun, User } from 'lucide-react';
import { Button } from '../ui/Button';
import { Logo } from '../brand/Logo';
import { Popover } from '../ui/Popover';
import { StatusChip } from '../ui/StatusChip';

interface TopBarProps { onToggleMobileNav: () => void; }

export function TopBar({ onToggleMobileNav }: TopBarProps) {
  const { pathname } = useLocation();
  const titles: Record<string, string> = { '/': 'Dashboard', '/devices': 'Devices', '/history': 'History', '/energy': 'Energy', '/alerts': 'Alerts', '/reports': 'Reports', '/admin': 'Fleet', '/admin/announcements': 'Announcements', '/settings/notifications': 'Notifications' };
  const { activeDevice, activeDeviceId } = useDevice();
  const { reading, relayState, setScenario } = useWebSocket();
  const { preference, setTheme } = useTheme();
  const { user, logout, isAdmin } = useAuth();
  const { activeAlerts, unreadCount, markAlertsAsRead, refreshActiveAlerts } = useAlerts();
  const queryClient = useQueryClient();
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const scenarioRef = useRef<HTMLButtonElement>(null);
  const themeRef = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<HTMLButtonElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const isMock = IS_MOCK_MODE;

  // Only device-reported values are displayed. A previous device's frame must
  // not leak through while the existing stream resets after a selection change.
  const previousDeviceFrame = reading && reading.deviceId.toLowerCase() !== activeDeviceId.toLowerCase();
  const reportedRelayState = activeDevice ? (previousDeviceFrame ? activeDevice.relayState : relayState ?? activeDevice.relayState) : null;
  const relayLabel = reportedRelayState === 'ON' ? 'Switch On' : reportedRelayState === 'OFF' ? 'Switch Off' : 'Switch no data';
  const displayName = (user?.user_metadata as any)?.full_name || (user?.user_metadata as any)?.fullName || user?.email?.split('@')[0] || 'User';

  const displayedAlerts = activeAlerts.map((alert) => ({
    id: alert.id,
    severity: alert.severity,
    title: getAlertTitle(alert.kind),
    message: alert.message,
    startedAt: alert.startedAt,
    acknowledged: Boolean(alert.acknowledgedAt),
  }));

  // Preserve origin/main's device alert acknowledgement and refresh flow.
  const ackMutation = useMutation<unknown, Error, string>({
    mutationFn: (eventId: string) => api.devices.ackAlert(activeDeviceId, eventId),
    onSuccess: () => {
      refreshActiveAlerts();
      queryClient.invalidateQueries({ queryKey: ['device-alerts', activeDeviceId] });
    },
  });

  const scenarios: Array<{ value: Parameters<typeof setScenario>[0]; label: string }> = [
    { value: 'HEATER', label: 'Resistive heater (PF 1.0)' },
    { value: 'LOW_PF', label: 'Induction motor (low PF 0.72)' },
    { value: 'HEAVY_3_5KW', label: 'Heavy load (3.5 kW)' },
    { value: 'VOLTAGE_SAG', label: 'Voltage sag (174.5 V)' },
    { value: 'VOLTAGE_SURGE', label: 'Voltage surge (269.8 V)' },
  ];

  const themeOptions: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ];
  const activeThemeOption = themeOptions.find((option) => option.value === preference) ?? themeOptions[0];
  const ActiveThemeIcon = activeThemeOption.icon;

  return (
    <header className="relative shrink-0">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-3 py-2 lg:flex lg:h-14 lg:gap-3 lg:px-6 lg:py-0">
        <Button type="button" variant="ghost" size="icon" onClick={onToggleMobileNav} aria-label="Open navigation" className="col-start-1 row-start-1 lg:hidden"><Menu aria-hidden="true" className="h-5 w-5" /></Button>
        <div className="col-start-2 row-start-1 flex min-w-0 items-center gap-2 lg:flex-1"><span className="inline-flex shrink-0 lg:hidden"><Logo variant="mark" size={20} /></span><span className="truncate text-sm font-semibold lg:hidden">VoltFlow</span><span className="hidden truncate text-sm font-semibold lg:inline">{titles[pathname] || 'VoltFlow'}</span></div>
        <div className="col-span-3 row-start-2 min-w-0 lg:flex-1 lg:max-w-xs"><DeviceSwitcher /></div>
        <div className="col-start-3 row-start-1 ml-auto flex shrink-0 items-center">
          <StatusChip tone="neutral" className="hidden lg:inline-flex" title="State reported by the device">{relayLabel}</StatusChip>
          {isMock && <Button ref={scenarioRef} type="button" variant="ghost" size="sm" aria-label="Test scenario" aria-expanded={scenarioOpen} aria-controls={`${id}-scenarios`} onClick={() => setScenarioOpen(!scenarioOpen)}>
            <Activity aria-hidden="true" className="h-4 w-4" /><span className="hidden xl:inline">Test scenario</span>
          </Button>}
          <Button
            ref={themeRef}
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setThemeOpen(!themeOpen)}
            aria-label={`Theme: ${activeThemeOption.label}`}
            aria-expanded={themeOpen}
            aria-controls={`${id}-theme`}
            title={`Theme: ${activeThemeOption.label}`}
          >
            <ActiveThemeIcon aria-hidden="true" className="h-5 w-5" />
          </Button>
          <Button ref={bellRef} type="button" variant="ghost" size="icon" onClick={() => { setBellOpen(!bellOpen); if (!bellOpen) markAlertsAsRead(); }} aria-label={displayedAlerts.length ? `Alerts, ${displayedAlerts.length} active` : 'Alerts'} aria-expanded={bellOpen} aria-controls={`${id}-alerts`} className="relative">
            <Bell aria-hidden="true" className="h-5 w-5" />
            {unreadCount > 0 && <span aria-hidden="true" className="absolute right-0 top-0 min-w-4 rounded border border-danger bg-surface px-1 text-center text-xs leading-4 text-danger-foreground tabular-nums">{unreadCount > 99 ? '99+' : unreadCount}</span>}
          </Button>
          <Button ref={profileRef} type="button" variant="ghost" aria-label={`User menu: ${displayName}`} aria-expanded={profileOpen} aria-controls={`${id}-profile`} onClick={() => setProfileOpen(!profileOpen)} className="gap-2 px-2 sm:px-3">
            <User aria-hidden="true" className="h-5 w-5" /><span className="hidden max-w-24 truncate xl:inline">{displayName}</span><ChevronDown aria-hidden="true" className="hidden h-3.5 w-3.5 xl:block" />
          </Button>
        </div>
      </div>


      {isMock && <Popover open={scenarioOpen} onClose={() => setScenarioOpen(false)} triggerRef={scenarioRef} id={`${id}-scenarios`} label="Test scenarios">
        <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Simulate grid condition</p>
        {scenarios.map((scenario) => <button key={scenario.value} type="button" onClick={() => { setScenario(scenario.value); setScenarioOpen(false); scenarioRef.current?.focus(); }} className="min-h-touch w-full rounded-control px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover">{scenario.label}</button>)}
      </Popover>}

      <Popover open={themeOpen} onClose={() => setThemeOpen(false)} triggerRef={themeRef} id={`${id}-theme`} label="Theme" width={200}>
        <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Appearance</p>
        <div role="group" aria-label="Theme options" className="space-y-1">
          {themeOptions.map((option) => {
            const Icon = option.icon;
            const selected = preference === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setTheme(option.value);
                  setThemeOpen(false);
                  themeRef.current?.focus();
                }}
                className="flex min-h-touch w-full items-center justify-between gap-2 rounded-control px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
              >
                <span className="flex items-center gap-2">
                  <Icon aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                  <span>{option.label}</span>
                </span>
                {selected && <Check aria-hidden="true" className="h-4 w-4 text-foreground" />}
              </button>
            );
          })}
        </div>
      </Popover>

      <Popover open={bellOpen} onClose={() => setBellOpen(false)} triggerRef={bellRef} id={`${id}-alerts`} label="Notifications" width={384}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-3"><h2 className="text-sm font-semibold">Active grid alerts</h2><span className="text-xs text-muted-foreground tabular-nums">{displayedAlerts.length} active</span></div>
        {displayedAlerts.length === 0 ? <p className="px-3 py-4 text-sm text-muted-foreground">Grid metrics are currently within statutory limits.</p>
          : <div className="divide-y divide-border">{displayedAlerts.map((ev) => <div key={ev.id} className="space-y-2 px-3 py-4">
            <div className="flex items-center justify-between gap-3"><StatusChip tone={ev.severity === 'critical' ? 'danger' : 'warning'}>{ev.title}</StatusChip><time dateTime={ev.startedAt} className="text-xs text-muted-foreground tabular-nums">{new Date(ev.startedAt).toLocaleTimeString()}</time></div>
            <p className="text-sm leading-relaxed">{ev.message}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">{!ev.acknowledged ? <Button type="button" variant="outline" size="sm" disabled={ackMutation.isPending} onClick={() => ackMutation.mutate(ev.id)}>{ackMutation.isPending ? 'Acknowledging…' : 'Acknowledge'}</Button> : <StatusChip tone="success">Acknowledged</StatusChip>}<Link to="/alerts" onClick={() => setBellOpen(false)} className="inline-flex min-h-touch items-center text-accent-foreground underline">Details</Link></div>
          </div>)}</div>}
      </Popover>

      <Popover open={profileOpen} onClose={() => setProfileOpen(false)} triggerRef={profileRef} id={`${id}-profile`} label="User account" width={288}>
        <div className="space-y-2 border-b border-border px-3 py-3"><p className="break-words text-sm font-medium">{displayName}</p><p className="break-all text-xs text-muted-foreground">{user?.email || ''}</p><StatusChip>{isAdmin ? 'Admin' : 'Member'}</StatusChip></div>
        <div className="p-1 space-y-1">
          <p className="px-3 py-2 text-sm lg:hidden">{relayLabel}</p>
          <Link
            to="/settings/notifications"
            onClick={() => setProfileOpen(false)}
            className="flex min-h-touch w-full items-center gap-2 rounded-control px-3 py-2 text-sm text-foreground hover:bg-surface-hover"
          >
            <Bell aria-hidden="true" className="h-4 w-4" />Notification settings
          </Link>
          <Button type="button" variant="ghost" className="w-full justify-start text-danger hover:text-danger" onClick={() => { setProfileOpen(false); logout(); }}>
            <LogOut aria-hidden="true" className="h-4 w-4" />Sign out
          </Button>
        </div>
      </Popover>
    </header>
  );
}
