import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, DeviceMember } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatMemberError } from '../../lib/relayErrors';
import { ClaimCodeModal } from './ClaimCodeModal';
import { Card, CardHeader, CardTitle } from '../ui/Card';
import { Button } from '../ui/Button';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface DeviceMembersCardProps {
  deviceId: string;
  deviceName?: string;
  isOwner: boolean;
  maxMembers?: number;
}

export function DeviceMembersCard({
  deviceId,
  deviceName,
  isOwner,
  maxMembers = 10,
}: DeviceMembersCardProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Rotated claim code in-memory state (NEVER saved to localStorage, cleared on modal close)
  const [rotatedClaimCode, setRotatedClaimCode] = useState<string | null>(null);

  // Confirmation dialogs
  const [confirmRotateOpen, setConfirmRotateOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<DeviceMember | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Fetch device members
  const {
    data: members,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['device-members', deviceId],
    queryFn: () => api.devices.listMembers(deviceId),
    enabled: Boolean(deviceId),
  });

  const memberList: DeviceMember[] = Array.isArray(members) ? members : [];
  const approvedMembers = memberList.filter((m) => m.status === 'approved');
  const pendingMembers = memberList.filter((m) => m.status === 'pending');
  const approvedCount = approvedMembers.length;
  const capacityPercent = Math.min(100, Math.round((approvedCount / maxMembers) * 100));

  // Invalidate queries after each action
  const invalidateMembers = () => {
    queryClient.invalidateQueries({ queryKey: ['device-members', deviceId] });
    queryClient.invalidateQueries({ queryKey: ['pending-requests-count'] });
  };

  // Approve mutation
  const approveMutation = useMutation({
    mutationFn: (targetUserId: string) => api.devices.approveMember(deviceId, targetUserId),
    onSuccess: () => {
      setSuccessMessage('Member application approved successfully');
      setErrorMessage(null);
      invalidateMembers();
    },
    onError: (err: unknown) => {
      setErrorMessage(formatMemberError(err));
      setSuccessMessage(null);
    },
  });

  // Reject mutation
  const rejectMutation = useMutation({
    mutationFn: (targetUserId: string) => api.devices.rejectMember(deviceId, targetUserId),
    onSuccess: () => {
      setSuccessMessage('Member application rejected');
      setErrorMessage(null);
      invalidateMembers();
    },
    onError: (err: unknown) => {
      setErrorMessage(formatMemberError(err));
      setSuccessMessage(null);
    },
  });

  // Remove mutation
  const removeMutation = useMutation({
    mutationFn: (targetUserId: string) => api.devices.removeMember(deviceId, targetUserId),
    onSuccess: () => {
      setSuccessMessage('Member successfully removed from device');
      setErrorMessage(null);
      setMemberToRemove(null);
      invalidateMembers();
    },
    onError: (err: unknown) => {
      setErrorMessage(formatMemberError(err));
      setSuccessMessage(null);
    },
  });

  // Rotate Claim Code mutation
  const rotateCodeMutation = useMutation({
    mutationFn: () => api.devices.rotateClaimCode(deviceId),
    onSuccess: (data) => {
      setRotatedClaimCode(data.claimCode);
      setConfirmRotateOpen(false);
      setSuccessMessage('New claim code generated');
      setErrorMessage(null);
    },
    onError: (err: unknown) => {
      setErrorMessage(formatMemberError(err));
      setConfirmRotateOpen(false);
    },
  });

  const isActionPending =
    approveMutation.isPending ||
    rejectMutation.isPending ||
    removeMutation.isPending ||
    rotateCodeMutation.isPending;

  return (
    <Card className="p-0 overflow-hidden border-[#263044] bg-[#141923]">
      {/* Header */}
      <CardHeader className="p-4 sm:p-5 border-b border-[#263044] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 border border-primary/20 text-primary">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
              <span>Authorized Members & Access Control</span>
              {isOwner ? (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30 font-bold uppercase">
                  Owner Admin
                </span>
              ) : (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-elevated text-[#9CA3AF] border border-[#263044] font-medium uppercase">
                  Read Only
                </span>
              )}
            </CardTitle>
            <p className="text-[11px] font-mono text-[#9CA3AF]">
              {deviceName || deviceId} · Multi-user telemetry access and permissions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Rotate Claim Code Button (Owner Only) */}
          {isOwner && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmRotateOpen(true)}
              disabled={isActionPending}
              className="text-xs font-mono gap-1.5 border-[#263044] hover:bg-[#1C2333]"
              title="Generate a new hardware claim code"
            >
              <KeyRound className="h-3.5 w-3.5 text-primary" />
              <span>Rotate Claim Code</span>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="text-xs font-mono gap-1.5 border-[#263044] hover:bg-[#1C2333]"
          >
            <RefreshCw className={`h-3 w-3 ${isFetching ? 'animate-spin text-primary' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </CardHeader>

      <div className="p-5 space-y-4">
        {/* Capacity Bar */}
        <div className="p-4 rounded-xl bg-[#1C2333]/70 border border-[#263044] space-y-2">
          <div className="flex justify-between items-center text-xs font-mono">
            <span className="text-[#9CA3AF]">Member Capacity</span>
            <span className="font-bold text-[#F1F5F9] tabular-nums">
              {approvedCount} of {maxMembers} approved
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-[#0B0E14] overflow-hidden border border-[#263044]">
            <div
              className={`h-full transition-all duration-300 rounded-full ${
                capacityPercent >= 100
                  ? 'bg-crimson-alert'
                  : capacityPercent >= 80
                  ? 'bg-amber-400'
                  : 'bg-emerald-neon'
              }`}
              style={{ width: `${capacityPercent}%` }}
            />
          </div>

          {capacityPercent >= 100 && (
            <p className="text-[11px] font-mono text-amber-400 flex items-center gap-1 pt-0.5">
              <ShieldAlert className="h-3 w-3 shrink-0" />
              <span>Maximum member limit reached. New applicants cannot be approved without raising capacity.</span>
            </p>
          )}
        </div>

        {/* Success Alert */}
        {successMessage && (
          <div className="p-3 rounded-xl bg-emerald-neon/10 border border-emerald-neon/30 text-emerald-neon flex items-center justify-between text-xs font-mono animate-fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button onClick={() => setSuccessMessage(null)} className="opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert flex items-center justify-between text-xs font-mono animate-fade-in">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={() => setErrorMessage(null)} className="opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Members Table */}
        {isLoading && memberList.length === 0 ? (
          <div className="p-8 text-center font-mono text-xs text-[#9CA3AF]">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto text-primary mb-2" />
            Loading membership roster...
          </div>
        ) : memberList.length === 0 ? (
          <div className="p-8 text-center font-mono text-xs text-[#9CA3AF] space-y-1">
            <Users className="h-6 w-6 mx-auto text-[#9CA3AF]/60 mb-2" />
            <p className="text-foreground font-semibold">No Members Listed</p>
            <p className="text-[11px]">Join requests and approved members will appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#263044]">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-[#1C2333] text-[#9CA3AF] text-[10px] uppercase border-b border-[#263044]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Member</th>
                  <th className="py-2.5 px-4 font-semibold">Email</th>
                  <th className="py-2.5 px-4 font-semibold">Role</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold">Joined / Requested</th>
                  {isOwner && <th className="py-2.5 px-4 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263044]">
                {memberList.map((m) => {
                  const isCurrentUser = user?.id && m.userId === user.id;
                  const isMemberOwner = m.role === 'owner';

                  return (
                    <tr key={m.userId} className="hover:bg-[#1C2333]/40 transition-colors">
                      <td className="py-3 px-4 text-[#F1F5F9] font-sans font-medium whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{m.fullName || 'User'}</span>
                          {isCurrentUser && (
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-primary/20 text-primary font-bold">
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#9CA3AF] whitespace-nowrap">
                        {m.email || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isMemberOwner
                              ? 'bg-primary/15 text-primary border border-primary/30'
                              : 'bg-surface-elevated text-[#9CA3AF] border border-[#263044]'
                          }`}
                        >
                          {m.role}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            m.status === 'approved'
                              ? 'bg-emerald-neon/15 text-emerald-neon border border-emerald-neon/30'
                              : m.status === 'pending'
                              ? 'bg-amber-400/15 text-amber-400 border border-amber-400/30 animate-pulse'
                              : 'bg-crimson-alert/15 text-crimson-alert border border-crimson-alert/30'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#9CA3AF] whitespace-nowrap tabular-nums">
                        {m.joinedAt ? new Date(m.joinedAt).toLocaleDateString() : '—'}
                      </td>
                      {isOwner && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {m.status === 'pending' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => approveMutation.mutate(m.userId)}
                                disabled={isActionPending}
                                className="font-mono text-[11px] py-1 px-2.5 gap-1"
                              >
                                <Check className="h-3 w-3" />
                                <span>Approve</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => rejectMutation.mutate(m.userId)}
                                disabled={isActionPending}
                                className="font-mono text-[11px] py-1 px-2.5 text-crimson-alert border-crimson-alert/30 hover:bg-crimson-alert/20 gap-1"
                              >
                                <X className="h-3 w-3" />
                                <span>Reject</span>
                              </Button>
                            </div>
                          ) : m.status === 'approved' ? (
                            isMemberOwner ? (
                              <span className="text-[11px] font-mono text-[#9CA3AF] italic">
                                Owner
                              </span>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setMemberToRemove(m)}
                                disabled={isActionPending}
                                className="font-mono text-[11px] py-1 px-2.5 text-crimson-alert border-[#263044] hover:bg-crimson-alert/15 gap-1"
                                title="Remove member from outlet"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Remove</span>
                              </Button>
                            )
                          ) : (
                            <span className="text-[11px] font-mono text-[#9CA3AF] italic">
                              {m.status}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Dialog: Remove Member */}
      {memberToRemove && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#141923] border border-[#263044] shadow-2xl p-6 text-foreground font-sans space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#F1F5F9]">Remove Member</h3>
                <span className="font-mono text-[11px] text-[#9CA3AF]">{memberToRemove.fullName || memberToRemove.email}</span>
              </div>
            </div>

            <p className="text-xs font-mono text-[#9CA3AF] leading-relaxed">
              Are you sure you want to remove <strong className="text-foreground">{memberToRemove.fullName || memberToRemove.email}</strong>? They will immediately lose access to this smart energy meter and its live telemetry.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setMemberToRemove(null)}
                disabled={removeMutation.isPending}
                className="font-mono text-xs border-[#263044]"
              >
                Cancel
              </Button>
              <Button
                variant="outline"
                onClick={() => removeMutation.mutate(memberToRemove.userId)}
                disabled={removeMutation.isPending}
                className="font-mono text-xs bg-crimson-alert/20 text-crimson-alert border-crimson-alert/40 hover:bg-crimson-alert/30 font-semibold"
              >
                {removeMutation.isPending ? 'Removing...' : 'Confirm Remove'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog: Rotate Claim Code */}
      {confirmRotateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#141923] border border-[#263044] shadow-2xl p-6 text-foreground font-sans space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#F1F5F9]">Rotate Hardware Claim Code?</h3>
                <span className="font-mono text-[11px] text-[#9CA3AF]">{deviceId}</span>
              </div>
            </div>

            <p className="text-xs font-mono text-[#9CA3AF] leading-relaxed">
              Rotating the claim code will permanently invalidate the previous code. Existing approved members will retain access, but any pending applicants or users with the old code will no longer be able to claim or join this device.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setConfirmRotateOpen(false)}
                disabled={rotateCodeMutation.isPending}
                className="font-mono text-xs border-[#263044]"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => rotateCodeMutation.mutate()}
                disabled={rotateCodeMutation.isPending}
                className="font-mono text-xs font-semibold"
              >
                {rotateCodeMutation.isPending ? 'Rotating...' : 'Confirm Rotation'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Display One-Time Plaintext Claim Code Modal */}
      <ClaimCodeModal
        claimCode={rotatedClaimCode}
        onClose={() => setRotatedClaimCode(null)}
      />
    </Card>
  );
}
