import React, { useState } from 'react';
import { DeviceSwitcher } from './DeviceSwitcher';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { IS_MOCK_MODE } from '../../lib/config';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  ExternalLink,
  LogOut,
  Menu,
  Moon,
  Power,
  Radio,
  ShieldCheck,
  Sliders,
  Sun,
  User,
} from 'lucide-react';
import { Button } from '../ui/Button';

interface TopBarProps {
  onToggleMobileNav: () => void;
}

export function TopBar({ onToggleMobileNav }: TopBarProps) {
  const { activeDevice, activeDeviceId, toggleActiveRelay } = useDevice();
  const { connectionStatus, setScenario } = useWebSocket();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const isMock = IS_MOCK_MODE;

  const isRelayOn = activeDevice?.relayState === 'ON';

  // Query active alerts for notification bell
  const { data: alertEvents } = useQuery({
    queryKey: ['alert-events', activeDeviceId],
    queryFn: () => api.alerts.listEvents({ deviceId: activeDeviceId }),
    refetchInterval: 5000,
  });

  const activeAlerts = (alertEvents || []).filter((e) => e.status === 'ACTIVE');

  // Acknowledge alert mutation
  const ackMutation = useMutation({
    mutationFn: (eventId: string) => api.alerts.acknowledgeEvent(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alert-events', activeDeviceId] });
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

      <div className="flex items-center gap-2.5 sm:gap-4">
        {/* Mock Scenario Trigger */}
        {isMock && (
          <div className="relative hidden md:block">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setScenarioOpen(!scenarioOpen)}
              className="text-xs font-mono"
            >
              <Sliders className="h-3.5 w-3.5 text-primary" />
              Test Scenario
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
                    1.2 kW Heater (PF 0.999)
                  </button>
                  <button
                    onClick={() => {
                      setScenario('LOW_PF');
                      setScenarioOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-surface-elevated text-foreground"
                  >
                    Low PF Load (PF 0.381)
                  </button>
                  <button
                    onClick={() => {
                      setScenario('HEAVY_3_5KW');
                      setScenarioOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-surface-elevated text-foreground"
                  >
                    3.5 kW High Load (15.5 A)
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

        {/* Master 16 A Relay Quick Toggle */}
        <Button
          variant={isRelayOn ? 'primary' : 'outline'}
          size="sm"
          onClick={toggleActiveRelay}
          className="font-mono text-xs gap-1.5"
          title="Toggle Physical 16A Outlet Latching Relay"
        >
          <Power className={`h-3.5 w-3.5 ${isRelayOn ? 'text-white' : 'text-muted-foreground'}`} />
          <span className="hidden sm:inline">RELAY</span>
          <span>{isRelayOn ? 'ON' : 'OFF'}</span>
        </Button>

        {/* Live WebSocket Status Beacon */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${
            connectionStatus === 'CONNECTED'
              ? 'bg-emerald-neon/10 text-emerald-neon border-emerald-neon/30'
              : 'bg-primary/10 text-primary border-primary/30'
          }`}
          title="Live WebSocket Stream (1 Hz Telemetry)"
        >
          <Radio className="h-3 w-3 animate-pulse" />
          <span className="hidden sm:inline">
            {connectionStatus === 'CONNECTED' ? 'LIVE 1Hz' : connectionStatus}
          </span>
        </div>

        {/* Notification Bell with Active Excursions Badge */}
        <div className="relative">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setBellOpen(!bellOpen)}
            className="relative"
            title="Grid Excursion Alerts"
          >
            <Bell className="h-4 w-4 text-foreground" />
            {activeAlerts.length > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-crimson-alert text-[10px] font-bold text-white shadow-sm animate-pulse">
                {activeAlerts.length}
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
                    <span className="font-bold text-foreground">Grid Excursion Alerts</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface border border-border text-muted-foreground">
                    {activeAlerts.length} Active
                  </span>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-border">
                  {activeAlerts.length === 0 ? (
                    <div className="p-6 text-center text-muted-foreground">
                      <div className="inline-flex h-8 w-8 rounded-full bg-emerald-neon/10 text-emerald-neon items-center justify-center mb-2">
                        <Check className="h-4 w-4" />
                      </div>
                      <p className="text-xs font-semibold text-foreground">All Clear</p>
                      <p className="text-[11px] mt-0.5">Voltage, frequency, and load levels are within nominal CEB limits.</p>
                    </div>
                  ) : (
                    activeAlerts.map((ev) => (
                      <div key={ev.eventId} className="p-3 hover:bg-surface-elevated/40 transition-colors space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            ev.severity === 'CRITICAL'
                              ? 'bg-crimson-alert/20 text-crimson-alert border border-crimson-alert/30'
                              : 'bg-amber-400/20 text-amber-400 border border-amber-400/30'
                          }`}>
                            {ev.metric.replace('_', ' ')}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {new Date(ev.triggeredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-[11px] text-foreground leading-tight">{ev.message}</p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] text-muted-foreground">
                            Val: <strong className="text-foreground">{ev.triggerValue}</strong> · Limit: {ev.threshold}
                          </span>
                          <button
                            onClick={() => ackMutation.mutate(ev.eventId)}
                            disabled={ackMutation.isPending}
                            className="text-[10px] px-2 py-1 rounded bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 font-semibold transition-colors flex items-center gap-1"
                          >
                            <Check className="h-3 w-3" />
                            Acknowledge
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-2 border-t border-border bg-surface-elevated/30 text-center">
                  <Link
                    to="/alerts"
                    onClick={() => setBellOpen(false)}
                    className="text-[11px] text-primary hover:underline flex items-center justify-center gap-1 py-1 font-semibold"
                  >
                    Manage Rules & Full Event History
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Theme Toggle Button */}
        <Button
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-primary" />
          ) : (
            <Moon className="h-4 w-4 text-foreground" />
          )}
        </Button>

        {/* User Profile & Logout Popover */}
        <div className="relative">
          <button
            onClick={() => setProfileOpen(!profileOpen)}
            className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-surface-elevated transition-colors border border-transparent hover:border-border"
          >
            <div className="h-8 w-8 rounded-full bg-surface-elevated border border-primary/30 flex items-center justify-center text-primary font-bold text-xs">
              {user?.fullName ? user.fullName[0].toUpperCase() : <User className="h-4 w-4" />}
            </div>
            <div className="hidden lg:flex flex-col text-left">
              <span className="text-xs font-semibold text-foreground leading-tight">
                {user?.fullName || 'User'}
              </span>
              <span className="font-mono text-[10px] text-muted-foreground flex items-center gap-1">
                {isAdmin && <ShieldCheck className="h-2.5 w-2.5 text-emerald-neon" />}
                {isAdmin ? 'Admin Eng' : 'Student'}
              </span>
            </div>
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
                    {user?.fullName}
                  </span>
                  <span className="text-muted-foreground text-[11px] block">{user?.email}</span>
                  <span
                    className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      isAdmin
                        ? 'bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30'
                        : 'bg-surface-elevated text-muted-foreground border border-border'
                    }`}
                  >
                    Role: {user?.role || 'user'}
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
        </div>
      </div>
    </header>
  );
}
