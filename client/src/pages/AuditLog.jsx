import { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRole } from '../hooks/useRole';
import PageHeader from '../components/PageHeader';
import { API_URL } from '../config';

const API = API_URL;

const ACTION_COLORS = {
    // Auth (Blue)
    login: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
    logout: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
    login_failed: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
    status_changed: 'bg-blue-500/15 text-blue-500 border-blue-500/30',

    // User (Yellow)
    user_created: 'bg-yellow-500/15 text-yellow-500 border-yellow-500/30',
    user_updated: 'bg-yellow-500/15 text-yellow-500 border-yellow-500/30',
    user_deleted: 'bg-yellow-500/15 text-yellow-500 border-yellow-500/30',
    password_changed: 'bg-yellow-500/15 text-yellow-500 border-yellow-500/30',

    // Session (Green)
    session_added: 'bg-green-500/15 text-green-500 border-green-500/30',
    session_deleted: 'bg-green-500/15 text-green-500 border-green-500/30',
    session_reconnected: 'bg-green-500/15 text-green-500 border-green-500/30',

    // Chat & Notes (Gray)
    message_sent: 'bg-gray-500/15 text-gray-400 border-gray-500/30',
    chat_assigned: 'bg-gray-500/15 text-gray-400 border-gray-500/30',
    contact_tagged: 'bg-gray-500/15 text-gray-400 border-gray-500/30',
    contact_untagged: 'bg-gray-500/15 text-gray-400 border-gray-500/30',
    note_added: 'bg-gray-500/15 text-gray-400 border-gray-500/30',
    note_deleted: 'bg-gray-500/15 text-gray-400 border-gray-500/30',

    // AI (Purple)
    ai_enabled: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    ai_disabled: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    knowledge_base_added: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    knowledge_base_deleted: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
};

