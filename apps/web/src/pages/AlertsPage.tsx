import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  Edit2,
  Mail,
  MessageSquare,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {
  AlertCondition,
  AlertMetric,
  AlertRule,
  AlertSeverity,
  CreateAlertRuleRequest,
  UpdateAlertRuleRequest,
} from '@smartmeter/shared';

const METRIC_HINTS: Record<AlertMetric, { label: string; unit: string; defaultVal: number; hint: string }> = {
  VOLTAGE_RMS: {
    label: 'RMS Voltage',
    unit: 'V',
    defaultVal: 216.0,
    hint: 'CEB statutory limits: 216.2 V (sag) to 243.8 V (surge). Trip limit: 207 V / 253 V.',
  },
  CURRENT_RMS: {
    label: 'RMS Current',
    unit: 'A',
    defaultVal: 16.0,
    hint: 'Continuous socket duty ceiling is 13 A. Absolute 16 A breaker limit.',
  },
  ACTIVE_POWER: {
    label: 'Active Power',
    unit: 'W',
    defaultVal: 4000.0,
    hint: 'Continuous duty limit for wall outlet is 4000.0 W.',
  },
  FREQUENCY: {
    label: 'Grid Frequency',
    unit: 'Hz',
    defaultVal: 49.5,
    hint: 'CEB standard 50.0 Hz ±1% (49.50 Hz – 50.50 Hz).',
  },
  POWER_FACTOR: {
    label: 'Power Factor',
    unit: '',
    defaultVal: 0.85,
    hint: 'Inductive surcharge threshold below 0.850 lagging.',
  },
};

type EventFilter = 'ALL' | 'ACTIVE' | 'ACKNOWLEDGED';

