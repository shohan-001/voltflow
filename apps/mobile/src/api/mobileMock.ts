import {
  AdminDeviceSummary,
  AdminUserSummary,
  AlertEvent,
  AlertRule,
  AuthResponse,
  ClaimDeviceRequest,
  CreateAlertRuleRequest,
  Device,
  EnergySummaryResponse,
  HistoryBucketItem,
  HistoryQueryParams,
  HistoryResponse,
  RelayControlRequest,
  ReportJob,
  ReportRequest,
  TelemetryReading,
  TokenPair,
  UpdateAlertRuleRequest,
  UpdateDeviceRequest,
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

export const mockDevices: Device[] = [
  {
    deviceId: 'A0B7651234AB',
    customName: 'Living Room (1.2kW Heater / AC)',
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
    customName: 'Kitchen Outlet (3.5kW Heavy Cooker)',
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
    customName: 'Workshop Socket (Low PF Motor)',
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

export const mockAlertEvents: AlertEvent[] = [
  {
    eventId: 'f7d2e8b0-51c3-4c91-b3b2-9a0d8e2d4f10',
    deviceId: 'A0B7651234AB',
    ruleId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    metric: 'VOLTAGE_RMS',
    triggerValue: 174.5,
    threshold: 216.0,
    message: 'Voltage Sag Detected: 174.50 V dropped below 216.00 V (CEB Statutory Limit)',
    status: 'ACTIVE',
    severity: 'CRITICAL',
    triggeredAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
  },
  {
    eventId: 'e6c1d7a9-40b2-3b80-a2a1-89fc7d1c3e09',
    deviceId: 'A0B7651234AB',
    ruleId: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
    metric: 'VOLTAGE_RMS',
    triggerValue: 269.8,
    threshold: 244.0,
    message: 'Voltage Surge Detected: 269.80 V exceeded 244.00 V (CEB Statutory Limit)',
    status: 'ACKNOWLEDGED',
    severity: 'CRITICAL',
    triggeredAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    acknowledgedAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
  },
];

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
    const v = vPeak * Math.sin(2 * Math.PI * f * t);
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

let activeUser: UserProfile = mockUser;

export const mobileMockApi = {
  auth: {
    register: async (body: { email: string; password: string; fullName: string; role?: 'admin' | 'user' }) => {
      const u: UserProfile = {
        id: 'usr-' + Date.now(),
        email: body.email,
        fullName: body.fullName,
        role: body.role || 'user',
        createdAt: new Date().toISOString(),
      };
      activeUser = u;
      return {
        user: u,
        tokens: {
          accessToken: 'mock_jwt_access_' + Date.now(),
          refreshToken: 'mock_jwt_refresh_' + Date.now(),
          expiresIn: 3600,
        },
      } as AuthResponse;
    },
    login: async (body: { email: string; password: string }) => {
      if (body.email && body.email.toLowerCase().includes('admin')) {
        activeUser = mockAdminUser;
      } else {
        activeUser = {
          ...mockUser,
          email: body.email || mockUser.email,
        };
      }
      return {
        user: activeUser,
        tokens: {
          accessToken: 'mock_jwt_access_' + Date.now(),
          refreshToken: 'mock_jwt_refresh_' + Date.now(),
          expiresIn: 3600,
        },
      } as AuthResponse;
    },
    refresh: async (_refreshToken: string) => ({
      accessToken: 'mock_jwt_refreshed_' + Date.now(),
      refreshToken: 'mock_jwt_refreshed_' + Date.now(),
      expiresIn: 3600,
    } as TokenPair),
    me: async () => activeUser,
  },

  devices: {
    list: async () => [...mockDevices],
    claim: async (body: ClaimDeviceRequest) => {
      const d: Device = {
        deviceId: body.deviceId.toUpperCase(),
        customName: body.customName,
        locationTag: body.locationTag || 'Wall Outlet',
        firmwareVersion: 'v1.0.4',
        hardwareRevision: 'REV_B_CEB',
        isOnline: true,
        relayState: 'ON',
        lastSeenAt: new Date().toISOString(),
        claimedAt: new Date().toISOString(),
        tariffPerKwhLkr: 50.0,
      };
      mockDevices.push(d);
      return d;
    },
    get: async (deviceId: string) => {
      const dev = mockDevices.find((d) => d.deviceId === deviceId.toUpperCase());
      if (!dev) throw new Error('Device not found');
      return dev;
    },
    update: async (deviceId: string, body: UpdateDeviceRequest) => {
      const dev = mockDevices.find((d) => d.deviceId === deviceId.toUpperCase());
      if (!dev) throw new Error('Device not found');
      if (body.customName) dev.customName = body.customName;
      if (body.locationTag) dev.locationTag = body.locationTag;
      return dev;
    },
    delete: async (deviceId: string) => {
      const idx = mockDevices.findIndex((d) => d.deviceId === deviceId.toUpperCase());
      if (idx !== -1) mockDevices.splice(idx, 1);
    },
    setRelay: async (deviceId: string, body: RelayControlRequest) => {
      const dev = mockDevices.find((d) => d.deviceId === deviceId.toUpperCase());
      if (dev) dev.relayState = body.relayState;
      return { success: true, commandId: 'cmd-' + Date.now(), targetState: body.relayState };
    },
  },

  telemetry: {
    getLatest: async (deviceId: string): Promise<TelemetryReading> => ({
      deviceId,
      timestamp: new Date().toISOString(),
      seq: 10450,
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
    }),
    getHistory: async (deviceId: string, params: HistoryQueryParams): Promise<HistoryResponse> => {
      const dataPoints: HistoryBucketItem[] = [];
      const now = Date.now();
      for (let i = 24; i >= 0; i--) {
        const t = new Date(now - i * 3600 * 1000).toISOString();
        dataPoints.push({
          bucketTime: t,
          vRmsAvg: 230 + (Math.sin(i) * 3),
          iRmsAvg: 5.2 + (Math.sin(i * 0.5) * 1.5),
          activePowerWAvg: 1100 + (Math.sin(i) * 300),
          powerFactorAvg: 0.99,
          energyConsumedKwh: 1.1,
        });
      }
      return {
        deviceId,
        from: params.from,
        to: params.to,
        bucket: params.bucket || '1h',
        dataPoints,
      };
    },
  },

  waveform: {
    getLatest: async (deviceId: string) => generateWaveform(deviceId),
    requestCapture: async () => ({ commandId: 'req-' + Date.now(), message: 'Waveform capture triggered' }),
  },

  energy: {
    getSummary: async (deviceId: string, period: 'day' | 'week' | 'month' = 'day'): Promise<EnergySummaryResponse> => ({
      deviceId,
      period,
      activeEnergyKwh: period === 'day' ? 8.421 : period === 'week' ? 58.94 : 245.8,
      reactiveEnergyKvarh: 0.9412,
      peakPowerW: 3501.2,
      peakPowerTime: new Date(Date.now() - 3600000 * 4).toISOString(),
      avgPowerFactor: 0.985,
      estimatedCostLkr: period === 'day' ? 421.05 : period === 'week' ? 2947.35 : 12290.6,
    }),
  },

  alerts: {
    listRules: async (deviceId: string): Promise<AlertRule[]> => [
      {
        ruleId: 'r1',
        deviceId,
        metric: 'VOLTAGE_RMS',
        condition: 'LESS_THAN',
        threshold: 216.0,
        durationSeconds: 2,
        isEnabled: true,
        severity: 'CRITICAL',
      },
    ],
    createRule: async (deviceId: string, body: CreateAlertRuleRequest): Promise<AlertRule> => ({
      ruleId: 'r-' + Date.now(),
      deviceId,
      metric: body.metric,
      condition: body.condition,
      threshold: body.threshold,
      durationSeconds: body.durationSeconds || 1,
      isEnabled: true,
      severity: body.severity || 'WARNING',
    }),
    updateRule: async (_deviceId: string, ruleId: string, body: UpdateAlertRuleRequest): Promise<AlertRule> => ({
      ruleId,
      deviceId: 'A0B7651234AB',
      metric: 'VOLTAGE_RMS',
      condition: 'LESS_THAN',
      threshold: body.threshold || 216,
      durationSeconds: 2,
      isEnabled: body.isEnabled ?? true,
      severity: body.severity || 'CRITICAL',
    }),
    deleteRule: async () => {},
    listEvents: async () => [...mockAlertEvents],
    acknowledgeEvent: async (eventId: string): Promise<AlertEvent> => {
      const ev = mockAlertEvents.find((e) => e.eventId === eventId);
      if (ev) {
        ev.status = 'ACKNOWLEDGED';
        ev.acknowledgedAt = new Date().toISOString();
        return ev;
      }
      throw new Error('Event not found');
    },
  },

  reports: {
    generate: async (_deviceId: string, body: ReportRequest): Promise<ReportJob> => ({
      reportId: 'rep-' + Date.now(),
      status: 'COMPLETED',
      format: body.format,
      createdAt: new Date().toISOString(),
    }),
    getDownloadUrl: (deviceId: string, reportId: string) => `/download/${deviceId}/${reportId}`,
    getCsvExportUrl: (deviceId: string) => `/export/${deviceId}.csv`,
  },

  admin: {
    listUsers: async (): Promise<AdminUserSummary[]> => [
      { ...mockUser, deviceCount: 3 },
      { ...mockAdminUser, deviceCount: 5 },
    ],
    listDevices: async (): Promise<AdminDeviceSummary[]> =>
      mockDevices.map((d) => ({
        ...d,
        ownerEmail: 'student@university.ac.lk',
        ownerName: 'Kasun Perera',
        currentPowerW: 1200.18,
      })),
  },
};
