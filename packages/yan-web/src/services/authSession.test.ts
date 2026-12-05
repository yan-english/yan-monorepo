import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosInstance, { authTransport } from '../config/axios';
import { authStorage } from '../utils/authStorage';
import { authSession } from './auth.service';

const old = { generation: 'first-login', accessToken: 'old-access', refreshToken: 'old-refresh' };
const renewed = { accessToken: 'new-access', refreshToken: 'new-refresh' };

function memoryStorage() {
    const values = new Map<string, string>();
    return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); },
    };
}

function response(config: InternalAxiosRequestConfig, data: unknown = {}, status = 200) {
    return { config, data, status, statusText: '', headers: {} };
}

function rejectStatus(config: InternalAxiosRequestConfig, status = 401): never {
    throw new AxiosError('synthetic auth rejection', undefined, config, undefined, response(config, {}, status));
}

function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => { resolve = done; });
    return { promise, resolve };
}

describe('browser session coordination', () => {
    const api = vi.fn<AxiosAdapter>();
    const auth = vi.fn<AxiosAdapter>();
    const original = axiosInstance.defaults.adapter;
    const originalAuth = authTransport.defaults.adapter;

    beforeEach(async () => {
        vi.stubGlobal('sessionStorage', memoryStorage());
        vi.stubGlobal('localStorage', memoryStorage());
        vi.stubGlobal('navigator', {});
        axiosInstance.defaults.adapter = api;
        authTransport.defaults.adapter = auth;
        api.mockReset();
        auth.mockReset();
        await authSession.restore();
        authStorage.write(old);
    });

    afterEach(() => {
        axiosInstance.defaults.adapter = original;
        authTransport.defaults.adapter = originalAuth;
        vi.unstubAllGlobals();
    });

    it('migrates only complete legacy pairs, clears auth keys, and leaves other storage alone', () => {
        authStorage.clear(old.generation);
        localStorage.setItem('draft', 'keep');
        localStorage.setItem('access_token', old.accessToken);
        localStorage.setItem('refresh_token', old.refreshToken);
        localStorage.setItem('user_data', '{invalid');
        expect(authStorage.migrate()).toMatchObject({ accessToken: old.accessToken, refreshToken: old.refreshToken });
        expect(localStorage.getItem('access_token')).toBeNull();
        expect(localStorage.getItem('refresh_token')).toBeNull();
        expect(localStorage.getItem('user_data')).toBeNull();
        expect(localStorage.getItem('draft')).toBe('keep');
        expect(localStorage.getItem('yan.auth.session')).toBeNull();
        authStorage.clear(authStorage.read()!.generation);
        sessionStorage.setItem('yan.auth.session', '{bad');
        localStorage.setItem('refresh_token', old.refreshToken);
        expect(authStorage.migrate()).toBeNull();
    });

    it('shares a single refresh and retries each read once, including a delayed 401', async () => {
        const delayed = deferred();
        auth.mockImplementation(async (config) => response(config, { data: renewed }));
        api.mockImplementation(async (config) => {
            if (config.headers.get('Authorization') === 'Bearer old-access') {
                if (config.url === '/late') await delayed.promise;
                return rejectStatus(config);
            }
            return response(config);
        });
        const late = axiosInstance.get('/late');
        await Promise.all([axiosInstance.get('/one'), axiosInstance.head('/two')]);
        delayed.resolve();
        await late;
        expect(auth).toHaveBeenCalledTimes(1);
        expect(api.mock.calls.map(([config]) => config.url).sort()).toEqual([
            '/late', '/late', '/one', '/one', '/two', '/two',
        ]);
        expect(authStorage.read()).toEqual({ ...renewed, generation: old.generation });
    });

    it.each(['network', 'malformed', 'timeout'])('settles every wait and clears local state after %s refresh failure', async (failure) => {
        const gate = deferred();
        api.mockImplementation(async (config) => rejectStatus(config));
        auth.mockImplementation(async (config) => {
            await gate.promise;
            if (failure === 'malformed') return response(config, { data: { accessToken: 'partial' } });
            throw new AxiosError('synthetic error', failure === 'timeout' ? 'ECONNABORTED' : 'ERR_NETWORK');
        });
        const requests = Promise.allSettled([axiosInstance.get('/one'), axiosInstance.get('/two')]);
        await vi.waitFor(() => expect(api).toHaveBeenCalledTimes(2));
        gate.resolve();
        expect((await requests).map((item) => item.status)).toEqual(['rejected', 'rejected']);
        expect(auth).toHaveBeenCalledTimes(1);
        expect(authStorage.read()).toBeNull();
        expect(authSession.getSnapshot().notice).toMatch(/sign in again/i);
    });

    it('does not retry mutations and does not refresh on forbidden access', async () => {
        auth.mockImplementation(async (config) => response(config, { data: renewed }));
        api.mockImplementation(async (config) => rejectStatus(config, config.url === '/forbidden' ? 403 : 401));
        await expect(axiosInstance.get('/forbidden')).rejects.toMatchObject({ response: { status: 403 } });
        expect(auth).not.toHaveBeenCalled();
        await expect(axiosInstance.post('/change', { value: 1 })).rejects.toThrow('Submit the change again');
        expect(api.mock.calls.filter(([config]) => config.url === '/change')).toHaveLength(1);
        expect(auth).toHaveBeenCalledTimes(1);
        expect(authStorage.read()).toMatchObject(renewed);
    });

    it('stops after a retry receives another 401', async () => {
        auth.mockImplementation(async (config) => response(config, { data: renewed }));
        api.mockImplementation(async (config) => rejectStatus(config));
        await expect(axiosInstance.get('/resource')).rejects.toMatchObject({ response: { status: 401 } });
        expect(api).toHaveBeenCalledTimes(2);
        expect(auth).toHaveBeenCalledTimes(1);
        expect(authStorage.read()).toBeNull();
    });

    it('never publishes an in-flight refresh after sign-out, even if revocation cannot be confirmed', async () => {
        const gate = deferred();
        api.mockImplementation(async (config) => rejectStatus(config));
        auth.mockImplementation(async (config) => {
            if (config.url === '/auth/sign-out') throw new AxiosError('synthetic outage');
            await gate.promise;
            return response(config, { data: renewed });
        });
        const result = Promise.allSettled([axiosInstance.get('/resource')]);
        await vi.waitFor(() => expect(auth).toHaveBeenCalledTimes(1));
        await authSession.signOut();
        expect(authStorage.read()).toBeNull();
        expect(authSession.getSnapshot().notice).toMatch(/could not confirm/i);
        const logout = auth.mock.calls.find(([config]) => config.url === '/auth/sign-out')!;
        expect(JSON.parse(logout[0].data)).toEqual({ refreshToken: old.refreshToken });
        gate.resolve();
        expect((await result)[0].status).toBe('rejected');
        expect(authStorage.read()).toBeNull();
    });

    it('revokes the session and discards a late refresh if the sign-out marker could not be written', async () => {
        const gate = deferred();
        vi.spyOn(sessionStorage, 'setItem').mockImplementation((key) => {
            if (key.startsWith('yan.auth.ended.')) throw new Error('Synthetic storage failure');
        });
        api.mockImplementation(async (config) => rejectStatus(config));
        auth.mockImplementation(async (config) => {
            if (config.url === '/auth/sign-out') return response(config, undefined, 204);
            await gate.promise;
            return response(config, { data: renewed });
        });
        const result = Promise.allSettled([axiosInstance.get('/resource')]);
        await vi.waitFor(() => expect(auth).toHaveBeenCalledTimes(1));
        await authSession.signOut();
        gate.resolve();
        expect((await result)[0].status).toBe('rejected');
        expect(authStorage.read()).toBeNull();
        expect(authSession.getSnapshot().status).toBe('signed-out');
        expect(auth.mock.calls.map(([config]) => config.url)).toEqual(['/auth/refresh-token', '/auth/sign-out']);
    });

    it('rejects a late protected request after the account changes without replaying it', async () => {
        const gate = deferred();
        api.mockImplementation(async (config) => {
            await gate.promise;
            return rejectStatus(config);
        });
        const result = Promise.allSettled([axiosInstance.get('/account-data')]);
        await vi.waitFor(() => expect(api).toHaveBeenCalledTimes(1));
        auth.mockImplementation(async (config) => response(config, {
            data: { ...renewed, user: { id: 'next', email: 'next@example.test', firstName: null, lastName: null } },
        }));
        await authSession.signIn('next@example.test', 'Synthetic9!');
        gate.resolve();
        expect((await result)[0].status).toBe('rejected');
        expect(api).toHaveBeenCalledTimes(1);
        expect(auth.mock.calls.map(([config]) => config.url)).toEqual(['/auth/login']);
        expect(authStorage.read()).toMatchObject(renewed);
    });

    it('does not send an old tab’s write or sign-out under a newer stored login', async () => {
        api.mockImplementation(async (config) => response(config, {
            data: { id: 'active', email: 'active@example.test', firstName: null, lastName: null },
        }));
        await authSession.restore();
        expect(authSession.getSnapshot().generation).toBe(old.generation);
        const newer = { generation: 'other-login', ...renewed };
        authStorage.write(newer);

        await expect(axiosInstance.post('/change', { value: 1 })).rejects.toThrow('session changed');
        await authSession.signOut(old.generation);
        expect(auth).not.toHaveBeenCalled();
        expect(api.mock.calls.map(([config]) => config.url)).toEqual(['/auth/session', '/auth/session']);
        expect(authStorage.read()).toEqual(newer);
        expect(authSession.getSnapshot().generation).toBe(newer.generation);
    });
});
