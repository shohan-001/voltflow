import {
  AdminDeviceSummary,
  AdminUserSummary,
  AlertEvent,
  AlertRule,
  Device,
  EnergySummaryResponse,
  HistoryBucketItem,
  ReportJob,
  TelemetryReading,
  UserProfile,
  WaveformCapture,
} from '@smartmeter/shared';

export const mockUser: UserProfile = {
  id: '7b284e31-9a72-4d51-8e5b-30234a5d841b',
  email: 'student@university.ac.lk',
  fullName: 'Kasun Perera',
  role: 'user',
  createdAt: '2026-10-01T00:00:00.000Z',
};

export const mockAdminUser: UserProfile = {
  id: '3c19b884-21f4-432a-8804-0692f891b209',
  email: 'admin@smartmeter.ceb.lk',
  fullName: 'Dr. Senaka Bandara (Admin)',
  role: 'admin',
  createdAt: '2026-09-15T00:00:00.000Z',
};

export const mockAllUsers: AdminUserSummary[] = [
  {
    ...mockUser,
    deviceCount: 3,
    lastLoginAt: '2026-10-28T09:15:00.000Z',
  },
  {
    ...mockAdminUser,
    deviceCount: 5,
    lastLoginAt: '2026-10-28T09:40:00.000Z',
  },
  {
    id: '8a91e452-4401-44b2-a9b0-918237418293',
    email: 'chathura.s@university.ac.lk',
    fullName: 'Chathura Samaraweera',
    role: 'user',
    deviceCount: 2,
    createdAt: '2026-10-10T00:00:00.000Z',
    lastLoginAt: '2026-10-27T18:30:00.000Z',
  },
];

export const mockDevices: Device[] = [
  {
    deviceId: 'A0B7651234AB',
    customName: 'Living Room Outlet (1.2kW Heater / AC)',
    locationTag: 'Living Room',
    firmwareVersion: 'v1.0.4',
    hardwareRevision: 'REV_B_CEB',
    isOnline: true,
    relayState: 'ON',
    lastSeenAt: new Date().toISOString(),
    claimedAt: '2026-10-15T08:30:00.000Z',
    tariffPerKwhLkr: 50.0,
  },
  {
    deviceId: 'C44F33982101',
    customName: 'Kitchen Outlet (3.5kW Cooker / Oven)',
    locationTag: 'Kitchen',
    firmwareVersion: 'v1.0.4',
    hardwareRevision: 'REV_B_CEB',
    isOnline: true,
    relayState: 'ON',
    lastSeenAt: new Date().toISOString(),
    claimedAt: '2026-10-18T10:00:00.000Z',
    tariffPerKwhLkr: 50.0,
  },
  {
    deviceId: 'D98A771200FF',
    customName: 'Workshop Wall Socket (Low PF Motor)',
    locationTag: 'Workshop',
    firmwareVersion: 'v1.0.3',
    hardwareRevision: 'REV_A_CEB',
    isOnline: false,
    relayState: 'OFF',
    lastSeenAt: '2026-10-27T22:00:00.000Z',
    claimedAt: '2026-10-20T14:15:00.000Z',
    tariffPerKwhLkr: 50.0,
  },
];

export const mockReadings: Record<string, TelemetryReading> = {
  // Scenario 1: 1.2 kW Heater
  A0B7651234AB: {
    deviceId: 'A0B7651234AB',
    timestamp: new Date().toISOString(),
    seq: 10240,
    vRms: 230.15,
    iRms: 5.22,
    frequencyHz: 50.01,
    activePowerW: 1200.18,
    reactivePowerVar: 18.25,
    apparentPowerVa: 1201.38,
    powerFactor: 0.999,
    activeEnergyKwh: 15.421,
    reactiveEnergyKvarh: 0.2315,
    relayState: 'ON',
    gridStatus: 'NORMAL',
  },
  // Scenario 2: 3.5 kW High Load
  C44F33982101: {
    deviceId: 'C44F33982101',
    timestamp: new Date().toISOString(),
    seq: 14810,
    vRms: 226.4,
    iRms: 15.52,
    frequencyHz: 49.95,
    activePowerW: 3501.2,
    reactivePowerVar: 175.5,
    apparentPowerVa: 3513.73,
    powerFactor: 0.996,
    activeEnergyKwh: 48.9142,
    reactiveEnergyKvarh: 2.148,
    relayState: 'ON',
    gridStatus: 'NORMAL',
  },
  // Scenario 3: Low PF Inductive Motor
  D98A771200FF: {
    deviceId: 'D98A771200FF',
    timestamp: new Date().toISOString(),
    seq: 8204,
    vRms: 231.2,
    iRms: 2.105,
    frequencyHz: 49.97,
    activePowerW: 185.4,
    reactivePowerVar: 449.85,
    apparentPowerVa: 486.68,
    powerFactor: 0.381,
    activeEnergyKwh: 5.1204,
    reactiveEnergyKvarh: 12.8421,
    relayState: 'OFF',
    gridStatus: 'NORMAL',
  },
};

