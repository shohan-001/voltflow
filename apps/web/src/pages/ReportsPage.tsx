import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileCheck,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Loader2,
  RefreshCw,
  Sliders,
} from 'lucide-react';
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
      label = 'Last 24 Hours';
    } else if (preset === '7d') {
      fDate = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
      label = 'Past 7 Days';
    } else if (preset === '30d') {
      fDate = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
      label = 'Past 30 Days';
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

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Energy Audit Reports & Compliance Archiving
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Compile official CEB statutory compliance summaries and export full telemetry interval records
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetchReports()}
          className="font-mono text-xs gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Archive
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Generator Form (2 cols wide) */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5 space-y-5">
            <div className="border-b border-border pb-3">
              <CardTitle className="text-base font-mono flex items-center gap-2">
                <Sliders className="h-4 w-4 text-primary" />
                Configure Energy Audit Report
              </CardTitle>
              <p className="text-xs text-muted-foreground font-mono mt-0.5">
                Target outlet: {currentDevice?.customName || targetDeviceId}
              </p>
            </div>

            <form onSubmit={handleGenerate} className="space-y-4 font-mono text-xs">
              {/* Device Selector */}
              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold">Select Outlet / Smart Meter</label>
                <select
                  value={targetDeviceId}
                  onChange={(e) => setTargetDeviceId(e.target.value)}
                  className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                >
                  {approvedDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.customName} ({d.deviceId}) · {d.locationTag || 'Wall Outlet'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Report Title */}
              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold">Report Title / Description</label>
                <input
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  placeholder="e.g. Monthly Electrical Safety & Compliance Audit"
                  className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                />
              </div>

              {/* Period Selector Tabs */}
              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold">Audit Period</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: '24h', label: 'Last 24 Hours' },
                    { id: '7d', label: 'Past 7 Days' },
                    { id: '30d', label: 'Past 30 Days' },
                    { id: 'custom', label: 'Custom Date Range...' },
                  ].map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setPreset(p.id as PeriodPreset)}
                      className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                        preset === p.id
                          ? 'bg-primary text-white border-primary shadow-sm'
                          : 'bg-surface-elevated border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Date Pickers */}
              {preset === 'custom' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-surface-elevated/40 border border-border">
                  <div className="space-y-1">
                    <label className="text-muted-foreground">Start Date (From):</label>
                    <input
                      type="date"
                      value={customFrom}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className="w-full bg-surface border border-border rounded px-2.5 py-1.5 text-foreground"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-muted-foreground">End Date (To):</label>
                    <input
                      type="date"
                      value={customTo}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className="w-full bg-surface border border-border rounded px-2.5 py-1.5 text-foreground"
                    />
                  </div>
                </div>
              )}

              {/* Format Selector: PDF vs XLSX */}
              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold">Report Format</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormat('PDF')}
                    className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors ${
                      format === 'PDF'
                        ? 'bg-primary/10 border-primary text-foreground'
                        : 'bg-surface-elevated/40 border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-lg ${
                        format === 'PDF' ? 'bg-primary text-white' : 'bg-surface text-muted-foreground'
                      }`}
                    >
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-bold text-foreground">Official Audit PDF</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        CEB Grid Compliance & Voltage Excursion log with statutory certifications
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormat('XLSX')}
                    className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors ${
                      format === 'XLSX'
                        ? 'bg-emerald-neon/10 border-emerald-neon text-foreground'
                        : 'bg-surface-elevated/40 border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-lg ${
                        format === 'XLSX' ? 'bg-emerald-neon text-black' : 'bg-surface text-muted-foreground'
                      }`}
                    >
                      <FileSpreadsheet className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-bold text-foreground">Excel Spreadsheet (.xlsx)</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Raw interval data sheet with formulas and electrical rollups
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Live Generation Status Tracker */}
              {generationJob && (
                <div className="p-4 rounded-xl bg-surface-elevated border border-border space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground flex items-center gap-2">
                      {generationProgress < 100 ? (
                        <>
                          <Loader2 className="h-4 w-4 text-primary animate-spin" />
                          Compiling {format} Document ({generationProgress}%)...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-neon" />
                          Document Ready for Download
                        </>
                      )}
                    </span>
                    <span className="text-muted-foreground text-[10px]">
                      Status: {generationJob.status}
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-2 rounded-full bg-surface overflow-hidden">
                    <div
                      style={{ width: `${generationProgress}%` }}
                      className={`h-full transition-all duration-300 ${
                        generationProgress === 100 ? 'bg-emerald-neon' : 'bg-primary'
                      }`}
                    />
                  </div>

                  {generationProgress === 100 && (
                    <div className="pt-2 flex items-center justify-between">
                      <span className="text-[11px] text-muted-foreground">
                        Job ID: {generationJob.reportId.slice(0, 16)}...
                      </span>
                      <a
                        href={api.reports.getDownloadUrl(targetDeviceId, generationJob.reportId)}
                        download
                      >
                        <Button variant="primary" size="sm" className="font-mono text-xs gap-1.5">
                          <Download className="h-3.5 w-3.5" />
                          Download {format}
                        </Button>
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* Submit Button */}
              <Button
                variant="primary"
                type="submit"
                disabled={generateMutation.isPending}
                className="w-full gap-2 font-mono text-xs py-2.5"
              >
                <FileCheck className="h-4 w-4" />
                {generateMutation.isPending ? 'Initiating Asynchronous Job...' : `Generate ${format} Report`}
              </Button>
            </form>
          </Card>
        </div>

        {/* Right Column: Direct CSV Stream Card & Compliance Box */}
        <div className="space-y-6">
          {/* Direct CSV Data Stream */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <CardTitle className="text-base font-mono flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-neon" />
                Direct CSV Data Stream
              </CardTitle>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Export standard RFC 4180 comma-separated telemetry containing timestamps, Vrms,
              Irms, Active Power (P), Reactive Power (Q), PF, and cumulative energy (kWh).
            </p>

            <div className="p-3.5 rounded-xl bg-surface-elevated/40 border border-border font-mono text-xs space-y-2">
              <div className="flex justify-between text-muted-foreground">
                <span>Selected Outlet:</span>
                <span className="text-foreground font-semibold">{targetDeviceId}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Time Window:</span>
                <span className="text-foreground font-semibold">{periodLabel}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Interval Resolution:</span>
                <span className="text-primary font-semibold">1 Minute (Timescale)</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>MIME Type:</span>
                <span className="text-foreground">text/csv</span>
              </div>
            </div>

            <a href={csvDownloadUrl} download className="block">
              <Button variant="outline" className="w-full gap-2 font-mono text-xs py-2.5">
                <Download className="h-4 w-4" />
                Download CSV Dataset
              </Button>
            </a>
          </Card>

          {/* CEB Statutory Standards Box */}
          <Card className="p-5 space-y-3 font-mono text-xs">
            <div className="text-xs font-bold text-foreground flex items-center gap-1.5 uppercase tracking-wide">
              <HardDrive className="h-4 w-4 text-cyan-electric" />
              PUCSL / CEB Statutory Limits
            </div>
            <div className="space-y-2 text-muted-foreground text-[11px]">
              <div className="flex justify-between border-b border-border/50 pb-1">
                <span>Nominal Voltage:</span>
                <span className="text-cyan-electric font-bold">230.0 V (50 Hz)</span>
              </div>
              <div className="flex justify-between border-b border-border/50 pb-1">
                <span>Statutory Band (±6%):</span>
                <span className="text-foreground">216.2 V – 243.8 V</span>
              </div>
              <div className="flex justify-between border-b border-border/50 pb-1">
                <span>Extreme Surcharge (±10%):</span>
                <span className="text-crimson-alert">207.0 V / 253.0 V</span>
              </div>
              <div className="flex justify-between border-b border-border/50 pb-1">
                <span>Frequency Tolerance (±1%):</span>
                <span className="text-foreground">49.50 Hz – 50.50 Hz</span>
              </div>
              <div className="flex justify-between">
                <span>Outlet Breaker Duty:</span>
                <span className="text-primary font-bold">16.0 A (4000 W)</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Generated Reports Archive Section */}
      <Card className="p-0 overflow-hidden">
        <CardHeader className="p-5 border-b border-border flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-mono">Previously Compiled Reports Archive</CardTitle>
            <p className="text-xs text-muted-foreground font-mono mt-0.5">
              Instant download history for compiled audits and compliance sheets
            </p>
          </div>
          <span className="text-xs font-mono text-muted-foreground">
            {reports?.length || 0} Archival Documents
          </span>
        </CardHeader>

        {loadingReports ? (
          <div className="p-5 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : !reports || reports.length === 0 ? (
          <EmptyState
            icon={<FileCheck className="h-8 w-8 text-muted-foreground" />}
            title="No Previous Reports"
            description="You have not compiled any reports for this meter yet. Use the form above to generate your first audit."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-surface-elevated text-muted-foreground uppercase text-[10px] border-b border-border">
                <tr>
                  <th className="py-3 px-4">Document Title</th>
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4">Generated Date</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reports.map((rep) => {
                  const isPdf = rep.format === 'PDF';
                  const sizeKb = rep.fileSizeBytes ? Math.round(rep.fileSizeBytes / 1024) : 240;

                  return (
                    <tr key={rep.reportId} className="hover:bg-surface-elevated/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-foreground">
                          {rep.title || `Audit Report - ${rep.reportId.slice(0, 8)}`}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          ID: {rep.reportId}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {rep.period || 'Monthly Window'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            isPdf
                              ? 'bg-primary/10 text-primary border-primary/30'
                              : 'bg-emerald-neon/10 text-emerald-neon border-emerald-neon/30'
                          }`}
                        >
                          {rep.format}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {new Date(rep.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {sizeKb} KB
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-[10px] font-bold text-emerald-neon bg-emerald-neon/15 px-2 py-0.5 rounded">
                          {rep.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <a
                          href={api.reports.getDownloadUrl(targetDeviceId, rep.reportId)}
                          download
                        >
                          <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5">
                            <Download className="h-3 w-3" />
                            Download
                          </Button>
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
