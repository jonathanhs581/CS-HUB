import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRole } from '../hooks/useRole';
import { io } from 'socket.io-client';
import { HiOutlinePencilSquare, HiOutlineTrash, HiOutlineXMark } from 'react-icons/hi2';
import { BsPersonPlus } from 'react-icons/bs';
import PageHeader from '../components/PageHeader';
import { API_URL, API_BASE } from '../config';

const API = API_URL;

const ROLE_CONFIG = {
    super_admin: { label: 'Super Admin', bg: '#78350f', color: '#fcd34d', border: '#92400e' },
    supervisor: { label: 'Supervisor', bg: '#1e3a5f', color: '#60a5fa', border: '#1e40af' },
    agent: { label: 'Agent', bg: '#1f2c33', color: '#8696a0', border: '#2a3942' },
};

const STATUS_CONFIG = {
    online: { color: '#00A884', emoji: '🟢' },
    away: { color: '#F59E0B', emoji: '🟡' },
    lunch: { color: '#F97316', emoji: '🟠' },
    dinner: { color: '#8B5CF6', emoji: '🍽️' },
    offline: { color: '#6B7280', emoji: '🔴' },
};

function RoleBadge({ role }) {
    const cfg = ROLE_CONFIG[role] || ROLE_CONFIG.agent;
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center',
            padding: '2px 10px', borderRadius: 999,
            background: cfg.bg, color: cfg.color,
            border: `1px solid ${cfg.border}`,
            fontSize: 11, fontWeight: 600, letterSpacing: 0.3, whiteSpace: 'nowrap',
        }}>
            {cfg.label}
        </span>
    );
}

function Modal({ title, onClose, children }) {
    return (
        <div style={{
            position: 'fixed', inset: 0, zIndex: 2000,
            background: 'rgba(0,0,0,0.7)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: 16,
        }} onClick={e => e.target === e.currentTarget && onClose()}>
            <div style={{
                background: '#202c33', borderRadius: 16, width: '100%', maxWidth: 440,
                border: '1px solid #2a3942', boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
                overflow: 'hidden',
            }}>
                <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '18px 20px', borderBottom: '1px solid #2a3942',
                }}>
                    <h2 style={{ color: '#e9edef', fontSize: 16, fontWeight: 700 }}>{title}</h2>
                    <button
                        onClick={onClose}
                        style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', padding: 4 }}
                    >
                        <HiOutlineXMark size={20} />
                    </button>
                </div>
                <div style={{ padding: '20px' }}>{children}</div>
            </div>
        </div>
    );
}

function FormField({ label, error, children }) {
    return (
        <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', color: '#8696a0', fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {label}
            </label>
            {children}
            {error && <p style={{ color: '#e88080', fontSize: 11, marginTop: 4 }}>{error}</p>}
        </div>
    );
}

const inputStyle = {
    width: '100%', padding: '10px 12px', borderRadius: 8,
    background: '#111B21', border: '1px solid #2a3942',
    color: '#e9edef', fontSize: 13, outline: 'none', boxSizing: 'border-box',
    transition: 'border-color 0.2s',
};

const selectStyle = { ...inputStyle, cursor: 'pointer' };

