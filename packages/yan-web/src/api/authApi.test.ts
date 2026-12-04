import type { AxiosHeaderValue } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosInstance from '../config/axios';
import { AuthService } from '../services/auth.service';
import { authStorage } from '../utils/authStorage';
import { signIn, signUp } from './authApi';

describe('auth requests and token storage', () => {
    const credentials = { email: 'test@example.test', password: 'SyntheticPassword123' };
    const tokens = { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' };
    const data = { code: 'synthetic-response' };
    const originalAdapter = axiosInstance.defaults.adapter;
    let requests: {
        method: string | undefined;
        path: string;
        body: unknown;
        authorization: AxiosHeaderValue | undefined;
    }[];

    beforeEach(() => {
        const storage = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => storage.set(key, value),
            removeItem: (key: string) => storage.delete(key),
        });

        requests = [];
        axiosInstance.defaults.adapter = async (config) => {
            requests.push({
                method: config.method,
                path: new URL(axiosInstance.getUri(config)).pathname,
                body: JSON.parse(config.data),
                authorization: config.headers.get('Authorization'),
            });
            return { config, data, status: 200, statusText: 'OK', headers: {} };
        };
    });

    afterEach(() => {
        axiosInstance.defaults.adapter = originalAdapter;
        vi.unstubAllGlobals();
    });

    it.each([
        ['auth API', signUp],
        ['auth service', AuthService.signUp.bind(AuthService)],
    ])('sends marked registration without role fields through the %s', async (_entry, register) => {
        const fields = { ...credentials, firstName: 'Test', lastName: 'Registrant' };
        const input = { ...fields, roles: ['Admin'], roleId: 'extra-role', intent: 'invalid' };

        await register(input);

        expect(requests).toEqual([{
            method: 'post',
            path: '/api/users',
            body: { ...fields, intent: 'register' },
            authorization: undefined,
        }]);
    });

    it('sends a signed-out user’s credentials to the login endpoint', async () => {
        await expect(signIn(credentials.email, credentials.password)).resolves.toEqual(data);

        expect(requests).toEqual([{
            method: 'post',
            path: '/api/auth/login',
            body: credentials,
            authorization: undefined,
        }]);
    });

    it('propagates a sign-in transport error without a second request', async () => {
        const failure = new Error('synthetic transport failure');
        const adapter = vi.fn().mockRejectedValue(failure);
        axiosInstance.defaults.adapter = adapter;

        await expect(signIn(credentials.email, credentials.password)).rejects.toBe(failure);
        expect(adapter).toHaveBeenCalledTimes(1);
    });

    it('attaches the stored access token as the bearer credential', async () => {
        authStorage.setTokens(tokens);

        await signIn(credentials.email, credentials.password);

        expect(requests).toHaveLength(1);
        expect(requests[0].authorization).toBe(`Bearer ${tokens.accessToken}`);
    });

    it('clears both auth tokens and keeps unrelated storage entries', async () => {
        localStorage.setItem('draft', 'keep');
        authStorage.setTokens(tokens);
        expect(authStorage.getAccessToken()).toBe(tokens.accessToken);
        expect(authStorage.getRefreshToken()).toBe(tokens.refreshToken);

        authStorage.clearTokens();

        expect(authStorage.getAccessToken()).toBeNull();
        expect(authStorage.getRefreshToken()).toBeNull();
        expect(localStorage.getItem('draft')).toBe('keep');
        await signIn(credentials.email, credentials.password);
        expect(requests[0].authorization).toBeUndefined();
    });
});
