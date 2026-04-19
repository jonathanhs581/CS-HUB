import React, { useState, useEffect, useCallback } from 'react';
import { HiOutlineUsers, HiOutlineChatBubbleLeftEllipsis, HiOutlineEnvelopeOpen, HiOutlineUserMinus, HiOutlineExclamationTriangle, HiOutlineWifi } from 'react-icons/hi2';
import { useAuth } from '../context/AuthContext';
import useSocket from '../hooks/useSocket';
import PageHeader from '../components/PageHeader';
import { API_URL } from '../config';

const API = API_URL;

const STATUS_CONFIG = {
    'online': { color: '#00A884', label: 'Online', emoji: '🟢' },
    'away': { color: '#F59E0B', label: 'Away', emoji: '🟡' },
    'lunch': { color: '#F97316', label: 'Lunch', emoji: '🟠' },
    'dinner': { color: '#8B5CF6', label: 'Dinner', emoji: '🍽️' },
    'offline': { color: '#6B7280', label: 'Offline', emoji: '🔴' }
};

const getTicketCapacityColor = (count) => {
    if (count > 8) return '#ef4444';
    if (count > 5) return '#eab308';
    return '#10b981';
};

const getActivityEventColor = (type) => {
    switch (type) {
        case 'message': return '#3b82f6';
        case 'status': return '#f59e0b';
        case 'assign': return '#10b981';
        default: return 'var(--text-secondary)';
    }
};

function formatTimeRelative(timestamp) {
    if (!timestamp) return 'N/A';
    // assume passed explicitly in seconds
    const diff = Math.floor(Date.now() / 1000) - timestamp;
    if (diff < 60) return 'Baru saja';
    if (diff < 3600) return `${Math.floor(diff / 60)} mnt lalu`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
    return `${Math.floor(diff / 86400)} hari lalu`;
}

function getWaitingMinutes(ts) {
    if (!ts) return 0;
    const now = Date.now();
    const tsMs = ts < 1e10 ? ts * 1000 : ts;
    return Math.floor((now - tsMs) / 1000 / 60);
}

