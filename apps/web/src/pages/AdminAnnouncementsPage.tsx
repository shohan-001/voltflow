import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Megaphone,
  RefreshCw,
  Send,
  Shield,
} from 'lucide-react';
import type {
  AdminDeviceSummary,
  AnnouncementAudience,
  AnnouncementCreatedResponse,
  AnnouncementDryRunResponse,
  AnnouncementItem,
  CreateAnnouncementRequest,
} from '@smartmeter/shared';
import { api, getApiErrorCode } from '../lib/api';
import { formatDeviceId } from '../lib/adminUtils';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Dialog } from '../components/ui/Dialog';
import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusChip } from '../components/ui/StatusChip';
import { cn } from '../lib/utils';

const MAX_SUBJECT_CHARS = 120;
const MAX_BODY_CHARS = 2000;

function formatAudienceLabel(ann: AnnouncementItem): string {
  if (ann.audience === 'all') return 'Everyone';
  if (ann.audience === 'owners') return 'Owners only';
  return ann.deviceId ? `Device ${formatDeviceId(ann.deviceId)}` : 'One device';
}

export function AdminAnnouncementsPage() {
  const queryClient = useQueryClient();

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<AnnouncementAudience>('all');
  const [deviceId, setDeviceId] = useState('');
  const [important, setImportant] = useState(false);

  const [dryRunResult, setDryRunResult] = useState<AnnouncementDryRunResponse | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const {
    data: devices = [],
    isLoading: devicesLoading,
  } = useQuery<AdminDeviceSummary[]>({
    queryKey: ['admin-devices-fleet'],
    queryFn: () => api.admin.listDevices(),
    enabled: audience === 'device',
  });

  const {
    data: historyData,
    isLoading: historyLoading,
    isError: historyError,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['admin-announcements'],
    queryFn: () => api.admin.listAnnouncements(),
  });

  const announcements = historyData?.announcements ?? [];

  const clearDryRun = () => {
    if (dryRunResult) setDryRunResult(null);
    if (formError) setFormError(null);
  };

  const buildPayload = (confirm: boolean): CreateAnnouncementRequest | null => {
    const trimmedSubject = subject.trim();
    const trimmedBody = body.trim();

    if (!trimmedSubject) {
      setFormError('Subject is required.');
      return null;
    }
    if (trimmedSubject.length > MAX_SUBJECT_CHARS) {
      setFormError(`Subject cannot exceed ${MAX_SUBJECT_CHARS} characters.`);
      return null;
    }
    if (!trimmedBody) {
      setFormError('Message body is required.');
      return null;
    }
    if (trimmedBody.length > MAX_BODY_CHARS) {
      setFormError(`Message body cannot exceed ${MAX_BODY_CHARS} characters.`);
      return null;
    }
    if (audience === 'device' && !deviceId) {
      setFormError('Please select a target device.');
      return null;
    }

    return {
      subject: trimmedSubject,
      body: trimmedBody,
      audience,
      deviceId: audience === 'device' ? deviceId : null,
      important,
      confirm,
    };
  };

  const dryRunMutation = useMutation<AnnouncementDryRunResponse, Error, CreateAnnouncementRequest>({
    mutationFn: async (payload) => {
      const res = await api.admin.createAnnouncement(payload);
      return res as AnnouncementDryRunResponse;
    },
    onSuccess: (data) => {
      setFormError(null);
      setSuccessMsg(null);
      setDryRunResult(data);
    },
    onError: (err) => {
      setDryRunResult(null);
      setFormError(err.message || 'Failed to run recipient dry-run.');
    },
  });

  const sendMutation = useMutation<AnnouncementCreatedResponse, Error, CreateAnnouncementRequest>({
    mutationFn: async (payload) => {
      const res = await api.admin.createAnnouncement(payload);
      return res as AnnouncementCreatedResponse;
    },
    onSuccess: (data) => {
      setConfirmOpen(false);
      setDryRunResult(null);
      setSubject('');
      setBody('');
      setAudience('all');
      setDeviceId('');
      setImportant(false);
      setFormError(null);
      setSuccessMsg(
        `Announcement queued for ${data.recipientCount} ${data.recipientCount === 1 ? 'recipient' : 'recipients'}.`
      );
      queryClient.invalidateQueries({ queryKey: ['admin-announcements'] });
    },
    onError: (err) => {
      setConfirmOpen(false);
      const code = getApiErrorCode(err);
      const status = (err as any)?.statusCode;
      if (code === 'RATE_LIMIT_EXCEEDED' || status === 429) {
        setFormError('Announcement rate limit exceeded (maximum 5 per hour). Please try again later.');
      } else {
        setFormError(err.message || 'Failed to dispatch announcement.');
      }
    },
  });

  const handleDryRun = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);
    const payload = buildPayload(false);
    if (!payload) return;
    dryRunMutation.mutate(payload);
  };

  const handleConfirmSend = () => {
    const payload = buildPayload(true);
    if (!payload) return;
    sendMutation.mutate(payload);
  };

  const selectedDevice = devices.find((d) => d.deviceId === deviceId);

  return (
    <div className="vf-work-page mx-auto max-w-5xl space-y-6">
      <div>
        <div className="flex items-center gap-2 font-mono text-xs font-semibold tracking-wider text-accent">
          <Shield className="h-4 w-4" aria-hidden="true" />
          <span>Campus Fleet Administration</span>
        </div>
        <h1 className="mt-1 font-display text-2xl font-semibold text-foreground">
          Announcements
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Compose and broadcast plain-text announcements to VoltFlow users and track delivery progress.
        </p>
      </div>

      {successMsg && (
        <Banner tone="success" role="status">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success-foreground" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        </Banner>
      )}

      {formError && (
        <Banner tone="danger" role="alert">
          {formError}
        </Banner>
      )}

      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-accent" aria-hidden="true" />
            <CardTitle>Compose announcement</CardTitle>
          </div>
        </CardHeader>

        <form onSubmit={handleDryRun} className="space-y-5 pt-4">
          <Field
            label={
              <span className="flex items-center justify-between gap-2">
                <span>Subject</span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {subject.length} / {MAX_SUBJECT_CHARS}
                </span>
              </span>
            }
          >
            {(props) => (
              <Input
                {...props}
                type="text"
                required
                maxLength={MAX_SUBJECT_CHARS}
                placeholder="Scheduled maintenance window"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  clearDryRun();
                }}
              />
            )}
          </Field>

          <Field
            label={
              <span className="flex items-center justify-between gap-2">
                <span>Plain-text body</span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {body.length} / {MAX_BODY_CHARS}
                </span>
              </span>
            }
            hint="Plain text only. Line breaks are preserved in delivered emails."
          >
            {(props) => (
              <textarea
                {...props}
                required
                rows={5}
                maxLength={MAX_BODY_CHARS}
                placeholder="Write your announcement message..."
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  clearDryRun();
                }}
                className="vf-inset w-full rounded-control border border-border-control bg-surface px-3 py-2 font-sans text-base leading-6 text-foreground placeholder:text-muted-foreground transition-colors focus:border-focus focus:outline-none sm:text-sm"
              />
            )}
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Audience">
              {(props) => (
                <Select
                  {...props}
                  value={audience}
                  onChange={(e) => {
                    setAudience(e.target.value as AnnouncementAudience);
                    clearDryRun();
                  }}
                >
                  <option value="all">Everyone (all users)</option>
                  <option value="owners">Owners only</option>
                  <option value="device">One device (approved members)</option>
                </Select>
              )}
            </Field>

            {audience === 'device' && (
              <Field label="Target device">
                {(props) => (
                  <Select
                    {...props}
                    value={deviceId}
                    disabled={devicesLoading}
                    onChange={(e) => {
                      setDeviceId(e.target.value);
                      clearDryRun();
                    }}
                  >
                    <option value="">
                      {devicesLoading ? 'Loading devices...' : 'Select a device...'}
                    </option>
                    {devices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.customName || 'Unnamed meter'} ({formatDeviceId(d.deviceId)})
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>

          <div className="space-y-3 rounded-panel border border-border bg-surface-elevated/40 p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="important-switch"
                  className="block cursor-pointer text-sm font-medium text-foreground"
                >
                  Important (ignores opt-out)
                </label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Bypass user announcement opt-out preferences for urgent operational notices.
                </p>
              </div>
              <button
                id="important-switch"
                type="button"
                role="switch"
                aria-checked={important}
                aria-label="Important (ignores opt-out)"
                onClick={() => {
                  setImportant((prev) => !prev);
                  clearDryRun();
                }}
                className="flex min-h-touch min-w-touch shrink-0 cursor-pointer items-center justify-end rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'relative inline-flex h-6 w-11 items-center rounded-full border transition-colors',
                    important ? 'border-accent bg-accent' : 'border-border-control bg-surface-hover'
                  )}
                >
                  <span
                    className={cn(
                      'pointer-events-none inline-block h-4 w-4 rounded-full transition-transform',
                      important ? 'translate-x-6 bg-primary-foreground' : 'translate-x-1 bg-muted-foreground'
                    )}
                  />
                </span>
              </button>
            </div>

            {important && (
              <Banner tone="warning" role="status">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" aria-hidden="true" />
                  <span>
                    Warning: This announcement ignores user opt-out settings and will be queued for every matching recipient.
                  </span>
                </div>
              </Banner>
            )}
          </div>

          {dryRunResult && (
            <Banner tone="neutral" role="status" title="Dry-run preview">
              <p className="tabular-nums">
                Will be sent to <strong>{dryRunResult.recipientCount}</strong>{' '}
                {dryRunResult.recipientCount === 1 ? 'person' : 'people'}, about{' '}
                <strong>{dryRunResult.estimatedDaysToDeliver}</strong>{' '}
                {dryRunResult.estimatedDaysToDeliver === 1 ? 'day' : 'days'} to deliver at the daily limit.
              </p>
            </Banner>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
            <Button
              type="submit"
              variant="outline"
              disabled={dryRunMutation.isPending || sendMutation.isPending}
            >
              {dryRunMutation.isPending ? 'Calculating...' : 'Run dry-run'}
            </Button>

            <Button
              type="button"
              disabled={!dryRunResult || dryRunMutation.isPending || sendMutation.isPending}
              onClick={() => setConfirmOpen(true)}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Send announcement
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader className="border-b border-border">
          <div>
            <CardTitle>Announcement history</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Recent broadcasts and queued delivery progress.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => refetchHistory()}
            disabled={historyLoading}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </CardHeader>

        {historyError ? (
          <div className="pt-4">
            <Banner tone="danger" role="alert">
              Failed to load announcement history.
            </Banner>
          </div>
        ) : historyLoading ? (
          <div className="space-y-3 pt-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : announcements.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No announcements have been sent yet.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {announcements.map((ann) => {
              const total = Math.max(0, ann.recipientCount);
              const deliveredPct =
                total > 0 ? Math.min(100, Math.round((ann.deliveredCount / total) * 100)) : 0;

              return (
                <div key={ann.id} className="space-y-3 py-4 first:pt-4 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold text-foreground">{ann.subject}</h4>
                        <StatusChip tone="neutral">{formatAudienceLabel(ann)}</StatusChip>
                        {ann.important && <StatusChip tone="warning">Important</StatusChip>}
                      </div>
                      <p className="mt-1 line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">
                        {ann.body}
                      </p>
                    </div>
                    <time
                      dateTime={ann.createdAt}
                      className="shrink-0 text-xs text-muted-foreground tabular-nums"
                    >
                      {new Date(ann.createdAt).toLocaleString()}
                    </time>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                      <span>
                        Delivered {ann.deliveredCount} / {ann.recipientCount} ({deliveredPct}%)
                      </span>
                      <span className="flex items-center gap-3">
                        <span>Pending: {ann.pendingCount}</span>
                        {ann.failedCount > 0 && (
                          <span className="text-danger-foreground">Failed: {ann.failedCount}</span>
                        )}
                      </span>
                    </div>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-surface-hover"
                      role="progressbar"
                      aria-valuenow={deliveredPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Delivery progress for ${ann.subject}`}
                    >
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${deliveredPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Dialog
        open={confirmOpen}
        onClose={() => !sendMutation.isPending && setConfirmOpen(false)}
        dismissible={!sendMutation.isPending}
        title="Confirm announcement broadcast"
        description="Review the target audience and recipient count before queuing emails."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={sendMutation.isPending}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={sendMutation.isPending}
              onClick={handleConfirmSend}
            >
              {sendMutation.isPending ? 'Queuing...' : 'Confirm & send'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <div>
            <span className="text-xs text-muted-foreground">Subject</span>
            <p className="font-medium text-foreground">{subject}</p>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Audience</span>
            <p className="font-medium text-foreground">
              {audience === 'all'
                ? 'Everyone (all users)'
                : audience === 'owners'
                  ? 'Owners only'
                  : `Device ${selectedDevice?.customName || ''} (${formatDeviceId(deviceId)})`}
            </p>
          </div>
          {dryRunResult && (
            <div className="rounded-control border border-border bg-surface-elevated/50 p-3 tabular-nums">
              Will be sent to <strong>{dryRunResult.recipientCount}</strong>{' '}
              {dryRunResult.recipientCount === 1 ? 'person' : 'people'}, about{' '}
              <strong>{dryRunResult.estimatedDaysToDeliver}</strong>{' '}
              {dryRunResult.estimatedDaysToDeliver === 1 ? 'day' : 'days'} to deliver at the daily limit.
            </div>
          )}
          {important && (
            <Banner tone="warning">
              Important mode enabled: opt-out preferences will be ignored.
            </Banner>
          )}
        </div>
      </Dialog>
    </div>
  );
}
