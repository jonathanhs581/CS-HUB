import { useAuth } from '../context/AuthContext';
import { Navigate } from 'react-router-dom';

export default function ProtectedRoute({ children, allowedRoles }) {
    const { user, token, isLoading, roleLoaded } = useAuth();

    // Wait for BOTH Clerk to finish loading AND the first token to be fetched.
    // Without the token check, child components mount and fire API requests
    // that fail with 401 because the token hasn't resolved yet.
    // If allowedRoles is specified, we must ALSO wait for roleLoaded.
    const isWaitingForRole = allowedRoles ? !roleLoaded : false;

    if (isLoading || (user && !token) || isWaitingForRole) {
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

    if (!user) {
        // replace: true removes this route from the history stack so the user
        // cannot accidentally press the browser back button to return here
        // and re-trigger a redirect loop to /login.
        return <Navigate to="/login" replace={true} />;
    }

    if (allowedRoles && !allowedRoles.includes(user.role)) {
        return <Navigate to="/" replace={true} />;
    }

    return children;
}
