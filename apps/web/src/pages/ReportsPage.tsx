import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

import { Banner } from '../components/ui/Banner';
import { StatusChip } from '../components/ui/StatusChip';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';

import { ReportFormat, ReportJob, ReportRequest } from '@smartmeter/shared';

type PeriodPreset = '24h' | '7d' | '30d' | 'custom';

export function ReportsPage() {
  const { approvedDevices, activeDeviceId, activeDevice } = useDevice();
  const queryClient = useQueryClient();

  // Selected device
  const [targetDeviceId, setTargetDeviceId] = useState<string>(activeDeviceId);

  // Form states
  const [format, setFormat] = useState<ReportFormat>('PDF');
  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const [reportTitle, setReportTitle] = useState<string>('CEB Grid Compliance & Energy Audit Report');
  const [customFrom, setCustomFrom] = useState<string>(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [customTo, setCustomTo] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );

  // Status simulation state
  const [generationJob, setGenerationJob] = useState<ReportJob | null>(null);
  const [generationProgress, setGenerationProgress] = useState<number>(0);

  // Query historical generated reports
  const { data: reports, isLoading: loadingReports, refetch: refetchReports } = useQuery({
    queryKey: ['reports', targetDeviceId],
    queryFn: () => api.reports.list(targetDeviceId),
  });

  // Calculate actual timestamps
  const { fromIso, toIso, periodLabel } = React.useMemo(() => {
    const now = new Date();
    let fDate: Date;
    let tDate = now;
    let label = 'Last 30 Days';

    if (preset === '24h') {
      fDate = new Date(now.getTime() - 24 * 3600 * 1000);
      label = 'Last 24 hours';
    } else if (preset === '7d') {
      fDate = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
      label = 'Past 7 days';
    } else if (preset === '30d') {
      fDate = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
      label = 'Past 30 days';
    } else {
      fDate = new Date(customFrom);
      tDate = new Date(customTo);
      label = `${customFrom} to ${customTo}`;
    }

    return { fromIso: fDate.toISOString(), toIso: tDate.toISOString(), periodLabel: label };
  }, [preset, customFrom, customTo]);

  // Generate mutation
  const generateMutation = useMutation({
    mutationFn: (body: ReportRequest) => api.reports.generate(targetDeviceId, body),
    onMutate: () => {
      setGenerationProgress(15);
      setGenerationJob({
        reportId: 'job-pending',
        status: 'PENDING',
        format,
        createdAt: new Date().toISOString(),
      });
    },
    onSuccess: (data) => {
      // Simulate compilation stages
      setGenerationProgress(65);
      setTimeout(() => {
        setGenerationProgress(100);
        setGenerationJob(data);
        queryClient.invalidateQueries({ queryKey: ['reports', targetDeviceId] });
      }, 700);
    },
  });

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    generateMutation.mutate({
      format,
      from: fromIso,
      to: toIso,
      title: reportTitle.trim() || `Energy Audit Report - ${targetDeviceId}`,
    });
  };

  const currentDevice = approvedDevices.find((d) => d.deviceId === targetDeviceId) || activeDevice;

  const csvDownloadUrl = api.reports.getCsvExportUrl(targetDeviceId, {
    from: fromIso,
    to: toIso,
    resolution: '1m',
  });

  return <div className="space-y-6">

    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg">Reports</h1>
        <p className="mt-2 text-sm text-muted-foreground">Generate reports and download outlet telemetry.</p>
      </div>
      <Button variant="outline" onClick={() => refetchReports()}>Refresh archive</Button>
    </div>

    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <Card>
        <h2 className="mb-5 text-headline-md">Create a report</h2>
        <form onSubmit={handleGenerate} className="space-y-5">

          <Field label="Outlet">{props => <Select {...props} value={targetDeviceId} onChange={e => setTargetDeviceId(e.target.value)}>{approvedDevices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.customName || d.deviceId} · {d.locationTag || 'Outlet'}</option>)}</Select>}</Field>

          <Field label="Report title">{props => <Input {...props} type="text" value={reportTitle} onChange={e => setReportTitle(e.target.value)} placeholder="e.g. Monthly energy report" />}</Field>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Period</legend>
            <SegmentedControl
              label="Report period"
              value={preset}
              onChange={setPreset}
              options={[{ value: '24h', label: '24 hours' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }, { value: 'custom', label: 'Custom' }]} />
          </fieldset>
          {preset === 'custom' && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start date">{props => <Input {...props} type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} />}</Field>
            <Field label="End date">{props => <Input {...props} type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} />}</Field>
          </div>}

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Format</legend>
            <SegmentedControl
              label="Report format"
              value={format}
              onChange={setFormat}
              options={[{ value: 'PDF', label: 'PDF' }, { value: 'XLSX', label: 'Excel (.xlsx)' }]} />
          </fieldset>
          {generateMutation.isError && <Banner tone="danger" role="alert">Could not generate the report.</Banner>}
          {generationJob && <Banner role="status" title={generationProgress < 100 ? 'Generating report…' : 'Report ' + generationJob.status.toLowerCase()}>{generationProgress === 100 && <a
            href={api.reports.getDownloadUrl(targetDeviceId, generationJob.reportId)}
            download
            className="inline-flex min-h-touch items-center text-accent-foreground underline">Download {format}</a>}</Banner>}

          <Button type="submit" disabled={generateMutation.isPending} className="w-full">{generateMutation.isPending ? 'Generating report…' : 'Generate ' + format + ' report'}</Button>

        </form>
      </Card>
      <Card>
        <h2 className="text-headline-md">Telemetry CSV</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Download interval measurements for the selected outlet and period.</p>
        <dl className="my-5 space-y-4">
          <div>
            <dt className="text-xs text-muted-foreground">Device ID</dt>
            <dd className="mt-1 break-all font-code text-xs">{targetDeviceId}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Period</dt>
            <dd className="mt-1 text-sm">{periodLabel}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Resolution</dt>
            <dd className="mt-1 text-sm">1 minute</dd>
          </div>
        </dl>
        <a
          href={csvDownloadUrl}
          download
          className="inline-flex min-h-touch items-center rounded border border-border-control px-4 py-2 text-sm hover:bg-surface-hover">Download CSV</a>
      </Card>
    </div>

    <Card>
      <h2 className="mb-4 text-headline-md">Report archive</h2>{loadingReports ? <Skeleton className="h-40" /> : !reports?.length ? <EmptyState title="No reports yet" description="Generated reports will appear here." /> : <div className="overflow-x-auto" role="region" aria-label="Report archive" tabIndex={0}>
        <table className="vf-table">
          <caption className="sr-only">Generated reports</caption>
          <thead>
            <tr>{['Report', 'Period', 'Format', 'Created', 'Size', 'Status', 'Download'].map(label => <th key={label} scope="col">{label}</th>)}</tr>
          </thead>
          <tbody>{reports.map(rep => <tr key={rep.reportId}>
            <td className="min-w-[200px]">{rep.title || 'Report'}
              <span className="mt-1 block text-xs text-muted-foreground">{rep.reportId}</span>
            </td>
            <td>{rep.period || 'Not provided'}</td>
            <td>{rep.format}</td>
            <td className="whitespace-nowrap">{new Date(rep.createdAt).toLocaleString()}</td>
            <td className="whitespace-nowrap text-right">{rep.fileSizeBytes ? Math.round(rep.fileSizeBytes / 1024) + ' KB' : '—'}</td>
            <td>
              <StatusChip>{rep.status.charAt(0) + rep.status.slice(1).toLowerCase()}</StatusChip>
            </td>
            <td>
              <a
                href={api.reports.getDownloadUrl(targetDeviceId, rep.reportId)}
                download
                className="inline-flex min-h-touch items-center text-accent-foreground underline">Download</a>
            </td>
          </tr>)}</tbody>
        </table>
      </div>}
    </Card>

  </div>;
}
