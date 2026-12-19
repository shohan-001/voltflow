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

export interface AdminDeviceSummary {
  deviceId: string;
  customName: string;
  locationTag?: string | null;
  tariffPerKwhLkr: number;
  maxMembers: number;
  memberCount: number;
  ownerId: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  online: boolean;
  relayState: RelayState;
  lastSeenAt?: string | null;
  claimedAt?: string | null;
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

export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
  deviceId: string;
  claimCode: string;
}

export interface RegisterResponse {
  userId: string;
  status: 'owner' | 'pending';
}

export type DeviceMemberRole = 'owner' | 'member';
export type DeviceMemberStatus = 'approved' | 'pending' | 'rejected' | 'active';

export interface MinimalDeviceMembership {
  deviceId: string;
  memberRole?: DeviceMemberRole;
  memberStatus: 'pending' | 'rejected';
}

export type UserDevice = Device | MinimalDeviceMembership;

export interface DeviceMember {
  userId: string;
  deviceId: string;
  email: string;
  fullName?: string;
  role: DeviceMemberRole;
  status: DeviceMemberStatus;
  joinedAt: string;
  decidedAt?: string | null;
  decidedBy?: string | null;
  approvedAt?: string;
  approvedBy?: string;
}

export interface JoinDeviceRequest {
  deviceId: string;
  claimCode: string;
}

export interface JoinDeviceResponse {
  deviceId: string;
  role: DeviceMemberRole;
  status: 'approved' | 'pending';
  message: string;
}

export interface AdminRegisterDeviceRequest {
  deviceId: string;
  customName: string;
  locationTag?: string;
  tariffPerKwhLkr?: number;
  maxMembers?: number;
}

export interface AdminRegisterDeviceResponse {
  deviceId: string;
  claimCode: string;
  customName: string;
  locationTag?: string | null;
  tariffPerKwhLkr?: number;
  maxMembers: number;
  createdAt: string;
}

export interface AdminUpdateDeviceRequest {
  customName?: string;
  locationTag?: string;
  tariffPerKwhLkr?: number;
  maxMembers?: number;
}

export interface AdminUpdateDeviceResponse {
  deviceId: string;
  customName?: string;
  locationTag?: string | null;
  tariffPerKwhLkr?: number;
  maxMembers?: number;
  online?: boolean;
  relayState?: RelayState;
  updatedAt?: string;
}

export interface RotateClaimCodeResponse {
  deviceId: string;
  claimCode: string;
  message: string;
}

export interface MemberActionResponse {
  message: string;
}

export interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Record<string, any>;
  };
}

export interface Device {
  deviceId: string;
  customName: string;
  locationTag?: string;
  firmwareVersion?: string;
  hardwareRevision?: string;
  isOnline: boolean;
  relayState: RelayState;
  lastSeenAt?: string | null;
  lastTelemetryAt?: string | null;
  claimedAt?: string;
  tariffPerKwhLkr?: number;
  maxMembers?: number;
  memberRole?: DeviceMemberRole;
  memberStatus?: DeviceMemberStatus;
}

/**
 * @deprecated UNUSED: Device claiming is handled via the join flow (JoinDeviceRequest) and initial registration (RegisterRequest).
 */
export interface ClaimDeviceRequest {
  deviceId: string;
  claimCode: string;
  customName: string;
  locationTag?: string;
}

export interface UpdateDeviceRequest {
  customName?: string;
  locationTag?: string | null;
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
  /** Magnitude-only reactive power in var (|Q| = sqrt(max(0, S^2 - P^2))) */
  reactivePowerVar: number;
  apparentPowerVa: number;
  /** Unsigned power factor magnitude (0.000 to 1.000) */
  powerFactor: number;
  activeEnergyKwh: number;
  reactiveEnergyKvarh: number;
  relayState: RelayState;
  gridStatus: GridStatus;
  wifiRssi?: number;
  internalTempC?: number | null;
}

// REMOVED: WaveformCapture interface removed because PZEM-004T v3 communicates over
// 9600-baud UART Modbus-RTU and cannot sample raw ADC waveform points.

export interface RelayCommandRequest {
  relayState: RelayState;
}

export interface RelayCommandResponse {
  deviceId: string;
  relayState: RelayState;
  status: 'confirmed';
  latencyMs: number;
}

export interface HealthCheckResponse {
  status: string;
  service?: string;
  timestamp: string;
  ingestHealthy: boolean;
  mqtt: {
    connected: boolean;
    devicesSeen: number;
  };
  build: {
    commit: string;
    builtAt: string;
  };
}

export interface RelayCommandActor {
  name: string;
  isYou: boolean;
  role: 'owner' | 'member';
}

export interface RelayCommandAuditItem {
  id: string;
  deviceId: string;
  actor: RelayCommandActor;
  target: RelayState;
  status: 'requested' | 'confirmed' | 'timeout' | 'failed';
  createdAt: string;
  resolvedAt?: string | null;
}

export interface RelayCommandAuditListResponse {
  commands: RelayCommandAuditItem[];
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
