import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatDeviceId, mapAdminError } from '../lib/adminUtils';
import { AdminDeviceSummary } from '@smartmeter/shared';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { CreateDeviceModal } from '../components/admin/CreateDeviceModal';
import { EditDeviceModal } from '../components/admin/EditDeviceModal';
import { RotateClaimCodeModal } from '../components/admin/RotateClaimCodeModal';
import { ShowOnceClaimCodeModal } from '../components/admin/ShowOnceClaimCodeModal';
import {
  AlertCircle,
  Clock,
  Cpu,
  Edit2,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  Search,
  Shield,
  Users,
  Zap,
} from 'lucide-react';

export function AdminFleetPage() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<AdminDeviceSummary | null>(null);
  const [rotatingDevice, setRotatingDevice] = useState<AdminDeviceSummary | null>(null);

  // Security Rule: Plaintext claim codes exist in ephemeral memory ONLY while the Show-Once modal is open.
  // When closed, this state is set to null, permanently purging the plaintext claim code.
  const [showOnceState, setShowOnceState] = useState<{
    deviceId: string;
    claimCode: string;
    customName: string;
    title: string;
  } | null>(null);

  const {
    data: devices = [],
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useQuery<AdminDeviceSummary[]>({
    queryKey: ['admin-devices-fleet'],
    queryFn: () => api.admin.listDevices(),
    refetchInterval: 10000,
  });

  // Filter devices by search query
  const filteredDevices = devices.filter((d) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      d.deviceId.toLowerCase().includes(q) ||
      (d.customName && d.customName.toLowerCase().includes(q)) ||
      (d.locationTag && d.locationTag.toLowerCase().includes(q)) ||
      (d.ownerEmail && d.ownerEmail.toLowerCase().includes(q)) ||
      (d.ownerName && d.ownerName.toLowerCase().includes(q))
    );
  });

  // Fleet Statistics
  const totalCount = devices.length;
  const onlineCount = devices.filter((d) => d.online).length;
  const totalApprovedUsers = devices.reduce((sum, d) => sum + (d.memberCount || 0), 0);
  const avgTariff =
    totalCount > 0
      ? (devices.reduce((sum, d) => sum + (d.tariffPerKwhLkr || 0), 0) / totalCount).toFixed(2)
      : '0.00';

  const formatLastSeen = (isoString?: string | null) => {
    if (!isoString) return 'Never seen';
    try {
      const date = new Date(isoString);
      const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
      if (diffSec < 60) return `${diffSec}s ago`;
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      return date.toLocaleDateString();
    } catch {
      return 'Unknown';
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-neon font-mono text-xs uppercase tracking-wider font-semibold">
            <Shield className="h-4 w-4" />
            <span>Campus Fleet Administration</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground mt-1">
            Smart Outlet Fleet & ACL Controls
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Provision ESP32/PZEM-004T energy meters, manage one-time claim codes, and configure EMQX broker security
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isRefetching}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setIsCreateModalOpen(true)}
            className="text-xs gap-1.5 shadow-md"
          >
            <Plus className="h-4 w-4" />
            Provision New Outlet
          </Button>
        </div>
      </div>

      {/* Fleet Overview Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3 bg-surface border-border">
          <div className="h-10 w-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground font-sans">
              Total Outlets
            </span>
            <div className="text-xl font-black text-foreground font-mono tabular-nums">
              {totalCount}
            </div>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3 bg-surface border-border">
          <div className="h-10 w-10 rounded-xl bg-emerald-neon/15 border border-emerald-neon/30 flex items-center justify-center text-emerald-neon">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground font-sans">
              Meters Online
            </span>
            <div className="text-xl font-black text-emerald-neon font-mono tabular-nums">
              {onlineCount} <span className="text-xs text-muted-foreground font-normal">/ {totalCount}</span>
            </div>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3 bg-surface border-border">
          <div className="h-10 w-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground font-sans">
              Approved Members
            </span>
            <div className="text-xl font-black text-foreground font-mono tabular-nums">
              {totalApprovedUsers}
            </div>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3 bg-surface border-border">
          <div className="h-10 w-10 rounded-xl bg-amber-warning/15 border border-amber-warning/30 flex items-center justify-center text-amber-warning">
            <Power className="h-5 w-5" />
          </div>
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground font-sans">
              Avg Flat Tariff
            </span>
            <div className="text-xl font-black text-foreground font-mono tabular-nums">
              Rs. {avgTariff} <span className="text-xs text-muted-foreground font-normal">/kWh</span>
            </div>
          </div>
        </Card>
      </div>

      {/* Fleet Table Card */}
      <Card className="overflow-hidden border-border bg-surface shadow-md">
        {/* Table Toolbar & Search */}
        <div className="p-4 border-b border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-elevated/40">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by MAC ID, name, location, or owner email..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-surface border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
            />
          </div>

          <div className="text-xs text-muted-foreground flex items-center gap-2">
            <span>Showing <strong className="text-foreground font-mono tabular-nums">{filteredDevices.length}</strong> of <strong className="text-foreground font-mono tabular-nums">{totalCount}</strong> outlets</span>
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="m-4 p-3.5 rounded-xl bg-crimson-alert/10 border border-crimson-alert/30 flex items-center justify-between text-xs text-crimson-alert">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{mapAdminError(error)}</span>
            </div>
            <Button variant="ghost" size="sm" onClick={() => refetch()} className="text-xs text-crimson-alert hover:underline">
              Retry
            </Button>
          </div>
        )}

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-elevated/70 text-muted-foreground uppercase font-mono text-[10px] border-b border-border">
              <tr>
                <th className="py-3 px-4">Device ID</th>
                <th className="py-3 px-4">Socket Name & Location</th>
                <th className="py-3 px-4">Owner</th>
                <th className="py-3 px-4">Approved Members</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Relay</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="h-5 w-5 animate-spin text-primary" />
                      <span>Loading fleet devices...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Cpu className="h-8 w-8 text-muted-foreground/40" />
                      <span className="font-medium text-foreground">No smart meters found</span>
                      <span className="text-xs">
                        {searchQuery ? 'Try clearing your search query filter' : 'Click "Provision New Outlet" to register your first meter'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredDevices.map((device) => {
                  const formattedId = formatDeviceId(device.deviceId);
                  const isOnline = Boolean(device.online);
                  const isRelayOn = device.relayState === 'ON';

                  return (
                    <tr
                      key={device.deviceId}
                      className="hover:bg-surface-elevated/40 transition-colors group"
                    >
                      {/* Device ID */}
                      <td className="py-3.5 px-4 font-mono font-semibold text-foreground">
                        <span className="text-primary font-mono tabular-nums">{formattedId}</span>
                      </td>

                      {/* Name & Location */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-foreground">
                          {device.customName || 'Unnamed Outlet'}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate max-w-xs">
                          {device.locationTag || 'No location tag assigned'}
                        </div>
                      </td>

                      {/* Owner Email */}
                      <td className="py-3.5 px-4">
                        {device.ownerEmail ? (
                          <span className="text-foreground font-medium">{device.ownerEmail}</span>
                        ) : (
                          <span className="text-muted-foreground/70 italic">Unclaimed (Pending first owner)</span>
                        )}
                      </td>

                      {/* Approved Members */}
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-foreground">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="font-bold">{device.memberCount}</span>
                          <span className="text-muted-foreground">/ {device.maxMembers}</span>
                        </div>
                      </td>

                      {/* Online Status & Last Seen */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              isOnline
                                ? 'bg-emerald-neon shadow-[0_0_8px_rgba(0,230,118,0.6)]'
                                : 'bg-muted-foreground/40'
                            }`}
                          />
                          <span className={isOnline ? 'text-emerald-neon font-medium' : 'text-muted-foreground'}>
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono flex items-center gap-1 mt-0.5">
                          <Clock className="h-2.5 w-2.5" />
                          <span>{formatLastSeen(device.lastSeenAt)}</span>
                        </div>
                      </td>

                      {/* Relay State */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase ${
                            isRelayOn
                              ? 'bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30'
                              : 'bg-surface-elevated text-muted-foreground border border-border'
                          }`}
                        >
                          {device.relayState}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingDevice(device)}
                            className="text-[11px] h-7 px-2.5 gap-1"
                          >
                            <Edit2 className="h-3 w-3" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setRotatingDevice(device)}
                            className="text-[11px] h-7 px-2.5 gap-1 hover:text-amber-warning hover:border-amber-warning/40"
                          >
                            <KeyRound className="h-3 w-3" />
                            Rotate Code
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 1. Create Device Modal */}
      {isCreateModalOpen && (
        <CreateDeviceModal
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={(result) => {
            setIsCreateModalOpen(false);
            queryClient.invalidateQueries({ queryKey: ['admin-devices-fleet'] });
            // Display claim code ONCE
            setShowOnceState({
              deviceId: result.deviceId,
              claimCode: result.claimCode,
              customName: result.customName,
              title: 'Smart Meter Provisioned Successfully',
            });
          }}
        />
      )}

      {/* 2. Edit Device Modal */}
      {editingDevice && (
        <EditDeviceModal
          device={editingDevice}
          onClose={() => setEditingDevice(null)}
          onSuccess={() => {
            setEditingDevice(null);
            queryClient.invalidateQueries({ queryKey: ['admin-devices-fleet'] });
          }}
        />
      )}

      {/* 3. Rotate Claim Code Confirmation Modal */}
      {rotatingDevice && (
        <RotateClaimCodeModal
          device={rotatingDevice}
          onClose={() => setRotatingDevice(null)}
          onSuccess={(result) => {
            setRotatingDevice(null);
            queryClient.invalidateQueries({ queryKey: ['admin-devices-fleet'] });
            // Display rotated claim code ONCE
            setShowOnceState({
              deviceId: result.deviceId,
              claimCode: result.claimCode,
              customName: rotatingDevice.customName,
              title: 'Claim Code Rotated Successfully',
            });
          }}
        />
      )}

      {/* 4. Show-Once Plaintext Claim Code Modal */}
      {showOnceState && (
        <ShowOnceClaimCodeModal
          deviceId={showOnceState.deviceId}
          claimCode={showOnceState.claimCode}
          customName={showOnceState.customName}
          title={showOnceState.title}
          onClose={() => {
            // CRITICAL: Permanently clear the plaintext claim code from state on close
            setShowOnceState(null);
          }}
        />
      )}
    </div>
  );
}
