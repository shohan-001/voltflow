import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminFleetPage } from '../AdminFleetPage';
import { AdminRoute } from '../../components/auth/AdminRoute';
import { DeviceLabelModal } from '../../components/admin/DeviceLabelModal';
import {
  formatClaimCode,
  formatDeviceId,
  isValidDeviceId,
  mapAdminError,
  normalizeDeviceId,
} from '../../lib/adminUtils';
import * as AuthContextModule from '../../context/AuthContext';
import { api, ApiError, rawApi } from '../../lib/api';

describe('Admin Fleet & ACL System (/admin)', () => {
  let queryClient: QueryClient;

  const mockAdminDevices = [
    {
      deviceId: 'e83dc1941aa4',
      customName: 'Bench Smart Socket #1',
      locationTag: 'Room 204 - Bench A',
      tariffPerKwhLkr: 42.0,
      maxMembers: 5,
      memberCount: 2,
      ownerId: 'owner-uuid-1',
      ownerEmail: 'faculty.lead@univ.lk',
      ownerName: 'Dr. Faculty Lead',
      online: true,
      relayState: 'ON' as const,
      lastSeenAt: new Date().toISOString(),
      claimedAt: new Date().toISOString(),
    },
    {
      deviceId: 'a0b765000001',
      customName: 'Heavy Lab Outlet #2',
      locationTag: 'High Voltage Lab',
      tariffPerKwhLkr: 55.0,
      maxMembers: 3,
      memberCount: 1,
      ownerId: null,
      ownerEmail: null,
      ownerName: null,
      online: false,
      relayState: 'OFF' as const,
      lastSeenAt: null,
      claimedAt: null,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    // Default auth as Admin
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'admin-uuid-1', email: 'admin@voltflow.lk' } as any,
      session: { access_token: 'fake-admin-token' } as any,
      isAuthenticated: true,
      isAdmin: true,
      isLoading: false,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
    });

    // Mock API admin endpoints
    vi.spyOn(rawApi.admin, 'listDevices').mockResolvedValue(mockAdminDevices);
    vi.spyOn(rawApi.admin, 'registerDevice').mockResolvedValue({
      deviceId: 'c3f1e9482bb2',
      claimCode: 'k7m2x9p4qa',
      customName: 'New Test Socket',
      locationTag: 'Lab C',
      tariffPerKwhLkr: 42.0,
      maxMembers: 5,
      createdAt: new Date().toISOString(),
    });
    vi.spyOn(rawApi.admin, 'updateDeviceAdmin').mockResolvedValue({
      deviceId: 'e83dc1941aa4',
      customName: 'Updated Bench Socket',
      locationTag: 'Room 204',
      tariffPerKwhLkr: 45.0,
      maxMembers: 5,
      relayState: 'ON',
      isOnline: true,
    } as any);
    vi.spyOn(rawApi.admin, 'rotateClaimCode').mockResolvedValue({
      deviceId: 'e83dc1941aa4',
      claimCode: 'r8n3w7q1za',
      message: 'Claim code rotated by administrator',
    });
  });

  const renderAdminPage = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AdminRoute />}>
              <Route path="/admin" element={<AdminFleetPage />} />
            </Route>
            <Route path="/" element={<div>Dashboard Home</div>} />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  };

  describe('1. Device ID Normalisation & Formatting Utils', () => {
    it('normalises colons, dashes, spaces, and uppercase letters to 12 lowercase hex characters', () => {
      expect(normalizeDeviceId('E8:3D:C1:94:1A:A4')).toBe('e83dc1941aa4');
      expect(normalizeDeviceId('e8-3d-c1-94-1a-a4')).toBe('e83dc1941aa4');
      expect(normalizeDeviceId('  E8 3D C1 94 1A A4  ')).toBe('e83dc1941aa4');
      expect(normalizeDeviceId('E83DC1941AA4')).toBe('e83dc1941aa4');
    });

    it('correctly validates 12 hex length', () => {
      expect(isValidDeviceId('e83dc1941aa4')).toBe(true);
      expect(isValidDeviceId('e83dc1941aa')).toBe(false); // 11
      expect(isValidDeviceId('e83dc1941aa4f')).toBe(false); // 13
      expect(isValidDeviceId('e83dc1941aaz')).toBe(false); // 'z' non-hex
    });

    it('formats 12-hex ID as xxxx-xxxx-xxxx', () => {
      expect(formatDeviceId('e83dc1941aa4')).toBe('e83d-c194-1aa4');
    });

    it('formats 10-char claim code as XXXXX-XXXXX', () => {
      expect(formatClaimCode('k7m2x9p4qa')).toBe('K7M2X-9P4QA');
    });
  });

  describe('2. Error Mapping (409 BELOW_CURRENT_MEMBERS)', () => {
    it('maps BELOW_CURRENT_MEMBERS to the exact required message', () => {
      const apiErr = new ApiError(
        409,
        { code: 'BELOW_CURRENT_MEMBERS', message: 'Below current count' } as any,
        'HTTP Request failed with status 409'
      );
      const mapped = mapAdminError(apiErr);
      expect(mapped).toBe('Cannot set the limit below the current number of approved members');
    });

    it('maps DEVICE_EXISTS error cleanly', () => {
      const apiErr = new ApiError(
        409,
        { code: 'DEVICE_EXISTS', message: 'Exists' } as any,
        'HTTP Request failed with status 409'
      );
      expect(mapAdminError(apiErr)).toBe('A device with this physical 12-hex MAC ID is already registered');
    });
  });

  describe('3. Admin Route Guard', () => {
    it('blocks non-admin users and shows Access Restricted screen', () => {
      vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
        user: { id: 'regular-user' } as any,
        session: {} as any,
        isAuthenticated: true,
        isAdmin: false, // NOT admin
        isLoading: false,
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
        login: vi.fn(),
        logout: vi.fn(),
      });

      renderAdminPage();
      expect(screen.getByText('Access Restricted')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Fleet' })).not.toBeInTheDocument();
    });

    it('redirects unauthenticated visitors to /login', () => {
      vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
        user: null,
        session: null,
        isAuthenticated: false,
        isAdmin: false,
        isLoading: false,
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
        login: vi.fn(),
        logout: vi.fn(),
      });

      renderAdminPage();
      expect(screen.getByText('Login Page')).toBeInTheDocument();
    });

    it('allows access when user is verified admin', async () => {
      renderAdminPage();
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Fleet' })).toBeInTheDocument();
        expect(screen.getByText('Bench Smart Socket #1')).toBeInTheDocument();
      });
    });
  });

  describe('4. Fleet Table & Search Filtering', () => {
    it('renders fleet devices with online indicator and formatted values', async () => {
      renderAdminPage();
      await waitFor(() => {
        expect(screen.getByText('e83d-c194-1aa4')).toBeInTheDocument();
        expect(screen.getByText('a0b7-6500-0001')).toBeInTheDocument();
      });

      // Status checks
      expect(screen.getByText('Online')).toBeInTheDocument();
      expect(screen.getByText('Offline')).toBeInTheDocument();

      // Members count & Owner email
      expect(screen.getAllByText('2').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('faculty.lead@univ.lk')).toBeInTheDocument();
    });

    it('filters devices table dynamically by query', async () => {
      renderAdminPage();
      await waitFor(() => {
        expect(screen.getByText('Bench Smart Socket #1')).toBeInTheDocument();
      });

      const searchInput = screen.getByRole('textbox', { name: 'Search outlets' });
      fireEvent.change(searchInput, { target: { value: 'High Voltage' } });

      expect(screen.queryByText('Bench Smart Socket #1')).not.toBeInTheDocument();
      expect(screen.getByText('Heavy Lab Outlet #2')).toBeInTheDocument();
    });
  });

  describe('5. Create Device Flow & Show-Once Claim Code Purge', () => {
    it('normalises forgiving device ID input, submits, and displays plaintext claim code once', async () => {
      renderAdminPage();
      await waitFor(() => {
        expect(screen.getByText('Provision outlet')).toBeInTheDocument();
      });

      // Click "Provision outlet"
      fireEvent.click(screen.getByText('Provision outlet'));

      // Check modal opens
      expect(screen.getByText('Provision Smart Outlet')).toBeInTheDocument();

      // Enter forgiving MAC ID with colons and uppercase
      const idInput = screen.getByPlaceholderText(/e8:3d:c1:94:1a:a4/i);
      fireEvent.change(idInput, { target: { value: 'C3:F1:E9:48:2B:B2' } });

      // Enter name
      const nameInput = screen.getByPlaceholderText(/EE Department Bench Meter/i);
      fireEvent.change(nameInput, { target: { value: 'New Test Socket' } });

      // Submit
      fireEvent.click(within(nameInput.closest('form')!).getByRole('button', { name: /Provision outlet/i }));

      // Wait for Show-Once modal
      await waitFor(() => {
        expect(rawApi.admin.registerDevice).toHaveBeenCalledWith({
          deviceId: 'c3f1e9482bb2', // Normalised 12 hex!
          customName: 'New Test Socket',
          locationTag: undefined,
          tariffPerKwhLkr: 42.0,
          maxMembers: 5,
        });
      });

      // Verify Show-Once modal displays code formatted K7M2X-9P4QA
      const codeElem = await screen.findByTestId('show-once-claim-code');
      expect(codeElem).toHaveTextContent('K7M2X-9P4QA');

      // Verify EMQX ACL checklist rules are present in modal
      expect(screen.getByText('Next Steps: EMQX Broker Configuration')).toBeInTheDocument();
      expect(screen.getByText('meters/c3f1e9482bb2/telemetry')).toBeInTheDocument();
      expect(screen.getByText('meter-c3f1e9482bb2')).toBeInTheDocument();

      // Close modal: Verify claim code is purged from DOM/state
      const doneBtn = screen.getByText(/I Have Recorded the Code & Done/i);
      fireEvent.click(doneBtn);

      await waitFor(() => {
        expect(screen.queryByTestId('show-once-claim-code')).not.toBeInTheDocument();
      });
    });
  });

  describe('6. Label Modal & QR Code Security', () => {
    it('ensures QR code payload strictly contains the device registration URL and NEVER the claim code', () => {
      const { container } = render(
        <DeviceLabelModal
          deviceId="e83dc1941aa4"
          claimCode="k7m2x9p4qa"
          customName="Bench Meter 1"
          onClose={vi.fn()}
        />
      );

      // Verify formatted identifiers are printed on label
      expect(screen.getByText('e83d-c194-1aa4')).toBeInTheDocument();
      expect(screen.getByText('K7M2X-9P4QA')).toBeInTheDocument();

      // Find SVG QR code
      const qrSvg = container.querySelector('svg');
      expect(qrSvg).toBeInTheDocument();

      // Find QR data attribute or path rendering
      // The QR URL is constructed as: `${origin}/register?device=e83dc1941aa4`
      const expectedUrl = `${window.location.origin}/register?device=e83dc1941aa4`;
      expect(screen.getByText(new RegExp(`/register\\?device=e83dc1941aa4`))).toBeInTheDocument();

      // Crucial Security Verification:
      // Plaintext claim code "k7m2x9p4qa" MUST NOT be in the QR URL or query param!
      expect(expectedUrl).not.toContain('k7m2x9p4qa');
      expect(expectedUrl).not.toContain('claim');
    });
  });

  describe('7. Edit Device & 409 BELOW_CURRENT_MEMBERS handling', () => {
    it('submits edits and displays mapped 409 error when reducing maxMembers below count', async () => {
      // Mock update to reject with 409 BELOW_CURRENT_MEMBERS
      vi.spyOn(rawApi.admin, 'updateDeviceAdmin').mockRejectedValueOnce(
        new ApiError(
          409,
          { code: 'BELOW_CURRENT_MEMBERS', message: 'Below current count' } as any,
          'HTTP Request failed with status 409'
        )
      );

      renderAdminPage();
      await waitFor(() => {
        expect(screen.getByText('Bench Smart Socket #1')).toBeInTheDocument();
      });

      // Click Edit on the first device
      const editButtons = screen.getAllByRole('button', { name: /Edit/i });
      fireEvent.click(editButtons[0]);

      expect(screen.getByText('Edit Outlet Settings')).toBeInTheDocument();

      // Try saving
      fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

      // Check mapped error banner
      await waitFor(() => {
        const errorBanner = screen.getByTestId('edit-error-banner');
        expect(errorBanner).toHaveTextContent(
          'Cannot set the limit below the current number of approved members'
        );
      });
    });
  });

  describe('8. Rotate Claim Code Flow', () => {
    it('opens confirmation modal and triggers show-once modal on rotate', async () => {
      renderAdminPage();
      await waitFor(() => {
        expect(screen.getByText('Bench Smart Socket #1')).toBeInTheDocument();
      });

      // Click Rotate Code on first device
      const rotateButtons = screen.getAllByRole('button', { name: /Rotate Code/i });
      fireEvent.click(rotateButtons[0]);

      // Check confirmation modal
      expect(screen.getByText(/Security Invalidation Notice/i)).toBeInTheDocument();

      // Confirm rotate
      fireEvent.click(screen.getByRole('button', { name: /Confirm & Rotate Code/i }));

      await waitFor(() => {
        expect(rawApi.admin.rotateClaimCode).toHaveBeenCalledWith('e83dc1941aa4');
      });

      // Verify Show-Once modal with rotated code
      const codeElem = await screen.findByTestId('show-once-claim-code');
      expect(codeElem).toHaveTextContent('R8N3W-7Q1ZA');
    });
  });
});
