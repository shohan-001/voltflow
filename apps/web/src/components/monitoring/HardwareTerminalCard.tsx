import React, { useEffect, useState } from 'react';
import { GlowCard } from '../ui/GlowCard';
import { Terminal, Shield, Wifi, Zap } from 'lucide-react';
import { cn } from '../../lib/utils';

type LineType = 'cmd' | 'ok' | 'info' | 'warn' | 'trip';

interface LogLine {
  type: LineType;
  text: string;
}

interface HardwareTerminalCardProps {
  deviceId: string;
  vRms: number;
  iRms: number;
  pActive: number;
  isRelayOn: boolean;
  isStale: boolean;
  className?: string;
}

const LINE_STYLES: Record<LineType, { mark: string; markClass: string; textClass: string }> = {
  cmd: { mark: '$', markClass: 'text-primary', textClass: 'text-foreground' },
  ok: { mark: '✓', markClass: 'text-emerald-neon', textClass: 'text-slate-300' },
  info: { mark: '›', markClass: 'text-cyan-electric', textClass: 'text-slate-400' },
  warn: { mark: '▲', markClass: 'text-amber-400', textClass: 'text-amber-300' },
  trip: { mark: '✕', markClass: 'text-crimson-alert', textClass: 'text-crimson-alert' },
};

export function HardwareTerminalCard({
  deviceId,
  vRms,
  iRms,
  pActive,
  isRelayOn,
  isStale,
  className,
}: HardwareTerminalCardProps) {
  const [logs, setLogs] = useState<LogLine[]>([
    { type: 'cmd', text: `esp32-meter --device ${deviceId}` },
    { type: 'ok', text: 'Hardware SPI ADE7758 initialized (fs=3.2kHz)' },
    { type: 'info', text: 'SNTP synchronized with time.ceb.lk: 2026-11-03T00:59:00Z' },
    { type: 'ok', text: 'MQTT TLS connection verified (broker.smartmeter.ceb.lk:8883)' },
    { type: 'info', text: `16A Bistable Latching Relay: ${isRelayOn ? 'CLOSED (ACTIVE)' : 'OPEN (ISOLATED)'}` },
    { type: 'ok', text: `QoS 1 Telemetry stream engaged at 1.00 Hz (V=${vRms.toFixed(1)}V, I=${iRms.toFixed(2)}A)` },
  ]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date().toLocaleTimeString();
      let newLine: LogLine;

      if (isStale) {
        newLine = {
          type: 'warn',
          text: `[${now}] Telemetry buffer warning: packet delayed >3s. Retrying MQTT QoS 1...`,
        };
      } else if (pActive >= 3600) {
        newLine = {
          type: 'warn',
          text: `[${now}] High load warning: P=${pActive.toFixed(1)}W approaching 4000W continuous duty ceiling`,
        };
      } else if (vRms < 207 || vRms > 253) {
        newLine = {
          type: 'trip',
          text: `[${now}] Grid excursion detected: V=${vRms.toFixed(1)}V outside 207-253V safety limits`,
        };
      } else {
        const variants: LogLine[] = [
          { type: 'ok', text: `[${now}] Telemetry ACK · 128 samples buffered · TimescaleDB inserted` },
          { type: 'info', text: `[${now}] CEB 50Hz PLL zero-crossing locked · Jitter < 0.02ms` },
          { type: 'ok', text: `[${now}] Power metrics: P=${pActive.toFixed(1)}W, V=${vRms.toFixed(1)}V, I=${iRms.toFixed(2)}A` },
          { type: 'info', text: `[${now}] Waveform 40ms snapshot synced: 64 samples/cycle @ 3.2kHz` },
        ];
        newLine = variants[Math.floor(Math.random() * variants.length)];
      }

      setLogs((prev) => [...prev.slice(-9), newLine]);
    }, 2800);

    return () => clearInterval(timer);
  }, [deviceId, vRms, iRms, pActive, isRelayOn, isStale]);

  return (
    <GlowCard accent="indigo" className={cn('p-5 flex flex-col justify-between', className)}>
      <div className="flex items-center justify-between pb-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-primary" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
            Hardware & Cloud Telemetry Stream
          </h3>
        </div>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="h-2 w-2 rounded-full bg-crimson-alert/80" />
          <span className="h-2 w-2 rounded-full bg-amber-400/80" />
          <span className="h-2 w-2 rounded-full bg-emerald-neon/80" />
        </div>
      </div>

      <div
        className="mt-3 flex flex-1 flex-col justify-end gap-1.5 overflow-hidden rounded-lg border border-border/40 bg-black/40 p-3.5 font-mono text-[11px] leading-relaxed select-text"
        role="log"
        aria-label="Hardware event log"
      >
        {logs.map((line, i) => {
          const style = LINE_STYLES[line.type];
          const isLast = i === logs.length - 1;
          return (
            <div key={i} className="flex gap-2 items-start transition-opacity duration-300">
              <span className={cn('w-3.5 shrink-0 text-center font-bold', style.markClass)}>
                {style.mark}
              </span>
              <span className={cn('min-w-0 break-words flex-1', style.textClass)}>
                {line.text}
                {isLast && (
                  <span className="inline-block h-3 w-1.5 translate-y-0.5 bg-primary ml-1 animate-pulse" />
                )}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] font-mono text-muted-foreground pt-2 border-t border-border/40">
        <span className="flex items-center gap-1.5">
          <Wifi className="h-3 w-3 text-emerald-neon" />
          MQTT v3.1.1 TLS: CONNECTED
        </span>
        <span className="flex items-center gap-1.5">
          <Shield className="h-3 w-3 text-cyan-electric" />
          DS3231 RTC Fallback: READY
        </span>
      </div>
    </GlowCard>
  );
}
