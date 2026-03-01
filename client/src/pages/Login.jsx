import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BsWhatsapp, BsEyeFill, BsEyeSlashFill } from 'react-icons/bs';

export default function Login() {
    const { login } = useAuth();
    const navigate = useNavigate();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!email || !password) return;
        setError('');
        setIsLoading(true);
        try {
            await login(email, password);
            navigate('/', { replace: true });
        } catch (err) {
            const msg = err?.response?.data?.error || 'Login gagal. Periksa email dan password.';
            setError(msg);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div style={{
            minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: '#111B21', fontFamily: "'Inter', sans-serif",
        }}>
            {/* Background accent */}
            <div style={{
                position: 'fixed', top: 0, left: 0, right: 0, height: '35vh',
                background: 'linear-gradient(135deg, #00a884 0%, #008069 100%)', zIndex: 0,
            }} />

            {/* Card */}
            <div style={{
                position: 'relative', zIndex: 1, width: '100%', maxWidth: 400,
                margin: '0 16px',
            }}>
                {/* Logo box */}
                <div style={{
                    background: '#202c33', borderRadius: '20px 20px 0 0',
                    padding: '36px 40px 28px', textAlign: 'center',
                    borderBottom: '1px solid #2a3942',
                }}>
                    <div style={{
                        width: 64, height: 64, borderRadius: 20,
                        background: 'linear-gradient(135deg, #00a884 0%, #008069 100%)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        margin: '0 auto 16px', boxShadow: '0 8px 24px rgba(0,168,132,0.35)',
                    }}>
                        <BsWhatsapp style={{ fontSize: 32, color: '#fff' }} />
                    </div>
                    <h1 style={{ color: '#e9edef', fontSize: 22, fontWeight: 700, margin: 0 }}>
                        WA Dashboard
                    </h1>
                    <p style={{ color: '#8696a0', fontSize: 13, marginTop: 6 }}>
                        Multi-Number WhatsApp Manager
                    </p>
                </div>

                {/* Form box */}
                <form onSubmit={handleSubmit} style={{
                    background: '#202c33', borderRadius: '0 0 20px 20px',
                    padding: '28px 40px 36px',
                    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
                }}>
                    {/* Error */}
                    {error && (
                        <div style={{
                            background: 'rgba(234, 67, 53, 0.12)', border: '1px solid rgba(234, 67, 53, 0.3)',
                            borderRadius: 10, padding: '10px 14px', marginBottom: 20,
                            color: '#e88080', fontSize: 13, lineHeight: 1.5,
                        }}>
                            {error}
                        </div>
                    )}

                    {/* Email */}
                    <div style={{ marginBottom: 16 }}>
                        <label style={{ display: 'block', color: '#8696a0', fontSize: 12, marginBottom: 6, fontWeight: 500 }}>
                            EMAIL
                        </label>
                        <input
                            id="login-email"
                            type="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            placeholder="admin@wadashboard.com"
                            autoComplete="email"
                            required
                            style={{
                                width: '100%', padding: '12px 14px', borderRadius: 10,
                                background: '#111B21', border: '1px solid #2a3942',
                                color: '#e9edef', fontSize: 14, outline: 'none',
                                transition: 'border-color 0.2s', boxSizing: 'border-box',
                            }}
                            onFocus={e => e.target.style.borderColor = '#00a884'}
                            onBlur={e => e.target.style.borderColor = '#2a3942'}
                        />
                    </div>

                    {/* Password */}
                    <div style={{ marginBottom: 24 }}>
                        <label style={{ display: 'block', color: '#8696a0', fontSize: 12, marginBottom: 6, fontWeight: 500 }}>
                            PASSWORD
                        </label>
                        <div style={{ position: 'relative' }}>
                            <input
                                id="login-password"
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                placeholder="••••••••"
                                autoComplete="current-password"
                                required
                                style={{
                                    width: '100%', padding: '12px 44px 12px 14px', borderRadius: 10,
                                    background: '#111B21', border: '1px solid #2a3942',
                                    color: '#e9edef', fontSize: 14, outline: 'none',
                                    transition: 'border-color 0.2s', boxSizing: 'border-box',
                                }}
                                onFocus={e => e.target.style.borderColor = '#00a884'}
                                onBlur={e => e.target.style.borderColor = '#2a3942'}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(p => !p)}
                                style={{
                                    position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                                    background: 'none', border: 'none', cursor: 'pointer',
                                    color: '#8696a0', padding: 4, display: 'flex', alignItems: 'center',
                                }}
                            >
                                {showPassword ? <BsEyeSlashFill size={16} /> : <BsEyeFill size={16} />}
                            </button>
                        </div>
                    </div>

                    {/* Submit */}
                    <button
                        id="login-submit"
                        type="submit"
                        disabled={isLoading || !email || !password}
                        style={{
                            width: '100%', padding: '13px', borderRadius: 12, border: 'none',
                            background: isLoading || !email || !password
                                ? '#1f2c33'
                                : 'linear-gradient(135deg, #00a884, #008069)',
                            color: isLoading || !email || !password ? '#8696a0' : '#fff',
                            fontSize: 15, fontWeight: 600, cursor: isLoading || !email || !password ? 'not-allowed' : 'pointer',
                            transition: 'all 0.2s', letterSpacing: 0.3,
                        }}
                    >
                        {isLoading ? (
                            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                <span style={{
                                    width: 16, height: 16, border: '2px solid #8696a0',
                                    borderTop: '2px solid #fff', borderRadius: '50%',
                                    animation: 'spin 0.8s linear infinite', display: 'inline-block',
                                }} />
                                Masuk…
                            </span>
                        ) : 'Masuk'}
                    </button>

                    <p style={{ color: '#8696a0', fontSize: 11, textAlign: 'center', marginTop: 20, opacity: 0.7 }}>
                        Internal tool — akses hanya untuk tim
                    </p>
                </form>
            </div>

            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                @keyframes spin { to { transform: rotate(360deg); } }
                input::placeholder { color: #3b4a54; }
            `}</style>
        </div>
    );
}
