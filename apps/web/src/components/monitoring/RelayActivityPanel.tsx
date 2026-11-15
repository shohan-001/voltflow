import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, RelayCommandAuditItem } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Card, CardHeader, CardTitle } from '../ui/Card';
import { Clock, History, RefreshCw, UserCheck } from 'lucide-react';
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

  return (
    <Card className="p-0 overflow-hidden border-[#263044] bg-[#141923]">
      <CardHeader className="p-4 sm:p-5 border-b border-[#263044] flex flex-row items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 border border-primary/20 text-primary">
            <History className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-sm font-bold text-[#F1F5F9]">
              Relay Actuation Audit Log
            </CardTitle>
            <p className="text-[11px] font-mono text-[#9CA3AF]">
              Last 20 remote switching commands (QoS 1 telemetry audit)
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetchCommands()}
          disabled={isFetching}
          className="text-xs font-mono gap-1.5 border-[#263044] hover:bg-[#1C2333]"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? 'animate-spin text-primary' : ''}`} />
          <span>Refresh</span>
        </Button>
      </CardHeader>

      {loadingCommands && commands.length === 0 ? (
        <div className="p-8 text-center font-mono text-xs text-[#9CA3AF]">
          <RefreshCw className="h-5 w-5 animate-spin mx-auto text-primary mb-2" />
          Loading command history...
        </div>
      ) : commands.length === 0 ? (
        <div className="p-8 text-center font-mono text-xs text-[#9CA3AF] space-y-1">
          <Clock className="h-6 w-6 mx-auto text-[#9CA3AF]/60 mb-2" />
          <p className="text-foreground font-semibold">No Relay Commands Recorded</p>
          <p className="text-[11px] text-[#9CA3AF]">Commands dispatched from this dashboard will appear here with confirmation status.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-[#1C2333] text-[#9CA3AF] text-[10px] uppercase border-b border-[#263044]">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                <th className="py-2.5 px-4 font-semibold">Target</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold">Dispatched By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263044]">
              {commands.map((cmd) => {
                const isUser = user?.id && cmd.requestedBy === user.id;
                const authorName = isUser ? 'You' : memberMap.get(cmd.requestedBy) || 'Member';

                return (
                  <tr key={cmd.id} className="hover:bg-[#1C2333]/50 transition-colors">
                    <td className="py-2.5 px-4 text-[#F1F5F9] tabular-nums whitespace-nowrap">
                      {new Date(cmd.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          cmd.target === 'ON'
                            ? 'bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30'
                            : 'bg-muted-foreground/15 text-[#9CA3AF] border border-[#263044]'
                        }`}
                      >
                        {cmd.target}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          cmd.status === 'confirmed'
                            ? 'bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30'
                            : cmd.status === 'timeout'
                            ? 'bg-amber-400/15 text-amber-400 border border-amber-400/30'
                            : cmd.status === 'failed'
                            ? 'bg-crimson-alert/15 text-crimson-alert border border-crimson-alert/30'
                            : 'bg-cyan-electric/15 text-cyan-electric border border-cyan-electric/30 animate-pulse'
                        }`}
                      >
                        {cmd.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[#F1F5F9] whitespace-nowrap flex items-center gap-1.5">
                      <UserCheck className="h-3 w-3 text-[#9CA3AF]" />
                      <span className={isUser ? 'font-bold text-primary' : 'text-[#F1F5F9]'}>
                        {authorName}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
