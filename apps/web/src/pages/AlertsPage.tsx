import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertEventItem } from '@smartmeter/shared';
import { useDevice } from '../context/DeviceContext';
import { useAlerts } from '../context/AlertContext';
import { api } from '../lib/api';
import {
  ALERT_METADATA,
  formatAlertDuration,
  formatAlertLocalTime,
  formatAlertPeakValue,
  formatAlertThreshold,
  getAlertTitle,
} from '../lib/alertUtils';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Banner } from '../components/ui/Banner';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { StatusChip } from '../components/ui/StatusChip';
import {
  Activity,
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Zap,
} from 'lucide-react';

type FilterStatus = 'open' | 'closed' | 'all';

export function AlertsPage() {
  const { activeDeviceId } = useDevice();
  const { markAlertsAsRead, refreshActiveAlerts } = useAlerts();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<FilterStatus>('open');
  const [acknowledgingIds, setAcknowledgingIds] = useState<Set<string>>(new Set());

  // Clear unread count when visiting the Alerts page
  useEffect(() => {
    markAlertsAsRead();
  }, [markAlertsAsRead]);

  // Query alerts for active device
  const {
    data: alertsData,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['device-alerts', activeDeviceId, statusFilter],
    queryFn: async () => {
      if (!activeDeviceId) return { alerts: [] };
      return api.devices.getAlerts(activeDeviceId, { status: statusFilter, limit: 100 });
    },
    enabled: Boolean(activeDeviceId),
  });

  const alerts = alertsData?.alerts || [];

  // Acknowledge mutation: STRICTLY optimistic-free.
  // Updates only after the server confirms via POST /api/v1/devices/:id/alerts/:eventId/ack.
  const ackMutation = useMutation({
    mutationFn: async ({ deviceId, eventId }: { deviceId: string; eventId: string }) => {
      setAcknowledgingIds((prev) => new Set(prev).add(eventId));
      return api.devices.ackAlert(deviceId, eventId);
    },
    onSuccess: (data, variables) => {
      // Invalidate alerts queries to fetch freshly confirmed state from server
      queryClient.invalidateQueries({ queryKey: ['device-alerts', variables.deviceId] });
      refreshActiveAlerts();
    },
    onSettled: (_data, _err, variables) => {
      setAcknowledgingIds((prev) => {
        const next = new Set(prev);
        next.delete(variables.eventId);
        return next;
      });
    },
  });

  const handleAcknowledge = (alertId: string) => {
    if (!activeDeviceId || acknowledgingIds.has(alertId)) return;
    ackMutation.mutate({ deviceId: activeDeviceId, eventId: alertId });
  };

  return (
    <div className="vf-work-page mx-auto max-w-6xl space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg-mobile sm:text-headline-lg">Alerts</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Grid events for the selected outlet.
          </p>
        </div>

        {/* Action controls */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching || !activeDeviceId}
            className="text-xs font-mono gap-1.5"
            title="Refresh alerts list"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {!activeDeviceId ? (
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title="No Smart Meter Selected"
          description="Please select an active smart energy meter from the navigation bar to inspect its grid alerts."
        />
      ) : (
        <>
          {/* Active Status Filters & Count */}
          <div className="flex flex-col gap-3 border-y border-border py-4 sm:flex-row sm:items-center sm:justify-between">
            <SegmentedControl label="Alert status" value={statusFilter} onChange={setStatusFilter} options={[
              { value: 'open', label: 'Open' },
              { value: 'closed', label: 'Resolved' },
              { value: 'all', label: 'All' },
            ]} />

            <div className="text-xs font-mono text-muted-foreground flex items-center gap-2">
              <span>Showing:</span>
              <span className="font-bold text-foreground tabular-nums">{alerts.length}</span>
              <span>{statusFilter} excursion{alerts.length === 1 ? '' : 's'}</span>
            </div>
          </div>

          {/* Error Banner */}
          {isError && (
            <Banner tone="danger" role="alert">
              <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span>
                  {error instanceof Error ? error.message : 'Failed to retrieve grid excursion alerts.'}
                </span>
              </div>
              <Button variant="outline" size="sm" onClick={() => refetch()} className="text-xs gap-1.5">
                <RefreshCw className="h-3 w-3" /> Retry
              </Button>
              </div>
            </Banner>
          )}

          {/* Alerts Table */}
          <Card className="overflow-hidden">
            <div className="vf-alert-events overflow-x-auto" role="region" aria-label="Alert events" tabIndex={0}>
              <table className="vf-table">
                <thead>
                  <tr>
                    <th className="py-3 px-4">Severity & Excursion</th>
                    <th className="py-3 px-4">Statutory Threshold</th>
                    <th className="py-3 px-4">Peak Value</th>
                    <th className="py-3 px-4">Started At</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Status & Resolution</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i} className="">
                        <td className="py-4 px-4"><Skeleton className="h-4 w-36" /></td>
                        <td className="py-4 px-4"><Skeleton className="h-4 w-24" /></td>
                        <td className="py-4 px-4"><Skeleton className="h-4 w-20" /></td>
                        <td className="py-4 px-4"><Skeleton className="h-4 w-32" /></td>
                        <td className="py-4 px-4"><Skeleton className="h-4 w-20" /></td>
                        <td className="py-4 px-4"><Skeleton className="h-4 w-24" /></td>
                        <td className="py-4 px-4 text-right"><Skeleton className="h-7 w-20 ml-auto" /></td>
                      </tr>
                    ))
                  ) : alerts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center">
                        <div className="flex flex-col items-center justify-center space-y-2">
                          <CheckCircle2 className="h-8 w-8 text-emerald-neon/80" />
                          <p className="text-sm font-semibold text-foreground">No alerts for this filter</p>
                          <p className="text-xs text-muted-foreground max-w-sm">
                            {statusFilter === 'open'
                              ? 'There are currently no active electrical excursions or sag/surge events for this outlet.'
                              : 'No historical alert records found matching the selected filter criteria.'}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    alerts.map((alert: AlertEventItem) => {
                      const isCritical = alert.severity === 'critical';
                      const isOpen = !alert.endedAt;
                      const isAcked = Boolean(alert.acknowledgedAt);
                      const isAcknowledging = acknowledgingIds.has(alert.id);

                      return (
                        <tr
                          key={alert.id}
                          className={`hover:bg-surface-elevated/30 transition-colors ${
                            isOpen ? (isCritical ? 'bg-crimson-alert/[0.04]' : 'bg-amber-500/[0.03]') : ''
                          }`}
                        >
                          {/* Severity & Kind */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-start gap-2.5">
                              {isCritical ? (
                                <AlertOctagon
                                  className="h-4 w-4 text-crimson-alert shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <AlertTriangle
                                  className="h-4 w-4 text-warning-foreground shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              )}
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-foreground font-sans text-sm">
                                    {getAlertTitle(alert.kind)}
                                  </span>
                                  <StatusChip tone={isCritical ? 'danger' : 'warning'}>{alert.severity}</StatusChip>
                                </div>
                                <p className="text-[11px] text-muted-foreground font-mono leading-relaxed max-w-sm">
                                  {alert.message}
                                </p>
                              </div>
                            </div>
                          </td>

                          {/* Threshold */}
                          <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                            <span className="vf-cell-label" aria-hidden="true">Threshold</span>
                            {formatAlertThreshold(alert.kind, alert.threshold)}
                          </td>

                          {/* Peak Value */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="vf-cell-label" aria-hidden="true">Peak</span>
                            <span className={`font-bold tabular-nums ${isCritical ? 'text-crimson-alert' : 'text-warning-foreground'}`}>
                              {formatAlertPeakValue(alert.kind, alert.peakValue)}
                            </span>
                          </td>

                          {/* Started At */}
                          <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap tabular-nums">
                            <span className="vf-cell-label" aria-hidden="true">Started</span>
                            {formatAlertLocalTime(alert.startedAt)}
                          </td>

                          {/* Duration */}
                          <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                            <span className="vf-cell-label" aria-hidden="true">Duration</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                isOpen
                                  ? 'bg-surface-hover text-primary border border-border '
                                  : 'bg-surface-elevated text-muted-foreground border border-border'
                              }`}
                            >
                              {formatAlertDuration(alert.startedAt, alert.endedAt)}
                            </span>
                          </td>

                          {/* Status & Resolution */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="vf-cell-label" aria-hidden="true">Status</span>
                            <div className="space-y-1">
                              <StatusChip tone={isOpen ? 'neutral' : 'success'}>{isOpen ? 'Open' : 'Resolved'}</StatusChip>

                              {isAcked && (
                                <div className="text-xs text-muted-foreground flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3 text-emerald-neon shrink-0" />
                                  <span>Acknowledged</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Action Button */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            {isAcked ? (
                              <span className="text-[11px] text-muted-foreground font-medium px-2.5 py-1 rounded bg-surface-elevated border border-border inline-block">
                                Acknowledged
                              </span>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleAcknowledge(alert.id)}
                                disabled={isAcknowledging}
                                className="text-xs font-mono h-7 px-3 border-border hover:border-border text-foreground hover:text-primary gap-1.5"
                                title="Acknowledge grid excursion"
                              >
                                {isAcknowledging ? (
                                  <>
                                    <Loader2 className="h-3 w-3 animate-spin text-primary" />
                                    <span>Confirming...</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" />
                                    <span>Acknowledge</span>
                                  </>
                                )}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* CEB / LECO Grid Compliance Thresholds Reference Card */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">
                  Grid alert thresholds
                </h2>
              </div>
              <StatusChip>Read-only system rules</StatusChip>
            </div>

            <p className="text-xs text-muted-foreground font-mono">
              Alerts are automatically triggered at telemetry ingestion using fixed statutory bounds engineered for the Sri Lanka Single-Phase 230 V / 50 Hz Grid.
              Hardware protection trips are decided strictly by meter firmware.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {Object.values(ALERT_METADATA).map((meta) => {
                const isCritical = meta.defaultSeverity === 'critical';
                return (
                  <div
                    key={meta.kind}
                    className="p-3 rounded-lg bg-surface border border-border space-y-1.5 font-mono text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-foreground text-xs">{meta.title}</span>
                      <span
                        className={`text-xs font-bold px-1.5 py-0.2 rounded border ${
                          isCritical
                            ? 'bg-surface-hover text-crimson-alert border-border'
                            : 'bg-surface-hover text-warning-foreground border-border'
                        }`}
                      >
                        {meta.defaultSeverity}
                      </span>
                    </div>

                    <div className="text-primary font-bold text-sm tabular-nums">
                      {meta.thresholdDisplay}
                    </div>

                    <p className="text-[11px] text-muted-foreground leading-snug">
                      {meta.description}
                    </p>

                    <div className="text-xs text-muted-foreground border-t border-border/50 pt-1.5 mt-1.5">
                      {meta.standardReference}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
