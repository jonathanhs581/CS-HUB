import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth as useClerkAuth, useUser, useClerk } from '@clerk/clerk-react';

const AuthContext = createContext(null);
let memoryToken = null;

export function AuthProvider({ children }) {
    const { getToken, isLoaded, isSignedIn } = useClerkAuth();
    const { user } = useUser();
    const clerk = useClerk();
    const [token, setToken] = useState(null);

    const mappedUser = user
        ? {
            id: user.id,
            name: user.fullName || user.firstName,
            email: user.primaryEmailAddress?.emailAddress,
            role: user.publicMetadata?.role || 'agent',
        }
        : null;

    useEffect(() => {
        let active = true;

        async function syncToken() {
            try {
                if (!active) return;
                if (!isLoaded || !isSignedIn) {
                    memoryToken = null;
                    setToken(null);
                    return;
                }
                const clerkToken = await getToken();
                if (!active) return;
                memoryToken = clerkToken || null;
                setToken(clerkToken || null);
            } catch (_) {
                if (!active) return;
                memoryToken = null;
                setToken(null);
            }
        }

        syncToken();
        return () => {
            active = false;
        };
    }, [isSignedIn, isLoaded, getToken]);

    const login = useCallback(async () => {
        return null;
    }, []);

    const logout = useCallback(async () => {
        await clerk.signOut();
        memoryToken = null;
        setToken(null);
    }, [clerk]);

    return (
        <AuthContext.Provider value={{ user: mappedUser, token, isLoading: !isLoaded, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}

export function getMemoryToken() {
    return memoryToken;
}
