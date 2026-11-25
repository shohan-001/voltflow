import { Dialog } from '../ui/Dialog';


import { Banner } from '../ui/Banner';
import { StatusChip } from '../ui/StatusChip';
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, DeviceMember } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatMemberError } from '../../lib/relayErrors';
import { ClaimCodeModal } from './ClaimCodeModal';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';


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

  return <Card className="overflow-hidden p-0">

    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-4 sm:p-6">
      <div>
        <h2 className="text-headline-md">Members and access</h2>
        <p className="mt-1 text-sm text-muted-foreground">{deviceName || deviceId}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          <span>{isOwner ? 'Owner access' : 'Read only'}</span> ·{' '}
          <span className="tabular-nums">{approvedCount} of {maxMembers} approved</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-3">{isOwner && <Button variant="outline" onClick={() => setConfirmRotateOpen(true)} disabled={isActionPending}>Rotate claim code</Button>}
        <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>Refresh</Button>
      </div>
    </div>

    <div className="space-y-4 p-4 sm:p-6">
      {successMessage && <Banner tone="success" role="status">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{successMessage}</p>
          <Button variant="ghost" onClick={() => setSuccessMessage(null)}>Dismiss</Button>
        </div>
      </Banner>}
      {errorMessage && <Banner tone="danger" role="alert">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{errorMessage}</p>
          <Button variant="ghost" onClick={() => setErrorMessage(null)}>Dismiss</Button>
        </div>
      </Banner>}
      {isLoading && memberList.length === 0 ? <p role="status" className="py-4 text-muted-foreground">Loading members…</p> : memberList.length === 0 ? <p className="py-4 text-muted-foreground">No members listed. Join requests and approved members will appear here.</p> : <div className="overflow-x-auto rounded-panel border border-border bg-surface" role="region" aria-label="Device members" tabIndex={0}>
        <table className="vf-table w-full text-left text-sm">
          <caption className="sr-only">Device members and access</caption>
          <thead className="border-b border-border bg-background text-xs text-muted-foreground">
            <tr>{['Member', 'Email', 'Role', 'Status', 'Joined / requested', ...(isOwner ? ['Actions'] : [])].map(label => <th key={label} scope="col" className="whitespace-nowrap px-3 py-3 font-medium">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-border">{memberList.map(m => {
            const isCurrentUser = user?.id && m.userId === user.id;
            const isMemberOwner = m.role === 'owner';
            return <tr key={m.userId} className="hover:bg-surface-hover">
              <td className="whitespace-nowrap px-3 py-3 font-medium">{m.fullName || 'User'}{isCurrentUser && <span className="ml-2 text-xs text-muted-foreground">You</span>}</td>
              <td className="px-3 py-3">{m.email || '—'}</td>
              <td className="px-3 py-3">{isMemberOwner ? 'Owner' : 'Member'}</td>
              <td className="px-3 py-3">
                <StatusChip tone={m.status === 'approved' ? 'success' : m.status === 'pending' ? 'warning' : 'danger'}>{m.status.charAt(0).toUpperCase() + m.status.slice(1)}</StatusChip>
              </td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums">{m.joinedAt ? new Date(m.joinedAt).toLocaleDateString() : '—'}</td>{isOwner && <td className="px-3 py-3">
                <div className="flex justify-end gap-2">{m.status === 'pending' ? <>
                  <Button onClick={() => approveMutation.mutate(m.userId)} disabled={isActionPending}>Approve</Button>
                  <Button variant="outline" onClick={() => rejectMutation.mutate(m.userId)} disabled={isActionPending}>Reject</Button>
                </> : m.status === 'approved' ? isMemberOwner ? <span className="text-muted-foreground">Owner</span> : <Button variant="outline" onClick={() => setMemberToRemove(m)} disabled={isActionPending}>Remove</Button> : <span className="text-muted-foreground">{m.status}</span>}</div>
              </td>}
            </tr>;
          })}</tbody>
        </table>
      </div>}
    </div>
    {memberToRemove && <Dialog
      open
      onClose={() => setMemberToRemove(null)}
      title="Remove member"
      dismissible={!removeMutation.isPending}
      footer={<>
        <Button variant="outline" onClick={() => setMemberToRemove(null)} disabled={removeMutation.isPending}>Cancel</Button>
        <Button variant="danger" onClick={() => removeMutation.mutate(memberToRemove.userId)} disabled={removeMutation.isPending}>{removeMutation.isPending ? 'Removing...' : 'Confirm remove'}</Button>
      </>}>
      <p className="text-sm leading-relaxed">Are you sure you want to remove {memberToRemove.fullName || memberToRemove.email}? They will immediately lose access to this outlet and its live telemetry.</p>
    </Dialog>}

    <Dialog
      open={confirmRotateOpen}
      onClose={() => setConfirmRotateOpen(false)}
      title="Rotate claim code?"
      dismissible={!rotateCodeMutation.isPending}
      footer={<>
        <Button variant="outline" onClick={() => setConfirmRotateOpen(false)} disabled={rotateCodeMutation.isPending}>Cancel</Button>
        <Button onClick={() => rotateCodeMutation.mutate()} disabled={rotateCodeMutation.isPending}>{rotateCodeMutation.isPending ? 'Rotating...' : 'Confirm rotation'}</Button>
      </>}>
      <p className="text-sm leading-relaxed">Rotating the claim code permanently invalidates the previous code. Approved members retain access. New applicants will need the new code.</p>
      <p className="mt-3 font-code text-xs text-muted-foreground">{deviceId}</p>
    </Dialog>

    <ClaimCodeModal claimCode={rotatedClaimCode} onClose={() => setRotatedClaimCode(null)} />

  </Card>;
}
