// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import axiosInstance, { authTransport } from '../config/axios';
import { authSession } from '../services/auth.service';
import { authStorage, newGeneration } from '../utils/authStorage';

const account = {
    firstName: 'Test',
    lastName: 'Registrant',
    email: 'test@example.test',
    password: 'SyntheticPassword123!',
};
const user = { id: 'test-user-id', email: account.email, firstName: account.firstName, lastName: account.lastName };
const tokens = { accessToken: 'access-token', refreshToken: 'refresh-token' };

function fillSignIn() {
    fireEvent.change(screen.getByRole('textbox', { name: /email address/i }), {
        target: { value: account.email },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: account.password } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
}

function renderRoute(path: string) {
    window.history.replaceState(null, '', path);
    render(<App />);
}

function fillRegistration(confirmPassword: string) {
    const fields = [
        [/^First Name/, account.firstName],
        [/^Last Name/, account.lastName],
        [/^Email Address/, account.email],
        [/^Password/, account.password],
        [/^Confirm Password/, confirmPassword],
    ] as const;
    for (const [label, value] of fields) {
        fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole('checkbox', { name: /agree to the terms/i }));
}

describe('authentication routes', () => {
    const originalAdapter = axiosInstance.defaults.adapter;
    const originalAuthAdapter = authTransport.defaults.adapter;
    const adapter = vi.fn<AxiosAdapter>();

    beforeEach(async () => {
        localStorage.clear();
        sessionStorage.clear();
        await authSession.restore();
        adapter.mockReset();
        adapter.mockImplementation(async (config) => ({
            config,
            data: { code: '', message: 'User created successfully', data: { value: 'test-user-id' } },
            headers: {},
            status: 201,
            statusText: 'Created',
        }));
        axiosInstance.defaults.adapter = adapter;
        authTransport.defaults.adapter = adapter;
    });

    afterEach(() => {
        cleanup();
        axiosInstance.defaults.adapter = originalAdapter;
        authTransport.defaults.adapter = originalAuthAdapter;
        localStorage.clear();
        sessionStorage.clear();
    });

    it('redirects a signed-out visitor from the home route to sign-in', async () => {
        renderRoute('/');

        await screen.findByRole('heading', { name: 'Sign In' });
        expect(window.location.pathname).toBe('/sign-in');
        expect(screen.queryByRole('heading', { name: 'Welcome to Dashboard' })).toBeNull();
        expect(adapter).not.toHaveBeenCalled();
    });

    it('shows a confirmation error before making a registration request', async () => {
        renderRoute('/sign-up');
        await screen.findByRole('heading', { name: 'Create Account' });
        fillRegistration('DifferentPassword123!');

        fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }));

        await screen.findByText('Passwords do not match');
        expect(adapter).not.toHaveBeenCalled();
    });

    it('submits a valid registration once and takes the user to sign-in', async () => {
        renderRoute('/sign-up');
        await screen.findByRole('heading', { name: 'Create Account' });
        fillRegistration(account.password);

        fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }));

        await screen.findByRole('heading', { name: 'Sign In' });
        expect(window.location.pathname).toBe('/sign-in');
        expect(adapter).toHaveBeenCalledTimes(1);
        const [request] = adapter.mock.calls[0];
        expect(new URL(axiosInstance.getUri(request)).pathname).toBe('/api/users');
        expect(request.method).toBe('post');
        expect(JSON.parse(request.data)).toEqual({ ...account, intent: 'register' });
    });

    it('shows a sign-in error after a transport failure and keeps the user signed out', async () => {
        adapter.mockRejectedValueOnce(new AxiosError('Synthetic transport failure', 'ERR_NETWORK'));
        renderRoute('/sign-in');
        await screen.findByRole('heading', { name: 'Sign In' });

        fillSignIn();

        await screen.findByText('Unable to sign in. Please try again.');
        expect(window.location.pathname).toBe('/sign-in');
        expect(authStorage.read()).toBeNull();
        expect(adapter).toHaveBeenCalledTimes(1);
    });

    it('signs in through the public form, opens the dashboard, and signs out the local session', async () => {
        adapter.mockImplementationOnce(async (config) => ({
            config, data: { data: { ...tokens, user } }, headers: {}, status: 200, statusText: 'OK',
        })).mockImplementationOnce(async (config) => ({
            config, data: undefined, headers: {}, status: 204, statusText: 'OK',
        }));
        renderRoute('/sign-in');
        await screen.findByRole('heading', { name: 'Sign In' });
        fillSignIn();
        await screen.findByRole('heading', { name: 'Welcome to Dashboard' });
        expect(authStorage.read()).toMatchObject(tokens);
        fireEvent.click(screen.getByRole('button', { name: 'Account' }));
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Logout' }));
        await screen.findByRole('heading', { name: 'Sign In' });
        expect(authStorage.read()).toBeNull();
        const logout = adapter.mock.calls[1][0];
        expect(logout.url).toBe('/auth/sign-out');
        expect(JSON.parse(logout.data)).toEqual({ refreshToken: tokens.refreshToken });
    });

    it('verifies a saved session before rendering protected content', async () => {
        authStorage.write({ generation: newGeneration(), ...tokens });
        adapter.mockImplementation(async (config) => ({
            config, data: { data: user }, headers: {}, status: 200, statusText: 'OK',
        }));
        renderRoute('/');
        expect(screen.queryByRole('heading', { name: 'Welcome to Dashboard' })).toBeNull();
        await screen.findByRole('heading', { name: 'Welcome to Dashboard' });
        const [config] = adapter.mock.calls[0];
        expect(config.url).toBe('/auth/session');
        expect(config.headers.get('Authorization')).toBe('Bearer access-token');
    });

    it('refreshes expired access during restoration and retries the session check once', async () => {
        authStorage.write({ generation: newGeneration(), ...tokens });
        adapter.mockImplementation(async (config) => {
            const reply = (data: unknown, status = 200) => ({
                config, data, status, statusText: '', headers: {},
            });
            if (config.headers.get('Authorization') === 'Bearer access-token') {
                throw new AxiosError('Expired', undefined, config, undefined, reply({}, 401));
            }
            if (config.url === '/auth/refresh-token') {
                return reply({ data: { accessToken: 'renewed', refreshToken: 'rotated' } });
            }
            return reply({ data: user });
        });
        renderRoute('/');
        await screen.findByRole('heading', { name: 'Welcome to Dashboard' });
        expect(adapter.mock.calls.map(([config]) => config.url)).toEqual([
            '/auth/session', '/auth/refresh-token', '/auth/session',
        ]);
        expect(authStorage.read()?.refreshToken).toBe('rotated');
    });

    it('offers a retry after a bootstrap service error while keeping protected content gated', async () => {
        authStorage.write({ generation: newGeneration(), ...tokens });
        adapter.mockRejectedValueOnce(new AxiosError('Network unavailable', 'ERR_NETWORK'));
        adapter.mockImplementation(async (config) => ({
            config, data: { data: user }, headers: {}, status: 200, statusText: 'OK',
        }));
        renderRoute('/');
        const retry = await screen.findByRole('button', { name: 'Try again' });
        expect(screen.queryByRole('heading', { name: 'Welcome to Dashboard' })).toBeNull();
        expect(authStorage.read()).toMatchObject(tokens);
        fireEvent.click(retry);
        await screen.findByRole('heading', { name: 'Welcome to Dashboard' });
        expect(adapter.mock.calls.map(([config]) => config.url)).toEqual(['/auth/session', '/auth/session']);
    });
});
