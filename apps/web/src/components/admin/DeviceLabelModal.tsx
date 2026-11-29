import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { formatClaimCode, formatDeviceId } from '../../lib/adminUtils';
import { Button } from '../ui/Button';
import { Check, Copy, Printer, X, Zap } from 'lucide-react';

interface DeviceLabelModalProps {
  deviceId: string;
  claimCode: string;
  customName: string;
  onClose: () => void;
}

export function DeviceLabelModal({
  deviceId,
  claimCode,
  customName,
  onClose,
}: DeviceLabelModalProps) {
  const [layoutMode, setLayoutMode] = useState<'single' | 'a4'>('single');
  const [copiedLink, setCopiedLink] = useState(false);

  const formattedId = formatDeviceId(deviceId);
  const formattedCode = formatClaimCode(claimCode);

  // Security Rule: ONLY the device ID is included in the QR code.
  // The plaintext claim code is NEVER embedded into the QR payload.
  const qrRegistrationUrl = `${window.location.origin}/register?device=${deviceId}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(qrRegistrationUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  // Reusable single label unit
  const renderLabelItem = (key?: number) => (
    <div
      key={key}
      className="voltflow-label-item border-2 border-slate-900 bg-white text-slate-900 p-2.5 rounded-lg flex flex-col justify-between select-none"
      style={{
        width: '50mm',
        height: '30mm',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {/* Top Header Row */}
      <div className="flex items-center justify-between border-b border-slate-300 pb-1">
        <div className="flex items-center gap-1">
          <div className="h-3.5 w-3.5 rounded bg-primary flex items-center justify-center text-primary-foreground">
            <Zap className="h-2.5 w-2.5 fill-white" />
          </div>
          <span className="font-extrabold text-[10px] tracking-tight uppercase text-slate-900 font-sans leading-none">
            VoltFlow Meter
          </span>
        </div>
        <span className="text-[8px] font-mono font-bold text-slate-500 uppercase leading-none truncate max-w-[80px]">
          {customName || 'SMART OUTLET'}
        </span>
      </div>

      {/* Middle Row: Identifiers & QR Code */}
      <div className="flex items-center justify-between gap-1.5 py-1">
        <div className="flex flex-col space-y-1 min-w-0 flex-1">
          <div>
            <div className="text-[7px] uppercase font-bold tracking-wider text-slate-500 font-sans leading-none">
              Device MAC ID
            </div>
            <div className="text-[10px] font-mono font-black tracking-tight text-slate-900 leading-tight">
              {formattedId}
            </div>
          </div>
          <div>
            <div className="text-[7px] uppercase font-bold tracking-wider text-slate-500 font-sans leading-none">
              Claim Code
            </div>
            <div className="text-[10px] font-mono font-black tracking-wider text-primary leading-tight">
              {formattedCode}
            </div>
          </div>
        </div>

        {/* Client-side vector SVG QR Code */}
        <div className="shrink-0 bg-white p-0.5 border border-slate-300 rounded">
          <QRCodeSVG
            value={qrRegistrationUrl}
            size={48}
            level="M"
            bgColor="#ffffff"
            fgColor="#000000"
          />
        </div>
      </div>

      {/* Footer Instructions */}
      <div className="border-t border-slate-200 pt-0.5 flex items-center justify-between text-[7px] text-slate-500 font-sans leading-none">
        <span>Scan to join outlet</span>
        <span className="font-mono">230V~ 50Hz 16A</span>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 overflow-y-auto">
      {/* Print stylesheet injected directly */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #voltflow-printable-label-area, #voltflow-printable-label-area * {
            visibility: visible;
          }
          #voltflow-printable-label-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 0;
            background: white !important;
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
          @page {
            size: ${layoutMode === 'single' ? '54mm 34mm' : 'A4'};
            margin: ${layoutMode === 'single' ? '2mm' : '10mm'};
          }
          .voltflow-label-item {
            border: 1.5pt solid black !important;
            color: black !important;
            page-break-inside: avoid;
            break-inside: avoid;
          }
        }
      `}</style>

      <div className="bg-surface border border-border rounded-dialog w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface-elevated/50 no-print">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-primary/20 border border-primary/40 flex items-center justify-center text-primary">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Print Physical Meter Label
              </h2>
              <p className="text-xs text-muted-foreground">
                Adhesive outlet sticker with QR provisioning link and claim code
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-surface-elevated transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Controls Toolbar */}
        <div className="px-6 py-3 border-b border-border/60 bg-surface/80 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Layout:</span>
            <div className="inline-flex rounded-lg bg-surface-elevated p-1 border border-border">
              <button
                type="button"
                onClick={() => setLayoutMode('single')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
                  layoutMode === 'single'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Single Label (50 × 30 mm)
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('a4')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
                  layoutMode === 'a4'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                A4 Label Sheet (3 × 7 Grid)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyLink}
              className="text-xs gap-1.5"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-neon" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? 'Link Copied' : 'Copy Registration Link'}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handlePrint}
              className="text-xs gap-1.5 shadow-md"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save as PDF
            </Button>
          </div>
        </div>

        {/* Preview Area */}
        <div className="p-6 overflow-y-auto flex-1 bg-surface-elevated/30 flex items-center justify-center min-h-[320px]">
          <div
            id="voltflow-printable-label-area"
            className={
              layoutMode === 'single'
                ? 'flex items-center justify-center p-6 bg-slate-800/40 rounded-xl border border-slate-700/60'
                : 'grid grid-cols-3 gap-3 p-4 bg-white text-slate-900 rounded-xl shadow-lg border border-slate-300 max-w-2xl'
            }
          >
            {layoutMode === 'single' ? (
              renderLabelItem()
            ) : (
              Array.from({ length: 21 }).map((_, idx) => renderLabelItem(idx))
            )}
          </div>
        </div>

        {/* Modal Footer Notes */}
        <div className="px-6 py-3 border-t border-border bg-surface-elevated/40 flex items-center justify-between text-xs text-muted-foreground no-print">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-neon" />
            <span>QR opens <code className="text-foreground font-mono">/register?device={deviceId}</code></span>
            <span className="text-amber-warning font-semibold">(Claim code is never in QR)</span>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} className="text-xs">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
