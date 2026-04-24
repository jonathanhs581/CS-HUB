import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth as useClerkAuth, useUser, useClerk } from '@clerk/clerk-react';

const AuthContext = createContext(null);
let memoryToken = null;

import { API_URL } from '../config';
const API = API_URL;

export function AuthProvider({ children }) {
    const { getToken, isLoaded, isSignedIn } = useClerkAuth();
    const { user } = useUser();
    const clerk = useClerk();
    const [token, setToken] = useState(null);
    const [backendUser, setBackendUser] = useState(null);
    const [roleLoaded, setRoleLoaded] = useState(false);

    // ── Token Sync ──
    // Runs on sign-in state change and refreshes every 50s to keep
    // memoryToken current. Clerk's getToken() returns a cached token
    // if the current one is still valid, so the interval is cheap.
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
        // memoryToken and the `token` state current for Socket.IO.
        if (isLoaded && isSignedIn) {
            intervalId = setInterval(syncToken, 50_000);
        }

        return () => {
            active = false;
            if (intervalId) clearInterval(intervalId);
        };
    }, [isSignedIn, isLoaded, getToken]);

    // ── Backend Role Sync ──
    // Fetch the real user role from the backend once the token is available.
    // Clerk's publicMetadata.role can be stale if a super_admin changed
    // the user's role — the backend DB is the source of truth.
    //
    // ⚡ Retry Logic: When a Google SSO login completes, Clerk assigns a brand-new
    // userId (Google OAuth ID). The self-healing middleware needs one request to
    // detect the mismatch and migrate the Prisma record. If the very first call
    // hits BEFORE the migration is written, we get a 404. We auto-retry once after
    // 1.5s to give the backend time to complete the heal before showing an error.
    useEffect(() => {
        if (!token) {
            setBackendUser(null);
            setRoleLoaded(false);
            return;
        }
        let active = true;
        let retryTimer = null;
        
        // ⚡ CRITICAL FIX: Do NOT set roleLoaded to false if we already have a backendUser.
        // Clerk's token refreshes every 50 seconds. If we set roleLoaded to false here,
        // it triggers the global loading screen and unmounts the entire React app
        // (causing a "sudden refresh" and wiping out typed messages).
        if (!backendUser) {
            setRoleLoaded(false);
        }

        async function fetchMe(isRetry = false) {
            try {
                const r = await fetch(`${API}/auth/me`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!active) return;

                if (r.ok) {
                    const data = await r.json();
                    setBackendUser(data);
                    setRoleLoaded(true);
                } else if (!isRetry) {
                    // First attempt failed (404/403 — possibly SSO race condition).
                    // Wait 1.5s then retry once before giving up.
                    console.warn(`[AuthContext] /auth/me returned ${r.status} — will retry in 1.5s…`);
                    retryTimer = setTimeout(() => {
                        if (active) fetchMe(true);
                    }, 1500);
                } else {
                    // Second attempt also failed — genuine error.
                    console.error(`[AuthContext] /auth/me retry also failed with ${r.status} — clearing session`);
                    setBackendUser(null);
                    setRoleLoaded(true);
                }
            } catch (err) {
                if (!active) return;
                console.error('[AuthContext] /auth/me network error:', err.message);
                setBackendUser(null);
                setRoleLoaded(true);
            }
        }

        fetchMe();

        return () => {
            active = false;
            if (retryTimer) clearTimeout(retryTimer);
        };
    }, [token]);

    const mappedUser = user
        ? {
            id: user.id,
            name: user.fullName || user.firstName,
            email: user.primaryEmailAddress?.emailAddress,
            // Prefer the backend role (source of truth) over Clerk JWT metadata
            role: backendUser?.role || user.publicMetadata?.role || 'agent',
        }
        : null;

    const login = useCallback(async () => {
        return null;
    }, []);

    const authFetch = useCallback(async (url, opts = {}) => {
        let clerkToken = memoryToken;
        try {
            const freshToken = await getToken();
            clerkToken = freshToken || memoryToken;
        } catch (e) {
            console.warn('Failed to get fresh token:', e);
        }

        const res = await fetch(url, {
            ...opts,
            headers: {
                ...(opts.headers || {}),
                Authorization: `Bearer ${clerkToken}`,
            },
        });
        
        // Removed aggressive logout on 401 to prevent throwing users out mid-session.
        // The components or Clerk will handle actual unauthenticated states.
        
        return res;
    }, [getToken]);

    const logout = useCallback(async () => {
        await clerk.signOut();
        memoryToken = null;
        setToken(null);
        setBackendUser(null);
        setRoleLoaded(false);
    }, [clerk]);

    // isLoading is true until BOTH Clerk has loaded AND roleLoaded is true.
    // This prevents ProtectedRoute from rendering children prematurely.
    const isLoading = !isLoaded || (isSignedIn && !roleLoaded);

    return (
        <AuthContext.Provider value={{ user: mappedUser, token, isLoading, isSignedIn, roleLoaded, login, logout, authFetch }}>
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
