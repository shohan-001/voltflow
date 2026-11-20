import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Dialog } from '../components/ui/Dialog';

import { StatusChip } from '../components/ui/StatusChip';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card } from '../components/ui/Card';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';

import { AlertCondition, AlertMetric, AlertRule, AlertSeverity, CreateAlertRuleRequest, UpdateAlertRuleRequest } from '@smartmeter/shared';

const METRIC_HINTS: Record<AlertMetric, { label: string; unit: string; defaultVal: number; hint: string; }> = {
  VOLTAGE_RMS: {
    label: 'RMS voltage',
    unit: 'V',
    defaultVal: 216.0,
    hint: 'CEB statutory limits: 216.2 V (sag) to 243.8 V (surge). Trip limit: 207 V / 253 V.',
  },
  CURRENT_RMS: {
    label: 'RMS current',
    unit: 'A',
    defaultVal: 16.0,
    hint: 'Continuous socket duty ceiling is 13 A. Absolute 16 A breaker limit.',
  },
  ACTIVE_POWER: {
    label: 'Active power',
    unit: 'W',
    defaultVal: 4000.0,
    hint: 'Continuous duty limit for wall outlet is 4000.0 W.',
  },
  FREQUENCY: {
    label: 'Grid frequency',
    unit: 'Hz',
    defaultVal: 49.5,
    hint: 'CEB standard 50.0 Hz ±1% (49.50 Hz – 50.50 Hz).',
  },
  POWER_FACTOR: {
    label: 'Power factor',
    unit: '',
    defaultVal: 0.85,
    hint: 'Surcharge threshold below 0.850 power factor.',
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
    mutationFn: ({ ruleId, body }: { ruleId: string; body: UpdateAlertRuleRequest; }) =>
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

  const channelLabels: Record<string, string> = { IN_APP: 'In-app', WEB_PUSH: 'Browser push', EMAIL: 'Email', SMS: 'SMS' };
  return <div className="space-y-6">

    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg">Alerts</h1>
        <p className="mt-2 text-sm text-muted-foreground">Threshold rules and recorded events for this outlet.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => { refetchRules(); refetchEvents(); }}>Refresh</Button>
        <Button onClick={openCreateModal}>Create alert rule</Button>
      </div>
    </div>

    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-headline-md">Threshold rules</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{rules?.length || 0} configured</span>
      </div>
      {loadingRules ? <Skeleton className="h-32" /> : !rules || rules.length === 0 ? <EmptyState
        title="No alert rules"
        description="Create a rule to receive notifications when a threshold is crossed."
        actionLabel="Add rule"
        onAction={openCreateModal} /> : <div className="divide-y divide-border">{rules.map(rule => {
          const info = METRIC_HINTS[rule.metric] || METRIC_HINTS.VOLTAGE_RMS; return <div key={rule.ruleId} className="space-y-4 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-medium">{info.label}</h3>
                <StatusBadge type="severity" status={rule.severity} />
              </div>
              <Button variant="outline" aria-pressed={rule.isEnabled} onClick={() => toggleRuleEnabled(rule)}>{rule.isEnabled ? 'Enabled' : 'Disabled'}</Button>
            </div>
            <p className="text-sm">{rule.condition === 'GREATER_THAN' ? 'Above' : 'Below'}{' '}
              <span className="tabular-nums">{rule.threshold} {info.unit}</span> for at least{' '}
              <span className="tabular-nums">{rule.durationSeconds} s</span>
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">{rule.actionAutoTripRelay && 'Switch relay off on trigger · '}{rule.notificationChannels?.map(channel => channelLabels[channel] || channel).join(', ') || 'In-app'}</p>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => openEditModal(rule)}>Edit</Button>
                <Button variant="ghost" onClick={() => { if (confirm('Delete this protective alert rule?')) deleteRuleMutation.mutate(rule.ruleId); }}>Delete</Button>
              </div>
            </div>
          </div>;
        })}</div>}

    </Card>

    <Card>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-headline-md">Event history</h2>
        <SegmentedControl
          label="Event status"
          value={eventFilter}
          onChange={setEventFilter}
          options={[{ value: 'ALL', label: 'All' }, { value: 'ACTIVE', label: 'Active (' + activeCount + ')' }, { value: 'ACKNOWLEDGED', label: 'Acknowledged' }]} />
      </div>
      {loadingEvents ? <Skeleton className="h-32" /> : filteredEvents.length === 0 ? <EmptyState title="No matching events" description="There are no recorded events for this filter." /> : <div className="divide-y divide-border">{filteredEvents.map(ev => <article key={ev.eventId} className="space-y-3 py-5">
        <div className="flex flex-wrap items-center gap-3">
          <StatusChip tone={ev.status === 'ACTIVE' ? ev.severity === 'CRITICAL' ? 'danger' : 'warning' : 'neutral'}>{ev.status.charAt(0) + ev.status.slice(1).toLowerCase()}</StatusChip>
          <StatusBadge type="severity" status={ev.severity} />
          <time dateTime={ev.triggeredAt} className="text-xs text-muted-foreground tabular-nums">{new Date(ev.triggeredAt).toLocaleString()}</time>
        </div>
        <p className="text-sm">{ev.message}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums">Recorded: {ev.triggerValue} · Threshold: {ev.threshold}{ev.acknowledgedAt && ' · Acknowledged at ' + new Date(ev.acknowledgedAt).toLocaleTimeString()}</p>{ev.status === 'ACTIVE' && <Button variant="outline" onClick={() => ackEventMutation.mutate(ev.eventId)} disabled={ackEventMutation.isPending}>Acknowledge</Button>}
        </div>
      </article>)}</div>}

    </Card>

    <Dialog open={showModal} onClose={closeModal} title={editingRule ? 'Edit alert rule' : 'Create alert rule'}>

      <form onSubmit={handleSubmitRule} className="space-y-5">

        <Field label="Electrical parameter" hint={METRIC_HINTS[metric].hint}>{props => <Select
          {...props}
          value={metric}
          onChange={e => { const m = e.target.value as AlertMetric; setMetric(m); setThreshold(METRIC_HINTS[m].defaultVal); }}>{Object.entries(METRIC_HINTS).map(([key, info]) => <option key={key} value={key}>{info.label} {info.unit && '(' + info.unit + ')'}</option>)}</Select>}</Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Condition">{props => <Select {...props} value={condition} onChange={e => setCondition(e.target.value as AlertCondition)}>
            <option value="GREATER_THAN">Greater than (&gt;)</option>
            <option value="LESS_THAN">Less than (&lt;)</option>
          </Select>}</Field>
          <Field label={'Threshold (' + METRIC_HINTS[metric].unit + ')'}>{props => <Input {...props} type="number" step="0.01" value={threshold} onChange={e => setThreshold(parseFloat(e.target.value) || 0)} required />}</Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Duration (seconds)">{props => <Input {...props} type="number" min="1" max="60" value={duration} onChange={e => setDuration(parseInt(e.target.value, 10) || 1)} required />}</Field>
          <Field label="Severity">{props => <Select {...props} value={severity} onChange={e => setSeverity(e.target.value as AlertSeverity)}>
            <option value="CRITICAL">Critical</option>
            <option value="WARNING">Warning</option>
            <option value="INFO">Info</option>
          </Select>}</Field>
        </div>

        <fieldset>
          <legend className="mb-3 text-sm font-medium">Notifications</legend>
          <div className="flex flex-wrap gap-2">{(['IN_APP', 'WEB_PUSH', 'EMAIL', 'SMS'] as const).map(channel => <Button
            key={channel}
            type="button"
            variant="outline"
            aria-pressed={channels.includes(channel)}
            className={channels.includes(channel) ? 'border-foreground bg-surface-hover' : ''}
            onClick={() => toggleChannel(channel)}>{channelLabels[channel]}</Button>)}</div>
        </fieldset>

        <label className="flex min-h-touch cursor-pointer items-center gap-3 border-y border-border py-3 text-sm">
          <input type="checkbox" checked={autoTrip} onChange={e => setAutoTrip(e.target.checked)} className="h-5 w-5 shrink-0 accent-primary" />
          <span>Switch relay off when the rule triggers</span>
        </label>

        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" type="button" onClick={closeModal}>Cancel</Button>
          <Button type="submit" disabled={createRuleMutation.isPending || updateRuleMutation.isPending}>{editingRule ? 'Save rule changes' : 'Create alert rule'}</Button>
        </div>

      </form>

    </Dialog>

  </div>;
}
