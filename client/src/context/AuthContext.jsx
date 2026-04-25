import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth as useClerkAuth, useUser, useClerk } from '@clerk/clerk-react';

const AuthContext = createContext(null);
let memoryToken = null;

import { API_URL } from '../config';
const API = API_URL;

export function AuthProvider({ children }) {
    const { getToken, isLoaded, isSignedIn } = useClerkAuth();
    const { user: clerkUser } = useUser();
    const clerk = useClerk();
    const [token, setToken] = useState(null);
    const [currentUser, setCurrentUser] = useState(null);
    const [roleLoaded, setRoleLoaded] = useState(false);

    // ── Token Sync ──
    // Keeps memoryToken current for Socket.IO auth.
    // Clerk's getToken() returns a cached token if still valid, so the interval is cheap.
    useEffect(() => {
        let active = true;
        let intervalId = null;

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

        // Clerk tokens expire every ~60s. Refresh every 50s to keep
        // memoryToken current for Socket.IO connections.
        if (isLoaded && isSignedIn) {
            intervalId = setInterval(syncToken, 50_000);
        }

        return () => {
            active = false;
            if (intervalId) clearInterval(intervalId);
        };
    }, [isSignedIn, isLoaded, getToken]);

    const authFetch = useCallback(async (url, opts = {}) => {
        let clerkToken = memoryToken;
        try {
            const freshToken = await getToken();
            clerkToken = freshToken || memoryToken;
        } catch (e) {
            console.warn('Failed to get fresh token:', e);
        }

        return fetch(url, {
            ...opts,
            headers: {
                ...(opts.headers || {}),
                Authorization: `Bearer ${clerkToken}`,
            },
        });
    }, [getToken]);

    useEffect(() => {
        if (!isSignedIn || !clerkUser?.id) {
            setCurrentUser(null);
            setRoleLoaded(false);
            return;
        }

        if (!token) return;

        if (currentUser?.clerkUserId === clerkUser.id) {
            return;
        }

        let active = true;
        setRoleLoaded(false);

        async function fetchCurrentUser() {
            try {
                const res = await authFetch(`${API}/auth/me`);
                if (!active) return;

                if (res.ok) {
                    const data = await res.json();
                    if (!active) return;
                    setCurrentUser(data);
                } else {
                    console.error(`[AuthContext] /auth/me returned ${res.status}`);
                    setCurrentUser(null);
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
    }, [authFetch, clerkUser?.id, currentUser?.clerkUserId, isSignedIn, token]);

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
        memoryToken = null;
        setToken(null);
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

    // isLoading: true until Clerk is loaded and, once signed in, the local app user is available.
    const isLoading = !isLoaded || (isSignedIn && (!token || !roleLoaded || !user));

    return (
        <AuthContext.Provider value={{
            user,
            clerkUser,
            token,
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

export function getMemoryToken() {
    return memoryToken;
}
