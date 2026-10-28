import React, { useEffect, useRef } from 'react';
import { useWebSocket } from '../context/WebSocketContext';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Activity, Camera, Radio } from 'lucide-react';

export function WaveformPage() {
  const { waveform, requestWaveform, reading } = useWebSocket();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear background
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, width, height);

    // Grid Lines (Oscilloscope Divisions)
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1;

    // Horizontal grid
    for (let y = 0; y <= height; y += height / 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Vertical grid (representing time increments)
    for (let x = 0; x <= width; x += width / 8) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Center Zero Line
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    if (!waveform || waveform.voltage.length === 0) return;

    const vSamples = waveform.voltage;
    const iSamples = waveform.current;
    const n = vSamples.length;

    // Scale factors
    // Voltage scale: ±400V peak mapped to canvas height/2
    const vScale = (height / 2) * 0.75 / 380;
    // Current scale: ±25A peak mapped to canvas height/2
    const iScale = (height / 2) * 0.75 / 22;

    const centerY = height / 2;

    // 1. Draw Voltage Trace (Cyan)
    ctx.strokeStyle = '#00E5FF';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = 'rgba(0, 229, 255, 0.5)';
    ctx.shadowBlur = 8;
    ctx.beginPath();

    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * width;
      const y = centerY - vSamples[i] * vScale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 2. Draw Current Trace (Neon Amber/Orange)
    ctx.strokeStyle = '#FF6600';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = 'rgba(255, 102, 0, 0.6)';
    ctx.shadowBlur = 8;
    ctx.beginPath();

    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * width;
      const y = centerY - iSamples[i] * iScale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.shadowBlur = 0; // Reset shadow
  }, [waveform]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Dual-Trace Waveform Oscilloscope
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Instantaneous 50 Hz Mains Capture · 2 Cycles (40 ms) · fs = 3200 Hz (128 samples)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            onClick={requestWaveform}
            className="font-mono text-xs gap-2"
          >
            <Camera className="h-4 w-4" />
            Capture Single Shot
          </Button>
        </div>
      </div>

      {/* Main Oscilloscope Screen */}
      <Card glow="cyan" className="p-4 sm:p-6 bg-[#0B0E14] border-cyan-electric/30">
        <div className="flex items-center justify-between mb-3 text-xs font-mono">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-cyan-electric font-semibold">
              <span className="h-2 w-2 rounded-full bg-cyan-electric" />
              CH1: Voltage (v[n]) ±400 V
            </span>
            <span className="flex items-center gap-1.5 text-primary font-semibold">
              <span className="h-2 w-2 rounded-full bg-primary" />
              CH2: Current (i[n]) ±20 A
            </span>
          </div>

          <div className="flex items-center gap-2 text-muted-foreground">
            <Radio className="h-3.5 w-3.5 text-emerald-neon animate-pulse" />
            <span>TRIGGER: ZERO-CROSSING</span>
          </div>
        </div>

        {/* Canvas Display */}
        <div className="rounded-lg overflow-hidden border border-[#263044] bg-[#0B0E14]">
          <canvas
            ref={canvasRef}
            width={1000}
            height={450}
            className="w-full h-auto block aspect-[16/8] sm:aspect-[16/7]"
          />
        </div>

        {/* Oscilloscope Readouts Footer */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono text-muted-foreground">
          <div className="p-2.5 rounded bg-surface-elevated/50 border border-border">
            <span>Grid Period:</span>{' '}
            <span className="text-foreground font-bold">20.00 ms (50 Hz)</span>
          </div>
          <div className="p-2.5 rounded bg-surface-elevated/50 border border-border">
            <span>Buffer Length:</span>{' '}
            <span className="text-foreground font-bold">40.0 ms (128 pts)</span>
          </div>
          <div className="p-2.5 rounded bg-surface-elevated/50 border border-border">
            <span>Sampling Rate:</span>{' '}
            <span className="text-cyan-electric font-bold">3200 Hz</span>
          </div>
          <div className="p-2.5 rounded bg-surface-elevated/50 border border-border">
            <span>Power Factor:</span>{' '}
            <span className="text-primary font-bold">
              {reading?.powerFactor.toFixed(3) || '0.999'}
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
}
