import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth as useClerkAuth, useUser, useClerk } from '@clerk/clerk-react';

const AuthContext = createContext(null);

import { API_URL } from '../config';
const API = API_URL;

export function AuthProvider({ children }) {
    const { getToken, isLoaded, isSignedIn } = useClerkAuth();
    const { user: clerkUser } = useUser();
    const clerk = useClerk();
    const [currentUser, setCurrentUser] = useState(null);
    const [roleLoaded, setRoleLoaded] = useState(false);

    const authFetch = useCallback(async (url, opts = {}) => {
        let clerkToken = null;
        try {
            clerkToken = await getToken();
        } catch (e) {
            console.warn('Failed to get fresh token:', e);
        }

        return fetch(url, {
            ...opts,
            headers: {
                ...(opts.headers || {}),
                ...(clerkToken ? { Authorization: `Bearer ${clerkToken}` } : {}),
            },
        });
    }, [getToken]);

    useEffect(() => {
        if (!isSignedIn || !clerkUser?.id) {
            setCurrentUser(null);
            setRoleLoaded(false);
            return;
        }

        if (currentUser?.clerkUserId === clerkUser.id) {
            return;
        }

        let active = true;
        setRoleLoaded(false);

        async function fetchCurrentUser() {
            try {
                for (let attempt = 0; attempt < 3; attempt += 1) {
                    const res = await authFetch(`${API}/auth/me`);
                    if (!active) return;

                    if (res.ok) {
                        const data = await res.json();
                        if (!active) return;
                        setCurrentUser(data);
                        return;
                    }

                    if (res.status === 429 && attempt < 2) {
                        const retryAfter = Number(res.headers.get('Retry-After'));
                        const delayMs = Number.isFinite(retryAfter) ? retryAfter * 1000 : 1500;
                        await new Promise(resolve => setTimeout(resolve, delayMs));
                        continue;
                    }

                    console.error(`[AuthContext] /auth/me returned ${res.status}`);
                    if (!active) return;
                    setCurrentUser(null);
                    return;
                }
            } catch (err) {
                if (!active) return;
                console.error('[AuthContext] /auth/me network error:', err.message);
                setCurrentUser(null);
            } finally {
                if (active) setRoleLoaded(true);
            }
        }

        fetchCurrentUser();

        return () => {
            active = false;
        };
    }, [authFetch, clerkUser?.id, currentUser?.clerkUserId, isSignedIn]);

    const refreshUser = useCallback(async () => {
        if (!isSignedIn) return null;

        try {
            const res = await authFetch(`${API}/auth/me`);
            if (!res.ok) return null;

            const data = await res.json();
            setCurrentUser(data);
            setRoleLoaded(true);
            return data;
        } catch (err) {
            console.error('[AuthContext] refreshUser error:', err.message);
            return null;
        }
    }, [authFetch, isSignedIn]);

    const logout = useCallback(async () => {
        await clerk.signOut();
        setCurrentUser(null);
        setRoleLoaded(false);
    }, [clerk]);

    const user = currentUser
        ? {
            ...currentUser,
            name: currentUser.name || clerkUser?.fullName || clerkUser?.firstName || 'Unknown',
            email: currentUser.email || clerkUser?.primaryEmailAddress?.emailAddress || '',
        }
        : null;

    const isLoading = !isLoaded || (isSignedIn && (!roleLoaded || !user));

    return (
        <AuthContext.Provider value={{
            user,
            clerkUser,
            isLoading,
            isSignedIn,
            roleLoaded,
            authFetch,
            refreshUser,
            logout,
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
