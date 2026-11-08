export type RelayState = 'ON' | 'OFF';

export type GridStatus =
  | 'NORMAL'
  | 'VOLTAGE_SAG'
  | 'VOLTAGE_SURGE'
  | 'OVER_FREQUENCY'
  | 'UNDER_FREQUENCY'
  | 'OVERCURRENT'
  | 'OVERLOAD';

export type AlertMetric =
  | 'VOLTAGE_RMS'
  | 'CURRENT_RMS'
  | 'ACTIVE_POWER'
  | 'POWER_FACTOR'
  | 'FREQUENCY';

export type AlertCondition = 'GREATER_THAN' | 'LESS_THAN';

export type AlertSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export type AlertEventStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'CLEARED';

// REMOVED: TriggerSource was used for waveform capture trigger events (PERIODIC, ON_DEMAND, SAG_EVENT, etc.).
// Retired because PZEM-004T v3 communicates over 9600-baud UART Modbus-RTU and cannot sample raw ADC waveforms.

export type EnergyPeriod = 'day' | 'week' | 'month';

export type AggregationBucket = 'raw' | '1m' | '5m' | '1h' | '1d';

export type ReportFormat = 'PDF' | 'XLSX';

export type ReportStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface SriLankaGridLimits {
  nominalVoltageV: number;
  minVoltageToleranceV: number;
  maxVoltageToleranceV: number;
  nominalFrequencyHz: number;
  minFrequencyHz: number;
  maxFrequencyHz: number;
  maxOutletContinuousPowerW: number;
  maxOutletCurrentA: number;
}

export const SRI_LANKA_GRID_LIMITS: SriLankaGridLimits = {
  nominalVoltageV: 230.0,
  minVoltageToleranceV: 216.2, // 230V - 6%
  maxVoltageToleranceV: 243.8, // 230V + 6%
  nominalFrequencyHz: 50.0,
  minFrequencyHz: 49.5,
  maxFrequencyHz: 50.5,
  maxOutletContinuousPowerW: 4000.0,
  maxOutletCurrentA: 16.0,
};
