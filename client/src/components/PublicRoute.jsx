import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function PublicRoute({ children }) {
    const { user, isSignedIn, isLoading } = useAuth();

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

    if (isSignedIn) {
        // replace: true is crucial here. It destroys the /login route from the
        // browser's history stack so the user cannot accidentally press the
        // browser back button and land on the login page again after a
        // successful Clerk sign-in.
        
        // ⚡ CRITICAL FIX: Do NOT redirect manually if we are in the middle of
        // an SSO callback. Clerk's SignIn component must remain mounted on 
        // /login/sso-callback to finalize the session and mint the token.
        // If we unmount it prematurely by redirecting to /, the session gets
        // stuck without a token, causing a timeout loop.
        if (window.location.pathname.includes('sso-callback')) {
            return children;
        }

        return <Navigate to="/" replace={true} />;
    }

    return children;
}
