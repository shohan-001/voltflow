import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { useAuth } from '../context/AuthContext';
import { useOptionalWebSocket } from '../context/WebSocketContext';
import { api, getApiErrorCode } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Banner } from '../components/ui/Banner';
import { Input } from '../components/ui/Input';
import { JoinDeviceModal } from '../components/devices/JoinDeviceModal';
import { DeviceMembersCard } from '../components/devices/DeviceMembersCard';
import {
  AdminDeviceSummary,
  AdminUserSummary,
  Device,
  formatActivePower,
  formatCurrent,
  formatVoltage,
} from '@smartmeter/shared';
import {
  Activity,
  AlertCircle,
  Check,
  Clock,
  Cpu,
  Edit2,
  Gauge,
  KeyRound,
  Plus,
  Power,
  QrCode,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';

export function DevicesPage() {
  const {
    devices,
    approvedDevices,
    pendingDevices,
    activeDeviceId,
    setActiveDeviceId,
    isLoading,
    error,
    refetchDevices,
  } = useDevice();
  const { isAdmin } = useAuth();
  const ws = useOptionalWebSocket();
  const [isPageVisible, setIsPageVisible] = useState<boolean>(
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );
  const pollBackoffMsRef = useRef<number>(30000);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setIsPageVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Modals state
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [deletingDeviceId, setDeletingDeviceId] = useState<string | null>(null);
  const [selectedMembersDeviceId, setSelectedMembersDeviceId] = useState<string | null>(null);

  const activeDeviceForMembers =
    approvedDevices.find((d) => d.deviceId === (selectedMembersDeviceId || activeDeviceId)) ||
    approvedDevices[0] ||
    null;

  // Active sub-view tab: 'portal' or 'admin'
  const [activeTab, setActiveTab] = useState<'portal' | 'admin'>('portal');

  // Admin query
  const { data: adminUsers, isLoading: loadingAdminUsers } = useQuery<AdminUserSummary[]>({
    queryKey: ['admin-users'],
    queryFn: () => api.admin.listUsers(),
    enabled: isAdmin && activeTab === 'admin',
  });

  const { data: adminDevices, isLoading: loadingAdminDevices } = useQuery<AdminDeviceSummary[]>({
    queryKey: ['admin-devices'],
    queryFn: () => api.admin.listDevices(),
    enabled: isAdmin && activeTab === 'admin',
  });

  // Query latest readings only while page is visible, reusing live WS reading for activeDeviceId,
  // with concurrency-capped parallel batches (max 3) and exponential backoff on transient errors.
  const devicesToFetch = approvedDevices.filter((d) => {
    const hasLiveWs =
      ws?.reading && ws.reading.deviceId.toLowerCase() === d.deviceId.toLowerCase();
    return !hasLiveWs;
  });

  const { data: fetchedReadings } = useQuery({
    queryKey: ['devices-latest-readings', devicesToFetch.map((d) => d.deviceId)],
    queryFn: async () => {
      const results: Record<string, { vRms: number; iRms: number; activePowerW: number } | null> = {};
      const CONCURRENCY = 3;
      let hadTransientFailure = false;

      for (let i = 0; i < devicesToFetch.length; i += CONCURRENCY) {
        const batch = devicesToFetch.slice(i, i + CONCURRENCY);
        await Promise.all(
          batch.map(async (d) => {
            try {
              const r = await api.telemetry.getLatest(d.deviceId);
              results[d.deviceId] = {
                vRms: r.vRms,
                iRms: r.iRms,
                activePowerW: r.activePowerW,
              };
            } catch (err: unknown) {
              const status = (err as any)?.statusCode ?? (err as any)?.status;
              const code = getApiErrorCode(err);
              if (status === 404 || code === 'NO_READING' || code === 'NOT_FOUND') {
                // Offline or new device with no reading yet: treat cleanly as "no data"
                results[d.deviceId] = null;
              } else {
                hadTransientFailure = true;
                results[d.deviceId] = null;
              }
            }
          })
        );
      }

      pollBackoffMsRef.current = hadTransientFailure
        ? Math.min(pollBackoffMsRef.current * 2, 120000)
        : 30000;

      return results;
    },
    enabled: devicesToFetch.length > 0 && isPageVisible,
    retry: false,
    refetchInterval: () => (isPageVisible ? pollBackoffMsRef.current : false),
  });

  const latestReadings: Record<string, { vRms: number; iRms: number; activePowerW: number } | null> = {
    ...(fetchedReadings || {}),
  };
  if (ws?.reading) {
    const matched = approvedDevices.find(
      (d) => d.deviceId.toLowerCase() === ws.reading!.deviceId.toLowerCase()
    );
    if (matched) {
      latestReadings[matched.deviceId] = {
        vRms: ws.reading.vRms,
        iRms: ws.reading.iRms,
        activePowerW: ws.reading.activePowerW,
      };
    }
  }

  // Calculate multi-device total power from real reported readings only
  const totalPowerW = Object.values(latestReadings).reduce(
    (acc, val) => acc + (val?.activePowerW ?? 0),
    0
  );
  const onlineCount = approvedDevices.filter((d) => d.isOnline).length;
  const maxPossibleCapacityW = approvedDevices.length * 4000;
  const totalCapacityPercent = maxPossibleCapacityW > 0 ? (totalPowerW / maxPossibleCapacityW) * 100 : 0;

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice) return;
    try {
      await api.devices.update(editingDevice.deviceId, {
        customName: editingDevice.customName,
        locationTag: editingDevice.locationTag,
      });
      setEditingDevice(null);
      await refetchDevices();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to update device');
    }
  };

  const handleDelete = async (deviceId: string) => {
    try {
      await api.devices.delete(deviceId);
      setDeletingDeviceId(null);
      await refetchDevices();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to disassociate device');
    }
  };

  const handleToggleDeviceRelay = async (deviceId: string, currentState: 'ON' | 'OFF') => {
    const nextState = currentState === 'ON' ? 'OFF' : 'ON';
    await api.devices.setRelay(deviceId, { relayState: nextState });
    await refetchDevices();
  };

  return (
    <div className="vf-work-page mx-auto max-w-6xl space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-headline-lg-mobile font-medium tracking-tight text-foreground sm:text-headline-lg">
            Devices and members
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Manage outlets, membership requests and shared access.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Admin link if admin */}
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex min-h-touch items-center gap-1.5 rounded-control border border-border-control bg-surface px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Admin Fleet Console</span>
            </Link>
          )}

          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowJoinModal(true)}
            className="font-mono text-xs gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Join Outlet
          </Button>
        </div>
      </div>

      {/* ERROR STATE */}
      {error && (
        <Banner
          tone={error.toLowerCase().includes('temporarily unavailable') ? 'warning' : 'danger'}
          className="flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-2.5">
            {error.toLowerCase().includes('temporarily unavailable') ? (
              <RefreshCw className="h-5 w-5 animate-spin text-warning-foreground" />
            ) : (
              <AlertCircle className="h-5 w-5" />
            )}
            <span className="text-xs font-mono font-medium">{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetchDevices()} className="text-xs gap-1">
            <RefreshCw className="h-3 w-3" /> Retry
          </Button>
        </Banner>
      )}

      {/* ADMIN CONSOLE VIEW */}
      {isAdmin && activeTab === 'admin' ? (
        <div className="space-y-6">
          {/* Admin Users Table */}
          <Card className="p-0 overflow-hidden">
            <CardHeader className="p-5 border-b border-border">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-neon" />
                <CardTitle>Registered Campus Users & Engineers</CardTitle>
              </div>
              <span className="text-xs font-mono text-muted-foreground">
                {adminUsers?.length || 0} Accounts Registered
              </span>
            </CardHeader>

            {loadingAdminUsers ? (
              <div className="p-6 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <div className="overflow-x-auto" role="region" aria-label="Registered users" tabIndex={0}>
                <table className="vf-table w-full text-left text-xs">
                  <thead className="bg-surface-elevated text-muted-foreground text-xs border-b border-border">
                    <tr>
                      <th className="py-3 px-4">Full Name</th>
                      <th className="py-3 px-4">Email Address</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Claimed Meters</th>
                      <th className="py-3 px-4">Registered Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {adminUsers?.map((u) => (
                      <tr key={u.id} className="hover:bg-surface-elevated/40">
                        <td className="py-3 px-4 font-bold text-foreground font-sans">{u.fullName}</td>
                        <td className="py-3 px-4 text-muted-foreground">{u.email}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold ${
                              u.role === 'admin'
                                ? 'bg-surface-hover text-emerald-neon border border-border'
                                : 'bg-surface-elevated text-muted-foreground border border-border'
                            }`}
                          >
                            {u.role || 'user'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-primary font-bold">{u.deviceCount}</td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {new Date(u.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Admin Fleet Devices Table */}
          <Card className="p-0 overflow-hidden">
            <CardHeader className="p-5 border-b border-border">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-primary" />
                <CardTitle>System-Wide Smart Meter Fleet (All Deployed Outlets)</CardTitle>
              </div>
              <span className="text-xs font-mono text-muted-foreground">
                {adminDevices?.length || 0} Total Units
              </span>
            </CardHeader>

            {loadingAdminDevices ? (
              <div className="p-6 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <div className="overflow-x-auto" role="region" aria-label="Registered outlets" tabIndex={0}>
                <table className="vf-table w-full text-left text-xs">
                  <thead className="bg-surface-elevated text-muted-foreground text-xs border-b border-border">
                    <tr>
                      <th className="py-3 px-4">Device ID (MAC)</th>
                      <th className="py-3 px-4">Alias & Location</th>
                      <th className="py-3 px-4">Registered Owner</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Switch</th>
                      <th className="py-3 px-4">Members</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {adminDevices?.map((d) => (
                      <tr key={d.deviceId} className="hover:bg-surface-elevated/40">
                        <td className="py-3 px-4 font-bold text-foreground">{d.deviceId}</td>
                        <td className="py-3 px-4">
                          <span className="text-foreground font-sans font-semibold block">{d.customName}</span>
                          <span className="text-xs text-muted-foreground">{d.locationTag}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-foreground font-sans">{d.ownerName}</span>
                          <span className="text-xs text-muted-foreground block">{d.ownerEmail}</span>
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge type="online" status={d.online ? 'ONLINE' : 'OFFLINE'} size="sm" />
                        </td>
                        <td className="py-3 px-4">
                          <span className={d.relayState === 'ON' ? 'text-primary font-bold' : 'text-muted-foreground'}>
                            {d.relayState}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-bold text-primary tabular-nums">
                          {d.memberCount ?? 1} / {d.maxMembers ?? 10}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        /* PORTAL VIEW */
        <div className="space-y-6">
          {/* MULTI-DEVICE OVERVIEW AGGREGATION BAR */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="flex items-center gap-3.5 p-4">
              <div className="p-3 rounded-panel bg-surface-hover text-primary border border-border">
                <Cpu className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground font-mono font-semibold">
                  Claimed Outlets
                </span>
                <div className="text-2xl font-mono font-bold text-foreground">
                  {devices.length}
                </div>
              </div>
            </Card>

            <Card className="flex items-center gap-3.5 p-4">
              <div className="vf-inset rounded-panel border border-border-control bg-surface p-3 text-success-foreground">
                <Radio className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground font-mono font-semibold">
                  Meters Online
                </span>
                <div className="text-2xl font-mono font-bold text-emerald-neon">
                  {onlineCount} <span className="text-xs text-muted-foreground">/ {devices.length}</span>
                </div>
              </div>
            </Card>

            <Card glow="orange" className="flex items-center gap-3.5 p-4">
              <div className="p-3 rounded-panel bg-surface-hover text-primary border border-border">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground font-mono font-semibold">
                  Total Active Power
                </span>
                <div className="text-2xl font-mono font-bold text-primary">
                  {formatActivePower(totalPowerW)}
                </div>
              </div>
            </Card>

            <Card className="flex items-center gap-3.5 p-4">
              <div className="vf-inset rounded-panel border border-border-control bg-surface p-3 text-foreground">
                <Gauge className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <span className="text-xs text-muted-foreground font-mono font-semibold">
                  Campus Circuit Load
                </span>
                <div className="text-2xl font-mono font-bold text-foreground">
                  {totalCapacityPercent.toFixed(1)}%
                </div>
              </div>
            </Card>
          </div>

          {/* LOADING STATE */}
          {isLoading && devices.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          ) : approvedDevices.length === 0 && pendingDevices.length === 0 ? (
            /* EMPTY STATE */
            <EmptyState
              icon={<Cpu className="h-10 w-10 text-primary" />}
              title="No Smart Energy Meters Linked"
              description="Join a smart energy meter using its 12-character Device ID and 10-character claim code."
              actionLabel="Join an Outlet"
              onAction={() => setShowJoinModal(true)}
            />
          ) : (
            /* MULTI-DEVICE GRID */
            <div className="space-y-6">
              {approvedDevices.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {approvedDevices.map((device) => {
                const isActive = device.deviceId === activeDeviceId;
                const reading = latestReadings?.[device.deviceId];
                const v = reading?.vRms;
                const i = reading?.iRms;
                const p = reading?.activePowerW;

                return (
                  <Card
                    key={device.deviceId}
                    glow={isActive ? 'orange' : 'none'}
                    className={`flex flex-col justify-between space-y-4 transition-all ${
                      isActive ? 'ring-1 ring-primary/40' : ''
                    }`}
                  >
                    <div>
                      {/* Card Header with Badges */}
                      <CardHeader className="pb-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`p-2.5 rounded-panel border ${
                              device.isOnline
                                ? 'vf-raised bg-surface-hover text-accent-foreground border-border-control'
                                : 'bg-surface-elevated text-muted-foreground border-border'
                            }`}
                          >
                            <Cpu className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-foreground font-sans">
                              {device.customName}
                            </h3>
                            <span className="font-mono text-xs text-muted-foreground block">
                              {device.deviceId} · {device.locationTag || 'Wall Outlet'}
                            </span>
                          </div>
                        </div>

                        <StatusBadge
                          type="online"
                          status={device.isOnline ? 'ONLINE' : 'OFFLINE'}
                          size="sm"
                        />
                      </CardHeader>

                      {/* Live Reading Summary Chip */}
                      <div className="mt-2 p-3 rounded-lg bg-surface-elevated border border-border/80 font-mono text-xs space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-xs text-muted-foreground">Live Power:</span>
                          <span className="font-bold text-primary text-base">
                            {p == null ? 'No data' : formatActivePower(p)}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-border/60">
                          <div>
                            <span className="text-muted-foreground text-xs block">Voltage</span>
                            <span className="text-cyan-electric font-semibold">{v == null ? '—' : formatVoltage(v)}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-xs block">Current</span>
                            <span className="text-emerald-neon font-semibold">{i == null ? '—' : formatCurrent(i)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Hardware Metadata */}
                      <div className="mt-3 space-y-1 font-mono text-[11px] text-muted-foreground">
                        <div className="flex justify-between">
                          <span>Firmware:</span>
                          <span className="text-foreground">{device.firmwareVersion || 'v1.0.4'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Hardware Rev:</span>
                          <span className="text-foreground">{device.hardwareRevision || 'REV_B_CEB'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Last Heartbeat:</span>
                          <span className="text-foreground">
                            {device.lastSeenAt
                              ? new Date(device.lastSeenAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })
                              : 'Just now'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {/* Select as active monitor */}
                        <Button
                          variant={isActive ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => setActiveDeviceId(device.deviceId)}
                          className="text-xs font-mono"
                        >
                          {isActive ? (
                            <span className="flex items-center gap-1 font-bold">
                              <Check className="h-3.5 w-3.5" /> Active
                            </span>
                          ) : (
                            'Monitor'
                          )}
                        </Button>

                        {/* Quick switch toggle */}
                        <Button
                          variant={device.relayState === 'ON' ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => handleToggleDeviceRelay(device.deviceId, device.relayState)}
                          className="text-xs font-mono gap-1"
                          title="Toggle 16A physical switch"
                        >
                          <Power className="h-3 w-3" />
                          {device.relayState}
                        </Button>

                        {/* Members section trigger */}
                        <Button
                          variant={activeDeviceForMembers?.deviceId === device.deviceId ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => setSelectedMembersDeviceId(device.deviceId)}
                          className="text-xs font-mono gap-1"
                          title="View and manage outlet members"
                        >
                          <Users className="h-3 w-3" />
                          <span>Members</span>
                        </Button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingDevice(device)}
                          className="min-h-touch min-w-touch p-1.5 rounded-control hover:bg-surface-elevated text-muted-foreground hover:text-foreground transition-colors"
                          title="Rename Outlet" aria-label="Rename outlet"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeletingDeviceId(device.deviceId)}
                          className="min-h-touch min-w-touch p-1.5 rounded-control hover:bg-surface-elevated text-muted-foreground hover:text-crimson-alert transition-colors"
                          title="Disassociate Meter" aria-label="Disassociate meter"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Device Members & Access Control Section */}
          {activeDeviceForMembers && (
            <div className="pt-2">
              <DeviceMembersCard
                deviceId={activeDeviceForMembers.deviceId}
                deviceName={activeDeviceForMembers.customName}
                isOwner={activeDeviceForMembers.memberRole === 'owner'}
                maxMembers={activeDeviceForMembers.maxMembers ?? 10}
              />
            </div>
          )}

          {/* Pending Approvals Section */}
          {pendingDevices.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2">
                <Clock className="h-4 w-4 text-warning-foreground" />
                <span>Pending Owner Approval</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pendingDevices.map((pending) => (
                  <div
                    key={pending.deviceId}
                    className="p-4 rounded-panel bg-surface-elevated border border-border flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-surface-hover text-warning-foreground border border-border">
                        <Clock className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-mono text-xs font-semibold text-foreground">
                          {pending.deviceId}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Awaiting owner approval
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-surface-hover text-warning-foreground border border-border">
                      Pending
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )}

      {/* JOIN DEVICE MODAL */}
      <JoinDeviceModal
        isOpen={showJoinModal}
        onClose={() => setShowJoinModal(false)}
        onSuccess={() => refetchDevices()}
      />

      {/* ===================================================================== */}
      {/* RENAME MODAL */}
      {/* ===================================================================== */}
      {editingDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 ">
          <div className="vf-panel w-full max-w-md space-y-4 rounded-dialog border border-border bg-surface p-6">
            <h3 className="text-base font-bold text-foreground">Rename Outlet Configuration</h3>
            <form onSubmit={handleRename} className="space-y-3 font-mono text-xs">
              <div>
                <label className="block text-muted-foreground mb-1">Device Alias</label>
                <Input
                  type="text"
                  value={editingDevice.customName}
                  onChange={(e) =>
                    setEditingDevice({ ...editingDevice, customName: e.target.value })
                  }
                  required
                />
              </div>
              <div>
                <label className="block text-muted-foreground mb-1">Location Tag</label>
                <Input
                  type="text"
                  value={editingDevice.locationTag || ''}
                  onChange={(e) =>
                    setEditingDevice({ ...editingDevice, locationTag: e.target.value })
                  }
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingDevice(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DELETE CONFIRMATION MODAL */}
      {/* ===================================================================== */}
      {deletingDeviceId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 ">
          <div className="vf-panel w-full max-w-sm space-y-4 rounded-dialog border border-danger bg-surface p-6 text-center">
            <ShieldAlert className="mx-auto h-7 w-7 text-danger-foreground" />
            <h3 className="text-base font-bold text-foreground">Disassociate Smart Meter?</h3>
            <p className="text-xs text-muted-foreground">
              Are you sure you want to remove device <span className="font-mono font-bold text-foreground">{deletingDeviceId}</span> from your profile? Historical TimescaleDB logs will be retained.
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeletingDeviceId(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => handleDelete(deletingDeviceId)}
              >
                Yes, Remove
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