/**
 * Generate 128 synchronized 50 Hz waveform points (~2 mains cycles at 3200 Hz).
 */
export function generateWaveform(
  deviceId: string,
  vRms = 230.15,
  iRms = 5.22,
  pf = 0.999
): WaveformCapture {
  const sampleRateHz = 3200;
  const samplesCount = 128;
  const f = 50.0;
  const vPeak = vRms * Math.SQRT2;
  const iPeak = iRms * Math.SQRT2;
  const phaseAngle = Math.acos(Math.min(Math.max(pf, -1), 1));

  const voltage: number[] = [];
  const current: number[] = [];

  for (let n = 0; n < samplesCount; n++) {
    const t = n / sampleRateHz;
    // v(t) = Vpeak * sin(2 * pi * f * t)
    const v = vPeak * Math.sin(2 * Math.PI * f * t);
    // i(t) = Ipeak * sin(2 * pi * f * t - phaseAngle)
    const i = iPeak * Math.sin(2 * Math.PI * f * t - phaseAngle);
    voltage.push(Number(v.toFixed(2)));
    current.push(Number(i.toFixed(3)));
  }

  return {
    deviceId,
    timestamp: new Date().toISOString(),
    sampleRateHz,
    samplesCount,
    cyclesCaptured: 2.0,
    triggerSource: 'PERIODIC',
    voltage,
    current,
  };
}

export const mockAlertRules: AlertRule[] = [
  {
    ruleId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    deviceId: 'A0B7651234AB',
    metric: 'VOLTAGE_RMS',
    condition: 'LESS_THAN',
    threshold: 216.0,
    durationSeconds: 3,
    isEnabled: true,
    severity: 'CRITICAL',
    actionAutoTripRelay: false,
    notificationChannels: ['IN_APP', 'WEB_PUSH'],
  },
  {
    ruleId: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
    deviceId: 'A0B7651234AB',
    metric: 'VOLTAGE_RMS',
    condition: 'GREATER_THAN',
    threshold: 244.0,
    durationSeconds: 2,
    isEnabled: true,
    severity: 'CRITICAL',
    actionAutoTripRelay: false,
    notificationChannels: ['IN_APP', 'WEB_PUSH', 'EMAIL'],
  },
  {
    ruleId: 'c3d4e5f6-a7b8-9012-cdef-123456789012',
    deviceId: 'A0B7651234AB',
    metric: 'CURRENT_RMS',
    condition: 'GREATER_THAN',
    threshold: 16.0,
    durationSeconds: 1,
    isEnabled: true,
    severity: 'CRITICAL',
    actionAutoTripRelay: true,
    notificationChannels: ['IN_APP', 'SMS'],
  },
  {
    ruleId: 'd4e5f6a7-b8c9-0123-def1-234567890123',
    deviceId: 'A0B7651234AB',
    metric: 'POWER_FACTOR',
    condition: 'LESS_THAN',
    threshold: 0.85,
    durationSeconds: 10,
    isEnabled: true,
    severity: 'WARNING',
    actionAutoTripRelay: false,
    notificationChannels: ['IN_APP'],
  },
];

export const mockAlertEvents: AlertEvent[] = [
  {
    eventId: 'f7d2e8b0-51c3-4c91-b3b2-9a0d8e2d4f10',
    deviceId: 'A0B7651234AB',
    ruleId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    metric: 'VOLTAGE_RMS',
    triggerValue: 174.5,
    threshold: 216.0,
    message: 'Voltage Sag Detected: 174.50 V dropped below 216.00 V threshold',
    status: 'ACTIVE',
    severity: 'CRITICAL',
    triggeredAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(), // 15 mins ago
  },
  {
    eventId: 'e6c1d7a9-40b2-3b80-a2a1-89fc7d1c3e09',
    deviceId: 'A0B7651234AB',
    ruleId: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
    metric: 'VOLTAGE_RMS',
    triggerValue: 269.8,
    threshold: 244.0,
    message: 'Voltage Surge Detected: 269.80 V exceeded 244.00 V threshold',
    status: 'ACKNOWLEDGED',
    severity: 'CRITICAL',
    triggeredAt: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(), // 3 hours ago
    acknowledgedAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
  },
];

