import React from 'react';
import { Card } from '../ui/Card';
import { BarChart2, CheckCircle2, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

interface GridEfficiencyCardProps {
  vRms: number;
  freq: number;
  powerFactor: number;
  className?: string;
}

export function GridEfficiencyCard({
  vRms,
  freq,
  powerFactor,
  className,
}: GridEfficiencyCardProps) {
  // Statutory CEB limits:
  // Voltage: 216.2 to 243.8 V (±6%), Safety envelope 207 to 253 V (±10%)
  const isVoltageOk = vRms >= 207.0 && vRms <= 253.0;
  // Frequency: 49.50 to 50.50 Hz (±1%)
  const isFreqOk = freq >= 49.5 && freq <= 50.5;
  // Power Factor: >= 0.85
  const isPfOk = Math.abs(powerFactor) >= 0.85;

  // Calculate composite efficiency percentage (90 - 100%)
  let efficiency = 100;
  if (!isVoltageOk) efficiency -= 30;
  else if (vRms < 216.2 || vRms > 243.8) efficiency -= 10;

  if (!isFreqOk) efficiency -= 30;
  else if (freq < 49.8 || freq > 50.2) efficiency -= 5;

  if (!isPfOk) efficiency -= 25;
  else if (Math.abs(powerFactor) < 0.95) efficiency -= 5;

  efficiency = Math.max(20, Math.min(100, efficiency));

  return (
    <Card className={cn('flex flex-col justify-between', className)}>
      {/* Header */}
      <div className="flex items-center gap-2 pb-3">
        <BarChart2 aria-hidden="true" className="h-4 w-4 text-primary" />
        <h2 className="text-headline-md">
          Grid checks
        </h2>
      </div>

      {/* Content: Score + Checklist */}
      <div className="my-auto flex items-center justify-around gap-6 border-t border-border pt-4">
        <div>
          <span className="block font-display text-3xl font-medium tracking-tight tabular-nums">{efficiency}%</span>
          <span className="text-xs text-muted-foreground">Grid score</span>
        </div>

        {/* Verification Checklist */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            {isVoltageOk ? (
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-success-foreground" />
            ) : (
              <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-danger-foreground" />
            )}
            <span className="text-xs font-medium text-foreground">
              {isVoltageOk ? 'Voltage OK' : 'Voltage Excursion'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isFreqOk ? (
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-success-foreground" />
            ) : (
              <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-danger-foreground" />
            )}
            <span className="text-xs font-medium text-foreground">
              {isFreqOk ? 'Frequency OK' : 'Frequency Deviation'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isPfOk ? (
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-success-foreground" />
            ) : (
              <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-warning-foreground" />
            )}
            <span className="text-xs font-medium text-foreground">
              {isPfOk ? 'Power Factor OK' : 'Low PF Penalty'}
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
