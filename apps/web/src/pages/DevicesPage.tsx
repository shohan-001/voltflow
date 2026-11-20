import { Dialog } from '../components/ui/Dialog';
import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';
import { Banner } from '../components/ui/Banner';
import { StatusChip } from '../components/ui/StatusChip';
import { RelayConfirmationModal } from '../components/monitoring/RelayConfirmationModal';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { Card } from '../components/ui/Card';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { JoinDeviceModal } from '../components/devices/JoinDeviceModal';
import { DeviceMembersCard } from '../components/devices/DeviceMembersCard';
import { AdminDeviceSummary, AdminUserSummary, Device, formatActivePower, formatCurrent, formatVoltage } from '@smartmeter/shared';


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

  const [relayDevice, setRelayDevice] = useState<Device | null>(null);
  const [relayPending, setRelayPending] = useState(false);
  const [relayResult, setRelayResult] = useState<string | null>(null);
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

  // Query latest readings for all devices to show live overview grid
  const { data: latestReadings } = useQuery({
    queryKey: ['devices-latest-readings', approvedDevices.map((d) => d.deviceId)],
    queryFn: async () => {
      const results: Record<string, { vRms: number; iRms: number; activePowerW: number; }> = {};
      for (const d of approvedDevices) {
        try {
          const r = await api.telemetry.getLatest(d.deviceId);
          results[d.deviceId] = {
            vRms: r.vRms,
            iRms: r.iRms,
            activePowerW: r.activePowerW,
          };
        } catch {
          // Leave unavailable readings absent instead of displaying invented values.
        }
      }
      return results;
    },
    enabled: approvedDevices.length > 0,
    refetchInterval: 5000,
  });

  // Calculate multi-device total power
  const totalPowerW = Object.values(latestReadings || {}).reduce(
    (acc, val) => acc + (val.activePowerW || 0),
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

  const confirmDeviceRelay = async () => {
    if (!relayDevice) return;
    setRelayPending(true);
    setRelayResult(null);
    try { await handleToggleDeviceRelay(relayDevice.deviceId, relayDevice.relayState); setRelayResult('Relay command confirmed by the device.'); }
    catch (err) { setRelayResult(err instanceof Error ? err.message : 'Could not send the relay command.'); }
    finally { setRelayPending(false); setRelayDevice(null); }
  };
  const allReadingsAvailable = approvedDevices.length > 0 && approvedDevices.every(device => latestReadings?.[device.deviceId]);
  return <div className="space-y-6">

    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg">Devices and members</h1>
        <p className="mt-2 text-sm text-muted-foreground">Manage your outlets and the people who can access them.</p>
      </div>
      <Button onClick={() => setShowJoinModal(true)}>Join outlet</Button>
    </div>
    {isAdmin && <div className="flex flex-wrap gap-2" role="group" aria-label="Device view">{(['portal', 'admin'] as const).map(tab => <Button
      key={tab}
      variant="outline"
      aria-pressed={activeTab === tab}
      className={activeTab === tab ? 'border-foreground bg-surface-hover' : ''}
      onClick={() => setActiveTab(tab)}>{tab === 'portal' ? 'My outlets' : 'Admin console'}</Button>)}</div>}
    {error && <Banner tone="danger" role="alert">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>{error}</p>
        <Button variant="outline" onClick={() => refetchDevices()}>Retry</Button>
      </div>
    </Banner>}
    {relayResult && <Banner role="status">{relayResult}</Banner>}
    {isAdmin && activeTab === 'admin' ? <div className="space-y-6">

      <Card>
        <h2 className="mb-4 text-headline-md">Registered users</h2>{loadingAdminUsers ? <Skeleton className="h-28" /> : <div className="overflow-x-auto" role="region" aria-label="Registered users" tabIndex={0}>
          <table className="vf-table">
            <caption className="sr-only">Registered users</caption>
            <thead>
              <tr>{['Full name', 'Email address', 'Role', 'Claimed meters', 'Registered'].map(label => <th key={label} scope="col">{label}</th>)}</tr>
            </thead>
            <tbody>{adminUsers?.map(u => <tr key={u.id}>
              <td>{u.fullName}</td>
              <td>{u.email}</td>
              <td>{u.role === 'admin' ? 'Admin' : 'User'}</td>
              <td className="text-right tabular-nums">{u.deviceCount}</td>
              <td>{new Date(u.createdAt).toLocaleDateString()}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </Card>

      <Card>
        <h2 className="mb-4 text-headline-md">Device fleet</h2>{loadingAdminDevices ? <Skeleton className="h-28" /> : <div className="overflow-x-auto" role="region" aria-label="Device fleet" tabIndex={0}>
          <table className="vf-table">
            <caption className="sr-only">All registered outlets</caption>
            <thead>
              <tr>{['Device ID', 'Name / location', 'Owner', 'Status', 'Relay', 'Members'].map(label => <th key={label} scope="col">{label}</th>)}</tr>
            </thead>
            <tbody>{adminDevices?.map(d => <tr key={d.deviceId}>
              <td className="font-code text-xs">{d.deviceId}</td>
              <td>{d.customName}
                <span className="block text-xs text-muted-foreground">{d.locationTag}</span>
              </td>
              <td>{d.ownerName}
                <span className="block text-xs text-muted-foreground">{d.ownerEmail}</span>
              </td>
              <td>
                <StatusBadge type="online" status={d.online ? 'ONLINE' : 'OFFLINE'} />
              </td>
              <td>{d.relayState === 'ON' ? 'On' : d.relayState === 'OFF' ? 'Off' : 'No data'}</td>
              <td className="text-right tabular-nums">{d.memberCount ?? '—'} / {d.maxMembers ?? '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </Card>

    </div> : <>

      <dl className="grid grid-cols-2 gap-6 border-y border-border py-5 lg:grid-cols-4">{[['Linked outlets', devices.length], ['Online outlets', onlineCount], ['Total active power', allReadingsAvailable ? formatActivePower(totalPowerW) : '—'], ['Load / rated capacity', allReadingsAvailable ? totalCapacityPercent.toFixed(1) + '%' : '—']].map(([label, value]) => <div key={label}>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-2 text-2xl font-light tabular-nums">{value}</dd>
      </div>)}</dl>
      {isLoading && devices.length === 0 ? <div role="status" aria-label="Loading devices">
        <Skeleton className="h-48" />
      </div> : approvedDevices.length === 0 && pendingDevices.length === 0 ? <EmptyState
        title="No outlets linked"
        description="Join an outlet using its device ID and claim code."
        actionLabel="Join an outlet"
        onAction={() => setShowJoinModal(true)} /> : <>

        <div className="grid gap-4 lg:grid-cols-2">{approvedDevices.map(device => {
          const isActive = device.deviceId === activeDeviceId;
          const reading = latestReadings?.[device.deviceId];
          const canSwitch = device.isOnline && Boolean(reading) && !relayPending;
          return <Card key={device.deviceId} className={isActive ? 'border-border-control' : ''}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words text-headline-md">{device.customName || 'Outlet'}</h2>
                <p className="mt-1 font-code text-xs text-muted-foreground">{device.deviceId}</p>
                <p className="mt-1 break-words text-xs text-muted-foreground">{device.locationTag || 'No location set'}</p>
              </div>
              <StatusBadge type="online" status={device.isOnline ? 'ONLINE' : 'OFFLINE'} />
            </div>

            <dl className="my-5 divide-y divide-border border-y border-border">{[['Latest power', reading ? formatActivePower(reading.activePowerW) : '—'], ['Voltage', reading ? formatVoltage(reading.vRms) : '—'], ['Current', reading ? formatCurrent(reading.iRms) : '—']].map(([label, value]) => <div key={label} className="flex justify-between gap-3 py-3">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>)}</dl>

            <div className="space-y-1 text-xs text-muted-foreground">
              <p>Firmware: {device.firmwareVersion || 'Not reported'}</p>
              <p>Hardware revision: {device.hardwareRevision || 'Not reported'}</p>
              <p>Last report: {device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : 'Not reported'}</p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <Button variant="outline" aria-pressed={isActive} onClick={() => setActiveDeviceId(device.deviceId)}>{isActive ? 'Active' : 'Monitor'}</Button>
              <Button
                variant="outline"
                onClick={() => setSelectedMembersDeviceId(device.deviceId)}
                aria-pressed={activeDeviceForMembers?.deviceId === device.deviceId}>Members</Button>
              <Button variant="ghost" onClick={() => setEditingDevice(device)}>Rename</Button>
              <Button variant="ghost" onClick={() => setDeletingDeviceId(device.deviceId)}>Remove</Button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">Relay {device.relayState === 'ON' ? 'On' : 'Off'}{!canSwitch && <span className="block">{relayPending ? 'Command pending' : !device.isOnline ? 'Device offline' : 'No data'}</span>}</p>
              <button
                type="button"
                role="switch"
                aria-label={'Relay for ' + (device.customName || device.deviceId)}
                aria-checked={device.relayState === 'ON'}
                disabled={!canSwitch}
                onClick={() => setRelayDevice(device)}
                className="flex min-h-touch min-w-touch items-center rounded px-1 disabled:cursor-not-allowed">
                <span
                  aria-hidden="true"
                  className={`vf-switch-track flex h-7 w-14 items-center rounded border px-1 ${device.relayState === 'ON' ? 'justify-end border-accent bg-accent' : 'justify-start border-border-control bg-surface-hover'}`}>
                  <span className={`vf-switch-thumb h-5 w-5 rounded-sm ${device.relayState === 'ON' ? 'bg-white' : 'bg-muted-foreground'}`} />
                </span>
              </button>
            </div>

          </Card>;
        })}</div>
        {activeDeviceForMembers && <DeviceMembersCard
          deviceId={activeDeviceForMembers.deviceId}
          deviceName={activeDeviceForMembers.customName}
          isOwner={activeDeviceForMembers.memberRole === 'owner'}
          maxMembers={activeDeviceForMembers.maxMembers ?? 10} />}
        {pendingDevices.length > 0 && <section>
          <h2 className="mb-4 text-headline-md">Pending owner approval</h2>
          <div className="divide-y divide-border border-y border-border">{pendingDevices.map(pending => <div key={pending.deviceId} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <p className="font-code text-xs">{pending.deviceId}</p>
              <p className="mt-1 text-xs text-muted-foreground">Awaiting owner approval</p>
            </div>
            <StatusChip tone="warning">Pending</StatusChip>
          </div>)}</div>
        </section>}

      </>}

    </>}

    <JoinDeviceModal isOpen={showJoinModal} onClose={() => setShowJoinModal(false)} onSuccess={() => refetchDevices()} />
    {editingDevice && <Dialog open onClose={() => setEditingDevice(null)} title="Rename outlet">
      <form onSubmit={handleRename} className="space-y-5">
        <Field label="Device name">{props => <Input
          {...props}
          type="text"
          value={editingDevice.customName}
          onChange={e => setEditingDevice({ ...editingDevice, customName: e.target.value })}
          required />}</Field>
        <Field label="Location">{props => <Input
          {...props}
          type="text"
          value={editingDevice.locationTag || ''}
          onChange={e => setEditingDevice({ ...editingDevice, locationTag: e.target.value })} />}</Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => setEditingDevice(null)}>Cancel</Button>
          <Button type="submit">Save changes</Button>
        </div>
      </form>
    </Dialog>}
    {deletingDeviceId && <Dialog
      open
      onClose={() => setDeletingDeviceId(null)}
      title="Remove outlet?"
      footer={<>
        <Button variant="outline" onClick={() => setDeletingDeviceId(null)}>Cancel</Button>
        <Button variant="danger" onClick={() => handleDelete(deletingDeviceId)}>Yes, remove</Button>
      </>}>
      <p className="text-sm">Remove this device from your profile? Historical logs will be retained.</p>
      <p className="mt-3 font-code text-xs">{deletingDeviceId}</p>
    </Dialog>}
    {relayDevice && <RelayConfirmationModal
      isOpen
      targetState={relayDevice.relayState === 'ON' ? 'OFF' : 'ON'}
      deviceName={relayDevice.customName}
      deviceId={relayDevice.deviceId}
      isLoading={relayPending}
      onConfirm={confirmDeviceRelay}
      onCancel={() => { if (!relayPending) setRelayDevice(null); }} />}

  </div>;
}
