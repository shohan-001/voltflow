import React, { useState } from 'react';
import { DeviceSwitcher } from './DeviceSwitcher';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useAlerts } from '../../context/AlertContext';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { IS_MOCK_MODE } from '../../lib/config';
import { getAlertTitle } from '../../lib/alertUtils';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bell,
  Check,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Power,
  Radio,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { Button } from '../ui/Button';

interface TopBarProps {
  onToggleMobileNav: () => void;
}

export function TopBar({ onToggleMobileNav }: TopBarProps) {
  const { activeDevice, activeDeviceId } = useDevice();
  const { connectionStatus, relayState, setScenario } = useWebSocket();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, isAdmin } = useAuth();
  const { activeAlerts, unreadCount, markAlertsAsRead, refreshActiveAlerts } = useAlerts();
  const queryClient = useQueryClient();

  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const isMock = IS_MOCK_MODE;

  const isRelayOn = relayState ? relayState === 'ON' : activeDevice?.relayState === 'ON';

  // Acknowledge alert mutation
  const ackMutation = useMutation({
    mutationFn: (eventId: string) => api.devices.ackAlert(activeDeviceId, eventId),
    onSuccess: () => {
      refreshActiveAlerts();
      queryClient.invalidateQueries({ queryKey: ['device-alerts', activeDeviceId] });
    },
  });

  return (
    <header className="h-16 px-4 sm:px-6 border-b border-border bg-surface flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleMobileNav}
          className="lg:hidden p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-elevated"
        >
          <Menu className="h-5 w-5" />
        </button>
        <DeviceSwitcher />
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {/* Mock Scenario Trigger */}
        {isMock && (
          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setScenarioOpen(!scenarioOpen)}
              className="text-xs font-mono border-border bg-surface-elevated/40 hover:bg-surface-elevated gap-2"
            >
              <Activity className="h-3.5 w-3.5 text-primary animate-pulse" />
              <span>Test Scenario</span>
            </Button>
            {scenarioOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setScenarioOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-surface border border-border shadow-xl z-50 p-2 space-y-1 text-xs font-mono">
                  <div className="px-2 py-1 text-[10px] text-muted-foreground uppercase font-semibold">
                    Simulate Grid Condition
                  </div>
                  <button
                    onClick={() => {
                      setScenario('HEATER');
                      setScenarioOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-surface-elevated text-foreground"
                  >
                    Resistive Heater (PF 1.0)
                  </button>
                  <button
                    onClick={() => {
                      setScenario('LOW_PF');
                      setScenarioOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-surface-elevated text-foreground"
                  >
                    Induction Motor (Low PF 0.72)
                  </button>
                  <button
                    onClick={() => {
                      setScenario('HEAVY_3_5KW');
                      setScenarioOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-surface-elevated text-foreground"
                  >
                    Heavy Load (3.5 kW)
                  </button>
                  <button
                    onClick={() => {
                      setScenario('VOLTAGE_SAG');
                      setScenarioOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-surface-elevated text-crimson-alert flex items-center gap-1.5"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Voltage Sag (174.5 V)
                  </button>
                  <button
                    onClick={() => {
                      setScenario('VOLTAGE_SURGE');
                      setScenarioOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-surface-elevated text-crimson-alert flex items-center gap-1.5"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Voltage Surge (269.8 V)
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Physical 16 A Relay Status (Read-only) */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border ${
            isRelayOn
              ? 'bg-primary/10 text-primary border-primary/30'
              : 'bg-muted-foreground/10 text-muted-foreground border-border'
          }`}
          title="Physical 16A Outlet Relay Status (Read-only)"
        >
          <Power className={`h-3.5 w-3.5 ${isRelayOn ? 'text-primary' : 'text-muted-foreground'}`} />
          <span>Relay {isRelayOn ? 'ON' : 'OFF'}</span>
        </div>

        {/* Live WebSocket Status Beacon */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border ${
            connectionStatus === 'LIVE'
              ? 'bg-emerald-neon/10 text-emerald-neon border-emerald-neon/30'
              : connectionStatus === 'CONNECTING'
              ? 'bg-cyan-electric/10 text-cyan-electric border-cyan-electric/30'
              : connectionStatus === 'RECONNECTING'
              ? 'bg-amber-500/10 text-amber-500 border-amber-500/30'
              : connectionStatus === 'DEVICE_OFFLINE'
              ? 'bg-crimson-alert/10 text-crimson-alert border-crimson-alert/30'
              : connectionStatus === 'NO_DATA'
              ? 'bg-amber-500/10 text-amber-500 border-amber-500/30'
              : 'bg-surface-elevated text-muted-foreground border-border'
          }`}
          title="Live WebSocket Stream (1 Hz Continuous Telemetry)"
        >
          <Radio
            className={`h-3 w-3 ${
              connectionStatus === 'LIVE' ? 'animate-pulse text-emerald-neon' : ''
            }`}
          />
          <span className="hidden sm:inline font-semibold">
            {connectionStatus === 'LIVE'
              ? 'Live'
              : connectionStatus === 'CONNECTING'
              ? 'Connecting'
              : connectionStatus === 'RECONNECTING'
              ? 'Reconnecting'
              : connectionStatus === 'DEVICE_OFFLINE'
              ? 'Device offline'
              : connectionStatus === 'NO_DATA'
              ? 'No data'
              : 'Disconnected'}
          </span>
        </div>

        {/* Notification Bell with Active Excursions Badge */}
        <div className="relative">
          <Button
            variant="outline"
            size="icon"
            onClick={() => {
              setBellOpen(!bellOpen);
              if (!bellOpen) markAlertsAsRead();
            }}
            className="relative border-border bg-surface-elevated/40 hover:bg-surface-elevated"
            title="Grid Excursion Alerts"
            aria-label={`Grid Excursion Alerts (${activeAlerts.length} active)`}
          >
            <Bell className="h-4 w-4 text-foreground" />
            {(unreadCount > 0 || activeAlerts.length > 0) && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-crimson-alert text-[10px] font-bold text-white shadow-sm tabular-nums">
                {unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : activeAlerts.length}
              </span>
            )}
          </Button>

          {bellOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} />
              <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-surface border border-border shadow-2xl z-50 overflow-hidden font-mono text-xs">
                <div className="p-3 border-b border-border bg-surface-elevated/50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-primary" />
                    <span className="font-bold text-foreground">Active Grid Alerts</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface border border-border text-muted-foreground tabular-nums">
                    {activeAlerts.length} Active
                  </span>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-border">
                  {activeAlerts.length === 0 ? (
                    <div className="p-6 text-center space-y-1.5">
                      <p className="text-foreground text-xs font-semibold">No Active Excursion Alerts</p>
                      <p className="text-[11px] text-muted-foreground">Grid metrics are currently within statutory limits.</p>
                    </div>
                  ) : (
                    activeAlerts.map((ev) => {
                      const isCritical = ev.severity === 'critical';
                      return (
                        <div key={ev.id} className="p-3 hover:bg-surface-elevated/40 transition-colors space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                isCritical
                                  ? 'bg-crimson-alert/20 text-crimson-alert border border-crimson-alert/30'
                                  : 'bg-amber-warning/20 text-amber-warning border border-amber-warning/30'
                              }`}
                            >
                              {ev.severity.toUpperCase()} • {getAlertTitle(ev.kind)}
                            </span>
                            <span className="text-[10px] text-muted-foreground tabular-nums">
                              {new Date(ev.startedAt).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-foreground text-xs">{ev.message}</p>
                          <div className="flex items-center justify-between pt-1">
                            {!ev.acknowledgedAt ? (
                              <button
                                onClick={() => ackMutation.mutate(ev.id)}
                                disabled={ackMutation.isPending}
                                className="text-[11px] text-primary hover:underline font-semibold"
                              >
                                {ackMutation.isPending ? 'Acknowledging...' : 'Acknowledge'}
                              </button>
                            ) : (
                              <span className="text-[10px] text-emerald-neon font-semibold">Acknowledged</span>
                            )}
                            <Link
                              to="/alerts"
                              onClick={() => setBellOpen(false)}
                              className="text-[10px] text-muted-foreground hover:text-foreground underline"
                            >
                              Details →
                            </Link>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="p-2.5 border-t border-border bg-surface-elevated/30 text-center">
                  <Link
                    to="/alerts"
                    onClick={() => setBellOpen(false)}
                    className="text-[11px] font-medium text-primary hover:underline"
                  >
                    View Alert Monitor & History →
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="relative">
          {(() => {
            const displayName =
              (user?.user_metadata as any)?.full_name ||
              (user?.user_metadata as any)?.fullName ||
              user?.email?.split('@')[0] ||
              'User';
            const initial = displayName[0]?.toUpperCase() || 'U';
            return (
              <>
                <button
                  onClick={() => setProfileOpen(!profileOpen)}
                  className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-surface-elevated transition-colors border border-transparent hover:border-border"
                >
                  <div className="h-8 w-8 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-foreground font-bold text-xs">
                    {initial}
                  </div>
                  <div className="hidden lg:flex flex-col text-left">
                    <span className="text-xs font-semibold text-foreground leading-tight">
                      {displayName}
                    </span>
                    <span className="text-[10px] text-muted-foreground leading-tight">
                      {isAdmin ? 'Admin Eng' : 'User'}
                    </span>
                  </div>
                  <ChevronDown className="hidden lg:block h-3.5 w-3.5 text-muted-foreground" />
                </button>

                {profileOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setProfileOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-64 rounded-xl bg-surface border border-border shadow-xl z-50 p-3 space-y-3 font-mono text-xs">
                      <div className="border-b border-border pb-2.5">
                        <span className="font-bold text-foreground text-sm font-sans block">
                          {displayName}
                        </span>
                        <span className="text-muted-foreground text-[11px] block">{user?.email || ''}</span>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isAdmin
                              ? 'bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30'
                              : 'bg-primary/15 text-primary border border-primary/30'
                          }`}
                        >
                          {isAdmin ? 'Admin' : 'Member'}
                        </span>
                      </div>

                      <button
                        onClick={() => {
                          setProfileOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2 p-2 rounded-lg text-crimson-alert hover:bg-crimson-alert/10 transition-colors font-medium"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign Out
                      </button>
                    </div>
                  </>
                )}
              </>
            );
          })()}
        </div>
      </div>
    </header>
  );
}
