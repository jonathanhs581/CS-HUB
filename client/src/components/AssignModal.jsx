import { useState, useCallback } from 'react';
import { HiOutlineXMark } from 'react-icons/hi2';
import { useAuth } from '../context/AuthContext';

const API = 'http://localhost:3001/api';

const STATUS_CONFIG = {
    online: { color: '#00A884', label: 'Online' },
    away: { color: '#F59E0B', label: 'Away' },
    lunch: { color: '#F97316', label: 'Lunch' },
    dinner: { color: '#8B5CF6', label: 'Dinner' },
    offline: { color: '#6B7280', label: 'Offline' },
};

export default function AssignModal({ contact, sessionId, agents, onClose, onAssigned, token }) {
    const { logout, user } = useAuth();
    const [loading, setLoading] = useState(null); // userId being assigned

    const authFetch = useCallback(async (url, opts = {}) => {
        const res = await fetch(url, {
            ...opts,
            headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) { logout(); return null; }
        return res;
    }, [token, logout]);

    const handleAssign = async (userId) => {
        setLoading(userId);
        try {
            const encodedJid = encodeURIComponent(contact.jid);
            const isAgent = user?.role === 'agent';
            const endpoint = isAgent ? 'transfer' : 'assign';
            
            const r = await authFetch(
                `${API}/sessions/${sessionId}/contacts/${encodedJid}/${endpoint}`,
                { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) }
            );
            if (r) {
                if (r.ok) {
                    const updated = await r.json();
                    onAssigned(updated);
                    onClose();
                } else {
                    const data = await r.json();
                    if (data.error === 'AGENT_OFFLINE') {
                        alert("Gagal Mentransfer: Agen yang dituju sedang tidak aktif. Silahkan pilih agen lain yang berstatus Online agar pelanggan segera terlayani.");
                    } else {
                        alert(data.error || 'Assign/Transfer failed');
                    }
                }
            }
        } finally {
            setLoading(null);
        }
    };

    const handleUnassign = () => handleAssign(null);

    // Sort: online first, then others
    const sorted = [...agents].sort((a, b) => {
        const order = { online: 0, away: 1, lunch: 2, dinner: 3, offline: 4 };
        return (order[a.status] ?? 5) - (order[b.status] ?? 5);
    });

    const displayName = contact.name || contact.jid?.split('@')[0] || 'Unknown';

    return (
        <div
            style={{
                position: 'fixed', inset: 0, zIndex: 3000,
                background: 'rgba(0,0,0,0.7)', display: 'flex',
                alignItems: 'center', justifyContent: 'center', padding: 16,
            }}
            onClick={e => e.target === e.currentTarget && onClose()}
        >
            <div style={{
                background: '#202c33', borderRadius: 16, width: '100%', maxWidth: 380,
                border: '1px solid #2a3942', boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
                overflow: 'hidden',
            }}>
                {/* Header */}
                <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '16px 20px', borderBottom: '1px solid #2a3942',
                }}>
                    <div>
                        <h2 style={{ color: '#e9edef', fontSize: 15, fontWeight: 700 }}>Assign Chat</h2>
                        <p style={{ color: '#8696a0', fontSize: 12, marginTop: 2 }}>{displayName}</p>
                    </div>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer' }}>
                        <HiOutlineXMark size={20} />
                    </button>
                </div>

                {/* Unassign option (only for Supervisor/Admin) */}
                {contact.assigned_to && user?.role !== 'agent' && (
                    <div style={{ padding: '10px 16px', borderBottom: '1px solid #2a3942' }}>
                        <button
                            onClick={handleUnassign}
                            disabled={loading !== null}
                            style={{
                                width: '100%', padding: '8px 12px', borderRadius: 8,
                                border: '1px dashed #3b4a54', background: 'transparent',
                                color: '#8696a0', cursor: 'pointer', fontSize: 13,
                                transition: 'all 0.15s',
                            }}
                            onMouseEnter={e => { e.currentTarget.style.borderColor = '#ef4444'; e.currentTarget.style.color = '#ef4444'; }}
                            onMouseLeave={e => { e.currentTarget.style.borderColor = '#3b4a54'; e.currentTarget.style.color = '#8696a0'; }}
                        >
                            🚫 Hapus Assignment
                        </button>
                    </div>
                )}

                {/* Agents list */}
                <div style={{ maxHeight: 320, overflowY: 'auto', padding: '8px 0' }}>
                    {sorted.length === 0 && (
                        <p style={{ color: '#8696a0', fontSize: 13, padding: '24px 16px', textAlign: 'center' }}>
                            Belum ada agent terdaftar
                        </p>
                    )}
                    {sorted.map(agent => {
                        const statusCfg = STATUS_CONFIG[agent.status] || STATUS_CONFIG.offline;
                        const isAssigned = contact.assigned_to === agent.id;
                        const isLoading = loading === agent.id;
                        const isOffline = agent.status !== 'online';
                        const isDisabled = loading !== null || (isOffline && !isAssigned);
                        return (
                            <button
                                key={agent.id}
                                onClick={() => handleAssign(agent.id)}
                                disabled={isDisabled}
                                style={{
                                    width: '100%', padding: '10px 16px',
                                    background: isAssigned ? 'rgba(0,168,132,0.1)' : 'transparent',
                                    border: 'none', cursor: isDisabled ? 'not-allowed' : 'pointer',
                                    display: 'flex', alignItems: 'center', gap: 12,
                                    opacity: (isOffline && !isAssigned) ? 0.5 : 1,
                                    transition: 'background 0.15s',
                                }}
                                onMouseEnter={e => { if (!isDisabled && !isAssigned) e.currentTarget.style.background = '#1f2c33'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = isAssigned ? 'rgba(0,168,132,0.1)' : 'transparent'; }}
                            >
                                {/* Avatar + status dot */}
                                <div style={{ position: 'relative', flexShrink: 0 }}>
                                    <div style={{
                                        width: 36, height: 36, borderRadius: '50%',
                                        background: '#2a3942', display: 'flex', alignItems: 'center',
                                        justifyContent: 'center', color: '#e9edef', fontSize: 13, fontWeight: 700,
                                    }}>
                                        {agent.name[0].toUpperCase()}
                                    </div>
                                    <div style={{
                                        position: 'absolute', bottom: 0, right: 0,
                                        width: 10, height: 10, borderRadius: '50%',
                                        background: statusCfg.color, border: '2px solid #202c33',
                                    }} />
                                </div>
                                <div style={{ flex: 1, textAlign: 'left' }}>
                                    <div style={{ color: '#e9edef', fontSize: 13, fontWeight: 500 }}>
                                        {agent.name}
                                        {isAssigned && <span style={{ color: '#00a884', fontSize: 11, marginLeft: 6 }}>● Assigned</span>}
                                    </div>
                                    <div style={{ color: statusCfg.color, fontSize: 11, marginTop: 1 }}>{statusCfg.label}</div>
                                </div>
                                {isLoading && (
                                    <div style={{
                                        width: 16, height: 16, border: '2px solid #1f2c33',
                                        borderTop: '2px solid #00a884', borderRadius: '50%',
                                        animation: 'spin 0.8s linear infinite',
                                    }} />
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}
