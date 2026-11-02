import React from 'react';
import { GlowCard } from '../ui/GlowCard';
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

  // Circular gauge geometry
  const radius = 38;
  const stroke = 7;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (efficiency / 100) * circumference;

  return (
    <GlowCard className={cn('p-5 flex flex-col justify-between', className)}>
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <BarChart2 className="h-4 w-4 text-primary" />
        <h3 className="text-xs font-semibold tracking-tight text-foreground">
          Grid Efficiency
        </h3>
      </div>

      {/* Content: Circular Progress + Checklist */}
      <div className="flex items-center justify-around gap-6 my-auto py-1">
        {/* Progress Gauge */}
        <div className="relative flex items-center justify-center">
          <svg className="w-24 h-24 -rotate-90 transform" viewBox="0 0 100 100">
            {/* Background Track */}
            <circle
              cx="50"
              cy="50"
              r={radius}
              stroke="currentColor"
              strokeWidth={stroke}
              fill="transparent"
              className="text-[#263044]"
            />
            {/* Active Progress Bar */}
            <circle
              cx="50"
              cy="50"
              r={radius}
              stroke="currentColor"
              strokeWidth={stroke}
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              fill="transparent"
              className={cn(
                'transition-all duration-700',
                efficiency >= 90
                  ? 'text-slate-300'
                  : efficiency >= 75
                    ? 'text-primary'
                    : 'text-crimson-alert'
              )}
            />
          </svg>
          {/* Centered Percentage */}
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-xl font-bold font-mono tracking-tight text-foreground tabular-nums">
              {efficiency}%
            </span>
          </div>
        </div>

        {/* Verification Checklist */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            {isVoltageOk ? (
              <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-crimson-alert shrink-0" />
            )}
            <span className="text-xs font-medium text-foreground">
              {isVoltageOk ? 'Voltage OK' : 'Voltage Excursion'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isFreqOk ? (
              <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-crimson-alert shrink-0" />
            )}
            <span className="text-xs font-medium text-foreground">
              {isFreqOk ? 'Frequency OK' : 'Frequency Deviation'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isPfOk ? (
              <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
            )}
            <span className="text-xs font-medium text-foreground">
              {isPfOk ? 'Power Factor OK' : 'Low PF Penalty'}
            </span>
          </div>
        </div>
      </div>
    </GlowCard>
  );
}
