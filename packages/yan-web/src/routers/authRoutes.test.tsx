// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import axiosInstance from '../config/axios';
import { authStorage } from '../utils/authStorage';

const account = {
    firstName: 'Test',
    lastName: 'Registrant',
    email: 'test@example.test',
    password: 'SyntheticPassword123!',
};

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
    const adapter = vi.fn<AxiosAdapter>();

    beforeEach(() => {
        localStorage.clear();
        adapter.mockReset();
        adapter.mockImplementation(async (config) => ({
            config,
            data: { code: '', message: 'User created successfully', data: { value: 'test-user-id' } },
            headers: {},
            status: 201,
            statusText: 'Created',
        }));
        axiosInstance.defaults.adapter = adapter;
    });

    afterEach(() => {
        cleanup();
        axiosInstance.defaults.adapter = originalAdapter;
        localStorage.clear();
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
        fillRegistration('DifferentPassword123!');

        fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }));

        await screen.findByText('Passwords do not match');
        expect(adapter).not.toHaveBeenCalled();
    });

    it('submits a valid registration once and takes the user to sign-in', async () => {
        renderRoute('/sign-up');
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

        fireEvent.change(screen.getByRole('textbox', { name: /email address/i }), {
            target: { value: account.email },
        });
        fireEvent.change(screen.getByLabelText(/password/i), { target: { value: account.password } });
        fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

        await screen.findByText('Sign in failed!');
        expect(window.location.pathname).toBe('/sign-in');
        expect(authStorage.getAccessToken()).toBeNull();
        expect(authStorage.getRefreshToken()).toBeNull();
        expect(adapter).toHaveBeenCalledTimes(1);
    });
});
