import React from 'react';

/**
 * ErrorBoundary — Catches unhandled JS errors in child components
 * and displays the error message instead of a blank white screen.
 *
 * React class component required — hooks don't support componentDidCatch.
 */
export default class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        this.setState({ errorInfo });
        console.error('[ErrorBoundary]', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div style={{
                    minHeight: '100vh', background: '#111B21',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    padding: 32, fontFamily: "'Inter', sans-serif",
                }}>
                    <div style={{
                        maxWidth: 560, width: '100%', background: '#202c33',
                        borderRadius: 16, border: '1px solid #ef4444',
                        padding: 32, textAlign: 'center',
                    }}>
                        <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
                        <h2 style={{ color: '#ef4444', fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
                            Terjadi Kesalahan
                        </h2>
                        <p style={{ color: '#8696a0', fontSize: 13, marginBottom: 20, lineHeight: 1.6 }}>
                            Halaman ini mengalami error. Silakan refresh atau kembali ke dashboard.
                        </p>
                        <pre style={{
                            background: '#111B21', color: '#f87171', padding: 16,
                            borderRadius: 8, fontSize: 11, textAlign: 'left',
                            overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                            maxHeight: 200, overflowY: 'auto', marginBottom: 20,
                            border: '1px solid #2a3942',
                        }}>
                            {this.state.error?.toString()}
                            {this.state.errorInfo?.componentStack && (
                                '\n\nComponent Stack:' + this.state.errorInfo.componentStack
                            )}
                        </pre>
                        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                            <button
                                onClick={() => window.location.reload()}
                                style={{
                                    padding: '10px 20px', borderRadius: 10, border: 'none',
                                    background: 'linear-gradient(135deg, #00a884, #008069)',
                                    color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                🔄 Refresh
                            </button>
                            <button
                                onClick={() => window.location.href = '/'}
                                style={{
                                    padding: '10px 20px', borderRadius: 10,
                                    border: '1px solid #2a3942', background: 'transparent',
                                    color: '#8696a0', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                ← Dashboard
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}
