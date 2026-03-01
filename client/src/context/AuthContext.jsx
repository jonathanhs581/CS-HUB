import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import axios from 'axios';

const API = 'http://localhost:3001/api';

const AuthContext = createContext(null);

// In-memory token (XSS safe) with sessionStorage as page-refresh fallback
let memoryToken = null;

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    const setAuth = useCallback((tok, usr) => {
        memoryToken = tok;
        setToken(tok);
        setUser(usr);
        if (tok) {
            sessionStorage.setItem('wa_token', tok);
        } else {
            sessionStorage.removeItem('wa_token');
        }
    }, []);

    // Restore session on page load
    useEffect(() => {
        const savedToken = sessionStorage.getItem('wa_token');
        if (!savedToken) {
            setIsLoading(false);
            return;
        }
        axios.get(`${API}/auth/me`, {
            headers: { Authorization: `Bearer ${savedToken}` }
        })
            .then(({ data }) => {
                memoryToken = savedToken;
                setToken(savedToken);
                setUser(data);
            })
            .catch(() => {
                sessionStorage.removeItem('wa_token');
            })
            .finally(() => setIsLoading(false));
    }, []);

    const login = useCallback(async (email, password) => {
        const { data } = await axios.post(`${API}/auth/login`, { email, password });
        setAuth(data.token, data.user);
        return data;
    }, [setAuth]);

    const logout = useCallback(async () => {
        try {
            if (memoryToken) {
                await axios.post(`${API}/auth/logout`, {}, {
                    headers: { Authorization: `Bearer ${memoryToken}` }
                });
            }
        } catch { /* ignore */ } finally {
            setAuth(null, null);
        }
    }, [setAuth]);

    return (
        <AuthContext.Provider value={{ user, token, isLoading, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}

// Helper for getting token imperatively (for socket.js etc.)
export function getMemoryToken() {
    return memoryToken;
}
