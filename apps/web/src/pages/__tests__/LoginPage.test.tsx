import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { LoginPage } from '../LoginPage';
import * as AuthContextModule from '../../context/AuthContext';

describe('LoginPage Error Handling and Redirects', () => {
  const signInWithPasswordMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: null,
      session: null,
      isAuthenticated: false,
      isAdmin: false,
      isLoading: false,
      signInWithPassword: signInWithPasswordMock,
      signOut: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
    });
  });

  const fillAndSubmit = (email = 'user@example.com', password = 'password123') => {
    fireEvent.change(screen.getByPlaceholderText('student@university.ac.lk'), {
      target: { value: email },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), {
      target: { value: password },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));
  };

  it('shows generic "Incorrect email or password" on invalid credentials', async () => {
    signInWithPasswordMock.mockResolvedValueOnce({
      error: new Error('Invalid login credentials'),
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fillAndSubmit();

    await waitFor(() => {
      expect(screen.getByText('Incorrect email or password')).toBeInTheDocument();
    });
  });

  it('shows distinct message on rate limiting', async () => {
    signInWithPasswordMock.mockResolvedValueOnce({
      error: new Error('Too many requests, rate limit exceeded'),
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fillAndSubmit();

    await waitFor(() => {
      expect(
        screen.getByText('Too many failed sign-in attempts. Please wait a moment and try again.')
      ).toBeInTheDocument();
    });
  });

  it('shows distinct message on network failure', async () => {
    signInWithPasswordMock.mockResolvedValueOnce({
      error: new Error('Failed to fetch'),
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fillAndSubmit();

    await waitFor(() => {
      expect(
        screen.getByText('Network error: Unable to connect to authentication server. Please check your connection.')
      ).toBeInTheDocument();
    });
  });

  it('redirects to the page the user came from (state.from) after successful login', async () => {
    signInWithPasswordMock.mockResolvedValueOnce({ error: null });

    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: { pathname: '/reports' } } }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/reports" element={<div>Reports Page Target</div>} />
        </Routes>
      </MemoryRouter>
    );

    fillAndSubmit();

    await waitFor(() => {
      expect(screen.getByText('Reports Page Target')).toBeInTheDocument();
    });
  });

  it('disables submit button and shows loading state while authenticating', async () => {
    let resolveLogin: any;
    signInWithPasswordMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        })
    );

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fillAndSubmit();

    const submitBtn = screen.getByRole('button', { name: /Authenticating.../i });
    expect(submitBtn).toBeDisabled();

    // Finish login with error so we stay on page
    resolveLogin({ error: new Error('Invalid login credentials') });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sign In/i })).not.toBeDisabled();
    });
  });
});