export function AlertsPage() {
  const { activeDeviceId } = useDevice();
  const queryClient = useQueryClient();

  // Modals & form state
  const [showModal, setShowModal] = useState(false);
  const [editingRule, setEditingRule] = useState<AlertRule | null>(null);

  // Form inputs
  const [metric, setMetric] = useState<AlertMetric>('VOLTAGE_RMS');
  const [condition, setCondition] = useState<AlertCondition>('LESS_THAN');
  const [threshold, setThreshold] = useState<number>(216.0);
  const [duration, setDuration] = useState<number>(2);
  const [severity, setSeverity] = useState<AlertSeverity>('CRITICAL');
  const [autoTrip, setAutoTrip] = useState<boolean>(false);
  const [channels, setChannels] = useState<('WEB_PUSH' | 'IN_APP' | 'EMAIL' | 'SMS')[]>([
    'IN_APP',
    'WEB_PUSH',
  ]);

  // Event filter tab
  const [eventFilter, setEventFilter] = useState<EventFilter>('ALL');

  // Query rules
  const { data: rules, isLoading: loadingRules, refetch: refetchRules } = useQuery({
    queryKey: ['alert-rules', activeDeviceId],
    queryFn: () => api.alerts.listRules(activeDeviceId),
  });

  // Query triggered events
  const { data: events, isLoading: loadingEvents, refetch: refetchEvents } = useQuery({
    queryKey: ['alert-events', activeDeviceId],
    queryFn: () => api.alerts.listEvents({ deviceId: activeDeviceId }),
    refetchInterval: 5000,
  });

  // Mutations
  const createRuleMutation = useMutation({
    mutationFn: (newRule: CreateAlertRuleRequest) =>
      api.alerts.createRule(activeDeviceId, newRule),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alert-rules', activeDeviceId] });
      closeModal();
    },
  });

  const updateRuleMutation = useMutation({
    mutationFn: ({ ruleId, body }: { ruleId: string; body: UpdateAlertRuleRequest }) =>
      api.alerts.updateRule(activeDeviceId, ruleId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alert-rules', activeDeviceId] });
      closeModal();
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: (ruleId: string) => api.alerts.deleteRule(activeDeviceId, ruleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alert-rules', activeDeviceId] });
    },
  });

  const ackEventMutation = useMutation({
    mutationFn: (eventId: string) => api.alerts.acknowledgeEvent(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alert-events', activeDeviceId] });
    },
  });

  const openCreateModal = () => {
    setEditingRule(null);
    setMetric('VOLTAGE_RMS');
    setCondition('LESS_THAN');
    setThreshold(216.0);
    setDuration(2);
    setSeverity('CRITICAL');
    setAutoTrip(false);
    setChannels(['IN_APP', 'WEB_PUSH']);
    setShowModal(true);
  };

  const openEditModal = (rule: AlertRule) => {
    setEditingRule(rule);
    setMetric(rule.metric);
    setCondition(rule.condition);
    setThreshold(rule.threshold);
    setDuration(rule.durationSeconds);
    setSeverity(rule.severity);
    setAutoTrip(rule.actionAutoTripRelay || false);
    setChannels(
      (rule.notificationChannels as ('WEB_PUSH' | 'IN_APP' | 'EMAIL' | 'SMS')[]) || [
        'IN_APP',
        'WEB_PUSH',
      ]
    );
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingRule(null);
  };

  const handleSubmitRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingRule) {
      updateRuleMutation.mutate({
        ruleId: editingRule.ruleId,
        body: {
          metric,
          condition,
          threshold,
          durationSeconds: duration,
          severity,
          actionAutoTripRelay: autoTrip,
          notificationChannels: channels,
        },
      });
    } else {
      createRuleMutation.mutate({
        metric,
        condition,
        threshold,
        durationSeconds: duration,
        severity,
        actionAutoTripRelay: autoTrip,
        notificationChannels: channels,
      });
    }
  };

  const toggleRuleEnabled = (rule: AlertRule) => {
    updateRuleMutation.mutate({
      ruleId: rule.ruleId,
      body: {
        isEnabled: !rule.isEnabled,
      },
    });
  };

  const toggleChannel = (ch: 'WEB_PUSH' | 'IN_APP' | 'EMAIL' | 'SMS') => {
    if (channels.includes(ch)) {
      setChannels(channels.filter((c) => c !== ch));
    } else {
      setChannels([...channels, ch]);
    }
  };

  const filteredEvents = (events || []).filter((e) => {
    if (eventFilter === 'ACTIVE') return e.status === 'ACTIVE';
    if (eventFilter === 'ACKNOWLEDGED') return e.status === 'ACKNOWLEDGED';
    return true;
  });

  const activeCount = (events || []).filter((e) => e.status === 'ACTIVE').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-crimson-alert" />
            Alert Surveillance & Event Incident Log
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Real-time threshold surveillance: Sag (&lt;216V), Surge (&gt;244V), Overload (&gt;4000W), 16A Breaker
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              refetchRules();
              refetchEvents();
            }}
            className="font-mono text-xs gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={openCreateModal}
            className="font-mono text-xs gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Create Alert Rule
          </Button>
        </div>
      </div>

      {/* Rules Section */}
      <Card className="space-y-4 p-5">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <CardTitle className="text-base font-mono">Configured Threshold Rules</CardTitle>
            <p className="text-xs text-muted-foreground font-mono mt-0.5">
              Active surveillance rules protecting outlet: {activeDeviceId}
            </p>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded bg-surface-elevated border border-border text-primary font-bold">
            {rules?.length || 0} Rules Active
          </span>
        </div>

        {loadingRules ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : !rules || rules.length === 0 ? (
          <EmptyState
            icon={<AlertCircle className="h-8 w-8 text-muted-foreground" />}
            title="No Alert Rules Found"
            description="Create your first protective rule to receive notifications when voltage or load thresholds are exceeded."
            actionLabel="Add Rule"
            onAction={openCreateModal}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rules.map((rule) => {
              const info = METRIC_HINTS[rule.metric] || METRIC_HINTS.VOLTAGE_RMS;
              const isCrit = rule.severity === 'CRITICAL';

              return (
                <div
                  key={rule.ruleId}
                  className={`p-4 rounded-xl border transition-all space-y-3 font-mono ${
                    rule.isEnabled
                      ? 'bg-surface-elevated/40 border-border'
                      : 'bg-surface/30 border-border/40 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded border ${
                          isCrit
                            ? 'bg-crimson-alert/15 text-crimson-alert border-crimson-alert/30'
                            : 'bg-amber-400/15 text-amber-400 border-amber-400/30'
                        }`}
                      >
                        {rule.severity}
                      </span>
                      <span className="text-sm font-bold text-foreground">{info.label}</span>
                    </div>

                    {/* Enable / Disable Switch */}
                    <button
                      onClick={() => toggleRuleEnabled(rule)}
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold border transition-colors ${
                        rule.isEnabled
                          ? 'bg-emerald-neon/15 text-emerald-neon border-emerald-neon/30'
                          : 'bg-surface border-border text-muted-foreground'
                      }`}
                    >
                      {rule.isEnabled ? 'ENABLED' : 'DISABLED'}
                    </button>
                  </div>

                  {/* Condition Display */}
                  <div className="text-xs text-foreground font-semibold flex items-center gap-1.5">
                    <span>Trigger if</span>
                    <span className="text-primary font-bold">
                      {rule.condition === 'GREATER_THAN' ? '> (Exceeds)' : '< (Drops below)'}
                    </span>
                    <span className="text-foreground text-sm font-extrabold">
                      {rule.threshold} {info.unit}
                    </span>
                    <span className="text-muted-foreground">for ≥ {rule.durationSeconds}s</span>
                  </div>

                  {/* Metadata and Actions */}
                  <div className="pt-2 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
                    <div className="flex items-center gap-2">
                      {rule.actionAutoTripRelay && (
                        <span className="flex items-center gap-1 text-crimson-alert font-semibold">
                          <Power className="h-3 w-3" /> Auto-Trip Relay
                        </span>
                      )}
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Bell className="h-3 w-3" />
                        {rule.notificationChannels?.join(', ') || 'In-App'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => openEditModal(rule)}
                        className="p-1 rounded hover:bg-surface text-muted-foreground hover:text-foreground"
                        title="Edit Rule"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          if (confirm('Delete this protective alert rule?')) {
                            deleteRuleMutation.mutate(rule.ruleId);
                          }
                        }}
                        className="p-1 rounded hover:bg-surface text-muted-foreground hover:text-crimson-alert"
                        title="Delete Rule"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Triggered Events Log */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <CardTitle className="text-base font-mono">Incident Excursion History</CardTitle>
            <p className="text-xs text-muted-foreground font-mono mt-0.5">
              Live audit trail of voltage sags, power surges, and overloads
            </p>
          </div>

          {/* Filter Tabs */}
          <div className="flex rounded-lg bg-surface-elevated border border-border p-0.5 text-xs font-mono">
            {(['ALL', 'ACTIVE', 'ACKNOWLEDGED'] as EventFilter[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setEventFilter(tab)}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                  eventFilter === tab
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab} {tab === 'ACTIVE' && activeCount > 0 ? `(${activeCount})` : ''}
              </button>
            ))}
          </div>
        </div>

        {loadingEvents ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : filteredEvents.length === 0 ? (
          <EmptyState
            icon={<Check className="h-8 w-8 text-emerald-neon" />}
            title="No Incident Excursions"
            description="All monitored electrical parameters have remained within designated tolerance bands."
          />
        ) : (
          <div className="space-y-3 font-mono">
            {filteredEvents.map((ev) => {
              const isActive = ev.status === 'ACTIVE';
              const isCrit = ev.severity === 'CRITICAL';

              return (
                <div
                  key={ev.eventId}
                  className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isActive
                      ? isCrit
                        ? 'bg-crimson-alert/10 border-crimson-alert/40'
                        : 'bg-amber-400/10 border-amber-400/40'
                      : 'bg-surface-elevated/30 border-border text-muted-foreground'
                  }`}
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          isActive
                            ? isCrit
                              ? 'bg-crimson-alert text-white border-transparent'
                              : 'bg-amber-400 text-black border-transparent'
                            : 'bg-surface border-border text-muted-foreground'
                        }`}
                      >
                        {ev.status}
                      </span>
                      <span className="text-xs font-bold text-foreground">
                        {ev.metric.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(ev.triggeredAt).toLocaleString()}
                      </span>
                    </div>

                    <p className="text-xs text-foreground font-medium">{ev.message}</p>

                    <div className="text-[11px] text-muted-foreground flex gap-4">
                      <span>
                        Recorded Value:{' '}
                        <strong className="text-foreground">{ev.triggerValue}</strong>
                      </span>
                      <span>
                        Threshold: <strong className="text-foreground">{ev.threshold}</strong>
                      </span>
                      {ev.acknowledgedAt && (
                        <span className="text-emerald-neon">
                          ✓ Ack at {new Date(ev.acknowledgedAt).toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {isActive && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => ackEventMutation.mutate(ev.eventId)}
                      disabled={ackEventMutation.isPending}
                      className="font-mono text-xs gap-1.5 shrink-0"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Acknowledge
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Rule Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-surface border border-border shadow-2xl p-6 space-y-5 font-mono">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-primary" />
                {editingRule ? 'Edit Threshold Rule' : 'Configure New Protective Rule'}
              </h2>
              <button
                onClick={closeModal}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitRule} className="space-y-4 text-xs">
              {/* Metric Selector */}
              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold">Electrical Parameter</label>
                <select
                  value={metric}
                  onChange={(e) => {
                    const m = e.target.value as AlertMetric;
                    setMetric(m);
                    setThreshold(METRIC_HINTS[m].defaultVal);
                  }}
                  className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                >
                  {Object.entries(METRIC_HINTS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label} ({v.unit})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground italic">
                  {METRIC_HINTS[metric].hint}
                </p>
              </div>

              {/* Condition & Threshold */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">Condition</label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as AlertCondition)}
                    className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                  >
                    <option value="GREATER_THAN">GREATER THAN (&gt;)</option>
                    <option value="LESS_THAN">LESS THAN (&lt;)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">
                    Threshold Value ({METRIC_HINTS[metric].unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={threshold}
                    onChange={(e) => setThreshold(parseFloat(e.target.value) || 0)}
                    className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                    required
                  />
                </div>
              </div>

              {/* Duration & Severity */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">
                    Duration Window (Seconds)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={duration}
                    onChange={(e) => setDuration(parseInt(e.target.value, 10) || 1)}
                    className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as AlertSeverity)}
                    className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                  >
                    <option value="CRITICAL">CRITICAL (Red)</option>
                    <option value="WARNING">WARNING (Amber)</option>
                    <option value="INFO">INFO (Cyan)</option>
                  </select>
                </div>
              </div>

              {/* Notification Channels */}
              <div className="space-y-2 pt-1">
                <label className="text-muted-foreground font-semibold block">
                  Notification Dispatch Channels
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'IN_APP', label: 'In-App Bell', icon: Bell },
                    { id: 'WEB_PUSH', label: 'Browser Push', icon: Smartphone },
                    { id: 'EMAIL', label: 'Email Digest', icon: Mail },
                    { id: 'SMS', label: 'SMS Gateway', icon: MessageSquare },
                  ].map((ch) => {
                    const isChecked = channels.includes(ch.id as any);
                    const Icon = ch.icon;
                    return (
                      <button
                        type="button"
                        key={ch.id}
                        onClick={() => toggleChannel(ch.id as any)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
                          isChecked
                            ? 'bg-primary/15 border-primary text-primary font-bold'
                            : 'bg-surface-elevated border-border text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Auto-Trip Relay Protection */}
              <div className="pt-2 border-t border-border flex items-center justify-between">
                <div>
                  <div className="text-foreground font-semibold flex items-center gap-1.5">
                    <Power className="h-3.5 w-3.5 text-crimson-alert" />
                    Auto-Trip 16A Physical Relay
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Instantly de-energize outlet socket when this threshold is breached.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoTrip}
                  onChange={(e) => setAutoTrip(e.target.checked)}
                  className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                />
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 border-t border-border flex justify-end gap-2.5">
                <Button variant="outline" size="sm" type="button" onClick={closeModal}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  type="submit"
                  disabled={createRuleMutation.isPending || updateRuleMutation.isPending}
                >
                  {editingRule ? 'Save Rule Changes' : 'Create Alert Rule'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
