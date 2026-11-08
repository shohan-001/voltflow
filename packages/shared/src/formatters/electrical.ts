import { GridStatus, SRI_LANKA_GRID_LIMITS } from '../types/common';

/**
 * Format RMS Voltage (2 decimal places).
 * e.g. 230.45 V
 */
export function formatVoltage(volts: number | undefined | null): string {
  if (volts === undefined || volts === null || Number.isNaN(volts)) return '--.-- V';
  return `${volts.toFixed(2)} V`;
}

/**
 * Format RMS Current (3 decimal places).
 * e.g. 5.218 A
 */
export function formatCurrent(amperes: number | undefined | null): string {
  if (amperes === undefined || amperes === null || Number.isNaN(amperes)) return '-.--- A';
  return `${amperes.toFixed(3)} A`;
}

/**
 * Format Active Real Power (2 decimal places).
 * e.g. 1201.50 W or 1.20 kW
 */
export function formatActivePower(
  watts: number | undefined | null,
  options: { autoScale?: boolean } = { autoScale: false }
): string {
  if (watts === undefined || watts === null || Number.isNaN(watts)) return '--.-- W';
  if (options.autoScale && Math.abs(watts) >= 1000) {
    return `${(watts / 1000).toFixed(2)} kW`;
  }
  return `${watts.toFixed(2)} W`;
}

/**
 * Format Reactive Power (2 decimal places).
 * NOTE: Magnitude-only (|Q| = sqrt(max(0, S^2 - P^2))).
 * PZEM-004T v3 does not measure phase direction.
 * e.g. 145.20 var
 */
export function formatReactivePower(varPower: number | undefined | null): string {
  if (varPower === undefined || varPower === null || Number.isNaN(varPower)) return '--.-- var';
  return `${Math.abs(varPower).toFixed(2)} var`;
}

/**
 * Format Apparent Power (2 decimal places).
 * e.g. 1210.24 VA
 */
export function formatApparentPower(va: number | undefined | null): string {
  if (va === undefined || va === null || Number.isNaN(va)) return '--.-- VA';
  return `${va.toFixed(2)} VA`;
}

/**
 * Format Power Factor (3 decimal places).
 * PZEM-004T v3 reports an unsigned power factor magnitude (0.000 to 1.000).
 * e.g. "0.993" or "0.993 (Unity)"
 */
export function formatPowerFactor(
  pf: number | undefined | null,
  includeQuadrant = true
): string {
  if (pf === undefined || pf === null || Number.isNaN(pf)) return '-.---';
  const val = Number(Math.abs(pf).toFixed(3));
  if (!includeQuadrant) return val.toFixed(3);

  if (val >= 0.995) {
    return `${val.toFixed(3)} (Unity)`;
  }
  return `${val.toFixed(3)}`;
}

/**
 * Format Grid Frequency (2 decimal places).
 * e.g. 49.98 Hz (Nominal Sri Lanka: 50.00 Hz)
 */
export function formatFrequency(hz: number | undefined | null): string {
  if (hz === undefined || hz === null || Number.isNaN(hz)) return '--.-- Hz';
  return `${hz.toFixed(2)} Hz`;
}

/**
 * Format Active Energy counter (4 decimal places).
 * e.g. 14.2853 kWh
 */
export function formatActiveEnergy(kwh: number | undefined | null): string {
  if (kwh === undefined || kwh === null || Number.isNaN(kwh)) return '-.---- kWh';
  return `${kwh.toFixed(4)} kWh`;
}

/**
 * Format Reactive Energy counter (4 decimal places).
 * e.g. 1.4521 kVArh
 */
export function formatReactiveEnergy(kvarh: number | undefined | null): string {
  if (kvarh === undefined || kvarh === null || Number.isNaN(kvarh)) return '-.---- kVArh';
  return `${kvarh.toFixed(4)} kVArh`;
}

/**
 * Format Sri Lankan Rupee currency.
 * e.g. Rs. 421.05
 */
export function formatCurrencyLkr(amount: number | undefined | null): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return 'Rs. 0.00';
  return `Rs. ${amount.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Check if voltage violates Sri Lanka CEB/LECO statutory limits (230 V ±6%).
 */
export function getVoltageStatus(vRms: number): {
  status: 'NORMAL' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE';
  deviationV: number;
} {
  if (vRms < SRI_LANKA_GRID_LIMITS.minVoltageToleranceV) {
    return {
      status: 'VOLTAGE_SAG',
      deviationV: vRms - SRI_LANKA_GRID_LIMITS.nominalVoltageV,
    };
  }
  if (vRms > SRI_LANKA_GRID_LIMITS.maxVoltageToleranceV) {
    return {
      status: 'VOLTAGE_SURGE',
      deviationV: vRms - SRI_LANKA_GRID_LIMITS.nominalVoltageV,
    };
  }
  return {
    status: 'NORMAL',
    deviationV: vRms - SRI_LANKA_GRID_LIMITS.nominalVoltageV,
  };
}

/**
 * Interpret GridStatus enum into readable UI metadata.
 */
export function getGridStatusMeta(status: GridStatus): {
  label: string;
  variant: 'default' | 'success' | 'warning' | 'destructive';
  description: string;
} {
  switch (status) {
    case 'NORMAL':
      return {
        label: 'Grid Normal',
        variant: 'success',
        description: 'Within CEB statutory limits (230 V ±6%, 50 Hz)',
      };
    case 'VOLTAGE_SAG':
      return {
        label: 'Voltage Sag',
        variant: 'destructive',
        description: 'Grid voltage dropped below 216.2 V (CEB lower threshold)',
      };
    case 'VOLTAGE_SURGE':
      return {
        label: 'Voltage Surge',
        variant: 'destructive',
        description: 'Grid voltage surged above 243.8 V (CEB upper threshold)',
      };
    case 'OVERLOAD':
      return {
        label: 'Outlet Overload',
        variant: 'destructive',
        description: 'Load power exceeds 4000 W outlet rating',
      };
    case 'OVERCURRENT':
      return {
        label: 'Overcurrent Trip',
        variant: 'destructive',
        description: 'Continuous load current exceeds 16 A socket rating',
      };
    case 'OVER_FREQUENCY':
      return {
        label: 'High Frequency',
        variant: 'warning',
        description: 'Mains frequency exceeds 50.5 Hz',
      };
    case 'UNDER_FREQUENCY':
      return {
        label: 'Low Frequency',
        variant: 'warning',
        description: 'Mains frequency dropped below 49.5 Hz',
      };
    default:
      return {
        label: status,
        variant: 'default',
        description: 'Status unknown',
      };
  }
}
