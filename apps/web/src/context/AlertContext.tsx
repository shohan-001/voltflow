import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertEventItem, AlertEventSeverity } from '@smartmeter/shared';
import { useWebSocket } from './WebSocketContext';
import { useDevice } from './DeviceContext';
import { api } from '../lib/api';
import { getAlertTitle, formatAlertPeakValue } from '../lib/alertUtils';
import { AlertOctagon, AlertTriangle, X } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface AlertToast {
  id: string;
  alert: AlertEventItem;
  createdAt: number;
}

export interface AriaAnnouncement {
  message: string;
  politeness: 'assertive' | 'polite';
}

export interface AlertContextValue {
  unreadCount: number;
  markAlertsAsRead: () => void;
  activeAlerts: AlertEventItem[];
  toasts: AlertToast[];
  dismissToast: (id: string) => void;
  announcement: AriaAnnouncement | null;
  refreshActiveAlerts: () => Promise<void>;
}

const AlertContext = createContext<AlertContextValue | undefined>(undefined);

export function AlertProvider({ children }: { children: React.ReactNode }) {
  const { latestAlert } = useWebSocket();
  const { activeDeviceId, hasApprovedDevice } = useDevice();

  const [toasts, setToasts] = useState<AlertToast[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [activeAlerts, setActiveAlerts] = useState<AlertEventItem[]>([]);
  const [announcement, setAnnouncement] = useState<AriaAnnouncement | null>(null);

  // Set of event keys to prevent repeating toasts for the same open/closed transition
  const seenEventKeysRef = useRef<Set<string>>(new Set());
  const fetchSeqRef = useRef<number>(0);
  const activeDeviceIdRef = useRef<string>(activeDeviceId);
  activeDeviceIdRef.current = activeDeviceId;

  // 1. Initial query of active/open alerts for selected device (with cancellation guard)
  const fetchActiveAlerts = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    const requestedDeviceId = activeDeviceId;
    if (!requestedDeviceId || !hasApprovedDevice) {
      setActiveAlerts([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await api.devices.getAlerts(requestedDeviceId, { status: 'open', limit: 20 });
      if (seq !== fetchSeqRef.current || activeDeviceIdRef.current !== requestedDeviceId) {
        return;
      }
      const openAlerts = res.alerts || [];
      setActiveAlerts(openAlerts);
      setUnreadCount(openAlerts.length);
    } catch {
      // Ignore if not a member or offline
    }
  }, [activeDeviceId, hasApprovedDevice]);

  useEffect(() => {
    setActiveAlerts([]);
    setUnreadCount(0);
    fetchActiveAlerts();
    return () => {
      fetchSeqRef.current++;
    };
  }, [fetchActiveAlerts]);

  // 2. Handle incoming WebSocket alert frames
  useEffect(() => {
    if (!latestAlert) return;
    const { deviceId, alert } = latestAlert;

    // Only process for active device
    if (activeDeviceId && deviceId.toLowerCase() !== activeDeviceId.toLowerCase()) {
      return;
    }

    const stateKey = `${alert.id}:${alert.endedAt ? 'closed' : 'open'}`;
    const isNewState = !seenEventKeysRef.current.has(stateKey);
    seenEventKeysRef.current.add(stateKey);

    if (!alert.endedAt) {
      // Alert is OPEN
      setActiveAlerts((prev) => {
        const idx = prev.findIndex((a) => a.id === alert.id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = alert;
          return updated;
        }
        return [alert, ...prev];
      });

      if (isNewState) {
        // Increment unread count
        setUnreadCount((c) => c + 1);

        // Add toast
        const newToast: AlertToast = {
          id: `${alert.id}-${Date.now()}`,
          alert,
          createdAt: Date.now(),
        };
        setToasts((prev) => [newToast, ...prev].slice(0, 5));

        // Screen reader announcement
        const kindTitle = getAlertTitle(alert.kind);
        const peakFormatted = formatAlertPeakValue(alert.kind, alert.peakValue);
        const politeness = alert.severity === 'critical' ? 'assertive' : 'polite';
        const msg = `${alert.severity.toUpperCase()} ALERT: ${kindTitle}. ${alert.message}. Peak: ${peakFormatted}`;

        setAnnouncement({ message: msg, politeness });
      }
    } else {
      // Alert is CLOSED
      setActiveAlerts((prev) => prev.filter((a) => a.id !== alert.id));
    }
  }, [latestAlert, activeDeviceId]);

  // Auto-dismiss toasts after 7 seconds
  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => Date.now() - t.createdAt < 7000));
    }, 1000);
    return () => clearTimeout(timer);
  }, [toasts]);

  // Clear announcement after 6 seconds so it can be re-triggered
  useEffect(() => {
    if (!announcement) return;
    const timer = setTimeout(() => {
      setAnnouncement(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [announcement]);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const markAlertsAsRead = () => {
    setUnreadCount(0);
  };

  return (
    <AlertContext.Provider
      value={{
        unreadCount,
        markAlertsAsRead,
        activeAlerts,
        toasts,
        dismissToast,
        announcement,
        refreshActiveAlerts: fetchActiveAlerts,
      }}
    >
      {children}

      {/* Accessibility: Screen-reader live region */}
      <div
        role="status"
        aria-live={announcement?.politeness || 'polite'}
        aria-atomic="true"
        className="sr-only"
      >
        {announcement?.message || ''}
      </div>

      {/* Non-blocking Live Alert Toasts Container */}
      <div
        role="group"
        aria-label="Active Grid Alerts"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-3"
      >
        {toasts.map((toast) => {
          const { alert } = toast;
          const isCritical = alert.severity === 'critical';
          const title = getAlertTitle(alert.kind);
          const peakDisplay = formatAlertPeakValue(alert.kind, alert.peakValue);

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto p-3.5 rounded-xl border shadow-2xl backdrop-blur-md transition-all duration-200 animate-slide-up ${
                isCritical
                  ? 'bg-surface/95 border-crimson-alert/70 shadow-[0_4px_24px_-4px_rgba(255,23,68,0.35)] ring-1 ring-crimson-alert/30'
                  : 'bg-surface/95 border-amber-warning/70 shadow-[0_4px_24px_-4px_rgba(255,179,0,0.35)] ring-1 ring-amber-warning/30'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <div
                    className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      isCritical
                        ? 'bg-crimson-alert/20 text-crimson-alert'
                        : 'bg-amber-warning/20 text-amber-warning'
                    }`}
                  >
                    {isCritical ? (
                      <AlertOctagon className="h-4 w-4" />
                    ) : (
                      <AlertTriangle className="h-4 w-4" />
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          isCritical
                            ? 'bg-crimson-alert/20 text-crimson-alert border border-crimson-alert/40'
                            : 'bg-amber-warning/20 text-amber-warning border border-amber-warning/40'
                        }`}
                      >
                        {alert.severity.toUpperCase()}
                      </span>
                      <span className="text-xs font-semibold text-foreground">{title}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                      {alert.message}
                    </p>
                    {peakDisplay !== 'N/A' && (
                      <p className="text-[10px] font-mono text-muted-foreground pt-0.5">
                        Peak: <span className="text-foreground font-semibold tabular-nums">{peakDisplay}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <Link
                    to="/alerts"
                    onClick={() => dismissToast(toast.id)}
                    className="text-[10px] font-mono text-primary hover:underline px-1 py-0.5"
                  >
                    View
                  </Link>
                  <button
                    onClick={() => dismissToast(toast.id)}
                    className="p-1 rounded text-muted-foreground hover:text-foreground transition-colors"
                    aria-label="Dismiss alert toast"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </AlertContext.Provider>
  );
}

export function useAlerts() {
  const context = useContext(AlertContext);
  if (!context) {
    throw new Error('useAlerts must be used within an AlertProvider');
  }
  return context;
}
