import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/PageHeader';
import { API_URL, SUPABASE_URL, SUPABASE_ANON_KEY } from '../config';
import { createClient } from '@supabase/supabase-js';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip as ReTooltip, CartesianGrid,
  PieChart, Pie, Cell, Legend
} from 'recharts';

const API = API_URL;

// ── Singleton Supabase Client (M-2 Fix) ──
const supabase = (SUPABASE_URL && SUPABASE_ANON_KEY) 
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) 
  : null;

// ── Skeleton Pulse Component ──
function Skeleton({ w = '100%', h = 20, r = 6, style = {} }) {
  return (
    <div style={{
      width: w, height: h, borderRadius: r,
      background: 'linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.03) 75%)',
      backgroundSize: '200% 100%',
      animation: 'skeletonShimmer 1.5s ease-in-out infinite',
      ...style,
    }} />
  );
}

// ── Stat Card ──
function StatCard({ title, children, borderColor, loading }) {
  return (
    <div style={{
      flex: '1 1 220px', minWidth: 200, padding: '20px 22px',
      background: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(255,255,255,0.08)',
      borderBottom: borderColor ? `2px solid ${borderColor}` : '1px solid rgba(255,255,255,0.08)',
      borderRadius: 14,
      transition: 'background 0.2s, border-color 0.2s',
    }}
      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
      onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
    >
      <div style={{ fontSize: 11, fontWeight: 500, color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
        {title}
      </div>
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton h={32} w="60%" />
          <Skeleton h={12} w="40%" />
        </div>
      ) : children}
    </div>
  );
}

// ── Donut Chart Colors ──
const DONUT_COLORS = ['#3b82f6', '#10b981', '#6366f1'];

// ── Custom Tooltip for Area Chart ──
function TrafficTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: 'rgba(17,27,33,0.95)', border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: 8, padding: '8px 12px', fontSize: 12,
    }}>
      <div style={{ color: '#8696a0', marginBottom: 4 }}>{`${String(label).padStart(2,'0')}:00`}</div>
      <div style={{ color: '#e9edef', fontWeight: 600 }}>{payload[0].value} messages</div>
    </div>
  );
}

