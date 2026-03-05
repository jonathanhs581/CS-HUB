import { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRole } from '../hooks/useRole';

const API = 'http://localhost:3001/api';

const CATEGORY_CONFIG = {
    umum: { label: 'Umum', color: '#9ca3af', bg: 'rgba(156,163,175,0.15)' },
    billing: { label: 'Billing', color: '#eab308', bg: 'rgba(234,179,8,0.15)' },
    teknis: { label: 'Teknis', color: '#38bdf8', bg: 'rgba(56,189,248,0.15)' },
    komplain: { label: 'Komplain', color: '#ef4444', bg: 'rgba(239,68,68,0.15)' },
};

const TABS = ['Semua', 'umum', 'billing', 'teknis', 'komplain'];

const emptyForm = { title: '', shortcut: '', content: '', category: 'umum', session_id: '' };

function TemplateModal({ form, setForm, sessions, onSave, onClose, isEditing, error }) {
    return (
        <div style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
        }}>
            <div style={{
                background: 'var(--bg-secondary, #1a2733)', borderRadius: 16, width: '100%', maxWidth: 820,
                border: '1px solid var(--border-color)', boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
                display: 'flex', flexDirection: 'column', maxHeight: '90vh', overflow: 'auto',
            }}>
                {/* Header */}
                <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                        {isEditing ? '✏️ Edit Template' : '➕ Tambah Template'}
                    </h2>
                    <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 22 }}>×</button>
                </div>

                <div style={{ display: 'flex', gap: 24, padding: '24px', flexWrap: 'wrap' }}>
                    {/* LEFT — Form */}
                    <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Shortcut</span>
                            <input
                                value={form.shortcut}
                                onChange={e => {
                                    let v = e.target.value;
                                    if (v && !v.startsWith('/')) v = '/' + v;
                                    setForm(f => ({ ...f, shortcut: v }));
                                }}
                                placeholder="/shortcut"
                                style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--bg-chat)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontFamily: 'monospace', fontSize: 14, outline: 'none' }}
                            />
                        </label>

                        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Judul</span>
                            <input
                                value={form.title}
                                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                                placeholder="Nama template..."
                                style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--bg-chat)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                            />
                        </label>

                        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Kategori</span>
                            <select
                                value={form.category}
                                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                                style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--bg-chat)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                            >
                                <option value="umum">Umum</option>
                                <option value="billing">Billing</option>
                                <option value="teknis">Teknis</option>
                                <option value="komplain">Komplain</option>
                            </select>
                        </label>

                        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Berlaku Untuk</span>
                            <select
                                value={form.session_id}
                                onChange={e => setForm(f => ({ ...f, session_id: e.target.value }))}
                                style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--bg-chat)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                            >
                                <option value="">Semua Session (Global)</option>
                                {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                        </label>

                        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Isi Pesan</span>
                                <span style={{ fontSize: 11, color: form.content.length > 950 ? '#ef4444' : 'var(--text-secondary)' }}>{form.content.length} / 1000</span>
                            </div>
                            <textarea
                                value={form.content}
                                onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                                placeholder="Isi template yang akan dikirim..."
                                maxLength={1000}
                                rows={5}
                                style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--bg-chat)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: 14, outline: 'none', resize: 'vertical', width: '100%' }}
                            />
                        </label>

                        {error && <p style={{ color: '#ef4444', fontSize: 13 }}>{error}</p>}
                    </div>

                    {/* RIGHT — Preview */}
                    <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Preview Pesan</span>
                        <div style={{ background: 'var(--bg-chat, #0b1218)', borderRadius: 12, padding: 16, flex: 1, display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                            <div style={{
                                maxWidth: '85%', padding: '8px 12px 4px', borderRadius: '10px 10px 2px 10px',
                                background: 'var(--bg-bubble-sent, #005c4b)',
                                boxShadow: '0 1px 1px rgba(0,0,0,0.2)', wordBreak: 'break-word',
                            }}>
                                <p style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--text-primary)', whiteSpace: 'pre-wrap', margin: 0 }}>
                                    {form.content || <span style={{ opacity: 0.4 }}>Isi pesan akan muncul di sini...</span>}
                                </p>
                                <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', textAlign: 'right', marginTop: 4 }}>
                                    {new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    <button onClick={onClose} style={{ padding: '10px 20px', borderRadius: 8, background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 14 }}>Batal</button>
                    <button onClick={onSave} style={{ padding: '10px 20px', borderRadius: 8, background: 'var(--accent-green)', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                        {isEditing ? 'Simpan Perubahan' : 'Tambah Template'}
                    </button>
                </div>
            </div>
        </div>
    );
}

function DeleteModal({ item, onConfirm, onClose }) {
    return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1001, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ background: 'var(--bg-secondary, #1a2733)', borderRadius: 14, padding: 28, maxWidth: 380, width: '100%', border: '1px solid var(--border-color)', margin: 16 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 10 }}>🗑️ Hapus Template</h3>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 20 }}>
                    Hapus template <code style={{ color: 'var(--accent-green)', background: 'rgba(0,168,132,0.1)', padding: '2px 6px', borderRadius: 5 }}>{item.shortcut}</code>? Tindakan ini tidak dapat dibatalkan.
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                    <button onClick={onClose} style={{ padding: '9px 18px', borderRadius: 8, background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 14 }}>Batal</button>
                    <button onClick={onConfirm} style={{ padding: '9px 18px', borderRadius: 8, background: '#ef4444', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>Hapus</button>
                </div>
            </div>
        </div>
    );
}

