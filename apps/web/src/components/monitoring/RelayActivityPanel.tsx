import { StatusChip } from '../ui/StatusChip';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, RelayCommandAuditItem } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../ui/Card';

import { Button } from '../ui/Button';

interface RelayActivityPanelProps {
  deviceId: string;
}

export function RelayActivityPanel({ deviceId }: RelayActivityPanelProps) {
  const { user } = useAuth();

  // Fetch last 20 relay commands
  const {
    data: commandsData,
    isLoading: loadingCommands,
    isFetching,
    refetch: refetchCommands,
  } = useQuery({
    queryKey: ['relay-commands', deviceId],
    queryFn: () => api.devices.getRelayCommands(deviceId, 20),
    enabled: Boolean(deviceId),
    refetchInterval: 10000,
  });

  // Fetch members to resolve user IDs to full names
  const { data: members } = useQuery({
    queryKey: ['device-members', deviceId],
    queryFn: () => api.devices.listMembers(deviceId),
    enabled: Boolean(deviceId),
  });

  const memberMap = React.useMemo(() => {
    const map = new Map<string, string>();
    if (members && Array.isArray(members)) {
      for (const m of members) {
        if (m.userId) {
          map.set(m.userId, m.fullName || m.email || 'Member');
        }
      }
    }
    return map;
  }, [members]);

  const commands: RelayCommandAuditItem[] = commandsData?.commands || [];

  return <Card className="overflow-hidden p-0">

    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:p-6">
      <div>
        <h2 className="text-headline-md">Switch activity</h2>
        <p className="mt-1 text-xs text-muted-foreground">Last 20 commands and their confirmation status</p>
      </div>
      <Button variant="outline" onClick={() => refetchCommands()} disabled={isFetching}>Refresh</Button>
    </div>
    {loadingCommands && commands.length === 0 ? <p role="status" className="p-6 text-sm text-muted-foreground">Loading command history…</p> : commands.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No switch commands recorded.</p> : <div className="overflow-x-auto" role="region" aria-label="Switch command history" tabIndex={0}>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Last 20 switch commands</caption>
        <thead className="border-b border-border bg-background text-xs text-muted-foreground">
          <tr>{['Timestamp', 'Target', 'Status', 'Requested by'].map(label => <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">{commands.map(cmd => {
          const isUser = user?.id && cmd.requestedBy === user.id;
          const authorName = isUser ? 'You' : memberMap.get(cmd.requestedBy) || 'Member';
          return <tr key={cmd.id} className="hover:bg-surface-hover">
            <td className="whitespace-nowrap px-4 py-3 tabular-nums">{new Date(cmd.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
            <td className="px-4 py-3">{cmd.target === 'ON' ? 'On' : 'Off'}</td>
            <td className="px-4 py-3">
              <StatusChip
                tone={cmd.status === 'confirmed' ? 'success' : cmd.status === 'timeout' ? 'warning' : cmd.status === 'failed' ? 'danger' : 'neutral'}>{cmd.status.charAt(0).toUpperCase() + cmd.status.slice(1)}</StatusChip>
            </td>
            <td className="whitespace-nowrap px-4 py-3">{authorName}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}

  </Card>;
}