export default function ExecutiveDashboard() {
  const { token, authFetch } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [sortKey, setSortKey] = useState('ticketsHandled');
  const [sortDir, setSortDir] = useState('desc');
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (dateFilter) params.set('date', dateFilter);
      if (channelFilter !== 'all') params.set('channel', channelFilter);
      const qs = params.toString() ? `?${params}` : '';
      const res = await authFetch(`${API}/dashboard/summary${qs}`);
      if (res?.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err) {
      console.error('[Dashboard] fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [authFetch, dateFilter, channelFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => {
    const iv = setInterval(fetchData, 30000);
    return () => clearInterval(iv);
  }, [fetchData]);

  // ── Debounced fetch for realtime updates to prevent spam ──
  const debouncedFetchData = useMemo(() => {
    let timeout;
    return () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        fetchData();
      }, 1000); // 1s debounce
    };
  }, [fetchData]);

  // ── Supabase Realtime Subscriptions ──
  useEffect(() => {
    if (!supabase) return;
    
    const channel = supabase.channel('dashboard-metrics')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contacts' }, debouncedFetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, debouncedFetchData)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, debouncedFetchData)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_history' }, debouncedFetchData)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_logs' }, debouncedFetchData)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [debouncedFetchData]);
  // ── Sort leaderboard ──
  const sortedLeaderboard = useMemo(() => {
    if (!data?.agentLeaderboard) return [];
    return [...data.agentLeaderboard].sort((a, b) => {
      let va, vb;
      if (sortKey === 'name') { va = a.name.toLowerCase(); vb = b.name.toLowerCase(); }
      else if (sortKey === 'avgFRT') { va = a.avgFRT?.seconds ?? 9999; vb = b.avgFRT?.seconds ?? 9999; }
      else { va = a[sortKey] ?? 0; vb = b[sortKey] ?? 0; }
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [data?.agentLeaderboard, sortKey, sortDir]);

  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('desc'); }
  };

  // ── Export CSV ──
  const handleExport = async () => {
    if (!data) return;
    setExporting(true);
    setToast('Preparing CSV export...');
    try {
      await new Promise(r => setTimeout(r, 300));
      const rows = [['Agent', 'Status', 'Tickets Handled', 'Avg FRT', 'Total Closed']];
      for (const a of data.agentLeaderboard) {
        rows.push([a.name, a.status, a.ticketsHandled, a.avgFRT?.formatted || '--', a.totalClosed]);
      }
      const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `dashboard_export_${new Date().toISOString().slice(0,10)}.csv`;
      link.click(); URL.revokeObjectURL(url);
      setToast('✅ CSV exported successfully');
    } catch { setToast('❌ Export failed'); }
    finally { setExporting(false); setTimeout(() => setToast(null), 3000); }
  };

  // ── Donut data ──
  const donutData = data ? [
    { name: 'Open', value: data.ticketResolution?.open || 0 },
    { name: 'Closed', value: data.ticketResolution?.closed || 0 },
    { name: 'Pending', value: data.ticketResolution?.pending || 0 },
  ].filter(d => d.value > 0) : [];

  const todayStr = new Date().toISOString().slice(0, 10);

  // ── Status dot color ──
  const statusColor = (s) => {
    if (s === 'online') return '#00a884';
    if (s === 'away' || s === 'lunch' || s === 'dinner') return '#f59e0b';
    return '#6b7280';
  };

  const SortIcon = ({ col }) => {
    if (sortKey !== col) return <span style={{ opacity: 0.3, fontSize: 10 }}> ↕</span>;
    return <span style={{ fontSize: 10, color: '#00a884' }}> {sortDir === 'asc' ? '↑' : '↓'}</span>;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg-chat)', overflow: 'hidden' }}>
      <PageHeader
        title="Executive Dashboard"
        backPath="/"
        breadcrumbs={[{ label: 'Dashboard', path: '/' }, { label: 'Executive' }]}
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* Date Picker */}
            <input
              type="date"
              value={dateFilter || todayStr}
              onChange={e => setDateFilter(e.target.value)}
              style={{
                background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 8, padding: '6px 10px', color: '#e9edef', fontSize: 12,
                outline: 'none', cursor: 'pointer',
              }}
            />
            {/* Channel Filter */}
            <select
              value={channelFilter}
              onChange={e => setChannelFilter(e.target.value)}
              style={{
                background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 8, padding: '6px 10px', color: '#e9edef', fontSize: 12,
                outline: 'none', cursor: 'pointer',
              }}
            >
              <option value="all" style={{ background: '#1a2633' }}>All Channels</option>
              <option value="whatsapp" style={{ background: '#1a2633' }}>WhatsApp</option>
            </select>
            {/* Export CSV */}
            <button
              onClick={handleExport}
              disabled={exporting || !data}
              style={{
                background: 'transparent', border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 8, padding: '6px 14px', color: '#8696a0', fontSize: 12,
                fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s',
                opacity: exporting ? 0.5 : 1,
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)'; e.currentTarget.style.color = '#e9edef'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'; e.currentTarget.style.color = '#8696a0'; }}
            >
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
        }
      />

      {/* ── Scrollable Content ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* ═══ ZONE 2: HUD Cards ═══ */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          {/* Live Queue */}
          <StatCard title="Live Queue (Unassigned)" loading={loading}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 32, fontWeight: 700, color: '#e9edef', letterSpacing: '-0.02em' }}>
                {data?.liveQueue ?? 0}
              </span>
              {(data?.liveQueue ?? 0) > 10 && (
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#d97706', boxShadow: '0 0 8px rgba(217,119,6,0.5)', flexShrink: 0 }} />
              )}
            </div>
            <div style={{ fontSize: 11, color: '#8696a0', marginTop: 4 }}>tickets awaiting assignment</div>
          </StatCard>

          {/* SLA Watch */}
          <StatCard title="SLA Watch" borderColor="rgba(220,38,38,0.6)" loading={loading}>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#e9edef', letterSpacing: '-0.02em' }}>
              {data?.slaBreached ?? 0}
            </div>
            <div style={{ fontSize: 11, color: '#8696a0', marginTop: 4 }}>
              {(data?.slaNear ?? 0) > 0 && <span style={{ color: '#d97706' }}>{data.slaNear} near limit · </span>}
              breached ({data?.slaRedMins ?? 60}m threshold)
            </div>
          </StatCard>

          {/* Avg FRT */}
          <StatCard title="Avg. First Response Time" loading={loading}>
            <div style={{ fontSize: 28, fontWeight: 300, color: '#e9edef', letterSpacing: '0.04em', fontVariantNumeric: 'tabular-nums' }}>
              {data?.avgFRT?.formatted || '--m --s'}
            </div>
            <div style={{ fontSize: 11, color: '#8696a0', marginTop: 4 }}>
              {data?.avgFRT?.trendPercent != null ? (
                <span style={{ color: data.avgFRT.trendPercent <= 0 ? '#10b981' : '#ef4444' }}>
                  {data.avgFRT.trendPercent <= 0 ? '↘' : '↗'} {Math.abs(data.avgFRT.trendPercent)}% vs yesterday
                </span>
              ) : 'no trend data'}
            </div>
          </StatCard>

          {/* Active Agents */}
          <StatCard title="Active Agents" loading={loading}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span style={{ fontSize: 32, fontWeight: 700, color: '#e9edef', letterSpacing: '-0.02em' }}>
                {data?.activeAgents?.online ?? 0}<span style={{ fontSize: 18, fontWeight: 400, color: '#8696a0' }}>/{data?.activeAgents?.total ?? 0}</span>
              </span>
              {/* Overlapping avatars */}
              <div style={{ display: 'flex', marginLeft: 4 }}>
                {(data?.activeAgents?.agents || []).filter(a => a.status === 'online').slice(0, 5).map((a, i) => (
                  <div key={a.id} style={{
                    width: 28, height: 28, borderRadius: '50%',
                    background: '#2a3942', border: '2px solid var(--bg-chat)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 11, fontWeight: 600, color: '#e9edef',
                    marginLeft: i > 0 ? -8 : 0, zIndex: 5 - i, position: 'relative',
                    boxShadow: '0 0 0 1.5px #00a884',
                  }}
                    title={a.name}
                  >
                    {a.avatarInitial}
                  </div>
                ))}
                {(data?.activeAgents?.agents || []).filter(a => a.status === 'online').length > 5 && (
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%',
                    background: '#1a2633', border: '2px solid var(--bg-chat)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 9, fontWeight: 600, color: '#8696a0', marginLeft: -8,
                  }}>
                    +{(data?.activeAgents?.agents || []).filter(a => a.status === 'online').length - 5}
                  </div>
                )}
              </div>
            </div>
            <div style={{ fontSize: 11, color: '#8696a0', marginTop: 4 }}>agents online</div>
          </StatCard>
        </div>

        {/* ═══ ZONE 3: Charts ═══ */}
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          {/* Traffic by Hour */}
          <div style={{
            flex: '2 1 400px', minHeight: 280, padding: '20px 22px',
            background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 14,
          }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#e9edef', marginBottom: 16 }}>
              Traffic by Hour
              <span style={{ fontSize: 11, fontWeight: 400, color: '#8696a0', marginLeft: 8 }}>incoming messages</span>
            </div>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '20px 0' }}>
                <Skeleton h={160} r={8} />
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={data?.hourlyTraffic || []} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="trafficGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis dataKey="hour" tick={{ fill: '#8696a0', fontSize: 10 }} tickFormatter={h => `${String(h).padStart(2,'0')}:00`} axisLine={false} tickLine={false} interval={2} />
                  <YAxis tick={{ fill: '#8696a0', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <ReTooltip content={<TrafficTooltip />} />
                  <Area type="monotone" dataKey="count" stroke="#3b82f6" strokeWidth={2} fill="url(#trafficGrad)" dot={false} activeDot={{ r: 4, fill: '#3b82f6', stroke: '#0b141a', strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Ticket Resolution Donut */}
          <div style={{
            flex: '1 1 260px', minHeight: 280, padding: '20px 22px',
            background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 14,
          }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#e9edef', marginBottom: 16 }}>
              Ticket Resolution
            </div>
            {loading ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 30 }}>
                <Skeleton w={160} h={160} r={80} />
              </div>
            ) : donutData.length === 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 180, color: '#8696a0', fontSize: 12 }}>No data</div>
            ) : (
              <ResponsiveContainer width="100%" height={210}>
                <PieChart>
                  <Pie data={donutData} cx="50%" cy="50%" innerRadius={52} outerRadius={78} paddingAngle={3} dataKey="value" stroke="none">
                    {donutData.map((_, i) => <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />)}
                  </Pie>
                  <ReTooltip contentStyle={{ background: 'rgba(17,27,33,0.95)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12 }} />
                  <Legend verticalAlign="bottom" height={30} formatter={(value) => <span style={{ color: '#8696a0', fontSize: 11 }}>{value}</span>} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* ═══ ZONE 4: Leaderboard ═══ */}
        <div style={{
          background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 14, overflow: 'hidden',
        }}>
          <div style={{ padding: '18px 22px', fontSize: 13, fontWeight: 600, color: '#e9edef' }}>
            Agent Leaderboard
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr>
                  {[
                    { key: 'name', label: 'Agent Name', align: 'left' },
                    { key: 'status', label: 'Status', align: 'center' },
                    { key: 'ticketsHandled', label: 'Tickets Handled', align: 'center' },
                    { key: 'avgFRT', label: 'Avg FRT', align: 'center' },
                    { key: 'totalClosed', label: 'Total Closed', align: 'center' },
                  ].map(col => (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      style={{
                        padding: '10px 22px', textAlign: col.align, fontSize: 11,
                        fontWeight: 600, color: '#8696a0', textTransform: 'uppercase',
                        letterSpacing: '0.04em', cursor: 'pointer', userSelect: 'none',
                        borderBottom: '1px solid rgba(255,255,255,0.06)',
                        transition: 'color 0.15s',
                      }}
                      onMouseEnter={e => e.currentTarget.style.color = '#e9edef'}
                      onMouseLeave={e => e.currentTarget.style.color = '#8696a0'}
                    >
                      {col.label}<SortIcon col={col.key} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 5 }).map((_, j) => (
                        <td key={j} style={{ padding: '14px 22px', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                          <Skeleton h={14} w={j === 0 ? '70%' : '40%'} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : sortedLeaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 30, textAlign: 'center', color: '#8696a0', fontSize: 12 }}>No agents found</td>
                  </tr>
                ) : sortedLeaderboard.map(agent => (
                  <tr
                    key={agent.id}
                    style={{ transition: 'background 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: '14px 22px', fontWeight: 500, color: '#e9edef', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{
                          width: 30, height: 30, borderRadius: '50%', background: '#2a3942',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, fontWeight: 600, color: '#e9edef', flexShrink: 0,
                        }}>
                          {(agent.name || 'U')[0].toUpperCase()}
                        </div>
                        {agent.name}
                      </div>
                    </td>
                    <td style={{ padding: '14px 22px', textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusColor(agent.status) }} />
                        <span style={{ color: '#8696a0', fontSize: 12 }}>{agent.status}</span>
                      </div>
                    </td>
                    <td style={{ padding: '14px 22px', textAlign: 'center', color: '#e9edef', fontWeight: 600, fontVariantNumeric: 'tabular-nums', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      {agent.ticketsHandled}
                    </td>
                    <td style={{ padding: '14px 22px', textAlign: 'center', color: '#8696a0', fontVariantNumeric: 'tabular-nums', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      {agent.avgFRT?.formatted || '--'}
                    </td>
                    <td style={{ padding: '14px 22px', textAlign: 'center', color: '#e9edef', fontWeight: 600, fontVariantNumeric: 'tabular-nums', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      {agent.totalClosed}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 9999,
          padding: '10px 20px', borderRadius: 10,
          background: 'rgba(17,27,33,0.95)', border: '1px solid rgba(255,255,255,0.1)',
          color: '#e9edef', fontSize: 13, fontWeight: 500,
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          animation: 'toastIn 0.3s ease-out',
        }}>
          {toast}
        </div>
      )}

      <style>{`
        @keyframes skeletonShimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        @keyframes toastIn {
          from { opacity: 0; transform: translateX(-50%) translateY(20px); }
          to { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
        input[type="date"]::-webkit-calendar-picker-indicator {
          filter: invert(0.7);
          cursor: pointer;
        }
      `}</style>
    </div>
  );
}
