import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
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
  const { devices, activeDeviceId, setActiveDeviceId, isLoading, error, refetchDevices } = useDevice();
  const { isAdmin } = useAuth();

  // Modals state
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [deletingDeviceId, setDeletingDeviceId] = useState<string | null>(null);

  // Claim form states
  const [macAddress, setMacAddress] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [customName, setCustomName] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [qrParsedNotice, setQrParsedNotice] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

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

  // Query latest readings for all devices to show live overview grid
  const { data: latestReadings } = useQuery({
    queryKey: ['devices-latest-readings', devices.map((d) => d.deviceId)],
    queryFn: async () => {
      const results: Record<string, { vRms: number; iRms: number; activePowerW: number }> = {};
      for (const d of devices) {
        try {
          const r = await api.telemetry.getLatest(d.deviceId);
          results[d.deviceId] = {
            vRms: r.vRms,
            iRms: r.iRms,
            activePowerW: r.activePowerW,
          };
        } catch {
          results[d.deviceId] = { vRms: 230, iRms: 0, activePowerW: 0 };
        }
      }
      return results;
    },
    enabled: devices.length > 0,
    refetchInterval: 5000,
  });

  // Calculate multi-device total power
  const totalPowerW = Object.values(latestReadings || {}).reduce(
    (acc, val) => acc + (val.activePowerW || 0),
    0
  );
  const onlineCount = devices.filter((d) => d.isOnline).length;
  const maxPossibleCapacityW = devices.length * 4000;
  const totalCapacityPercent = maxPossibleCapacityW > 0 ? (totalPowerW / maxPossibleCapacityW) * 100 : 0;

  // QR Code Scanner / Paste parser: format METER:<MAC>:PIN:<PIN>:<NAME> or CSV
  const handleQrParse = (input: string) => {
    setQrInput(input);
    if (!input.trim()) return;

    // Pattern 1: METER:A0B7651234AB:PIN:883921:Living Room
    const match = input.match(/METER:([0-9A-Fa-f]{12}):PIN:([0-9]{4,8})(?::(.*))?/i);
    if (match) {
      setMacAddress(match[1].toUpperCase());
      setClaimCode(match[2]);
      if (match[3]) setCustomName(match[3]);
      setQrParsedNotice(`✓ QR Decoded: Meter ${match[1].toUpperCase()}`);
      return;
    }

    // Pattern 2: Comma separated: A0B7651234AB,883921,Custom Name
    const parts = input.split(',').map((s) => s.trim());
    if (parts.length >= 2 && parts[0].length === 12) {
      setMacAddress(parts[0].toUpperCase());
      setClaimCode(parts[1]);
      if (parts[2]) setCustomName(parts[2]);
      setQrParsedNotice(`✓ Decoded MAC: ${parts[0].toUpperCase()}`);
      return;
    }

    setQrParsedNotice(null);
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    setClaiming(true);
    try {
      await api.devices.claim({
        deviceId: macAddress.toUpperCase().replace(/[^0-9A-F]/g, ''),
        claimCode,
        customName: customName || `Smart Socket ${macAddress.slice(-4)}`,
        locationTag: locationTag || 'Wall Outlet',
      });
      setShowClaimModal(false);
      setMacAddress('');
      setClaimCode('');
      setCustomName('');
      setLocationTag('');
      setQrInput('');
      setQrParsedNotice(null);
      await refetchDevices();
    } catch (err: unknown) {
      setClaimError(err instanceof Error ? err.message : 'Failed to claim meter');
    } finally {
      setClaiming(false);
    }
  };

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
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Smart Meter Device Management
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Fleet surveillance, QR code provisioning, and multi-socket power aggregation
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Admin Tab Switcher if admin */}
          {isAdmin && (
            <div className="flex rounded-lg bg-surface-elevated border border-border p-1 text-xs font-mono">
              <button
                onClick={() => setActiveTab('portal')}
                className={`px-3 py-1 rounded transition-colors ${
                  activeTab === 'portal' ? 'bg-primary text-white font-bold' : 'text-muted-foreground'
                }`}
              >
                My Outlets
              </button>
              <button
                onClick={() => setActiveTab('admin')}
                className={`px-3 py-1 rounded transition-colors flex items-center gap-1.5 ${
                  activeTab === 'admin' ? 'bg-emerald-neon text-black font-bold' : 'text-muted-foreground'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Admin Console
              </button>
            </div>
          )}

          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowClaimModal(true)}
            className="font-mono text-xs gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Claim Outlet
          </Button>
        </div>
      </div>

      {/* ERROR STATE */}
      {error && (
        <div className="p-4 rounded-xl bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5" />
            <span className="text-xs font-mono font-medium">{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetchDevices()} className="text-xs gap-1">
            <RefreshCw className="h-3 w-3" /> Retry
          </Button>
        </div>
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
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="bg-surface-elevated text-muted-foreground text-[10px] uppercase border-b border-border">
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
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              u.role === 'admin'
                                ? 'bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30'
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
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="bg-surface-elevated text-muted-foreground text-[10px] uppercase border-b border-border">
                    <tr>
                      <th className="py-3 px-4">Device ID (MAC)</th>
                      <th className="py-3 px-4">Alias & Location</th>
                      <th className="py-3 px-4">Registered Owner</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Relay</th>
                      <th className="py-3 px-4">Live Wattage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {adminDevices?.map((d) => (
                      <tr key={d.deviceId} className="hover:bg-surface-elevated/40">
                        <td className="py-3 px-4 font-bold text-foreground">{d.deviceId}</td>
                        <td className="py-3 px-4">
                          <span className="text-foreground font-sans font-semibold block">{d.customName}</span>
                          <span className="text-[10px] text-muted-foreground">{d.locationTag}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-foreground font-sans">{d.ownerName}</span>
                          <span className="text-[10px] text-muted-foreground block">{d.ownerEmail}</span>
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge type="online" status={d.isOnline ? 'ONLINE' : 'OFFLINE'} size="sm" />
                        </td>
                        <td className="py-3 px-4">
                          <span className={d.relayState === 'ON' ? 'text-primary font-bold' : 'text-muted-foreground'}>
                            {d.relayState}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-bold text-primary">
                          {d.currentPowerW ? `${d.currentPowerW.toFixed(1)} W` : '0.0 W'}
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
              <div className="p-3 rounded-xl bg-primary/10 text-primary border border-primary/20">
                <Cpu className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground uppercase font-mono font-semibold">
                  Claimed Outlets
                </span>
                <div className="text-2xl font-mono font-bold text-foreground">
                  {devices.length}
                </div>
              </div>
            </Card>

            <Card className="flex items-center gap-3.5 p-4">
              <div className="p-3 rounded-xl bg-emerald-neon/10 text-emerald-neon border border-emerald-neon/20">
                <Radio className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground uppercase font-mono font-semibold">
                  Meters Online
                </span>
                <div className="text-2xl font-mono font-bold text-emerald-neon">
                  {onlineCount} <span className="text-xs text-muted-foreground">/ {devices.length}</span>
                </div>
              </div>
            </Card>

            <Card glow="orange" className="flex items-center gap-3.5 p-4">
              <div className="p-3 rounded-xl bg-primary/10 text-primary border border-primary/20">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground uppercase font-mono font-semibold">
                  Total Active Power
                </span>
                <div className="text-2xl font-mono font-bold text-primary">
                  {formatActivePower(totalPowerW)}
                </div>
              </div>
            </Card>

            <Card className="flex items-center gap-3.5 p-4">
              <div className="p-3 rounded-xl bg-cyan-electric/10 text-cyan-electric border border-cyan-electric/20">
                <Gauge className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <span className="text-xs text-muted-foreground uppercase font-mono font-semibold">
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
          ) : devices.length === 0 ? (
            /* EMPTY STATE */
            <EmptyState
              icon={<Cpu className="h-10 w-10 text-primary" />}
              title="No Smart Energy Meters Claimed"
              description="Claim your first wall outlet energy meter using its 12-character MAC address and 6-digit PIN label or scan its QR code."
              actionLabel="Claim Your First Meter"
              onAction={() => setShowClaimModal(true)}
            />
          ) : (
            /* MULTI-DEVICE GRID */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {devices.map((device) => {
                const isActive = device.deviceId === activeDeviceId;
                const reading = latestReadings?.[device.deviceId];
                const v = reading?.vRms ?? 230;
                const i = reading?.iRms ?? 0;
                const p = reading?.activePowerW ?? 0;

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
                            className={`p-2.5 rounded-xl border ${
                              device.isOnline
                                ? 'bg-primary/10 text-primary border-primary/20 shadow-glow'
                                : 'bg-surface-elevated text-muted-foreground border-border'
                            }`}
                          >
                            <Cpu className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-foreground font-sans">
                              {device.customName}
                            </h3>
                            <span className="font-mono text-[10px] text-muted-foreground block">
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
                          <span className="text-[10px] text-muted-foreground uppercase">Live Power:</span>
                          <span className="font-bold text-primary text-base">
                            {formatActivePower(p)}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-border/60">
                          <div>
                            <span className="text-muted-foreground text-[10px] block">Voltage</span>
                            <span className="text-cyan-electric font-semibold">{formatVoltage(v)}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-[10px] block">Current</span>
                            <span className="text-emerald-neon font-semibold">{formatCurrent(i)}</span>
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
                    <div className="pt-3 border-t border-border flex items-center justify-between gap-2">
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

                        {/* Quick relay toggle */}
                        <Button
                          variant={device.relayState === 'ON' ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => handleToggleDeviceRelay(device.deviceId, device.relayState)}
                          className="text-xs font-mono gap-1"
                          title="Toggle 16A physical relay"
                        >
                          <Power className="h-3 w-3" />
                          {device.relayState}
                        </Button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingDevice(device)}
                          className="p-1.5 rounded hover:bg-surface-elevated text-muted-foreground hover:text-foreground transition-colors"
                          title="Rename Outlet"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeletingDeviceId(device.deviceId)}
                          className="p-1.5 rounded hover:bg-surface-elevated text-muted-foreground hover:text-crimson-alert transition-colors"
                          title="Disassociate Meter"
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
        </div>
      )}

      {/* ===================================================================== */}
      {/* CLAIM DEVICE MODAL (WITH QR SCAN SIMULATOR) */}
      {/* ===================================================================== */}
      {showClaimModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-surface border border-border rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-primary/10 text-primary">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Provision Smart Outlet</h3>
                  <p className="text-xs text-muted-foreground">Claim hardware via QR scanner or manual PIN</p>
                </div>
              </div>
              <button
                onClick={() => setShowClaimModal(false)}
                className="text-muted-foreground hover:text-foreground text-sm font-mono"
              >
                ✕
              </button>
            </div>

            {claimError && (
              <div className="p-3 rounded-lg bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert font-mono text-xs">
                {claimError}
              </div>
            )}

            {/* QR Scanner / Paste Field */}
            <div className="p-3.5 rounded-xl bg-surface-elevated border border-dashed border-primary/40 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-semibold text-primary flex items-center gap-1.5">
                  <QrCode className="h-4 w-4" /> QR Code Scan / Paste Input
                </span>
                <span className="text-[10px] text-muted-foreground">Auto-Parser</span>
              </div>
              <input
                type="text"
                placeholder="Paste QR payload (e.g. METER:A0B7651234AB:PIN:883921:Living Room)"
                value={qrInput}
                onChange={(e) => handleQrParse(e.target.value)}
                className="w-full p-2.5 rounded-lg bg-surface border border-border text-foreground font-mono text-xs focus:outline-none focus:border-primary"
              />
              {qrParsedNotice && (
                <div className="text-[11px] font-mono text-emerald-neon font-semibold">
                  {qrParsedNotice}
                </div>
              )}
              {/* Quick sample chips */}
              <div className="flex items-center gap-2 pt-1 text-[10px] font-mono text-muted-foreground">
                <span>Sample QR:</span>
                <button
                  type="button"
                  onClick={() => handleQrParse('METER:E5F6789012CD:PIN:449102:Master Bedroom AC')}
                  className="px-2 py-0.5 rounded bg-surface hover:bg-border text-primary"
                >
                  AC Outlet
                </button>
                <button
                  type="button"
                  onClick={() => handleQrParse('METER:F1E2D3C4B5A6:PIN:772183:Laboratory Bench 4')}
                  className="px-2 py-0.5 rounded bg-surface hover:bg-border text-primary"
                >
                  Lab Bench
                </button>
              </div>
            </div>

            <form onSubmit={handleClaim} className="space-y-3 font-mono text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-muted-foreground mb-1">12-Char MAC Address</label>
                  <input
                    type="text"
                    maxLength={12}
                    placeholder="e.g. A0B7651234AB"
                    value={macAddress}
                    onChange={(e) => setMacAddress(e.target.value.toUpperCase())}
                    className="w-full p-2.5 rounded-lg bg-surface-elevated border border-border text-foreground tracking-widest font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-muted-foreground mb-1">6-Digit Claim PIN</label>
                  <input
                    type="text"
                    maxLength={8}
                    placeholder="e.g. 883921"
                    value={claimCode}
                    onChange={(e) => setClaimCode(e.target.value)}
                    className="w-full p-2.5 rounded-lg bg-surface-elevated border border-border text-foreground tracking-widest font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-muted-foreground mb-1">Outlet Alias</label>
                <input
                  type="text"
                  placeholder="e.g. Kitchen Microwave Socket"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-surface-elevated border border-border text-foreground font-sans"
                  required
                />
              </div>

              <div>
                <label className="block text-muted-foreground mb-1">Location Room Tag</label>
                <input
                  type="text"
                  placeholder="e.g. Kitchen or Electrical Lab"
                  value={locationTag}
                  onChange={(e) => setLocationTag(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-surface-elevated border border-border text-foreground font-sans"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowClaimModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={claiming}>
                  {claiming ? 'Verifying Hardware...' : 'Claim & Register'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RENAME MODAL */}
      {/* ===================================================================== */}
      {editingDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-surface border border-border rounded-xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-foreground">Rename Outlet Configuration</h3>
            <form onSubmit={handleRename} className="space-y-3 font-mono text-xs">
              <div>
                <label className="block text-muted-foreground mb-1">Device Alias</label>
                <input
                  type="text"
                  value={editingDevice.customName}
                  onChange={(e) =>
                    setEditingDevice({ ...editingDevice, customName: e.target.value })
                  }
                  className="w-full p-2.5 rounded-lg bg-surface-elevated border border-border text-foreground font-sans"
                  required
                />
              </div>
              <div>
                <label className="block text-muted-foreground mb-1">Location Tag</label>
                <input
                  type="text"
                  value={editingDevice.locationTag || ''}
                  onChange={(e) =>
                    setEditingDevice({ ...editingDevice, locationTag: e.target.value })
                  }
                  className="w-full p-2.5 rounded-lg bg-surface-elevated border border-border text-foreground font-sans"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-surface border border-crimson-alert/30 rounded-xl p-6 shadow-2xl space-y-4 text-center">
            <div className="h-12 w-12 rounded-full bg-crimson-alert/15 text-crimson-alert flex items-center justify-center mx-auto">
              <ShieldAlert className="h-6 w-6" />
            </div>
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
