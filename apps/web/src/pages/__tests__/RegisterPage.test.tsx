import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RegisterPage } from '../RegisterPage';
import { api, ApiError } from '../../lib/api';
import * as AuthContextModule from '../../context/AuthContext';

describe('RegisterPage Error Handling and State Retention', () => {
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

  const fillForm = (overrides: Partial<{ name: string; email: string; pass: string; devId: string; code: string }> = {}) => {
    fireEvent.change(screen.getByPlaceholderText('Kasun Perera'), {
      target: { value: overrides.name ?? 'Kasun Perera' },
    });
    fireEvent.change(screen.getByPlaceholderText('student@university.ac.lk'), {
      target: { value: overrides.email ?? 'kasun@test.lk' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), {
      target: { value: overrides.pass ?? 'Password123!' },
    });
    fireEvent.change(screen.getByPlaceholderText('a0b7651234ab'), {
      target: { value: overrides.devId ?? 'aabbccddeeff' },
    });
    fireEvent.change(screen.getByPlaceholderText('ABCDE-FGHJK'), {
      target: { value: overrides.code ?? '23456-789AB' },
    });
  };

  it('keeps fullName, email, and password after failed attempt, and clears claim code on 401', async () => {
    vi.spyOn(api.auth, 'register').mockRejectedValueOnce(
      new ApiError(
        401,
        { code: 'INVALID_CREDENTIALS', message: 'Invalid device ID or claim code' } as any,
        'Invalid device ID or claim code'
      )
    );

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /Complete Registration/i }));

    await waitFor(() => {
      expect(screen.getByText('Invalid device ID or claim code')).toBeInTheDocument();
    });

    // Name, email, password are kept!
    expect((screen.getByPlaceholderText('Kasun Perera') as HTMLInputElement).value).toBe('Kasun Perera');
    expect((screen.getByPlaceholderText('student@university.ac.lk') as HTMLInputElement).value).toBe('kasun@test.lk');
    expect((screen.getByPlaceholderText('••••••••') as HTMLInputElement).value).toBe('Password123!');
    // Claim code is cleared on 401!
    expect((screen.getByPlaceholderText('ABCDE-FGHJK') as HTMLInputElement).value).toBe('');
  });

  it('shows duplicate email error on USER_ALREADY_EXISTS and keeps credentials', async () => {
    vi.spyOn(api.auth, 'register').mockRejectedValueOnce(
      new ApiError(
        409,
        { code: 'USER_ALREADY_EXISTS', message: 'User already exists' } as any,
        'User already exists'
      )
    );

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /Complete Registration/i }));

    await waitFor(() => {
      expect(screen.getByText('A user with this email address is already registered.')).toBeInTheDocument();
    });

    // Form inputs kept, claim code NOT cleared on 409
    expect((screen.getByPlaceholderText('Kasun Perera') as HTMLInputElement).value).toBe('Kasun Perera');
    expect((screen.getByPlaceholderText('ABCDE-FGHJK') as HTMLInputElement).value).toBe('23456-789AB');
    expect(screen.getByText('Sign in to your existing account')).toBeInTheDocument();
  });

  it('shows pending limit reached message on PENDING_LIMIT_REACHED', async () => {
    vi.spyOn(api.auth, 'register').mockRejectedValueOnce(
      new ApiError(
        409,
        { code: 'PENDING_LIMIT_REACHED', message: 'Limit reached' } as any,
        'Limit reached'
      )
    );

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /Complete Registration/i }));

    await waitFor(() => {
      expect(screen.getByText('The device owner has too many pending requests.')).toBeInTheDocument();
    });
  });

  it('shows rate limit error on 429 RATE_LIMIT_EXCEEDED', async () => {
    vi.spyOn(api.auth, 'register').mockRejectedValueOnce(
      new ApiError(
        429,
        { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many attempts' } as any,
        'Too many attempts'
      )
    );

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /Complete Registration/i }));

    await waitFor(() => {
      expect(screen.getByText('Too many attempts, try again later')).toBeInTheDocument();
    });
  });

  it('shows network connection failure message on fetch error', async () => {
    vi.spyOn(api.auth, 'register').mockRejectedValueOnce(
      new Error('Failed to fetch')
    );

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /Complete Registration/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Network connection failure. Please check your internet connection and try again.')
      ).toBeInTheDocument();
    });
  });

  it('clears all fields on successful registration and handles auto sign-in failure with clear link', async () => {
    vi.spyOn(api.auth, 'register').mockResolvedValueOnce({
      userId: 'usr-1',
      status: 'owner',
    } as any);

    signInWithPasswordMock.mockResolvedValueOnce({
      error: new Error('Invalid session grant'),
    });

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /Complete Registration/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Registration was successful, but automatic sign-in failed/i)
      ).toBeInTheDocument();
      expect(screen.getByText('Proceed to login')).toBeInTheDocument();
    });

    // Everything was cleared
    expect((screen.getByPlaceholderText('Kasun Perera') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('student@university.ac.lk') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('••••••••') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('a0b7651234ab') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('ABCDE-FGHJK') as HTMLInputElement).value).toBe('');
  });
});