function formatWaiting(minutes) {
    if (minutes <= 0) return 'Baru saja';
    if (minutes > 43200) return '—';
    if (minutes < 60) return `${minutes} mnt`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)} jam`;
    return `${Math.floor(minutes / 1440)} hari`;
}

function StatCard({ icon: Icon, title, value, subtext, alertBg }) {
    return (
        <div style={{
            background: alertBg ? 'var(--bg-red-dim)' : 'var(--bg-panel)',
            border: `1px solid ${alertBg ? '#ef4444' : 'var(--border-color)'}`,
            borderRadius: 12, padding: '16px', flex: '1 1 200px', minWidth: 150
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <div style={{ padding: 6, borderRadius: 8, background: 'var(--bg-contact-hover)', color: 'var(--accent-green)' }}>
                    <Icon size={20} />
                </div>
                <h3 style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600, margin: 0 }}>{title}</h3>
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                {value !== undefined ? value : '-'}
            </div>
            {subtext && <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{subtext}</div>}
        </div>
    );
}

export default function MonitoringPanel() {
    const { token, user, authFetch } = useAuth();

    const [days, setDays] = useState(30);
    const [overview, setOverview] = useState(null);
    const [agents, setAgents] = useState([]);
    const [queue, setQueue] = useState([]);
    const [activity, setActivity] = useState([]);
    const [expandedAgentId, setExpandedAgentId] = useState(null);
    const [assignDropdownId, setAssignDropdownId] = useState(null);

    const fetchWithAuth = useCallback(async (endpoint, useDays = true) => {
        try {
            const query = useDays ? `?days=${days}` : '';
            const res = await authFetch(`${API}/monitoring/${endpoint}${query}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) return await res.json();
            return null;
        } catch (e) { console.error(e); return null; }
    }, [token, days]);

    const loadData = useCallback(async () => {
        const [oData, aData, qData, actData] = await Promise.all([
            fetchWithAuth('overview'),
            fetchWithAuth('agents', false),
            fetchWithAuth('queue'),
            fetchWithAuth('activity', false)
        ]);
        if (oData) setOverview(oData);
        if (aData) setAgents(aData);
        if (qData) setQueue(qData.filter(q => getWaitingMinutes(q.last_timestamp) <= 43200));
        if (actData) setActivity(actData);
    }, [fetchWithAuth]);

    const loadQueue = useCallback(async () => {
        const qData = await fetchWithAuth('queue');
        if (qData) setQueue(qData.filter(q => getWaitingMinutes(q.last_timestamp) <= 43200));
    }, [fetchWithAuth]);

    const loadOverviewOnly = useCallback(async () => {
        const oData = await fetchWithAuth('overview');
        if (oData) setOverview(oData);
    }, [fetchWithAuth]);

    const loadAgentsList = useCallback(async () => {
        const aData = await fetchWithAuth('agents', false);
        if (aData) setAgents(aData);
    }, [fetchWithAuth]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    useEffect(() => {
        const overInt = setInterval(loadOverviewOnly, 30000);
        const qInt = setInterval(loadQueue, 15000);
        return () => { clearInterval(overInt); clearInterval(qInt); };
    }, [loadOverviewOnly, loadQueue]);

    useSocket({
        token,
        onUserStatusUpdate: (data) => {
            setAgents(prev => prev.map(a => a.id === data.userId ? { ...a, status: data.status } : a));
            setActivity(prev => {
                const nowUnix = Math.floor(Date.now() / 1000);
                const nextFeed = prev.filter(a => (nowUnix - a.timestamp) < 3600);
                nextFeed.unshift({
                    id: `log_${Date.now()}`, timestamp: nowUnix,
                    agent_name: agents.find(a => a.id === data.userId)?.name || 'Agent',
                    contact_name: '', type: 'status', detail: `berubah status → ${data.status}`
                });
                return nextFeed.slice(0, 30);
            });
            loadOverviewOnly();
        },
        onNewMessage: (data) => {
            loadOverviewOnly();
            loadAgentsList();
            loadQueue();
            const contactName = data.message?.pushName || data.message?.key?.remoteJid?.split('@')[0] || 'Unknown';
            const jid = data.message?.key?.remoteJid || 'unknown';
            const isGroup = jid.endsWith('@g.us');
            const displayAgent = isGroup ? `Grup: ${contactName}` : contactName;

            setActivity(prev => {
                const nowUnix = Math.floor(Date.now() / 1000);
                const nextFeed = prev.filter(a => (nowUnix - a.timestamp) < 3600);

                const lastItem = nextFeed[0];
                if (lastItem && lastItem.type === 'message' && lastItem.contact_name === jid) {
                    if ((nowUnix - lastItem.timestamp) < 60) {
                        lastItem.count = (lastItem.count || 1) + 1;
                        lastItem.detail = `Chat baru masuk: ${displayAgent} (x${lastItem.count})`;
                        lastItem.timestamp = nowUnix;
                        return [...nextFeed];
                    }
                }

                nextFeed.unshift({
                    id: `msg_${Date.now()}`, timestamp: nowUnix,
                    agent_name: displayAgent, contact_name: jid, type: 'message',
                    detail: `Chat baru masuk: ${displayAgent}`, count: 1
                });
                return nextFeed.slice(0, 30);
            });
        },
        onContactAssigned: (data) => {
            loadOverviewOnly();
            loadAgentsList();
            loadQueue();
            setActivity(prev => {
                const nowUnix = Math.floor(Date.now() / 1000);
                const nextFeed = prev.filter(a => (nowUnix - a.timestamp) < 3600);
                nextFeed.unshift({
                    id: `assign_${Date.now()}`, timestamp: nowUnix,
                    agent_name: 'System', contact_name: data.jid?.split('@')[0], type: 'assign',
                    detail: `Chat dialihkan`
                });
                return nextFeed.slice(0, 30);
            });
        },
        onUnreadUpdate: () => {
            loadOverviewOnly();
            loadAgentsList();
        }
    });

    const handleAssign = async (sessionId, jid, agentId) => {
        try {
            await authFetch(`${API}/sessions/${sessionId}/contacts/${jid}/assign`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ assigned_to: agentId })
            });
            setAssignDropdownId(null);
            loadQueue();
            loadAgentsList();
        } catch (err) { console.error('Assign failed', err); }
    };

    const handleResetUnread = async () => {
        if (!window.confirm("Reset semua unread count ke 0? Ini tidak bisa diundo.")) return;
        try {
            await authFetch(`${API}/monitoring/reset-unread`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` }
            });
            loadOverviewOnly();
        } catch (e) { console.error('Reset failed', e); }
    };

    if (!overview) return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'var(--bg-app)', flexDirection: 'column', gap: 16 }}>
            <p style={{ color: '#8696a0', fontSize: 14 }}>Loading Supervisor Panel…</p>
        </div>
    );

    const onlineAgentsList = agents.filter(a => a.status === 'online');

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg-app)', overflow: 'hidden' }}>
            <PageHeader
                title="Supervisor Dashboard"
                backPath="/"
                breadcrumbs={[
                    { label: 'Dashboard', path: '/' },
                    { label: 'Monitoring' },
                ]}
                actions={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <div style={{ display: 'flex', background: 'var(--bg-app)', borderRadius: 8, padding: 4, border: '1px solid var(--border-color)' }}>
                            {[{ l: '30 Hari Terakhir', v: 30 }, { l: '7 Hari', v: 7 }, { l: 'Semua', v: 0 }].map(f => (
                                <button key={f.v} onClick={() => setDays(f.v)}
                                    style={{
                                        padding: '6px 12px', fontSize: 12, borderRadius: 6, cursor: 'pointer', border: 'none',
                                        background: days === f.v ? 'var(--bg-contact-hover)' : 'transparent',
                                        color: days === f.v ? 'var(--text-primary)' : 'var(--text-secondary)',
                                        fontWeight: days === f.v ? 600 : 400
                                    }}>
                                    {days === f.v ? '🔘 ' : '○ '}{f.l}
                                </button>
                            ))}
                        </div>
                        {user?.role === 'super_admin' && (
                            <button onClick={handleResetUnread} style={{ padding: '8px 16px', fontSize: 12, borderRadius: 6, background: 'var(--bg-contact-hover)', color: '#ef4444', border: '1px solid #ef4444', cursor: 'pointer', fontWeight: 600 }}>
                                🔄 Reset Semua Unread
                            </button>
                        )}
                    </div>
                }
            />

            <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                    <StatCard icon={HiOutlineUsers} title="Agents" value={overview.total_agents}
                        subtext={`${overview.online_agents} Online | ${overview.busy_agents} Away`} />
                    <StatCard icon={HiOutlineChatBubbleLeftEllipsis} title="Chats" value={overview.total_chats_today}
                        subtext="Hari Ini" />
                    <StatCard icon={HiOutlineEnvelopeOpen} title="Unread" value={overview.total_unread}
                        subtext="Total Belum Dibaca" />
                    <StatCard icon={HiOutlineUserMinus} title="Unassigned" value={overview.unassigned_chats}
                        subtext={`${queue.length} Menunggu`} alertBg={overview.unassigned_chats > 0} />
                    <StatCard icon={HiOutlineExclamationTriangle} title="Urgent" value={overview.urgent_chats}
                        subtext="Prioritas Tinggi" alertBg={overview.urgent_chats > 0} />
                    <StatCard icon={HiOutlineWifi} title="Sessions" value={overview.sessions.length}
                        subtext={`${overview.sessions.filter(s => s.status === 'connected').length} Connected`} />
                </div>

                <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div style={{ flex: '2 1 600px', display: 'flex', flexDirection: 'column', gap: 24 }}>
                        <div style={{ background: 'var(--bg-panel)', borderRadius: 12, border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Status Agent Realtime</h2>
                            </div>
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                                    <thead style={{ background: 'var(--bg-contact-hover)', fontSize: 12, color: 'var(--text-secondary)' }}>
                                        <tr>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Agent</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Status</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Tiket Aktif</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Unread</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Last Active</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {agents.length === 0 && (
                                            <tr><td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary)' }}>Tidak ada agent.</td></tr>
                                        )}
                                        {agents.sort((a, b) => (a.status === 'online' ? -1 : 1)).map(agent => {
                                            const cfg = STATUS_CONFIG[agent.status] || STATUS_CONFIG.offline;
                                            const isExpanded = expandedAgentId === agent.id;
                                            return (
                                                <React.Fragment key={agent.id}>
                                                    <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: 13 }}>
                                                        <td style={{ padding: '12px 20px', fontWeight: 500 }}>{agent.name}</td>
                                                        <td style={{ padding: '12px 20px' }}>
                                                            <span style={{ color: cfg.color, fontWeight: 600 }}>{cfg.emoji} {cfg.label}</span>
                                                        </td>
                                                        <td style={{ padding: '12px 20px' }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                                <span>{agent.ticket_count}</span>
                                                                <div style={{ width: 40, height: 4, background: 'rgba(255,255,255,0.1)', borderRadius: 2, overflow: 'hidden' }}>
                                                                    <div style={{ height: '100%', width: `${Math.min((agent.ticket_count / 10) * 100, 100)}%`, background: getTicketCapacityColor(agent.ticket_count) }} />
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td style={{ padding: '12px 20px' }}>
                                                            {agent.unread_count > 0 ? (
                                                                <span style={{ background: 'var(--accent-green)', color: '#fff', padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 700 }}>
                                                                    {agent.unread_count}
                                                                </span>
                                                            ) : '0'}
                                                        </td>
                                                        <td style={{ padding: '12px 20px', color: 'var(--text-secondary)' }}>{formatTimeRelative(agent.last_active_at)}</td>
                                                        <td style={{ padding: '12px 20px' }}>
                                                            {user?.role === 'super_admin' && agent.ticket_count > 0 && (
                                                                <button onClick={() => setExpandedAgentId(isExpanded ? null : agent.id)}
                                                                    style={{ padding: '4px 10px', background: 'var(--bg-contact-hover)', border: 'none', borderRadius: 6, color: 'var(--text-primary)', cursor: 'pointer', fontSize: 12 }}>
                                                                    {isExpanded ? 'Tutup' : 'Lihat Tiket'}
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {isExpanded && agent.tickets && agent.tickets.length > 0 && (
                                                        <tr>
                                                            <td colSpan={6} style={{ padding: 0, borderBottom: '1px solid var(--border-color)' }}>
                                                                <div style={{ background: 'rgba(0,0,0,0.15)', padding: '12px 20px' }}>
                                                                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 }}>Top Tiket ({agent.tickets.length})</div>
                                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                                        {agent.tickets.map((t, idx) => (
                                                                            <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-panel)', padding: '8px 12px', borderRadius: 8, fontSize: 12, border: '1px solid var(--border-color)' }}>
                                                                                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                                                                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.name || t.jid.split('@')[0]}</span>
                                                                                    {t.tag && <span style={{ padding: '2px 6px', background: 'var(--bg-contact-hover)', borderRadius: 4, color: '#8696a0', fontSize: 10 }}>{t.tag}</span>}
                                                                                    {t.unread_count > 0 && <span style={{ color: 'var(--accent-green)', fontWeight: 600 }}>{t.unread_count} unread</span>}
                                                                                </div>
                                                                                <div style={{ position: 'relative' }}>
                                                                                    <button onClick={() => setAssignDropdownId(`re_${t.jid}`)}
                                                                                        style={{ background: 'transparent', border: '1px solid var(--border-color)', color: '#60a5fa', padding: '4px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 11 }}>
                                                                                        Ambil Alih
                                                                                    </button>
                                                                                    {assignDropdownId === `re_${t.jid}` && (
                                                                                        <div style={{ position: 'absolute', top: '100%', right: 0, zIndex: 10, background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.5)', width: 160, padding: 6 }}>
                                                                                            {onlineAgentsList.length === 0 ? (
                                                                                                <div style={{ padding: '8px', fontSize: 11, color: 'var(--text-secondary)', textAlign: 'center' }}>Tidak ada agent online</div>
                                                                                            ) : onlineAgentsList.map(oa => (
                                                                                                <button key={oa.id} onClick={(e) => { e.stopPropagation(); handleAssign(t.session_id, t.jid, oa.id); }}
                                                                                                    style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: 12, cursor: 'pointer', borderRadius: 6 }}>
                                                                                                    {oa.name}
                                                                                                </button>
                                                                                            ))}
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </React.Fragment>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div style={{ background: 'var(--bg-panel)', borderRadius: 12, border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Antrean Unassigned</h2>
                            </div>
                            {queue.length === 0 ? (
                                <div style={{ padding: 30, textAlign: 'center', color: '#00a884', fontSize: 13, fontWeight: 500 }}>
                                    ✅ Semua chat sudah ter-assign
                                </div>
                            ) : (
                                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                                    <thead style={{ background: 'var(--bg-contact-hover)', fontSize: 12, color: 'var(--text-secondary)' }}>
                                        <tr>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Kontak</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Session</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Menunggu</th>
                                            <th style={{ padding: '12px 20px', fontWeight: 600 }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {queue.map(q => {
                                            const wMins = getWaitingMinutes(q.last_timestamp);
                                            return (
                                                <tr key={q.jid} style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: 13 }}>
                                                    <td style={{ padding: '12px 20px', fontWeight: 500 }}>{q.name || q.jid.split('@')[0]}</td>
                                                    <td style={{ padding: '12px 20px', color: 'var(--text-secondary)' }}>{q.session_name}</td>
                                                    <td style={{ padding: '12px 20px', color: wMins > 30 ? '#ef4444' : 'var(--text-primary)' }}>
                                                        {formatWaiting(wMins)}
                                                    </td>
                                                    <td style={{ padding: '12px 20px', position: 'relative' }}>
                                                        <button onClick={() => setAssignDropdownId(assignDropdownId === q.jid ? null : q.jid)}
                                                            style={{ padding: '6px 12px', background: 'var(--accent-green)', border: 'none', borderRadius: 6, color: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                                                            Assign
                                                        </button>
                                                        {assignDropdownId === q.jid && (
                                                            <div style={{ position: 'absolute', top: '100%', right: 20, zIndex: 10, background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.5)', width: 160, padding: 6 }}>
                                                                {onlineAgentsList.length === 0 ? (
                                                                    <div style={{ padding: '8px', fontSize: 11, color: 'var(--text-secondary)', textAlign: 'center' }}>Tidak ada agent online</div>
                                                                ) : onlineAgentsList.map(oa => (
                                                                    <button key={oa.id} onClick={() => handleAssign(q.session_id, q.jid, oa.id)}
                                                                        style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: 12, cursor: 'pointer', borderRadius: 6 }}>
                                                                        {oa.name}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>

                    <div style={{ flex: '1 1 300px', background: 'var(--bg-panel)', borderRadius: 12, border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', maxHeight: 650 }}>
                        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)' }}>
                            <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Live Activity Feed</h2>
                        </div>
                        <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {activity.length === 0 ? (
                                <div style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 12, marginTop: 40 }}>Belum ada aktivitas hari ini.</div>
                            ) : activity.map((act) => {
                                const isMsg = act.type === 'message';
                                const color = getActivityEventColor(act.type);

                                return (
                                    <div key={act.id} style={{ display: 'flex', gap: 12, fontSize: 12 }}>
                                        <div style={{ color: 'var(--text-secondary)', flexShrink: 0, fontSize: 11, paddingTop: 1 }}>
                                            {new Date((act.timestamp || 0) * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </div>
                                        <div>
                                            <span style={{ color, fontWeight: 600 }}>{act.agent_name}</span>{' '}
                                            <span style={{ color: 'var(--text-primary)' }}>{act.detail}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
}
