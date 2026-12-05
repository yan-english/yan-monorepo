import { readTokens } from '../api/authApi';
import type { AuthTokens } from '../types/auth.type';

export interface StoredSession extends AuthTokens {
    generation: string;
}

const sessionKey = 'yan.auth.session';
const endedPrefix = 'yan.auth.ended.';
const legacyKeys = ['access_token', 'refresh_token', 'user_data'];
const sessionLock = 'yan.auth.session';
const lockTimeout = 15_000;
const locallyEnded = new Set<string>();

const locks = () => globalThis.navigator?.locks;
const storage = () => locks() ? localStorage : sessionStorage;
const endedKey = (generation: string) => `${endedPrefix}${generation}`;
const isEnded = (generation: string) =>
    locallyEnded.has(generation) || Boolean(storage().getItem(endedKey(generation)));
export const newGeneration = () => crypto.getRandomValues(new Uint32Array(4)).join('-');

function readStored(): StoredSession | null {
    const value = storage().getItem(sessionKey);
    if (!value) return null;
    try {
        const record: Partial<StoredSession> = JSON.parse(value);
        if (typeof record?.generation !== 'string' || !record.generation) return null;
        return { generation: record.generation, ...readTokens(record) };
    } catch {
        return null;
    }
}

export const authStorage = {
    read(): StoredSession | null {
        const session = readStored();
        return session && !isEnded(session.generation) ? session : null;
    },
    write(session: StoredSession) {
        storage().setItem(sessionKey, JSON.stringify(session));
    },
    migrate(): StoredSession | null {
        const existing = readStored();
        if (existing) {
            if (!isEnded(existing.generation)) return existing;
            this.clear(existing.generation);
        } else {
            storage().removeItem(sessionKey);
        }
        const accessToken = localStorage.getItem('access_token');
        const refreshToken = localStorage.getItem('refresh_token');
        for (const key of legacyKeys) localStorage.removeItem(key);
        if (!accessToken?.trim() || !refreshToken?.trim()) return null;
        const session = { generation: newGeneration(), accessToken, refreshToken };
        this.write(session);
        return session;
    },
    markEnded(generation: string) {
        locallyEnded.add(generation);
        try {
            storage().setItem(endedKey(generation), '1');
        } catch {
            // The local generation stays invalid if persistence is unavailable.
        }
    },
    clear(generation: string) {
        if (readStored()?.generation === generation) storage().removeItem(sessionKey);
        storage().removeItem(endedKey(generation));
        locallyEnded.delete(generation);
    },
    isSharedUpdate(event: StorageEvent) {
        return Boolean(locks()) && event.storageArea === localStorage && (
            event.key === null || event.key === sessionKey || Boolean(event.key?.startsWith(endedPrefix))
        );
    },
};

export async function withSessionLock<T>(work: () => T | Promise<T>): Promise<T> {
    const manager = locks();
    if (!manager) return work();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), lockTimeout);
    try {
        return await manager.request(sessionLock, { signal: controller.signal }, () => {
            clearTimeout(timer);
            return work();
        });
    } finally {
        clearTimeout(timer);
    }
}
