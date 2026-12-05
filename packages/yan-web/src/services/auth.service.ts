import axios, { CanceledError, type InternalAxiosRequestConfig } from 'axios';
import * as authApi from '../api/authApi';
import axiosInstance from '../config/axios';
import type { User } from '../types/auth.type';
import { authStorage, newGeneration, type StoredSession, withSessionLock } from '../utils/authStorage';

interface SessionState {
    status: 'checking' | 'signed-in' | 'signed-out' | 'unavailable';
    user: User | null;
    generation?: string;
    notice?: string;
}

type ProtectedRequest = InternalAxiosRequestConfig & {
    sessionGeneration?: string;
    retried?: boolean;
};

const expired = 'Your session ended. Please sign in again.';
const retryWrite = 'Your session was renewed. Submit the change again.';
const lockFlights = new Map<string, Promise<StoredSession>>();
const listeners = new Set<() => void>();
let state: SessionState = { status: 'checking', user: null };
let restoration: { generation: string; promise: Promise<void> } | undefined;
let signInAttempt = 0;

function publish(next: SessionState) {
    state = next;
    listeners.forEach((listener) => listener());
}

function signedOut(notice?: string) {
    publish({ status: 'signed-out', user: null, notice });
}

function requireSession(generation: string, signal?: ProtectedRequest['signal']): StoredSession {
    const session = authStorage.read();
    if (!session || session.generation !== generation || signal?.aborted) {
        throw new CanceledError('The session changed');
    }
    return session;
}

function clearIfCurrent(session: StoredSession, notice: string) {
    const active = authStorage.read();
    if (active?.generation === session.generation && active.refreshToken === session.refreshToken) {
        authStorage.clear(session.generation);
        signedOut(notice);
    }
}

function refresh(session: StoredSession): Promise<StoredSession> {
    const pending = lockFlights.get(session.generation);
    if (pending) return pending;

    const promise = withSessionLock(async () => {
        const active = requireSession(session.generation);
        if (active.refreshToken !== session.refreshToken) return active;
        try {
            const tokens = await authApi.refreshToken(active.refreshToken);
            requireSession(active.generation);
            const updated = { generation: active.generation, ...tokens };
            authStorage.write(updated);
            return updated;
        } catch (error) {
            clearIfCurrent(active, expired);
            throw error;
        }
    }).catch((error: unknown) => {
        // A lock wait can fail before this tab starts a refresh. Mark the
        // unchanged session unusable before queuing locked storage cleanup.
        const active = authStorage.read();
        if (active?.generation === session.generation && active.refreshToken === session.refreshToken) {
            authStorage.markEnded(session.generation);
            signedOut(expired);
            void withSessionLock(() => authStorage.clear(session.generation)).catch(() => undefined);
        }
        throw error;
    }).finally(() => lockFlights.delete(session.generation));
    lockFlights.set(session.generation, promise);
    return promise;
}

async function restore() {
    let session: StoredSession | null;
    try {
        session = authStorage.read() ?? await withSessionLock(() => authStorage.migrate());
    } catch {
        publish({ status: 'unavailable', user: null });
        return;
    }
    if (!session) {
        if (state.status !== 'signed-out') signedOut();
        return;
    }
    const { generation } = session;
    if (state.status === 'signed-in' && state.generation === generation) return;
    if (restoration?.generation === generation) return restoration.promise;

    publish({ status: 'checking', user: null, generation });
    const promise = authApi.getSession().then((user) => {
        if (authStorage.read()?.generation === generation) {
            publish({ status: 'signed-in', user, generation });
        }
    }).catch(() => {
        if (authStorage.read()?.generation === generation) {
            publish({ status: 'unavailable', user: null, generation });
        }
    }).finally(() => {
        if (restoration?.promise === promise) restoration = undefined;
    });
    restoration = { generation, promise };
    return promise;
}

async function signIn(email: string, password: string) {
    const attempt = ++signInAttempt;
    const before = authStorage.read()?.generation;
    const { user, ...tokens } = await authApi.signIn(email, password);
    try {
        return await withSessionLock(() => {
            if (attempt !== signInAttempt || authStorage.read()?.generation !== before) {
                throw new CanceledError('The session changed');
            }
            const generation = newGeneration();
            authStorage.write({ generation, ...tokens });
            publish({ status: 'signed-in', user, generation });
            return user;
        });
    } catch (error) {
        void authApi.signOut(tokens.refreshToken).catch(() => undefined);
        throw error;
    }
}

async function signOut(generation = state.generation) {
    const attempt = ++signInAttempt;
    let session: StoredSession | null;
    try {
        session = authStorage.read();
    } catch {
        if (generation) authStorage.markEnded(generation);
        signedOut('Signed out locally. The server could not confirm sign-out.');
        return;
    }
    if (session && generation && generation !== session.generation) {
        await restore();
        return;
    }
    if (session) authStorage.markEnded(session.generation);
    signedOut();
    if (!session) return;

    const clear = withSessionLock(() => authStorage.clear(session.generation));
    try {
        await Promise.all([clear, authApi.signOut(session.refreshToken)]);
    } catch {
        if (attempt === signInAttempt && state.status === 'signed-out') {
            signedOut('Signed out locally. The server could not confirm sign-out.');
        }
    }
}

function isApiRequest(config: ProtectedRequest): boolean {
    if (!config.baseURL) return false;
    const endpoint = new URL(axiosInstance.getUri(config));
    const base = new URL(axiosInstance.defaults.baseURL!);
    return endpoint.origin === base.origin && endpoint.pathname.startsWith(`${base.pathname}/`);
}

axiosInstance.interceptors.request.use((config: ProtectedRequest) => {
    if (!isApiRequest(config)) return config;
    const generation = config.sessionGeneration ?? state.generation;
    const session = generation
        ? requireSession(generation, config.signal)
        : authStorage.read();
    if (session) {
        config.sessionGeneration = session.generation;
        config.headers.set('Authorization', `Bearer ${session.accessToken}`);
    }
    return config;
}, (error: unknown) => { throw error; }, { synchronous: true });

axiosInstance.interceptors.response.use(
    (response) => {
        const generation = (response.config as ProtectedRequest).sessionGeneration;
        if (generation) requireSession(generation, response.config.signal);
        return response;
    },
    async (error: unknown) => {
        if (!axios.isAxiosError(error) || error.response?.status !== 401) throw error;
        const request = error.config as ProtectedRequest | undefined;
        if (!request?.sessionGeneration) throw error;
        const active = requireSession(request.sessionGeneration, request.signal);
        const alreadyRotated = request.headers.get('Authorization') !== `Bearer ${active.accessToken}`;
        if (request.retried) {
            if (!alreadyRotated) await withSessionLock(() => clearIfCurrent(active, expired));
            throw error;
        }

        request.retried = true;
        if (!alreadyRotated) await refresh(active);
        requireSession(active.generation, request.signal);
        if (request.method === 'get' || request.method === 'head') {
            return axiosInstance(request);
        }

        publish({ ...state, notice: retryWrite });
        throw new Error(retryWrite);
    },
);

export const authSession = {
    subscribe(listener: () => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
    getSnapshot: () => state,
    syncStorage(event: StorageEvent) {
        if (!authStorage.isSharedUpdate(event)) return;
        const session = authStorage.read();
        if (!session) {
            if (state.status !== 'signed-out') signedOut();
        } else if (session.generation !== state.generation) {
            void restore();
        }
    },
    restore,
    signIn,
    signUp: authApi.signUp,
    signOut,
    clearNotice() {
        if (state.notice) publish({ ...state, notice: undefined });
    },
};
