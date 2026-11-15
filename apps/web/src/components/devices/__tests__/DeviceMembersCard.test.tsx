import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DeviceMembersCard } from '../DeviceMembersCard';
import * as AuthContextModule from '../../../context/AuthContext';
import { api, ApiError, DeviceMember } from '../../../lib/api';

describe('DeviceMembersCard & Access Management', () => {
  let queryClient: QueryClient;

  const mockOwnerUser = {
    id: 'user-owner-123',
    email: 'owner@example.com',
  };

  const mockMembersList: DeviceMember[] = [
    {
      userId: 'user-owner-123',
      deviceId: 'e83dc1941aa4',
      fullName: 'Owner User',
      email: 'owner@example.com',
      role: 'owner',
      status: 'approved',
      joinedAt: '2026-11-01T10:00:00Z',
    },
    {
      userId: 'user-member-456',
      deviceId: 'e83dc1941aa4',
      fullName: 'Approved Resident',
      email: 'resident@example.com',
      role: 'member',
      status: 'approved',
      joinedAt: '2026-11-05T12:00:00Z',
    },
    {
      userId: 'user-applicant-789',
      deviceId: 'e83dc1941aa4',
      fullName: 'Pending Student',
      email: 'student@university.ac.lk',
      role: 'member',
      status: 'pending',
      joinedAt: '2026-11-10T14:00:00Z',
    },
  ];

  const mockListMembers = vi.fn();
  const mockApproveMember = vi.fn();
  const mockRejectMember = vi.fn();
  const mockRemoveMember = vi.fn();
  const mockRotateClaimCode = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: mockOwnerUser as any,
      session: null,
      isAuthenticated: true,
      isAdmin: false,
      isLoading: false,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
    });

    mockListMembers.mockResolvedValue(mockMembersList);
    mockApproveMember.mockResolvedValue({} as any);
    mockRejectMember.mockResolvedValue({ success: true } as any);
    mockRemoveMember.mockResolvedValue(undefined);
    mockRotateClaimCode.mockResolvedValue({
      deviceId: 'e83dc1941aa4',
      claimCode: '8JFCH-A27ZJ',
      message: 'New claim code generated',
    });

    vi.spyOn(api.devices, 'listMembers').mockImplementation(mockListMembers);
    vi.spyOn(api.devices, 'approveMember').mockImplementation(mockApproveMember);
    vi.spyOn(api.devices, 'rejectMember').mockImplementation(mockRejectMember);
    vi.spyOn(api.devices, 'removeMember').mockImplementation(mockRemoveMember);
    vi.spyOn(api.devices, 'rotateClaimCode').mockImplementation(mockRotateClaimCode);
  });

  const renderComponent = (isOwner = true, maxMembers = 10) =>
    render(
      <QueryClientProvider client={queryClient}>
        <DeviceMembersCard
          deviceId="e83dc1941aa4"
          deviceName="Bench meter"
          isOwner={isOwner}
          maxMembers={maxMembers}
        />
      </QueryClientProvider>
    );

  it('displays members list and capacity bar "n of maxMembers approved"', async () => {
    renderComponent(true, 10);

    await waitFor(() => {
      expect(screen.getByText('2 of 10 approved')).toBeInTheDocument();
      expect(screen.getByText('Owner User')).toBeInTheDocument();
      expect(screen.getByText('Approved Resident')).toBeInTheDocument();
      expect(screen.getByText('Pending Student')).toBeInTheDocument();
    });
  });

  it('allows owner to approve a pending member', async () => {
    renderComponent(true);

    await waitFor(() => {
      expect(screen.getByText('Pending Student')).toBeInTheDocument();
    });

    const approveBtn = screen.getByRole('button', { name: /Approve/i });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(mockApproveMember).toHaveBeenCalledWith('e83dc1941aa4', 'user-applicant-789');
      expect(screen.getByText('Member application approved successfully')).toBeInTheDocument();
    });
  });

  it('maps 409 CAP_REACHED on approve to "Member limit reached: ask an administrator to raise it"', async () => {
    const err = new ApiError(409, 'CAP_REACHED', 'Cap reached');
    (err as any).error = { code: 'CAP_REACHED' };
    mockApproveMember.mockRejectedValueOnce(err);

    renderComponent(true);

    await waitFor(() => {
      expect(screen.getByText('Pending Student')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Approve/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Member limit reached: ask an administrator to raise it')
      ).toBeInTheDocument();
    });
  });

  it('allows owner to reject a pending member', async () => {
    renderComponent(true);

    await waitFor(() => {
      expect(screen.getByText('Pending Student')).toBeInTheDocument();
    });

    const rejectBtn = screen.getByRole('button', { name: /Reject/i });
    fireEvent.click(rejectBtn);

    await waitFor(() => {
      expect(mockRejectMember).toHaveBeenCalledWith('e83dc1941aa4', 'user-applicant-789');
      expect(screen.getByText('Member application rejected')).toBeInTheDocument();
    });
  });

  it('shows confirmation dialog before removing an approved member, and owner cannot remove themselves', async () => {
    renderComponent(true);

    await waitFor(() => {
      expect(screen.getByText('Approved Resident')).toBeInTheDocument();
    });

    // Owner User row has "Owner" text and no Remove button
    // Approved Resident row has Remove button
    const removeBtns = screen.getAllByRole('button', { name: /Remove/i });
    expect(removeBtns).toHaveLength(1); // Only for resident, owner has none

    fireEvent.click(removeBtns[0]);

    // Confirmation dialog appears
    expect(screen.getByText('Remove Member')).toBeInTheDocument();
    expect(screen.getByText(/Are you sure you want to remove/)).toBeInTheDocument();

    const confirmBtn = screen.getByRole('button', { name: 'Confirm Remove' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockRemoveMember).toHaveBeenCalledWith('e83dc1941aa4', 'user-member-456');
      expect(screen.getByText('Member successfully removed from device')).toBeInTheDocument();
    });
  });

  it('rotates claim code, shows plaintext code ONCE in modal, and clears from memory on close without touching localStorage', async () => {
    renderComponent(true);

    const rotateBtn = screen.getByRole('button', { name: /Rotate Claim Code/i });
    fireEvent.click(rotateBtn);

    // Confirmation dialog appears
    expect(screen.getByText('Rotate Hardware Claim Code?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rotation' }));

    await waitFor(() => {
      expect(mockRotateClaimCode).toHaveBeenCalledWith('e83dc1941aa4');
      expect(screen.getByText('New Claim Code Generated')).toBeInTheDocument();
      expect(screen.getByText('8JFCH-A27ZJ')).toBeInTheDocument();
      expect(
        screen.getByText('This code cannot be shown again. It is stored only as a keyed hash in the database. Store it securely or give it to the authorized member.')
      ).toBeInTheDocument();
    });

    // Must never be saved to localStorage
    expect(localStorage.getItem('claimCode')).toBeNull();
    expect(localStorage.getItem('rotatedClaimCode')).toBeNull();

    // Close modal
    fireEvent.click(screen.getByRole('button', { name: 'I have saved this code' }));

    // Claim code is cleared from DOM
    await waitFor(() => {
      expect(screen.queryByText('8JFCH-A27ZJ')).not.toBeInTheDocument();
    });
  });

  it('renders read-only view with no member management buttons for non-owner members', async () => {
    renderComponent(false); // isOwner = false

    await waitFor(() => {
      expect(screen.getByText('Read Only')).toBeInTheDocument();
    });

    // No Rotate Claim Code button
    expect(screen.queryByRole('button', { name: /Rotate Claim Code/i })).not.toBeInTheDocument();
    // No Approve / Reject / Remove buttons
    expect(screen.queryByRole('button', { name: /Approve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reject/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/i })).not.toBeInTheDocument();
  });
});
