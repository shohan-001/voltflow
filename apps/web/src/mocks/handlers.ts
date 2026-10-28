import { http, HttpResponse } from 'msw';
import {
  generateHistoryData,
  generateWaveform,
  getMockEnergySummary,
  mockAlertEvents,
  mockAlertRules,
  mockAllUsers,
  mockAdminUser,
  mockDevices,
  mockReadings,
  mockReports,
  mockUser,
} from './mockData';
import {
  AdminDeviceSummary,
  AlertEvent,
  AlertRule,
  ClaimDeviceRequest,
  CreateAlertRuleRequest,
  Device,
  RelayControlRequest,
  ReportJob,
  ReportRequest,
  UpdateAlertRuleRequest,
  UpdateDeviceRequest,
  UserProfile,
} from '@smartmeter/shared';

let activeMockUser: UserProfile = mockUser;

export const handlers = [
  // ==========================================
  // AUTH
  // ==========================================
  http.post('/api/v1/auth/register', async ({ request }) => {
    const body = (await request.json()) as { email: string; fullName: string; role?: 'admin' | 'user' };
    const newUser: UserProfile = {
      id: crypto.randomUUID(),
      email: body.email,
      fullName: body.fullName,
      role: body.role || 'user',
      createdAt: new Date().toISOString(),
    };
    activeMockUser = newUser;
    return HttpResponse.json(
      {
        user: newUser,
        tokens: {
          accessToken: 'mock_jwt_access_token_' + Date.now(),
          refreshToken: 'mock_jwt_refresh_token_' + Date.now(),
          expiresIn: 3600,
        },
      },
      { status: 201 }
    );
  }),

  http.post('/api/v1/auth/login', async ({ request }) => {
    const body = (await request.json()) as { email: string; password: string };
    if (body.email && body.email.toLowerCase().includes('admin')) {
      activeMockUser = mockAdminUser;
    } else {
      activeMockUser = {
        ...mockUser,
        email: body.email || mockUser.email,
      };
    }

    return HttpResponse.json({
      user: activeMockUser,
      tokens: {
        accessToken: 'mock_jwt_access_token_' + Date.now(),
        refreshToken: 'mock_jwt_refresh_token_' + Date.now(),
        expiresIn: 3600,
      },
    });
  }),

  http.post('/api/v1/auth/refresh', async () => {
    return HttpResponse.json({
      accessToken: 'mock_jwt_refreshed_access_token_' + Date.now(),
      refreshToken: 'mock_jwt_refreshed_refresh_token_' + Date.now(),
      expiresIn: 3600,
    });
  }),

  http.get('/api/v1/auth/me', () => {
    return HttpResponse.json(activeMockUser);
  }),

  // ==========================================
  // DEVICES
  // ==========================================
  http.get('/api/v1/devices', () => {
    return HttpResponse.json(mockDevices);
  }),

  http.post('/api/v1/devices/claim', async ({ request }) => {
    const body = (await request.json()) as ClaimDeviceRequest;
    const newDevice: Device = {
      deviceId: body.deviceId.toUpperCase(),
      customName: body.customName,
      locationTag: body.locationTag || 'Default Room',
      firmwareVersion: 'v1.0.4',
      hardwareRevision: 'REV_B_CEB',
      isOnline: true,
      relayState: 'ON',
      lastSeenAt: new Date().toISOString(),
      claimedAt: new Date().toISOString(),
      tariffPerKwhLkr: 50.0,
    };
    mockDevices.push(newDevice);
    return HttpResponse.json(newDevice, { status: 201 });
  }),

  http.get('/api/v1/devices/:deviceId', ({ params }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const device = mockDevices.find((d) => d.deviceId === deviceId);
    if (!device) {
      return HttpResponse.json(
        { statusCode: 404, error: 'Not Found', message: 'Device not found' },
        { status: 404 }
      );
    }
    return HttpResponse.json(device);
  }),

  http.patch('/api/v1/devices/:deviceId', async ({ params, request }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const body = (await request.json()) as UpdateDeviceRequest;
    const device = mockDevices.find((d) => d.deviceId === deviceId);
    if (!device) {
      return HttpResponse.json(
        { statusCode: 404, error: 'Not Found', message: 'Device not found' },
        { status: 404 }
      );
    }
    if (body.customName) device.customName = body.customName;
    if (body.locationTag) device.locationTag = body.locationTag;
    if (body.tariffPerKwhLkr !== undefined) device.tariffPerKwhLkr = body.tariffPerKwhLkr;
    return HttpResponse.json(device);
  }),

  http.delete('/api/v1/devices/:deviceId', ({ params }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const index = mockDevices.findIndex((d) => d.deviceId === deviceId);
    if (index !== -1) {
      mockDevices.splice(index, 1);
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post('/api/v1/devices/:deviceId/relay', async ({ params, request }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const body = (await request.json()) as RelayControlRequest;
    const device = mockDevices.find((d) => d.deviceId === deviceId);
    if (device) {
      device.relayState = body.relayState;
    }
    if (mockReadings[deviceId]) {
      mockReadings[deviceId].relayState = body.relayState;
      if (body.relayState === 'OFF') {
        mockReadings[deviceId].iRms = 0.0;
        mockReadings[deviceId].activePowerW = 0.0;
        mockReadings[deviceId].apparentPowerVa = 0.0;
        mockReadings[deviceId].reactivePowerVar = 0.0;
      }
    }
    return HttpResponse.json({
      success: true,
      commandId: crypto.randomUUID(),
      targetState: body.relayState,
    });
  }),

  // ==========================================
  // TELEMETRY & HISTORICAL READINGS
  // ==========================================
  http.get('/api/v1/devices/:deviceId/readings/latest', ({ params }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const reading = mockReadings[deviceId] || mockReadings['A0B7651234AB'];
    return HttpResponse.json({
      ...reading,
      deviceId,
      timestamp: new Date().toISOString(),
    });
  }),

  http.get('/api/v1/devices/:deviceId/readings/history', ({ params, request }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const url = new URL(request.url);
    const from = url.searchParams.get('from') || new Date(Date.now() - 86400000).toISOString();
    const to = url.searchParams.get('to') || new Date().toISOString();
    const bucket = url.searchParams.get('bucket') || '1h';

    const dataPoints = generateHistoryData(from, to, bucket);
    return HttpResponse.json({
      deviceId,
      from,
      to,
      bucket,
      dataPoints,
    });
  }),

  // ==========================================
  // WAVEFORM
  // ==========================================
  http.get('/api/v1/devices/:deviceId/waveform/latest', ({ params }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const reading = mockReadings[deviceId] || mockReadings['A0B7651234AB'];
    const capture = generateWaveform(
      deviceId,
      reading.vRms,
      reading.iRms,
      reading.powerFactor
    );
    return HttpResponse.json(capture);
  }),

  http.post('/api/v1/devices/:deviceId/waveform/request', () => {
    return HttpResponse.json(
      {
        commandId: crypto.randomUUID(),
        message: 'Waveform capture requested from ESP32',
      },
      { status: 202 }
    );
  }),

  // ==========================================
  // ENERGY SUMMARY
  // ==========================================
  http.get('/api/v1/devices/:deviceId/energy/summary', ({ params, request }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const url = new URL(request.url);
    const period = (url.searchParams.get('period') as 'day' | 'week' | 'month') || 'day';
    return HttpResponse.json(getMockEnergySummary(deviceId, period));
  }),

  // ==========================================
  // ALERTS & RULES
  // ==========================================
  http.get('/api/v1/devices/:deviceId/alerts/rules', ({ params }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    return HttpResponse.json(mockAlertRules.filter((r) => r.deviceId === deviceId));
  }),

  http.post('/api/v1/devices/:deviceId/alerts/rules', async ({ params, request }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const body = (await request.json()) as CreateAlertRuleRequest;
    const newRule: AlertRule = {
      ruleId: crypto.randomUUID(),
      deviceId,
      metric: body.metric,
      condition: body.condition,
      threshold: body.threshold,
      durationSeconds: body.durationSeconds || 1,
      isEnabled: true,
      severity: body.severity || 'WARNING',
      actionAutoTripRelay: body.actionAutoTripRelay || false,
    };
    mockAlertRules.push(newRule);
    return HttpResponse.json(newRule, { status: 201 });
  }),

  http.put('/api/v1/devices/:deviceId/alerts/rules/:ruleId', async ({ params, request }) => {
    const ruleId = params.ruleId as string;
    const body = (await request.json()) as UpdateAlertRuleRequest;
    const rule = mockAlertRules.find((r) => r.ruleId === ruleId);
    if (!rule) {
      return HttpResponse.json(
        { statusCode: 404, error: 'Not Found', message: 'Alert rule not found' },
        { status: 404 }
      );
    }
    if (body.threshold !== undefined) rule.threshold = body.threshold;
    if (body.durationSeconds !== undefined) rule.durationSeconds = body.durationSeconds;
    if (body.isEnabled !== undefined) rule.isEnabled = body.isEnabled;
    if (body.severity) rule.severity = body.severity;
    if (body.metric) rule.metric = body.metric;
    if (body.condition) rule.condition = body.condition;
    if (body.notificationChannels) rule.notificationChannels = body.notificationChannels;
    if (body.actionAutoTripRelay !== undefined) {
      rule.actionAutoTripRelay = body.actionAutoTripRelay;
    }
    return HttpResponse.json(rule);
  }),

  http.delete('/api/v1/devices/:deviceId/alerts/rules/:ruleId', ({ params }) => {
    const ruleId = params.ruleId as string;
    const idx = mockAlertRules.findIndex((r) => r.ruleId === ruleId);
    if (idx !== -1) {
      mockAlertRules.splice(idx, 1);
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('/api/v1/alerts/events', ({ request }) => {
    const url = new URL(request.url);
    const deviceId = url.searchParams.get('deviceId');
    let events = mockAlertEvents;
    if (deviceId) {
      events = events.filter((e) => e.deviceId === deviceId.toUpperCase());
    }
    return HttpResponse.json(events);
  }),

  http.post('/api/v1/alerts/events/:eventId/acknowledge', ({ params }) => {
    const eventId = params.eventId as string;
    const event = mockAlertEvents.find((e) => e.eventId === eventId);
    if (!event) {
      return HttpResponse.json(
        { statusCode: 404, error: 'Not Found', message: 'Alert event not found' },
        { status: 404 }
      );
    }
    event.status = 'ACKNOWLEDGED';
    event.acknowledgedAt = new Date().toISOString();
    return HttpResponse.json(event);
  }),

  // ==========================================
  // REPORTS & EXPORTS
  // ==========================================
  http.get('/api/v1/devices/:deviceId/reports', ({ params }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    return HttpResponse.json(mockReports.filter((r) => !r.deviceId || r.deviceId === deviceId));
  }),

  http.post('/api/v1/devices/:deviceId/reports/generate', async ({ params, request }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const body = (await request.json()) as ReportRequest;
    const reportId = crypto.randomUUID();
    const reportJob: ReportJob = {
      reportId,
      deviceId,
      title: body.title || `CEB Compliance Audit (${body.format})`,
      period: `${new Date(body.from).toLocaleDateString()} - ${new Date(body.to).toLocaleDateString()}`,
      status: 'COMPLETED',
      format: body.format,
      downloadUrl: `/api/v1/devices/${deviceId}/reports/${reportId}/download`,
      fileSizeBytes: body.format === 'PDF' ? 245120 : 168400,
      createdAt: new Date().toISOString(),
    };
    mockReports.unshift(reportJob);
    return HttpResponse.json(reportJob, { status: 202 });
  }),

  http.get('/api/v1/devices/:deviceId/reports/:reportId/download', ({ params }) => {
    const reportId = params.reportId as string;
    const report = mockReports.find((r) => r.reportId === reportId);
    const isXlsx = report?.format === 'XLSX';

    const content = isXlsx
      ? 'CEB Smart Energy Meter - Export\nTimestamp,Vrms,Irms,ActivePowerW\n' + new Date().toISOString() + ',230.15,5.22,1200.18'
      : '%PDF-1.4\n1 0 obj\n<< /Title (CEB Compliance Audit) /Author (SmartEnergyMeter) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF';

    return new HttpResponse(content, {
      headers: {
        'Content-Type': isXlsx
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/pdf',
        'Content-Disposition': `attachment; filename="smartmeter_report_${reportId}.${isXlsx ? 'xlsx' : 'pdf'}"`,
      },
    });
  }),

  http.get('/api/v1/devices/:deviceId/export/csv', ({ params }) => {
    const deviceId = (params.deviceId as string).toUpperCase();
    const csvContent = [
      'timestamp,v_rms,i_rms,freq_hz,p_active_w,q_reactive_var,s_apparent_va,pf,e_active_kwh,e_reactive_kvarh',
      `${new Date().toISOString()},230.15,5.220,50.01,1200.18,18.25,1201.38,0.999,15.4210,0.2315`,
      `${new Date(Date.now() - 1000).toISOString()},230.12,5.218,50.00,1199.80,18.10,1201.00,0.999,15.4207,0.2315`,
      `${new Date(Date.now() - 2000).toISOString()},230.18,5.225,50.02,1201.50,18.40,1202.80,0.999,15.4203,0.2314`,
    ].join('\n');

    return new HttpResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="smart_meter_${deviceId}.csv"`,
      },
    });
  }),

  // ==========================================
  // ADMIN
  // ==========================================
  http.get('/api/v1/admin/users', () => {
    return HttpResponse.json(mockAllUsers);
  }),

  http.get('/api/v1/admin/devices', () => {
    const adminDevices: AdminDeviceSummary[] = mockDevices.map((d, i) => ({
      ...d,
      ownerEmail: i === 2 ? 'chathura.s@university.ac.lk' : 'student@university.ac.lk',
      ownerName: i === 2 ? 'Chathura Samaraweera' : 'Kasun Perera',
      currentPowerW: mockReadings[d.deviceId]?.activePowerW ?? 0,
    }));
    return HttpResponse.json(adminDevices);
  }),
];