export const mockReports: ReportJob[] = [
  {
    reportId: 'rep-8f92b10a-3c41-4712-98aa-b12345678901',
    deviceId: 'A0B7651234AB',
    title: 'Monthly CEB Compliance & Power Quality Audit',
    period: 'October 2026',
    status: 'COMPLETED',
    format: 'PDF',
    downloadUrl: '/api/v1/devices/A0B7651234AB/reports/rep-8f92b10a-3c41-4712-98aa-b12345678901/download',
    fileSizeBytes: 248912,
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    reportId: 'rep-5e43a91c-1b20-4f89-897b-c98765432109',
    deviceId: 'A0B7651234AB',
    title: 'Weekly Energy & Tariff Profile (LKR 50/kWh)',
    period: 'Oct 14 - Oct 21',
    status: 'COMPLETED',
    format: 'XLSX',
    downloadUrl: '/api/v1/devices/A0B7651234AB/reports/rep-5e43a91c-1b20-4f89-897b-c98765432109/download',
    fileSizeBytes: 182304,
    createdAt: new Date(Date.now() - 86400000 * 7).toISOString(),
  },
];

export function generateHistoryData(
  fromStr: string,
  toStr: string,
  bucket = '1h'
): HistoryBucketItem[] {
  const from = new Date(fromStr).getTime();
  const to = new Date(toStr).getTime();
  const stepMs =
    bucket === '1m'
      ? 60 * 1000
      : bucket === '5m'
        ? 5 * 60 * 1000
        : bucket === '1d'
          ? 24 * 60 * 60 * 1000
          : 60 * 60 * 1000;

  const points: HistoryBucketItem[] = [];
  let current = from;

  while (current <= to && points.length < 500) {
    const t = current;
    // Add realistic 230V fluctuation and daily diurnal power usage curve
    const hour = new Date(t).getHours();
    const isPeakHour = hour >= 18 && hour <= 22; // CEB peak tariff hours 18:00 - 22:30
    const baseW = isPeakHour ? 2200 : 750;
    const jitterW = (Math.sin(t / 100000) * 200 + Math.random() * 80);

    const activeW = Math.max(100, baseW + jitterW);
    const vRms = 230 + Math.sin(t / 300000) * 4.5 + (Math.random() * 2 - 1);
    const iRms = activeW / (vRms * 0.99);
    const pf = 0.992 - (Math.sin(t / 400000) * 0.05);
    const apparentVa = activeW / pf;
    const reactiveVar = Math.sqrt(Math.max(0, apparentVa * apparentVa - activeW * activeW));
    const freq = 50.0 + Math.sin(t / 250000) * 0.08 + (Math.random() * 0.04 - 0.02);

    points.push({
      bucketTime: new Date(current).toISOString(),
      vRmsAvg: Number(vRms.toFixed(2)),
      vRmsMin: Number((vRms - 2.5).toFixed(2)),
      vRmsMax: Number((vRms + 3.1).toFixed(2)),
      iRmsAvg: Number(iRms.toFixed(3)),
      iRmsMax: Number((iRms * 1.15).toFixed(3)),
      frequencyHzAvg: Number(freq.toFixed(2)),
      activePowerWAvg: Number(activeW.toFixed(2)),
      activePowerWMax: Number((activeW * 1.2).toFixed(2)),
      reactivePowerVarAvg: Number(reactiveVar.toFixed(2)),
      apparentPowerVaAvg: Number(apparentVa.toFixed(2)),
      powerFactorAvg: Number(pf.toFixed(3)),
      energyConsumedKwh: Number(((activeW * (stepMs / 3600000)) / 1000).toFixed(4)),
      reactiveEnergyKvarh: Number(((reactiveVar * (stepMs / 3600000)) / 1000).toFixed(4)),
    });

    current += stepMs;
  }

  return points;
}

export function getMockEnergySummary(
  deviceId: string,
  period: 'day' | 'week' | 'month' = 'day'
): EnergySummaryResponse {
  const multipliers = {
    day: { kwh: 8.421, peak: 3501.2, cost: 421.05 },
    week: { kwh: 58.947, peak: 3820.0, cost: 2947.35 },
    month: { kwh: 245.812, peak: 3950.0, cost: 12290.6 },
  };

  const selected = multipliers[period] || multipliers.day;

  return {
    deviceId,
    period,
    activeEnergyKwh: selected.kwh,
    reactiveEnergyKvarh: Number((selected.kwh * 0.12).toFixed(4)),
    peakPowerW: selected.peak,
    peakPowerTime: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
    avgPowerFactor: 0.985,
    estimatedCostLkr: selected.cost,
  };
}
