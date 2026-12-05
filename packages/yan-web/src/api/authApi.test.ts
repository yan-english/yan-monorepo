import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authTransport } from '../config/axios';
import { authFormError, refreshToken, signIn, signOut, signUp } from './authApi';

const credentials = { email: 'test@example.test', password: 'SyntheticPassword123' };
const tokens = { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' };
const user = { id: 'test-id', email: credentials.email, firstName: null, lastName: null };

describe('auth API requests', () => {
    const adapter = vi.fn<AxiosAdapter>();
    const original = authTransport.defaults.adapter;
    const reply = (config: InternalAxiosRequestConfig, data: unknown, status = 200) => ({
        config, data, status, statusText: '', headers: {},
    });

    beforeEach(() => {
        adapter.mockReset();
        authTransport.defaults.adapter = adapter;
    });

    afterEach(() => { authTransport.defaults.adapter = original; });

    it('sends marked registration with names and ignores caller-supplied roles', async () => {
        const fields = { ...credentials, firstName: 'Test', lastName: 'Registrant' };
        const input = { ...fields, roles: ['Admin'], roleId: 'extra-role', intent: 'invalid' };
        adapter.mockImplementation(async (config) => reply(config, { data: { value: 'new-id' } }, 201));
        await expect(signUp(input)).resolves.toBe('new-id');
        const [config] = adapter.mock.calls[0];
        expect(authTransport.getUri(config)).toMatch(/\/api\/users$/);
        expect(config.method).toBe('post');
        expect(JSON.parse(config.data)).toEqual({ ...fields, intent: 'register' });
        expect(config.headers.get('Authorization')).toBeUndefined();
    });

    it('maps the login and refresh envelopes and sends no bearer on auth commands', async () => {
        adapter.mockImplementation(async (config) => reply(config, { data: { ...tokens, user } }));
        await expect(signIn(credentials.email, credentials.password)).resolves.toEqual({ ...tokens, user });
        await expect(refreshToken(tokens.refreshToken)).resolves.toEqual(tokens);
        const [login, renewal] = adapter.mock.calls.map(([config]) => config);
        expect(login.url).toBe('/auth/login');
        expect(JSON.parse(login.data)).toEqual(credentials);
        expect(renewal.url).toBe('/auth/refresh-token');
        expect(JSON.parse(renewal.data)).toEqual({ refreshToken: tokens.refreshToken });
        expect(login.headers.get('Authorization')).toBeUndefined();
        expect(renewal.headers.get('Authorization')).toBeUndefined();
    });

    it('requires a confirmed sign-out status', async () => {
        adapter.mockImplementationOnce(async (config) => reply(config, undefined, 204));
        await expect(signOut(tokens.refreshToken)).resolves.toBeUndefined();
        const [config] = adapter.mock.calls[0];
        expect(config.url).toBe('/auth/sign-out');
        expect(JSON.parse(config.data)).toEqual({ refreshToken: tokens.refreshToken });
        adapter.mockImplementationOnce(async (request) => reply(request, 'unexpected'));
        await expect(signOut(tokens.refreshToken)).rejects.toThrow('could not be confirmed');
    });

    it('rejects malformed data and sends only one request for a rejected login', async () => {
        adapter.mockImplementationOnce(async (config) => reply(config, { tokens }));
        await expect(refreshToken(tokens.refreshToken)).rejects.toThrow('Invalid token response');
        const failure = new AxiosError('private transport detail', 'ERR_NETWORK');
        adapter.mockRejectedValueOnce(failure);
        await expect(signIn(credentials.email, credentials.password)).rejects.toBe(failure);
        expect(adapter).toHaveBeenCalledTimes(2);
        expect(authFormError(failure, 'sign-in')).toBe('Unable to sign in. Please try again.');
    });
});