export default function CannedResponses() {
    const { token } = useAuth();
    const { isSuperAdmin, isSupervisor } = useRole();
    const canManage = isSuperAdmin || isSupervisor;

    const [responses, setResponses] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [activeTab, setActiveTab] = useState('Semua');
    const [showModal, setShowModal] = useState(false);
    const [editTarget, setEditTarget] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [modalError, setModalError] = useState('');

    useEffect(() => {
        if (!canManage) return;
        fetch(`${API}/canned-responses`, { headers: { Authorization: `Bearer ${token}` } })
            .then(res => res.json()).then(data => { if (Array.isArray(data)) setResponses(data); })
            .catch(console.error);
        fetch(`${API}/sessions`, { headers: { Authorization: `Bearer ${token}` } })
            .then(res => res.json()).then(data => { if (Array.isArray(data)) setSessions(data); })
            .catch(console.error);
    }, [canManage, token]);

    if (!canManage) return <Navigate to="/dashboard" replace />;

    const filtered = activeTab === 'Semua' ? responses : responses.filter(r => r.category === activeTab);

    const openAdd = () => { setForm(emptyForm); setEditTarget(null); setModalError(''); setShowModal(true); };
    const openEdit = (r) => { setForm({ title: r.title, shortcut: r.shortcut, content: r.content, category: r.category, session_id: r.session_id || '' }); setEditTarget(r); setModalError(''); setShowModal(true); };

    const handleSave = async () => {
        setModalError('');
        if (!form.title.trim() || !form.shortcut.trim() || !form.content.trim()) {
            return setModalError('Semua field wajib diisi');
        }
        const sc = form.shortcut.startsWith('/') ? form.shortcut : '/' + form.shortcut;
        const body = { title: form.title, shortcut: sc, content: form.content, category: form.category, session_id: form.session_id || null };
        try {
            const url = editTarget ? `${API}/canned-responses/${editTarget.id}` : `${API}/canned-responses`;
            const method = editTarget ? 'PATCH' : 'POST';
            const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
            const data = await res.json();
            if (!res.ok) return setModalError(data.error || 'Gagal menyimpan');
            if (editTarget) {
                setResponses(prev => prev.map(r => r.id === editTarget.id ? data : r));
            } else {
                setResponses(prev => [...prev, data]);
            }
            setShowModal(false);
        } catch (_) {
            setModalError('Terjadi kesalahan, coba lagi');
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        try {
            await fetch(`${API}/canned-responses/${deleteTarget.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
            setResponses(prev => prev.filter(r => r.id !== deleteTarget.id));
            setDeleteTarget(null);
        } catch (_) { /* silently fail */ }
    };

    const sessionName = (id) => sessions.find(s => s.id === id)?.name;

    return (
        <div style={{ flex: 1, background: 'var(--bg-primary)', display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
            {/* Header */}
            <header style={{ padding: '20px 32px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                    <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)' }}>⚡ Canned Responses</h1>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>Kelola template balasan cepat untuk semua agent</p>
                </div>
                <button
                    onClick={openAdd}
                    style={{ padding: '10px 20px', borderRadius: 10, background: 'var(--accent-green)', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}
                >
                    + Tambah Template
                </button>
            </header>

            {/* Filter Tabs */}
            <div style={{ padding: '12px 32px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-primary)', display: 'flex', gap: 8 }}>
                {TABS.map(tab => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        style={{
                            padding: '6px 16px', borderRadius: 20, fontSize: 13, fontWeight: 600, cursor: 'pointer',
                            border: '1px solid', transition: 'all 0.15s',
                            borderColor: activeTab === tab ? 'var(--accent-green)' : 'var(--border-color)',
                            background: activeTab === tab ? 'rgba(0,168,132,0.15)' : 'transparent',
                            color: activeTab === tab ? 'var(--accent-green)' : 'var(--text-secondary)',
                        }}
                    >
                        {tab === 'Semua' ? `Semua (${responses.length})` : `${CATEGORY_CONFIG[tab].label} (${responses.filter(r => r.category === tab).length})`}
                    </button>
                ))}
            </div>

            {/* Card Grid */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '24px 32px' }}>
                {filtered.length === 0 ? (
                    <div style={{ textAlign: 'center', paddingTop: 60, color: 'var(--text-secondary)', fontSize: 15 }}>
                        Tidak ada template di kategori ini.
                    </div>
                ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 16 }}>
                        {filtered.map(r => {
                            const cat = CATEGORY_CONFIG[r.category] || CATEGORY_CONFIG.umum;
                            return (
                                <div key={r.id} style={{
                                    background: 'var(--bg-secondary)', borderRadius: 12, border: '1px solid var(--border-color)',
                                    padding: 18, display: 'flex', flexDirection: 'column', gap: 10,
                                    transition: 'border-color 0.2s', cursor: 'default',
                                    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                                }}
                                    onMouseEnter={e => e.currentTarget.style.borderColor = 'rgba(0,168,132,0.4)'}
                                    onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border-color)'}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                        <span style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 700, color: 'var(--accent-green)', background: 'rgba(0,168,132,0.12)', padding: '3px 10px', borderRadius: 6 }}>
                                            {r.shortcut}
                                        </span>
                                        <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', flex: 1 }}>{r.title}</span>
                                    </div>
                                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                        {r.content}
                                    </p>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, fontWeight: 600, background: cat.bg, color: cat.color }}>
                                                {cat.label}
                                            </span>
                                            <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, fontWeight: 500, background: r.session_id ? 'rgba(96,165,250,0.12)' : 'rgba(156,163,175,0.12)', color: r.session_id ? '#60a5fa' : '#9ca3af' }}>
                                                {r.session_id ? (sessionName(r.session_id) || r.session_id) : 'Global'}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            <button onClick={() => openEdit(r)} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>Edit</button>
                                            <button onClick={() => setDeleteTarget(r)} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #ef444440', background: 'rgba(239,68,68,0.08)', color: '#ef4444', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>Hapus</button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Modals */}
            {showModal && (
                <TemplateModal form={form} setForm={setForm} sessions={sessions} onSave={handleSave} onClose={() => setShowModal(false)} isEditing={!!editTarget} error={modalError} />
            )}
            {deleteTarget && (
                <DeleteModal item={deleteTarget} onConfirm={handleDelete} onClose={() => setDeleteTarget(null)} />
            )}
        </div>
    );
}
