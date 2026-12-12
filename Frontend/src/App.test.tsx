import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { App, queryClient } from './App';
import { mockRoutes } from './test/utils';

const NOT_LOGGED_IN = { status: 401, body: { success: false, error: { code: 'UNAUTHORIZED', message: 'Please log in.' } } };
const LOGGED_IN = { status: 200, body: { success: true, data: { user: { id: 'u1', email: 'priya@example.com' } } } };

afterEach(() => {
  vi.unstubAllGlobals();
  // The app keeps one query cache for its whole life; start every test logged out.
  queryClient.clear();
});

describe('App login gate', () => {
  it('starts on the upload page with Upload as the current step once logged in', async () => {
    mockRoutes({ 'GET /auth/me': [LOGGED_IN] });
    render(<App />);
    const steps = await screen.findByRole('list', { name: 'Progress' });
    expect(steps).toHaveTextContent('Upload');
    expect(steps).toHaveTextContent('Review');
    expect(steps).toHaveTextContent('Explanation');
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Upload');
    expect(screen.getByLabelText(/choose your lab report/i)).toBeInTheDocument();
  });

  it('shows the login page when nobody is logged in', async () => {
    mockRoutes({ 'GET /auth/me': [NOT_LOGGED_IN] });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/choose your lab report/i)).not.toBeInTheDocument();
  });

  it('opens the upload page after logging in, and goes back to the login page after logging out', async () => {
    mockRoutes({
      'GET /auth/me': [NOT_LOGGED_IN],
      'POST /auth/login': [LOGGED_IN],
      'POST /auth/logout': [{ status: 200, body: { success: true, data: null } }],
    });
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Email'), 'priya@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'a-good-password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByLabelText(/choose your lab report/i)).toBeInTheDocument();
    expect(screen.getByText('priya@example.com')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });
});
