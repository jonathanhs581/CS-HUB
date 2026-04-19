import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function PublicRoute({ children }) {
    const { user, isLoading } = useAuth();

    if (isLoading) {
        return (
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                height: '100vh', background: '#111B21', flexDirection: 'column', gap: 16,
            }}>
                <div style={{
                    width: 40, height: 40, border: '3px solid #1f2c33',
                    borderTop: '3px solid #00a884', borderRadius: '50%',
                    animation: 'spin 0.8s linear infinite',
                }} />
                <p style={{ color: '#8696a0', fontSize: 14 }}>Loading…</p>
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
        );
    }

    if (user) {
        // replace: true is crucial here. It destroys the /login route from the
        // browser's history stack so the user cannot accidentally press the
        // browser back button and land on the login page again after a
        // successful Clerk sign-in. Without this, navigate(-1) or the browser
        // back button creates a login → dashboard → login redirect loop.
        return <Navigate to="/" replace={true} />;
    }

    return children;
}