function UserFormModal({ title, onClose, onSubmit, initialData, currentUserId }) {
    const [form, setForm] = useState({
        name: initialData?.name || '',
        email: initialData?.email || '',
        role: initialData?.role || 'agent',
        password: '',
    });
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const isEdit = !!initialData;
    const isSelf = initialData?.id === currentUserId;

    const handleSubmit = async () => {
        if (!form.name.trim()) return setError('Nama tidak boleh kosong');
        if (!form.email.trim()) return setError('Email tidak boleh kosong');
        if (!isEdit && !form.password.trim()) return setError('Password tidak boleh kosong');
        setError('');
        setLoading(true);
        try {
            const payload = { name: form.name, email: form.email, role: form.role };
            if (form.password) payload.password = form.password;
            if (!isEdit) payload.password = form.password;
            const err = await onSubmit(payload);
            if (err) setError(err);
        } finally {
            setLoading(false);
        }
    };

    const field = (key, val) => setForm(f => ({ ...f, [key]: val }));

    return (
        <Modal title={title} onClose={onClose}>
            {error && (
                <div style={{
                    background: 'rgba(234,67,53,0.12)', border: '1px solid rgba(234,67,53,0.3)',
                    borderRadius: 8, padding: '10px 12px', marginBottom: 16,
                    color: '#e88080', fontSize: 13,
                }}>
                    {error}
                </div>
            )}
            <FormField label="Nama Lengkap">
                <input style={inputStyle} value={form.name} onChange={e => field('name', e.target.value)}
                    placeholder="e.g. John Doe"
                    onFocus={e => e.target.style.borderColor = '#00a884'}
                    onBlur={e => e.target.style.borderColor = '#2a3942'}
                />
            </FormField>
            <FormField label="Email">
                <input style={inputStyle} type="email" value={form.email} onChange={e => field('email', e.target.value)}
                    placeholder="agent@company.com"
                    onFocus={e => e.target.style.borderColor = '#00a884'}
                    onBlur={e => e.target.style.borderColor = '#2a3942'}
                />
            </FormField>
            <FormField label="Role">
                <select
                    style={selectStyle}
                    value={form.role}
                    onChange={e => field('role', e.target.value)}
                    disabled={isSelf}
                    title={isSelf ? 'Cannot change your own role' : ''}
                    onFocus={e => e.target.style.borderColor = '#00a884'}
                    onBlur={e => e.target.style.borderColor = '#2a3942'}
                >
                    <option value="super_admin">Super Admin</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="agent">Agent</option>
                </select>
                {isSelf && <p style={{ color: '#8696a0', fontSize: 11, marginTop: 4 }}>Tidak bisa ubah role sendiri</p>}
            </FormField>
            <FormField label={isEdit ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password'}>
                <input style={inputStyle} type="password" value={form.password} onChange={e => field('password', e.target.value)}
                    placeholder={isEdit ? '(biarkan kosong)' : '••••••••'}
                    onFocus={e => e.target.style.borderColor = '#00a884'}
                    onBlur={e => e.target.style.borderColor = '#2a3942'}
                />
            </FormField>
            <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <button onClick={onClose} style={{
                    flex: 1, padding: '10px', borderRadius: 8, border: '1px solid #2a3942',
                    background: 'transparent', color: '#8696a0', cursor: 'pointer', fontSize: 14, fontWeight: 500,
                }}>
                    Batal
                </button>
                <button onClick={handleSubmit} disabled={loading} style={{
                    flex: 2, padding: '10px', borderRadius: 8, border: 'none',
                    background: loading ? '#1f2c33' : 'linear-gradient(135deg, #00a884, #008069)',
                    color: loading ? '#8696a0' : '#fff', cursor: loading ? 'not-allowed' : 'pointer',
                    fontSize: 14, fontWeight: 600,
                }}>
                    {loading ? 'Menyimpan…' : (isEdit ? 'Simpan Perubahan' : 'Tambah User')}
                </button>
            </div>
        </Modal>
    );
}

export default function UserManagement() {
    const { user, token, logout, authFetch } = useAuth();
    const { roleLoaded } = useRole();
    const navigate = useNavigate();
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showAdd, setShowAdd] = useState(false);
    const [editTarget, setEditTarget] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [toast, setToast] = useState(null);

    const showToast = (msg, type = 'success') => {
        setToast({ msg, type });
        setTimeout(() => setToast(null), 3000);
    };

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        try {
            const r = await authFetch(`${API}/users`);
            if (r) {
                const data = await r.json();
                if (r.ok) {
                    setUsers(data);
                } else {
                    console.error('Failed to fetch users:', data.error);
                    showToast(data.error || 'Failed to load users', 'error');
                    setUsers([]);
                }
            }
        } catch (err) {
            console.error('Error fetching users:', err);
            setUsers([]);
        } finally {
            setLoading(false);
        }
    }, [authFetch]);

    useEffect(() => { if (roleLoaded) fetchUsers(); }, [fetchUsers, roleLoaded]);

    useEffect(() => {
        if (!token || user?.role !== 'super_admin') return;

        const socket = io(API_BASE, {
            transports: ['websocket', 'polling'],
            auth: { token },
        });

        socket.on('user-login-sync', () => {
            fetchUsers();
        });

        return () => {
            socket.disconnect();
        };
    }, [token, user?.role, fetchUsers]);

    if (!roleLoaded) {
        return (
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                height: '100vh', background: '#111B21', color: '#8696a0', fontSize: 14,
            }}>
                Memuat...
            </div>
        );
    }

    if (user?.role !== 'super_admin') {
        return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#111B21' }}>
                <p style={{ color: '#8696a0' }}>Akses ditolak.</p>
            </div>
        );
    }

    const handleAdd = async (payload) => {
        const r = await authFetch(`${API}/users`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!r) return 'Request gagal';
        const data = await r.json();
        if (!r.ok) return data.error || 'Gagal menambah user';
        setShowAdd(false);
        fetchUsers();
        showToast(`User ${data.name} berhasil ditambah`);
        return null;
    };

    const handleEdit = async (payload) => {
        const r = await authFetch(`${API}/users/${editTarget.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!r) return 'Request gagal';
        const data = await r.json();
        if (!r.ok) return data.error || 'Gagal mengupdate user';
        setEditTarget(null);
        fetchUsers();
        showToast(`User ${data.name} berhasil diupdate`);
        return null;
    };

    const handleDelete = async () => {
        setDeleteLoading(true);
        try {
            const r = await authFetch(`${API}/users/${deleteTarget.id}`, { method: 'DELETE' });
            if (!r) return;
            const data = await r.json();
            if (!r.ok) { showToast(data.error || 'Gagal hapus user', 'error'); return; }
            setDeleteTarget(null);
            fetchUsers();
            showToast(`User ${deleteTarget.name} dihapus`);
        } finally {
            setDeleteLoading(false);
        }
    };

    const formatDate = (ts) => {
        if (!ts) return '-';
        return new Date(ts * 1000).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    return (
        <div style={{ minHeight: '100vh', background: '#111B21', fontFamily: "'Inter', sans-serif" }}>
            <PageHeader
                title="User Management"
                subtitle={`${users.length} user terdaftar`}
                backPath="/"
                breadcrumbs={[
                    { label: 'Dashboard', path: '/' },
                    { label: 'User Management' },
                ]}
                actions={
                    <button
                        onClick={() => setShowAdd(true)}
                        style={{
                            display: 'flex', alignItems: 'center', gap: 8, padding: '9px 16px',
                            borderRadius: 10, border: 'none',
                            background: 'linear-gradient(135deg, #00a884, #008069)',
                            color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(0,168,132,0.3)',
                        }}
                    >
                        <BsPersonPlus size={16} />
                        Tambah Agent
                    </button>
                }
            />

            {/* Table */}
            <div style={{ padding: '24px', overflowX: 'auto' }}>
                {loading ? (
                    <div style={{ textAlign: 'center', padding: '60px 0', color: '#8696a0' }}>
                        <div style={{
                            width: 32, height: 32, border: '3px solid #1f2c33',
                            borderTop: '3px solid #00a884', borderRadius: '50%',
                            animation: 'spin 0.8s linear infinite', margin: '0 auto 12px',
                        }} />
                        Loading users…
                    </div>
                ) : (
                    <table style={{
                        width: '100%', borderCollapse: 'collapse', minWidth: 600,
                        background: '#202c33', borderRadius: 14, overflow: 'hidden',
                        border: '1px solid #2a3942',
                    }}>
                        <thead>
                            <tr style={{ background: '#1f2c33', borderBottom: '1px solid #2a3942' }}>
                                {['Nama', 'Email', 'Role', 'Status', 'Bergabung', 'Aksi'].map(h => (
                                    <th key={h} style={{
                                        padding: '12px 16px', textAlign: 'left',
                                        color: '#8696a0', fontSize: 11, fontWeight: 600,
                                        textTransform: 'uppercase', letterSpacing: 0.5,
                                    }}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((u, i) => {
                                const statusCfg = STATUS_CONFIG[u.status] || STATUS_CONFIG.offline;
                                const isMe = u.id === user.id;
                                return (
                                    <tr key={u.id} style={{
                                        borderBottom: i < users.length - 1 ? '1px solid #2a3942' : 'none',
                                        transition: 'background 0.15s',
                                    }}
                                        onMouseEnter={e => e.currentTarget.style.background = '#1f2c33'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                    >
                                        <td style={{ padding: '14px 16px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <div style={{
                                                    width: 34, height: 34, borderRadius: '50%',
                                                    background: '#2a3942', display: 'flex',
                                                    alignItems: 'center', justifyContent: 'center',
                                                    color: '#e9edef', fontSize: 13, fontWeight: 700,
                                                    border: `2px solid ${statusCfg.color}`, flexShrink: 0,
                                                }}>
                                                    {u.name[0].toUpperCase()}
                                                </div>
                                                <div>
                                                    <div style={{ color: '#e9edef', fontSize: 13, fontWeight: 500 }}>
                                                        {u.name}{isMe && <span style={{ color: '#00a884', fontSize: 10, marginLeft: 6 }}>Kamu</span>}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td style={{ padding: '14px 16px', color: '#8696a0', fontSize: 13 }}>{u.email}</td>
                                        <td style={{ padding: '14px 16px' }}><RoleBadge role={u.role} /></td>
                                        <td style={{ padding: '14px 16px' }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <span style={{ fontSize: 12 }}>{statusCfg.emoji}</span>
                                                <span style={{ color: statusCfg.color, fontSize: 12, fontWeight: 500, textTransform: 'capitalize' }}>
                                                    {u.status}
                                                </span>
                                            </span>
                                        </td>
                                        <td style={{ padding: '14px 16px', color: '#8696a0', fontSize: 12 }}>{formatDate(u.created_at)}</td>
                                        <td style={{ padding: '14px 16px' }}>
                                            <div style={{ display: 'flex', gap: 6 }}>
                                                <button
                                                    onClick={() => setEditTarget(u)}
                                                    style={{
                                                        padding: '6px 10px', borderRadius: 7, border: '1px solid #2a3942',
                                                        background: 'transparent', color: '#8696a0', cursor: 'pointer',
                                                        display: 'flex', alignItems: 'center', transition: 'all 0.15s',
                                                    }}
                                                    onMouseEnter={e => { e.currentTarget.style.borderColor = '#00a884'; e.currentTarget.style.color = '#00a884'; }}
                                                    onMouseLeave={e => { e.currentTarget.style.borderColor = '#2a3942'; e.currentTarget.style.color = '#8696a0'; }}
                                                    title="Edit"
                                                >
                                                    <HiOutlinePencilSquare size={15} />
                                                </button>
                                                <button
                                                    onClick={() => !isMe && setDeleteTarget(u)}
                                                    disabled={isMe}
                                                    style={{
                                                        padding: '6px 10px', borderRadius: 7, border: '1px solid #2a3942',
                                                        background: 'transparent', color: isMe ? '#3b4a54' : '#8696a0',
                                                        cursor: isMe ? 'not-allowed' : 'pointer',
                                                        display: 'flex', alignItems: 'center', transition: 'all 0.15s',
                                                        opacity: isMe ? 0.4 : 1,
                                                    }}
                                                    onMouseEnter={e => { if (!isMe) { e.currentTarget.style.borderColor = '#ef4444'; e.currentTarget.style.color = '#ef4444'; } }}
                                                    onMouseLeave={e => { e.currentTarget.style.borderColor = '#2a3942'; e.currentTarget.style.color = '#8696a0'; }}
                                                    title={isMe ? 'Tidak bisa hapus akun sendiri' : 'Hapus'}
                                                >
                                                    <HiOutlineTrash size={15} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Add Modal */}
            {showAdd && (
                <UserFormModal
                    title="Tambah User Baru"
                    onClose={() => setShowAdd(false)}
                    onSubmit={handleAdd}
                    currentUserId={user.id}
                />
            )}

            {/* Edit Modal */}
            {editTarget && (
                <UserFormModal
                    title={`Edit: ${editTarget.name}`}
                    onClose={() => setEditTarget(null)}
                    onSubmit={handleEdit}
                    initialData={editTarget}
                    currentUserId={user.id}
                />
            )}

            {/* Delete Confirm Modal */}
            {deleteTarget && (
                <Modal title="Hapus User" onClose={() => setDeleteTarget(null)}>
                    <p style={{ color: '#e9edef', fontSize: 14, marginBottom: 8 }}>
                        Yakin ingin menghapus <strong>{deleteTarget.name}</strong>?
                    </p>
                    <p style={{ color: '#8696a0', fontSize: 12, marginBottom: 20 }}>
                        Tindakan ini tidak bisa dibatalkan.
                    </p>
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button onClick={() => setDeleteTarget(null)} style={{
                            flex: 1, padding: '10px', borderRadius: 8, border: '1px solid #2a3942',
                            background: 'transparent', color: '#8696a0', cursor: 'pointer', fontSize: 14,
                        }}>
                            Batal
                        </button>
                        <button onClick={handleDelete} disabled={deleteLoading} style={{
                            flex: 2, padding: '10px', borderRadius: 8, border: 'none',
                            background: deleteLoading ? '#1f2c33' : '#ef4444',
                            color: '#fff', cursor: deleteLoading ? 'not-allowed' : 'pointer', fontSize: 14, fontWeight: 600,
                        }}>
                            {deleteLoading ? 'Menghapus…' : 'Ya, Hapus'}
                        </button>
                    </div>
                </Modal>
            )}

            {/* Toast */}
            {toast && (
                <div style={{
                    position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
                    background: toast.type === 'error' ? '#ef4444' : '#00a884',
                    color: '#fff', padding: '10px 20px', borderRadius: 10,
                    fontSize: 13, fontWeight: 500, zIndex: 3000,
                    boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
                    animation: 'fadeUp 0.25s ease-out',
                }}>
                    {toast.msg}
                </div>
            )}

            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                @keyframes spin { to { transform: rotate(360deg); } }
            `}</style>
        </div>
    );
}
