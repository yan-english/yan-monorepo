import { createContext, useContext, useState, useSyncExternalStore } from 'react';
import { authSession } from '../services/auth.service';
import type { SignUpData } from '../types/auth.type';

export function useAuth() {
    const session = useSyncExternalStore(authSession.subscribe, authSession.getSnapshot);
    const [isLoading, setIsLoading] = useState(false);

    async function submit<T>(action: () => Promise<T>) {
        setIsLoading(true);
        try {
            return await action();
        } finally {
            setIsLoading(false);
        }
    }

    return {
        ...session,
        isLoading,
        signIn: (email: string, password: string) => submit(() => authSession.signIn(email, password)),
        signUp: (data: SignUpData) => submit(() => authSession.signUp(data)),
        signOut: () => authSession.signOut(session.generation),
        restore: authSession.restore,
        clearNotice: authSession.clearNotice,
    };
}

export const AuthContext = createContext<ReturnType<typeof useAuth> | null>(null);

export function useAuthContext() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuthContext must be used within AuthProvider');
    return context;
}
