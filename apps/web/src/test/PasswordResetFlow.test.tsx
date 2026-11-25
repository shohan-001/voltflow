import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LoginPage } from '../pages/LoginPage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import * as AuthContextModule from '../context/AuthContext';

const supabaseMocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  onAuthStateChange: vi.fn(),
  getSession: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: supabaseMocks.resetPasswordForEmail,
      onAuthStateChange: supabaseMocks.onAuthStateChange,
      getSession: supabaseMocks.getSession,
      verifyOtp: supabaseMocks.verifyOtp,
      updateUser: supabaseMocks.updateUser,
      signOut: supabaseMocks.signOut,
    },
  },
}));

describe('Forgot & Reset Password Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');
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
    supabaseMocks.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    supabaseMocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    supabaseMocks.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('renders a "Forgot password?" link on the login page', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const forgotLink = screen.getByRole('link', { name: /Forgot password\?/i });
    expect(forgotLink).toHaveAttribute('href', '/forgot-password');
  });

  it('calls resetPasswordForEmail, shows generic anti-enumeration message even on error, and enforces 60s cooldown', async () => {
    vi.useFakeTimers();
    supabaseMocks.resetPasswordForEmail.mockRejectedValueOnce(new Error('User not found'));

    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('student@university.ac.lk'), {
      target: { value: 'Unknown@University.ac.lk' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    });

    expect(supabaseMocks.resetPasswordForEmail).toHaveBeenCalledWith(
      'unknown@university.ac.lk',
      { redirectTo: `${window.location.origin}/reset-password` }
    );
    expect(
      screen.getByText('If an account exists for that email, a reset link has been sent.')
    ).toBeInTheDocument();

    const cooldownBtn = screen.getByRole('button', { name: /Resend available in 60s/i });
    expect(cooldownBtn).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByRole('button', { name: /Send reset link/i })).not.toBeDisabled();
  });

  it('shows clear error banner when recovery link has expired or no session exists', async () => {
    window.history.replaceState({}, '', '/reset-password#error=access_denied&error_code=otp_expired');

    render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <ResetPasswordPage />
      </MemoryRouter>
    );

    expect(
      await screen.findByText('This password reset link has expired. Please request a new reset link.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Request a new reset link/i })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
  });

  it('handles PASSWORD_RECOVERY event, validates password rules, updates password, signs out others, and navigates to dashboard', async () => {
    let authCallback: ((event: string, session: any) => void) | null = null;
    supabaseMocks.onAuthStateChange.mockImplementation((cb: any) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    supabaseMocks.updateUser.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null });

    render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/" element={<div>Dashboard Target</div>} />
        </Routes>
      </MemoryRouter>
    );

    // Emit PASSWORD_RECOVERY synchronously
    act(() => {
      authCallback?.('PASSWORD_RECOVERY', { access_token: 'rec-token', user: { id: 'u1' } });
    });

    const newPwInput = await screen.findByLabelText('New password');
    const confirmPwInput = screen.getByLabelText('Confirm new password');

    // Mismatch check
    fireEvent.change(newPwInput, { target: { value: 'StrongPass123!' } });
    fireEvent.change(confirmPwInput, { target: { value: 'Mismatch123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
    expect(supabaseMocks.updateUser).not.toHaveBeenCalled();

    // >72 bytes check
    fireEvent.change(newPwInput, { target: { value: 'a'.repeat(73) } });
    fireEvent.change(confirmPwInput, { target: { value: 'a'.repeat(73) } });
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
    expect(await screen.findByText('Password cannot exceed 72 bytes.')).toBeInTheDocument();

    // Valid password update
    fireEvent.change(newPwInput, { target: { value: 'NewValidPass123!' } });
    fireEvent.change(confirmPwInput, { target: { value: 'NewValidPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    await waitFor(() => {
      expect(supabaseMocks.updateUser).toHaveBeenCalledWith({ password: 'NewValidPass123!' });
    });
    expect(supabaseMocks.signOut).toHaveBeenCalledWith({ scope: 'others' });
    expect(
      await screen.findByText('Password updated successfully. Redirecting to your dashboard...')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Go to dashboard/i }));
    expect(await screen.findByText('Dashboard Target')).toBeInTheDocument();
  });

  it('verifies token_hash recovery link via verifyOtp and shows error if expired', async () => {
    window.history.replaceState({}, '', '/reset-password?token_hash=abc123hash&type=recovery');
    supabaseMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: { access_token: 'otp-session' }, user: { id: 'u1' } },
      error: null,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/reset-password?token_hash=abc123hash&type=recovery']}>
        <ResetPasswordPage />
      </MemoryRouter>
    );

    expect(await screen.findByLabelText('New password')).toBeInTheDocument();
    expect(supabaseMocks.verifyOtp).toHaveBeenCalledWith({
      token_hash: 'abc123hash',
      type: 'recovery',
    });
    unmount();

    supabaseMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { message: 'Token has expired or is invalid' },
    });

    render(
      <MemoryRouter initialEntries={['/reset-password?token_hash=badhash&type=recovery']}>
        <ResetPasswordPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Token has expired or is invalid')).toBeInTheDocument();
  });
});