export default function AuditLog() {
    const { token, authFetch } = useAuth();
    const { isSuperAdmin, roleLoaded } = useRole();

    const [logs, setLogs] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [isLoading, setIsLoading] = useState(true);

    // Filters
    const [actionFilter, setActionFilter] = useState('Semua Aksi');
    const [userFilter, setUserFilter] = useState('Semua User');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');

    // Dropdown options
    const [availableActions, setAvailableActions] = useState([]);
    const [availableUsers, setAvailableUsers] = useState([]); // Fetch from /users API
    const [errorMessage, setErrorMessage] = useState('');

    const [lastUpdated, setLastUpdated] = useState(Date.now());
    const [secondsAgo, setSecondsAgo] = useState(0);

    const fetchLogs = useCallback(async () => {
        setIsLoading(true);
        setErrorMessage('');
        try {
            const query = new URLSearchParams({ page, limit: 50 });
            if (actionFilter !== 'Semua Aksi') query.append('action', actionFilter);
            if (userFilter !== 'Semua User') query.append('userId', userFilter);
            if (dateFrom) query.append('from', new Date(dateFrom).getTime());
            if (dateTo) {
                const toDate = new Date(dateTo);
                toDate.setHours(23, 59, 59, 999);
                query.append('to', toDate.getTime());
            }

            const res = await authFetch(`${API}/audit-logs?${query.toString()}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setLogs(Array.isArray(data.logs) ? data.logs : []);
                setTotal(Number.isFinite(data.total) ? data.total : 0);
                setTotalPages(Number.isFinite(data.totalPages) ? data.totalPages : 1);
                setLastUpdated(Date.now());
                setSecondsAgo(0);
            } else {
                setErrorMessage('Gagal memuat audit log. Silakan coba lagi.');
            }
        } catch (err) {
            console.error('Error fetching audit logs:', err);
            setErrorMessage('Terjadi kesalahan jaringan saat memuat audit log.');
        } finally {
            setIsLoading(false);
        }
    }, [token, page, actionFilter, userFilter, dateFrom, dateTo]);

    // Initial load + filter options
    useEffect(() => {
        if (!isSuperAdmin || !roleLoaded) return;

        // Fetch action list
        authFetch(`${API}/audit-logs/actions`, { headers: { Authorization: `Bearer ${token}` } })
            .then(res => res.json())
            .then(data => setAvailableActions(Array.isArray(data) ? data : []))
            .catch(() => setAvailableActions([]));

        // Fetch user list for filter
        authFetch(`${API}/users`, { headers: { Authorization: `Bearer ${token}` } })
            .then(res => res.json())
            .then(data => setAvailableUsers(Array.isArray(data) ? data : []))
            .catch(() => setAvailableUsers([]));

    }, [isSuperAdmin, roleLoaded, token]);

    // Fetch on page/filter change
    useEffect(() => {
        if (!isSuperAdmin || !roleLoaded) return;
        fetchLogs();
    }, [fetchLogs, isSuperAdmin, roleLoaded]);

    // Auto refresh timer (30s) + seconds ago counter
    useEffect(() => {
        if (!isSuperAdmin || !roleLoaded) return;

        const refreshInterval = setInterval(() => {
            fetchLogs();
        }, 30000);

        const tickInterval = setInterval(() => {
            setSecondsAgo(Math.floor((Date.now() - lastUpdated) / 1000));
        }, 1000);

        return () => {
            clearInterval(refreshInterval);
            clearInterval(tickInterval);
        };
    }, [fetchLogs, isSuperAdmin, roleLoaded, lastUpdated]);

    // Wait for role to load before making any redirect decisions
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

    if (!isSuperAdmin) {
        return <Navigate to="/" replace={true} />;
    }

    const resetFilters = () => {
        setActionFilter('Semua Aksi');
        setUserFilter('Semua User');
        setDateFrom('');
        setDateTo('');
        setPage(1);
    };

    const downloadCsv = () => {
        if (logs.length === 0) return;

        const headers = ['Waktu', 'User ID', 'Nama User', 'Role', 'Aksi', 'Tipe Target', 'Target Label', 'Detail', 'IP Address'];
        const rows = logs.map(l => {
            // Convert UNIX timestamp in ms to Date if needed, Prisma returns ms timestamp
            const dateStr = new Date(l.createdAt).toLocaleString('id-ID', {
                year: 'numeric', month: 'short', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
            }).replace(/\./g, ':');

            return [
                `"${dateStr}"`,
                `"${l.userId}"`,
                `"${l.userName?.replace(/"/g, '""') || ''}"`,
                `"${l.userRole}"`,
                `"${l.action}"`,
                `"${l.targetType || ''}"`,
                `"${l.targetLabel?.replace(/"/g, '""') || l.targetId || ''}"`,
                `"${l.detail?.replace(/"/g, '""') || ''}"`,
                `"${l.ipAddress || ''}"`
            ].join(',');
        });

        const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows].join('\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `audit-log-${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="flex-1 bg-(--bg-primary) flex flex-col h-screen max-h-screen overflow-hidden">
            <PageHeader
                title="🔍 Audit Log"
                subtitle={`Lacak dan pantau aktivitas sistem (Dilihat oleh ${availableUsers?.find(u => u.id === userFilter)?.name || 'Anda'})`}
                backPath="/"
                breadcrumbs={[
                    { label: 'Dashboard', path: '/' },
                    { label: 'Audit Log' },
                ]}
                actions={
                    <>
                        <span className="text-xs text-(--text-secondary) font-mono">
                            Last updated: {secondsAgo} detik lalu
                        </span>
                        <button
                            onClick={fetchLogs}
                            className="w-9 h-9 flex items-center justify-center rounded-lg bg-(--bg-contact-hover) border border-(--border-color) hover:bg-(--bg-input) transition-colors"
                            title="Refresh Data"
                        >
                            🔄
                        </button>
                        <button
                            onClick={downloadCsv}
                            className="px-4 py-2 rounded-lg bg-(--bg-contact-hover) border border-(--border-color) hover:bg-(--bg-input) text-sm font-semibold transition-colors flex items-center gap-2"
                        >
                            ⬇️ Export CSV
                        </button>
                    </>
                }
            />

            {/* Filter Bar */}
            <div className="px-8 py-4 bg-(--bg-primary) border-b border-(--border-color) flex items-center gap-4 flex-wrap">
                <input
                    type="date"
                    value={dateFrom}
                    onChange={e => { setDateFrom(e.target.value); setPage(1); }}
                    className="px-3 py-2 bg-(--bg-input) border border-(--border-color) rounded-lg text-sm outline-none focus:border-(--accent-green)"
                />
                <span className="text-sm text-(--text-secondary)">—</span>
                <input
                    type="date"
                    value={dateTo}
                    onChange={e => { setDateTo(e.target.value); setPage(1); }}
                    className="px-3 py-2 bg-(--bg-input) border border-(--border-color) rounded-lg text-sm outline-none focus:border-(--accent-green)"
                />

                <select
                    value={actionFilter}
                    onChange={e => { setActionFilter(e.target.value); setPage(1); }}
                    className="px-3 py-2 bg-(--bg-input) border border-(--border-color) rounded-lg text-sm outline-none focus:border-(--accent-green) min-w-[150px]"
                >
                    <option value="Semua Aksi">Semua Aksi</option>
                    {availableActions.map(a => <option key={a} value={a}>{a}</option>)}
                </select>

                <select
                    value={userFilter}
                    onChange={e => { setUserFilter(e.target.value); setPage(1); }}
                    className="px-3 py-2 bg-(--bg-input) border border-(--border-color) rounded-lg text-sm outline-none focus:border-(--accent-green) min-w-[150px]"
                >
                    <option value="Semua User">Semua User</option>
                    {availableUsers.map(u => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
                </select>

                <button
                    onClick={resetFilters}
                    className="px-4 py-2 text-sm text-(--text-secondary) hover:text-(--text-primary) transition-colors"
                >
                    Reset Filter
                </button>
            </div>

            {/* Table Area */}
            <div className="flex-1 overflow-auto p-8">
                {errorMessage && (
                    <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                        {errorMessage}
                    </div>
                )}
                <div className="bg-(--bg-secondary) rounded-xl border border-(--border-color) shadow-sm overflow-hidden flex flex-col min-h-[500px]">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                        <thead className="bg-(--bg-contact-hover) border-b border-(--border-color)">
                            <tr>
                                <th className="px-5 py-4 font-semibold text-(--text-secondary) w-48">Waktu</th>
                                <th className="px-5 py-4 font-semibold text-(--text-secondary) w-48">User</th>
                                <th className="px-5 py-4 font-semibold text-(--text-secondary) w-24">Role</th>
                                <th className="px-5 py-4 font-semibold text-(--text-secondary) w-48">Aksi</th>
                                <th className="px-5 py-4 font-semibold text-(--text-secondary) w-48">Target</th>
                                <th className="px-5 py-4 font-semibold text-(--text-secondary)">Detail</th>
                                <th className="px-5 py-4 font-semibold text-(--text-secondary) w-40 text-right">IP Address</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-(--border-color)">
                            {isLoading && logs.length === 0 ? (
                                <tr>
                                    <td colSpan="7" className="px-5 py-12 text-center text-(--text-secondary)">
                                        Memuat data audit logs...
                                    </td>
                                </tr>
                            ) : logs.length === 0 ? (
                                <tr>
                                    <td colSpan="7" className="px-5 py-12 text-center text-(--text-secondary)">
                                        Tidak ada log yang sesuai dengan filter.
                                    </td>
                                </tr>
                            ) : (
                                logs.map(log => {
                                    const date = new Date(log.createdAt);
                                    const dateStr = date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
                                    const timeStr = date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/\./g, ':');

                                    const roleColors = {
                                        super_admin: 'bg-red-500/20 text-red-500',
                                        supervisor: 'bg-blue-500/20 text-blue-500',
                                        agent: 'bg-green-500/20 text-green-500',
                                        unknown: 'bg-gray-500/20 text-gray-400'
                                    };

                                    const badgeClass = ACTION_COLORS[log.action] || 'bg-(--bg-contact-hover) text-(--text-secondary) border-(--border-color)';

                                    return (
                                        <tr key={log.id} className="hover:bg-(--bg-contact-hover) transition-colors">
                                            <td className="px-5 py-3 text-(--text-secondary) font-mono text-xs">
                                                {dateStr}, {timeStr}
                                            </td>
                                            <td className="px-5 py-3 font-medium text-(--text-primary)">
                                                {log.userName}
                                            </td>
                                            <td className="px-5 py-3">
                                                <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${roleColors[log.userRole] || roleColors.unknown}`}>
                                                    {(log.userRole || 'unknown').replace('_', ' ')}
                                                </span>
                                            </td>
                                            <td className="px-5 py-3">
                                                <span className={`px-3 py-1 rounded-full text-xs font-semibold border ${badgeClass}`}>
                                                    {log.action}
                                                </span>
                                            </td>
                                            <td className="px-5 py-3 text-(--text-primary) text-xs">
                                                {log.targetLabel || (log.targetId && log.targetId !== 'null' ? log.targetId : '-')}
                                            </td>
                                            <td className="px-5 py-3 text-(--text-secondary) text-xs truncate max-w-[200px]" title={log.detail}>
                                                {log.detail || '-'}
                                            </td>
                                            <td className="px-5 py-3 text-(--text-secondary) font-mono text-right text-xs">
                                                {log.ipAddress !== '::1' ? log.ipAddress : 'localhost'}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>

                    {/* Pagination Context */}
                    <div className="mt-auto px-5 py-4 border-t border-(--border-color) flex justify-between items-center bg-(--bg-contact-hover)">
                        <span className="text-sm text-(--text-secondary)">
                            Menampilkan {total === 0 ? 0 : (page - 1) * 50 + 1}-{Math.min(page * 50, total)} dari {total} log
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                disabled={page <= 1}
                                onClick={() => setPage(p => p - 1)}
                                className="px-3 py-1.5 rounded bg-(--bg-input) border border-(--border-color) hover:bg-(--bg-secondary) disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
                            >
                                Sebelumnya
                            </button>
                            <span className="text-sm text-(--text-primary) mx-2">
                                Halaman {page} dari {totalPages || 1}
                            </span>
                            <button
                                disabled={page >= totalPages}
                                onClick={() => setPage(p => p + 1)}
                                className="px-3 py-1.5 rounded bg-(--bg-input) border border-(--border-color) hover:bg-(--bg-secondary) disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
                            >
                                Selanjutnya
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
