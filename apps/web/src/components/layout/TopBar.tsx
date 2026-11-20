import React, { useId, useRef, useState } from 'react';
import { DeviceSwitcher } from './DeviceSwitcher';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { IS_MOCK_MODE } from '../../lib/config';
import { Activity, Bell, ChevronDown, LogOut, Menu, Moon, Sun, User } from 'lucide-react';
import { Button } from '../ui/Button';
import { LiveIndicator } from '../ui/LiveIndicator';
import { Popover } from '../ui/Popover';
import { StatusBadge } from '../ui/StatusBadge';
import { StatusChip } from '../ui/StatusChip';

interface TopBarProps { onToggleMobileNav: () => void; }

export function TopBar({ onToggleMobileNav }: TopBarProps) {
  const { activeDevice, activeDeviceId } = useDevice();
  const { connectionStatus, reading, relayState, isDeviceOnline, setScenario } = useWebSocket();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const scenarioRef = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<HTMLButtonElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const isMock = IS_MOCK_MODE;

  // Only device-reported values are displayed. A previous device's frame must
  // not leak through while the existing stream resets after a selection change.
  const previousDeviceFrame = reading && reading.deviceId.toLowerCase() !== activeDeviceId.toLowerCase();
  const reportedRelayState = activeDevice ? (previousDeviceFrame ? activeDevice.relayState : relayState ?? activeDevice.relayState) : null;
  const relayLabel = reportedRelayState === 'ON' ? 'Relay On' : reportedRelayState === 'OFF' ? 'Relay Off' : 'Relay no data';
  const displayName = (user?.user_metadata as any)?.full_name || (user?.user_metadata as any)?.fullName || user?.email?.split('@')[0] || 'User';

  // Query active alerts for notification bell; query key, fetch and polling stay unchanged.
  const { data: alertEvents, isLoading: alertsLoading, isError: alertsFailed } = useQuery({
    queryKey: ['alert-events', activeDeviceId],
    queryFn: () => (activeDeviceId ? api.alerts.listEvents({ deviceId: activeDeviceId }) : Promise.resolve([])),
    enabled: Boolean(activeDeviceId),
    refetchInterval: 5000,
  });
  const activeAlerts = (Array.isArray(alertEvents) ? alertEvents : []).filter((e) => e.status === 'ACTIVE');

  // Acknowledge alert mutation, including its existing query invalidation.
  const ackMutation = useMutation({
    mutationFn: (eventId: string) => api.alerts.acknowledgeEvent(eventId),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['alert-events', activeDeviceId] }); },
  });

  const scenarios: Array<{ value: Parameters<typeof setScenario>[0]; label: string }> = [
    { value: 'HEATER', label: 'Resistive heater (PF 1.0)' },
    { value: 'LOW_PF', label: 'Induction motor (low PF 0.72)' },
    { value: 'HEAVY_3_5KW', label: 'Heavy load (3.5 kW)' },
    { value: 'VOLTAGE_SAG', label: 'Voltage sag (174.5 V)' },
    { value: 'VOLTAGE_SURGE', label: 'Voltage surge (269.8 V)' },
  ];

  return (
    <header className="relative z-30 shrink-0 border-b border-border bg-surface">
      <div className="flex min-h-16 flex-wrap items-center gap-2 px-4 py-2 sm:px-6 lg:px-8">
        <Button type="button" variant="ghost" size="icon" onClick={onToggleMobileNav} aria-label="Open navigation" className="md:hidden"><Menu aria-hidden="true" className="h-5 w-5" /></Button>
        <span className="vf-wordmark min-w-0 flex-1 truncate md:hidden">VoltFlow</span>
        <div className="order-last w-full min-w-0 md:order-none md:w-auto md:max-w-md md:flex-1"><DeviceSwitcher /></div>
        <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2">
          <StatusChip tone={reportedRelayState === 'ON' ? 'accent' : 'neutral'} className="hidden lg:inline-flex" title="State reported by the device">{relayLabel}</StatusChip>
          {isMock && <Button ref={scenarioRef} type="button" variant="ghost" size="sm" aria-label="Test scenario" aria-expanded={scenarioOpen} aria-controls={`${id}-scenarios`} onClick={() => setScenarioOpen(!scenarioOpen)}>
            <Activity aria-hidden="true" className="h-4 w-4" /><span className="hidden xl:inline">Test scenario</span>
          </Button>}
          <Button type="button" variant="ghost" size="icon" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} title={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}>
            {theme === 'dark' ? <Sun aria-hidden="true" className="h-5 w-5" /> : <Moon aria-hidden="true" className="h-5 w-5" />}
          </Button>
          <Button ref={bellRef} type="button" variant="ghost" size="icon" onClick={() => setBellOpen(!bellOpen)} aria-label={activeAlerts.length ? `Alerts, ${activeAlerts.length} active` : 'Alerts'} aria-expanded={bellOpen} aria-controls={`${id}-alerts`} className="relative">
            <Bell aria-hidden="true" className="h-5 w-5" />
            {activeAlerts.length > 0 && <span aria-hidden="true" className="absolute right-0 top-0 min-w-4 rounded border border-danger bg-surface px-1 text-center text-xs leading-4 text-danger-foreground tabular-nums">{activeAlerts.length}</span>}
          </Button>
          <Button ref={profileRef} type="button" variant="ghost" aria-label="User menu" aria-expanded={profileOpen} aria-controls={`${id}-profile`} onClick={() => setProfileOpen(!profileOpen)} className="gap-2 px-2">
            <User aria-hidden="true" className="h-5 w-5" /><span className="hidden max-w-24 truncate xl:inline">{displayName}</span><ChevronDown aria-hidden="true" className="hidden h-3.5 w-3.5 xl:block" />
          </Button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 px-4 pb-3 sm:px-6 lg:hidden">
        <LiveIndicator status={connectionStatus} reading={reading} deviceId={activeDeviceId} isDeviceOnline={isDeviceOnline} />
        <span className="whitespace-nowrap text-xs text-muted-foreground" title="State reported by the device">{relayLabel}</span>
      </div>

      {isMock && <Popover open={scenarioOpen} onClose={() => setScenarioOpen(false)} triggerRef={scenarioRef} id={`${id}-scenarios`} label="Test scenarios">
        <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Simulate grid condition</p>
        {scenarios.map((scenario) => <button key={scenario.value} type="button" onClick={() => { setScenario(scenario.value); setScenarioOpen(false); scenarioRef.current?.focus(); }} className="min-h-touch w-full rounded px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover">{scenario.label}</button>)}
      </Popover>}

      <Popover open={bellOpen} onClose={() => setBellOpen(false)} triggerRef={bellRef} id={`${id}-alerts`} label="Notifications" width={384}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-3"><h2 className="text-sm font-semibold">Alerts</h2>{Array.isArray(alertEvents) && <span className="text-xs text-muted-foreground tabular-nums">{activeAlerts.length} active</span>}</div>
        {!activeDeviceId ? <p className="px-3 py-4 text-sm text-muted-foreground">Select a device to view alerts.</p>
          : alertsLoading ? <p role="status" className="px-3 py-4 text-sm text-muted-foreground">Loading alerts…</p>
          : alertsFailed ? <p role="status" className="px-3 py-4 text-sm text-danger-foreground">Could not load alerts.</p>
          : activeAlerts.length === 0 ? <p className="px-3 py-4 text-sm text-muted-foreground">No active alerts.</p>
          : <div className="divide-y divide-border">{activeAlerts.map((ev) => <div key={ev.eventId} className="space-y-2 px-3 py-4">
            <div className="flex items-center justify-between gap-3"><StatusBadge type="severity" status={ev.severity} /><time dateTime={ev.triggeredAt} className="text-xs text-muted-foreground tabular-nums">{new Date(ev.triggeredAt).toLocaleTimeString()}</time></div>
            <p className="text-sm leading-relaxed">{ev.message || `${ev.metric.replace(/_/g, ' ').toLowerCase()} alert`}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => ackMutation.mutate(ev.eventId)}>Acknowledge</Button>
          </div>)}</div>}
      </Popover>

      <Popover open={profileOpen} onClose={() => setProfileOpen(false)} triggerRef={profileRef} id={`${id}-profile`} label="User account" width={288}>
        <div className="space-y-2 border-b border-border px-3 py-3"><p className="break-words text-sm font-medium">{displayName}</p><p className="break-all text-xs text-muted-foreground">{user?.email || ''}</p><StatusChip>{isAdmin ? 'Admin' : 'Member'}</StatusChip></div>
        <Button type="button" variant="ghost" className="mt-2 w-full justify-start" onClick={() => { setProfileOpen(false); logout(); }}><LogOut aria-hidden="true" className="h-4 w-4" />Sign out</Button>
      </Popover>
    </header>
  );
}
