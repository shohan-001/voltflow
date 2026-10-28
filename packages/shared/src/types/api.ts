import {
  AlertCondition,
  AlertEventStatus,
  AlertMetric,
  AlertSeverity,
  EnergyPeriod,
  GridStatus,
  RelayState,
  ReportFormat,
  ReportStatus,
  TriggerSource,
} from './common';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role?: 'admin' | 'user';
  createdAt: string;
}

export interface AdminUserSummary extends UserProfile {
  deviceCount: number;
  lastLoginAt?: string;
}

export interface AdminDeviceSummary extends Device {
  ownerEmail: string;
  ownerName: string;
  currentPowerW?: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse {
  user: UserProfile;
  tokens: TokenPair;
}

export interface Device {
  deviceId: string;
  customName: string;
  locationTag?: string;
  firmwareVersion?: string;
  hardwareRevision?: string;
  isOnline: boolean;
  relayState: RelayState;
  lastSeenAt?: string;
  claimedAt: string;
  tariffPerKwhLkr?: number;
}

export interface ClaimDeviceRequest {
  deviceId: string;
  claimCode: string;
  customName: string;
  locationTag?: string;
}

export interface UpdateDeviceRequest {
  customName?: string;
  locationTag?: string;
  tariffPerKwhLkr?: number;
}

export interface RelayControlRequest {
  relayState: RelayState;
}

export interface TelemetryReading {
  deviceId: string;
  timestamp: string;
  seq: number;
  vRms: number;
  iRms: number;
  frequencyHz: number;
  activePowerW: number;
  reactivePowerVar: number;
  apparentPowerVa: number;
  powerFactor: number;
  activeEnergyKwh: number;
  reactiveEnergyKvarh: number;
  relayState: RelayState;
  gridStatus: GridStatus;
}

export interface WaveformCapture {
  deviceId: string;
  timestamp: string;
  sampleRateHz: number;
  samplesCount: number;
  cyclesCaptured: number;
  triggerSource: TriggerSource;
  voltage: number[];
  current: number[];
}

export interface HistoryBucketItem {
  bucketTime: string;
  vRmsAvg?: number;
  vRmsMin?: number;
  vRmsMax?: number;
  iRmsAvg?: number;
  iRmsMax?: number;
  frequencyHzAvg?: number;
  activePowerWAvg?: number;
  activePowerWMax?: number;
  reactivePowerVarAvg?: number;
  apparentPowerVaAvg?: number;
  powerFactorAvg?: number;
  energyConsumedKwh?: number;
  reactiveEnergyKvarh?: number;
}

export interface HistoryResponse {
  deviceId: string;
  from: string;
  to: string;
  bucket: string;
  dataPoints: HistoryBucketItem[];
}

export interface HistoryQueryParams {
  from: string;
  to: string;
  bucket?: 'raw' | '1m' | '5m' | '1h' | '1d';
  metrics?: string;
}

export interface EnergySummaryResponse {
  deviceId: string;
  period: EnergyPeriod;
  activeEnergyKwh: number;
  reactiveEnergyKvarh: number;
  peakPowerW: number;
  peakPowerTime: string;
  avgPowerFactor: number;
  estimatedCostLkr: number;
}

export interface AlertRule {
  ruleId: string;
  deviceId: string;
  metric: AlertMetric;
  condition: AlertCondition;
  threshold: number;
  durationSeconds: number;
  isEnabled: boolean;
  severity: AlertSeverity;
  actionAutoTripRelay?: boolean;
  notificationChannels?: ('WEB_PUSH' | 'IN_APP' | 'EMAIL' | 'SMS')[];
}

export interface CreateAlertRuleRequest {
  metric: AlertMetric;
  condition: AlertCondition;
  threshold: number;
  durationSeconds?: number;
  severity?: AlertSeverity;
  actionAutoTripRelay?: boolean;
  notificationChannels?: ('WEB_PUSH' | 'IN_APP' | 'EMAIL' | 'SMS')[];
}

export interface UpdateAlertRuleRequest {
  metric?: AlertMetric;
  condition?: AlertCondition;
  threshold?: number;
  durationSeconds?: number;
  isEnabled?: boolean;
  severity?: AlertSeverity;
  actionAutoTripRelay?: boolean;
  notificationChannels?: ('WEB_PUSH' | 'IN_APP' | 'EMAIL' | 'SMS')[];
}

export interface AlertEvent {
  eventId: string;
  deviceId: string;
  ruleId: string;
  metric: string;
  triggerValue: number;
  threshold: number;
  message?: string;
  status: AlertEventStatus;
  severity: AlertSeverity;
  triggeredAt: string;
  acknowledgedAt?: string;
  clearedAt?: string;
}

export interface ReportRequest {
  format: ReportFormat;
  from: string;
  to: string;
  title?: string;
}

export interface ReportJob {
  reportId: string;
  deviceId?: string;
  title?: string;
  period?: string;
  status: ReportStatus;
  format: ReportFormat;
  downloadUrl?: string;
  fileSizeBytes?: number;
  createdAt: string;
}

export interface ErrorResponse {
  statusCode: number;
  error: string;
  message: string;
  details?: string[];
}
