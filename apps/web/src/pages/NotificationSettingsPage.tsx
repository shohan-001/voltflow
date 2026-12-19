import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import type { NotificationPrefs, UpdateNotificationPrefs } from '@smartmeter/shared';
import { api } from '../lib/api';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Skeleton } from '../components/ui/Skeleton';
import { cn } from '../lib/utils';

type PrefKey = keyof UpdateNotificationPrefs;

interface PrefItem {
  key: PrefKey;
  label: string;
  description: string;
}

const PREF_ITEMS: PrefItem[] = [
  {
    key: 'joinRequests',
    label: 'Join requests',
    description: 'Email me when someone requests access to a meter I own.',
  },
  {
    key: 'membershipDecisions',
    label: 'Membership decisions',
    description: 'Email me when a join request is approved, rejected, or my access changes.',
  },
  {
    key: 'alertsCritical',
    label: 'Critical alerts',
    description: 'Email me for critical grid faults, overload trips, and severe voltage excursions.',
  },
  {
    key: 'alertsWarning',
    label: 'Warning alerts',
    description: 'Email me for non-critical voltage, frequency, or power factor warnings.',
  },
  {
    key: 'offlineAlerts',
    label: 'Offline alerts',
    description: 'Email me when a monitored outlet loses connectivity.',
  },
  {
    key: 'announcements',
    label: 'Announcements',
    description: 'Receive system and maintenance announcements. Important operational notices still apply.',
  },
];

export function NotificationSettingsPage() {
  const queryClient = useQueryClient();
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<PrefKey | null>(null);

  const {
    data: prefs,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<NotificationPrefs>({
    queryKey: ['notification-prefs'],
    queryFn: () => api.me.getNotificationPrefs(),
  });

  const updateMutation = useMutation<
    NotificationPrefs,
    Error,
    { key: PrefKey; value: boolean },
    { previous?: NotificationPrefs }
  >({
    mutationFn: ({ key, value }) => api.me.updateNotificationPrefs({ [key]: value }),
    onMutate: async ({ key, value }) => {
      setSaveMessage(null);
      setSaveError(null);
      setPendingKey(key);
      await queryClient.cancelQueries({ queryKey: ['notification-prefs'] });
      const previous = queryClient.getQueryData<NotificationPrefs>(['notification-prefs']);
      if (previous) {
        queryClient.setQueryData<NotificationPrefs>(['notification-prefs'], {
          ...previous,
          [key]: value,
        });
      }
      return { previous };
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['notification-prefs'], updated);
      setSaveMessage('Notification preferences saved.');
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['notification-prefs'], context.previous);
      }
      setSaveError(err.message || 'Failed to save notification preferences. Please try again.');
    },
    onSettled: () => {
      setPendingKey(null);
    },
  });

  const handleToggle = (key: PrefKey, currentValue: boolean) => {
    if (updateMutation.isPending) return;
    updateMutation.mutate({ key, value: !currentValue });
  };

  return (
    <div className="vf-work-page mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-xs font-semibold tracking-wider text-accent">
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>Account Settings</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold text-foreground">
            Email Notifications
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose which VoltFlow email notifications are delivered to your account.
          </p>
        </div>

        {prefs?.updatedAt && (
          <p className="text-xs text-muted-foreground tabular-nums">
            Last updated {new Date(prefs.updatedAt).toLocaleString()}
          </p>
        )}
      </div>

      {isError && (
        <Banner tone="danger" role="alert" title="Unable to load notification preferences">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{(error as Error)?.message || 'Failed to load preferences.'}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        </Banner>
      )}

      {saveError && (
        <Banner tone="danger" role="alert">
          {saveError}
        </Banner>
      )}

      {saveMessage && (
        <Banner tone="success" role="status">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success-foreground" aria-hidden="true" />
            <span>{saveMessage}</span>
          </div>
        </Banner>
      )}

      <Card>
        <CardHeader className="border-b border-border">
          <div>
            <CardTitle>Notification Channels</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Changes are saved automatically when you toggle a preference.
            </p>
          </div>
          {updateMutation.isPending && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
              <span>Saving...</span>
            </div>
          )}
        </CardHeader>

        {isLoading ? (
          <div className="space-y-4 pt-4">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 py-2">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-72" />
                </div>
                <Skeleton className="h-6 w-11 rounded-full" />
              </div>
            ))}
          </div>
        ) : prefs ? (
          <div className="divide-y divide-border">
            {PREF_ITEMS.map((item) => {
              const checked = Boolean(prefs[item.key]);
              const isRowSaving = updateMutation.isPending && pendingKey === item.key;

              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-4 py-4 first:pt-4 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor={`pref-${item.key}`}
                      className="block cursor-pointer text-sm font-medium text-foreground"
                    >
                      {item.label}
                    </label>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>

                  <button
                    id={`pref-${item.key}`}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    disabled={updateMutation.isPending}
                    onClick={() => handleToggle(item.key, checked)}
                    className="flex min-h-touch min-w-touch shrink-0 cursor-pointer items-center justify-end rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'relative inline-flex h-6 w-11 items-center rounded-full border transition-colors',
                        checked
                          ? 'border-accent bg-accent'
                          : 'border-border-control bg-surface-hover'
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none inline-block h-4 w-4 rounded-full transition-transform',
                          checked ? 'translate-x-6 bg-primary-foreground' : 'translate-x-1 bg-muted-foreground',
                          isRowSaving && 'opacity-75'
                        )}
                      />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
