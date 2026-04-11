import { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRole } from '../hooks/useRole';

const API = 'http://localhost:3001/api';

const STATUS_COLORS = {
    online: { color: '#00A884', label: 'Online' },
    away: { color: '#F59E0B', label: 'Away' },
    lunch: { color: '#F97316', label: 'Lunch' },
    dinner: { color: '#8B5CF6', label: 'Dinner' },
    offline: { color: '#6B7280', label: 'Offline' },
};

function ProgressBar({ value, max }) {
    const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
    const color = pct > 80 ? '#ef4444' : pct > 50 ? '#f59e0b' : '#00A884';
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, height: 8, borderRadius: 999, background: 'var(--bg-contact-hover)', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 999, transition: 'width 0.4s ease' }} />
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums', minWidth: 40, textAlign: 'right' }}>
                {value}/{max}
            </span>
        </div>
    );
}

export default function Settings() {
    const { token } = useAuth();
    const { isSuperAdmin } = useRole();

    const [settings, setSettings] = useState({ auto_assign_enabled: true, max_tickets_per_agent: 20 });
    const [maxInput, setMaxInput] = useState('20');
    const [isSaving, setIsSaving] = useState(false);
    const [savedMsg, setSavedMsg] = useState('');

    // SLA settings
    const [slaYellow, setSlaYellow] = useState('15');
    const [slaRed, setSlaRed] = useState('60');
    const [isSavingSla, setIsSavingSla] = useState(false);
    const [slaSavedMsg, setSlaSavedMsg] = useState('');

    const [workload, setWorkload] = useState({ agents: [], unassigned_count: 0 });
    const [lastUpdated, setLastUpdated] = useState(Date.now());
    const [secondsAgo, setSecondsAgo] = useState(0);

    if (!isSuperAdmin) return <Navigate to="/dashboard" replace />;

    const fetchSettings = useCallback(async () => {
        try {
            const res = await fetch(`${API}/settings`, { headers: { Authorization: `Bearer ${token}` } });
            if (res.ok) {
                const data = await res.json();
                setSettings(data);
                setMaxInput(String(data.max_tickets_per_agent ?? 20));
                if (data.sla_yellow_mins !== undefined) setSlaYellow(String(data.sla_yellow_mins));
                if (data.sla_red_mins !== undefined) setSlaRed(String(data.sla_red_mins));
            }
        } catch (_) { }
    }, [token]);

    const fetchWorkload = useCallback(async () => {
        try {
            const res = await fetch(`${API}/agents/workload`, { headers: { Authorization: `Bearer ${token}` } });
            if (res.ok) {
                const data = await res.json();
                setWorkload(data);
                setLastUpdated(Date.now());
                setSecondsAgo(0);
            }
        } catch (_) { }
    }, [token]);

    useEffect(() => {
        fetchSettings();
        fetchWorkload();
    }, [fetchSettings, fetchWorkload]);

    // Auto refresh workload every 30s
    useEffect(() => {
        const refreshInterval = setInterval(fetchWorkload, 30000);
        const tickInterval = setInterval(() => setSecondsAgo(Math.floor((Date.now() - lastUpdated) / 1000)), 1000);
        return () => { clearInterval(refreshInterval); clearInterval(tickInterval); };
    }, [fetchWorkload, lastUpdated]);

    const handleToggleAutoAssign = async () => {
        const newVal = !settings.auto_assign_enabled;
        setSettings(s => ({ ...s, auto_assign_enabled: newVal }));
        await fetch(`${API}/settings`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ auto_assign_enabled: newVal }),
        });
    };

    const handleSaveMax = async () => {
        const v = parseInt(maxInput);
        if (isNaN(v) || v < 1 || v > 100) return;
        setIsSaving(true);
        try {
            const res = await fetch(`${API}/settings`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ max_tickets_per_agent: v }),
            });
            if (res.ok) {
                const data = await res.json();
                setSettings(data);
                setSavedMsg('✅ Disimpan!');
                setTimeout(() => setSavedMsg(''), 2500);
                await fetchWorkload();
            }
        } finally { setIsSaving(false); }
    };

    return (
        <div style={{ flex: 1, background: 'var(--bg-primary)', display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
            {/* Header */}
            <header style={{ padding: '20px 32px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                    <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)' }}>⚙️ Pengaturan</h1>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>Konfigurasi sistem dan auto-assign tiket</p>
                </div>
            </header>

            <div style={{ flex: 1, overflowY: 'auto', padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 24 }}>
                {/* Auto-assign Settings Card */}
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 14, border: '1px solid var(--border-color)', padding: '24px 28px' }}>
                    <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 20 }}>⚡ Auto-Assign Settings</h2>

                    {/* Toggle */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, padding: '16px 20px', background: 'var(--bg-contact-hover)', borderRadius: 10, border: '1px solid var(--border-color)' }}>
                        <div>
                            <p style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 15 }}>Auto-assign Aktif</p>
                            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                                Chat masuk akan otomatis dibagikan ke agent yang sedang Online
                            </p>
                        </div>
                        <button
                            onClick={handleToggleAutoAssign}
                            style={{
                                width: 52, height: 28, borderRadius: 999,
                                background: settings.auto_assign_enabled ? '#00A884' : 'var(--border-color)',
                                border: 'none', cursor: 'pointer', position: 'relative',
                                transition: 'background 0.25s', flexShrink: 0,
                            }}
                        >
                            <span style={{
                                position: 'absolute', top: 3,
                                left: settings.auto_assign_enabled ? 27 : 3,
                                width: 22, height: 22, borderRadius: '50%',
                                background: '#fff', transition: 'left 0.25s',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                            }} />
                        </button>
                    </div>

                    {/* Max tickets */}
                    <div>
                        <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6, fontSize: 15 }}>
                            Maksimal Tiket per Agent
                        </label>
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 14 }}>
                            Agent tidak akan menerima chat baru jika sudah mencapai batas ini
                        </p>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <input
                                type="number"
                                min={1}
                                max={100}
                                value={maxInput}
                                onChange={e => setMaxInput(e.target.value)}
                                style={{
                                    width: 100, padding: '9px 14px', borderRadius: 8, fontSize: 15, fontWeight: 600,
                                    background: 'var(--bg-chat)', border: '1px solid var(--border-color)',
                                    color: 'var(--text-primary)', outline: 'none', textAlign: 'center',
                                }}
                            />
                            <button
                                onClick={handleSaveMax}
                                disabled={isSaving}
                                style={{
                                    padding: '9px 20px', borderRadius: 8, background: 'var(--accent-green)', border: 'none',
                                    color: '#fff', fontWeight: 600, fontSize: 14, cursor: isSaving ? 'wait' : 'pointer',
                                    opacity: isSaving ? 0.7 : 1, transition: 'opacity 0.2s',
                                }}
                            >
                                {isSaving ? 'Menyimpan...' : 'Simpan'}
                            </button>
                            {savedMsg && <span style={{ color: '#00A884', fontWeight: 600, fontSize: 14 }}>{savedMsg}</span>}
                        </div>
                    </div>
                </div>

                {/* SLA Configuration Card */}
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 14, border: '1px solid var(--border-color)', padding: '24px 28px' }}>
                    <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>⏱️ SLA Timer Settings</h2>
                    <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 20 }}>
                        Konfigurasi batas waktu SLA. Timer akan berubah warna di header chat agent.
                    </p>

                    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 20 }}>
                        {/* Yellow threshold */}
                        <div style={{ flex: '1 1 200px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#eab308' }} />
                                <label style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 14 }}>Warning (Kuning)</label>
                            </div>
                            <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
                                Timer berubah kuning setelah menit ini
                            </p>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                    type="number" min={1} max={1440}
                                    value={slaYellow}
                                    onChange={e => setSlaYellow(e.target.value)}
                                    style={{
                                        width: 80, padding: '8px 12px', borderRadius: 8, fontSize: 15, fontWeight: 600,
                                        background: 'var(--bg-chat)', border: '1px solid var(--border-color)',
                                        color: '#eab308', outline: 'none', textAlign: 'center',
                                    }}
                                />
                                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>menit</span>
                            </div>
                        </div>

                        {/* Red threshold */}
                        <div style={{ flex: '1 1 200px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ef4444' }} />
                                <label style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 14 }}>Breached (Merah)</label>
                            </div>
                            <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
                                Timer berubah merah setelah menit ini
                            </p>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                    type="number" min={1} max={1440}
                                    value={slaRed}
                                    onChange={e => setSlaRed(e.target.value)}
                                    style={{
                                        width: 80, padding: '8px 12px', borderRadius: 8, fontSize: 15, fontWeight: 600,
                                        background: 'var(--bg-chat)', border: '1px solid var(--border-color)',
                                        color: '#ef4444', outline: 'none', textAlign: 'center',
                                    }}
                                />
                                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>menit</span>
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <button
                            onClick={async () => {
                                const y = parseInt(slaYellow);
                                const r = parseInt(slaRed);
                                if (isNaN(y) || y < 1 || isNaN(r) || r < 1) return;
                                if (y >= r) { alert('Warning harus lebih kecil dari Breached'); return; }
                                setIsSavingSla(true);
                                try {
                                    const res = await fetch(`${API}/settings`, {
                                        method: 'PATCH',
                                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                        body: JSON.stringify({ sla_yellow_mins: y, sla_red_mins: r }),
                                    });
                                    if (res.ok) {
                                        const data = await res.json();
                                        setSettings(data);
                                        setSlaSavedMsg('✅ SLA Disimpan!');
                                        setTimeout(() => setSlaSavedMsg(''), 2500);
                                    }
                                } finally { setIsSavingSla(false); }
                            }}
                            disabled={isSavingSla}
                            style={{
                                padding: '9px 20px', borderRadius: 8, background: 'var(--accent-green)', border: 'none',
                                color: '#fff', fontWeight: 600, fontSize: 14, cursor: isSavingSla ? 'wait' : 'pointer',
                                opacity: isSavingSla ? 0.7 : 1, transition: 'opacity 0.2s',
                            }}
                        >
                            {isSavingSla ? 'Menyimpan...' : 'Simpan SLA'}
                        </button>
                        {slaSavedMsg && <span style={{ color: '#00A884', fontWeight: 600, fontSize: 14 }}>{slaSavedMsg}</span>}
                    </div>

                    {/* SLA Preview */}
                    <div style={{ marginTop: 16, padding: '12px 16px', background: 'var(--bg-contact-hover)', borderRadius: 10, border: '1px solid var(--border-color)' }}>
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8, fontWeight: 600 }}>Preview Timer:</p>
                        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e' }} />
                                <span style={{ fontSize: 12, color: '#22c55e', fontWeight: 600 }}>ON TIME</span>
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>0 – {slaYellow} menit</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#eab308' }} />
                                <span style={{ fontSize: 12, color: '#eab308', fontWeight: 600 }}>WARNING</span>
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{slaYellow} – {slaRed} menit</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
                                <span style={{ fontSize: 12, color: '#ef4444', fontWeight: 600 }}>BREACHED</span>
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{slaRed}+ menit</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Workload Table */}
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 14, border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                    <div style={{ padding: '20px 28px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>👥 Beban Agent Saat Ini</h2>
                            {workload.unassigned_count > 0 && (
                                <p style={{ fontSize: 13, color: '#f59e0b', marginTop: 4, fontWeight: 500 }}>
                                    ⚠️ Antrian belum ter-assign: {workload.unassigned_count} chat
                                </p>
                            )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                                {secondsAgo}s yang lalu
                            </span>
                            <button
                                onClick={fetchWorkload}
                                style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--bg-contact-hover)', border: '1px solid var(--border-color)', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            >🔄</button>
                        </div>
                    </div>

                    {workload.agents.length === 0 ? (
                        <div style={{ padding: '48px 28px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}>
                            Belum ada agent yang terdaftar.
                        </div>
                    ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-contact-hover)', borderBottom: '1px solid var(--border-color)' }}>
                                    {['Nama', 'Status', 'Tiket Aktif', 'Maks', 'Kapasitas'].map(h => (
                                        <th key={h} style={{ padding: '12px 20px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {workload.agents.map(agent => {
                                    const status = STATUS_COLORS[agent.status] || STATUS_COLORS.offline;
                                    return (
                                        <tr key={agent.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                            <td style={{ padding: '14px 20px', fontWeight: 600, color: 'var(--text-primary)', fontSize: 14 }}>
                                                {agent.name}
                                            </td>
                                            <td style={{ padding: '14px 20px' }}>
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                                                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: status.color, display: 'inline-block' }} />
                                                    <span style={{ color: status.color, fontWeight: 500 }}>{status.label}</span>
                                                </span>
                                            </td>
                                            <td style={{ padding: '14px 20px', fontWeight: 700, color: 'var(--text-primary)', fontSize: 14 }}>
                                                {agent.ticket_count}
                                            </td>
                                            <td style={{ padding: '14px 20px', color: 'var(--text-secondary)', fontSize: 14 }}>
                                                {agent.max_tickets}
                                            </td>
                                            <td style={{ padding: '14px 20px', width: 200 }}>
                                                <ProgressBar value={agent.ticket_count} max={agent.max_tickets} />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
}
