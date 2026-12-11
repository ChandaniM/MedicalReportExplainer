import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { mockFetch, renderWithQuery } from '../../test/utils';
import { AuthPage } from './AuthPage';

const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Password');

afterEach(() => vi.unstubAllGlobals());

describe('AuthPage', () => {
  it('shows field errors and sends nothing when the email or password is invalid', async () => {
    const fetchMock = mockFetch({ status: 200, body: {} });
    renderWithQuery(<AuthPage />);
    await userEvent.type(email(), 'not-an-email');
    await userEvent.type(password(), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs in with the cookie sent along, and shows the backend message for a wrong password', async () => {
    const fetchMock = mockFetch({ status: 401, body: { success: false, error: { code: 'INVALID_LOGIN', message: 'Email or password is wrong.' } } });
    renderWithQuery(<AuthPage />);
    await userEvent.type(email(), 'priya@example.com');
    await userEvent.type(password(), 'a-good-password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api.test/api/v1/auth/login');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(init.body as string)).toEqual({ email: 'priya@example.com', password: 'a-good-password' });
  });

  it('switches to sign up and sends the details to the sign-up endpoint', async () => {
    const fetchMock = mockFetch({ status: 201, body: { success: true, data: { user: { id: 'u1', email: 'new@example.com' } } } });
    renderWithQuery(<AuthPage />);
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();

    await userEvent.type(email(), 'new@example.com');
    await userEvent.type(password(), 'a-good-password');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('http://api.test/api/v1/auth/signup');
  });
});
