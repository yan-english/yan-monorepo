import React, { useEffect } from 'react';
import { AuthContext, useAuth } from '../hooks/useAuth';
import { authSession } from '../services/auth.service';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
                                                                          children
                                                                      }) => {
    const auth = useAuth();
    useEffect(() => {
        window.addEventListener('storage', authSession.syncStorage);
        void authSession.restore();
        return () => window.removeEventListener('storage', authSession.syncStorage);
    }, []);

    return (
        <AuthContext.Provider value={auth}>
            {children}
        </AuthContext.Provider>
    );
};
