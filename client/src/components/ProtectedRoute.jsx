import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Navigate } from 'react-router-dom';

export default function ProtectedRoute({ children, allowedRoles }) {
    const { user, token, isLoading, isSignedIn, roleLoaded, logout } = useAuth();
    const [syncTimedOut, setSyncTimedOut] = useState(false);

    // Wait for BOTH Clerk to finish loading AND the first token to be fetched.
    // AuthContext now sets isLoading to true until roleLoaded is also true.
    // We only wait for a token if the user is actually signed in.
    const isStillLoading = isLoading || (isSignedIn && !token);

    // ── Timeout Safety Net ──
    // If we've been loading for more than 5 seconds (e.g. backend sync hung),
    // show an error state instead of spinning forever.
    useEffect(() => {
        if (!isStillLoading) {
            setSyncTimedOut(false);
            return;
        }

        const timer = setTimeout(() => {
            setSyncTimedOut(true);
        }, 5000);

        return () => clearTimeout(timer);
    }, [isStillLoading]);

    // ── Timeout Error Screen ──
    if (syncTimedOut && isStillLoading) {
        return (
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                height: '100vh', background: '#111B21', flexDirection: 'column', gap: 20,
                fontFamily: "'Inter', sans-serif",
            }}>
                <div style={{
                    width: 56, height: 56, borderRadius: 16,
                    background: 'linear-gradient(135deg, rgba(239,68,68,0.2), rgba(239,68,68,0.05))',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 28,
                }}>
                    ⚠️
                </div>
                <div style={{ textAlign: 'center', maxWidth: 360 }}>
                    <p style={{ color: '#e9edef', fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
                        Sinkronisasi Akun Gagal
                    </p>
                    <p style={{ color: '#8696a0', fontSize: 13, lineHeight: 1.5 }}>
                        Tidak dapat memuat data akun Anda dari server. Silakan logout dan coba login kembali.
                    </p>
                    <pre style={{ 
                        marginTop: 16, padding: 8, background: '#1f2c33', borderRadius: 8,
                        color: '#a8b3b9', fontSize: 11, textAlign: 'left', overflowX: 'auto'
                    }}>
                        {JSON.stringify({
                            isStillLoading,
                            isLoading_AuthCtx: isLoading,
                            roleLoaded,
                            isSignedIn,
                            hasUser: !!user,
                            hasToken: !!token,
                        }, null, 2)}
                    </pre>
                </div>
                <button
                    onClick={async () => {
                        try { await logout(); } catch (_) {}
                        window.location.href = '/login';
                    }}
                    style={{
                        padding: '10px 28px', borderRadius: 10, border: 'none',
                        background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                        color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                        boxShadow: '0 4px 12px rgba(239,68,68,0.3)',
                        transition: 'transform 0.15s, box-shadow 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.03)'; }}
                    onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}
                >
                    Logout & Coba Lagi
                </button>
            </div>
        );
    }

    if (isStillLoading) {
        return (
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                height: '100vh', background: '#111B21', flexDirection: 'column', gap: 20,
            }}>
                {/* Animated logo placeholder */}
                <div style={{
                    width: 56, height: 56, borderRadius: 16,
                    background: 'linear-gradient(135deg, rgba(0,168,132,0.2), rgba(0,168,132,0.05))',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    animation: 'pulse 1.5s ease-in-out infinite',
                }}>
                    <div style={{
                        width: 40, height: 40, border: '3px solid #1f2c33',
                        borderTop: '3px solid #00a884', borderRadius: '50%',
                        animation: 'spin 0.8s linear infinite',
                    }} />
                </div>
                <div style={{ textAlign: 'center' }}>
                    <p style={{ color: '#e9edef', fontSize: 15, fontWeight: 600, marginBottom: 4 }}>
                        Power AI
                    </p>
                    <p style={{ color: '#8696a0', fontSize: 13 }}>Memuat sesi Anda…</p>
                </div>
                {/* Skeleton content bars */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: 200 }}>
                    <div style={{
                        height: 8, borderRadius: 4, background: '#1f2c33',
                        animation: 'shimmer 1.5s ease-in-out infinite',
                    }} />
                    <div style={{
                        height: 8, borderRadius: 4, background: '#1f2c33', width: '70%',
                        animation: 'shimmer 1.5s ease-in-out infinite 0.15s',
                    }} />
                    <div style={{
                        height: 8, borderRadius: 4, background: '#1f2c33', width: '50%',
                        animation: 'shimmer 1.5s ease-in-out infinite 0.3s',
                    }} />
                </div>
                <style>{`
                    @keyframes spin { to { transform: rotate(360deg); } }
                    @keyframes pulse {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.6; }
                    }
                    @keyframes shimmer {
                        0%, 100% { opacity: 0.3; }
                        50% { opacity: 0.7; }
                    }
                `}</style>
            </div>
        );
    }

    if (!isSignedIn) {
        // replace: true removes this route from the history stack so the user
        // cannot accidentally press the browser back button to return here
        // and re-trigger a redirect loop to /login.
        return <Navigate to="/login" replace={true} />;
    }

    // ── Pending Approval Screen ──
    // Users with role 'unset' are authenticated but not yet approved.
    // They can only wait for a super_admin to assign them a real role.
    if (user?.role === 'unset') {
        return (
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                height: '100vh', background: '#111B21', flexDirection: 'column', gap: 20,
                fontFamily: "'Inter', sans-serif",
            }}>
                <div style={{
                    width: 56, height: 56, borderRadius: 16,
                    background: 'linear-gradient(135deg, rgba(251,191,36,0.2), rgba(251,191,36,0.05))',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 28,
                }}>
                    ⏳
                </div>
                <div style={{ textAlign: 'center', maxWidth: 360 }}>
                    <p style={{ color: '#e9edef', fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
                        Menunggu Persetujuan
                    </p>
                    <p style={{ color: '#8696a0', fontSize: 13, lineHeight: 1.5 }}>
                        Akun Anda telah terdaftar. Silakan tunggu admin untuk mengaktifkan akses Anda.
                    </p>
                </div>
                <button
                    onClick={async () => {
                        try { await logout(); } catch (_) {}
                        window.location.href = '/login';
                    }}
                    style={{
                        padding: '10px 28px', borderRadius: 10, border: 'none',
                        background: 'linear-gradient(135deg, #8696a0, #6b7b86)',
                        color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                        transition: 'transform 0.15s, box-shadow 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.03)'; }}
                    onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}
                >
                    Logout
                </button>
            </div>
        );
    }

    if (allowedRoles && !allowedRoles.includes(user?.role)) {
        return <Navigate to="/" replace={true} />;
    }

    return children;
}
