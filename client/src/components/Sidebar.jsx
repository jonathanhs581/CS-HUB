import { useState, useRef, useEffect } from 'react';
import { HiOutlinePlus, HiOutlineTrash, HiOutlineArrowPath, HiOutlineQrCode, HiOutlineEllipsisVertical, HiOutlinePencilSquare, HiOutlineArrowRightOnRectangle, HiOutlineUsers, HiOutlineShieldCheck, HiOutlineBolt, HiOutlineCog6Tooth, HiOutlineChartBar, HiOutlineArrowLeft, HiOutlinePresentationChartBar } from 'react-icons/hi2';
import { BsWhatsapp, BsBell, BsBellSlash } from 'react-icons/bs';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { useRole } from '../hooks/useRole';
import { API_URL } from '../config';

const USER_STATUSES = [
    { value: 'online', label: 'Online', color: '#00A884', emoji: '🟢' },
    { value: 'away', label: 'Away', color: '#F59E0B', emoji: '🟡' },
    { value: 'lunch', label: 'Lunch', color: '#F97316', emoji: '🟠' },
    { value: 'dinner', label: 'Dinner', color: '#8B5CF6', emoji: '🍽️' },
    { value: 'offline', label: 'Offline', color: '#6B7280', emoji: '🔴' },
];

const STATUS_CONFIG = {
    connected: { color: '#00A884', label: 'Connected', pulse: true },
    connecting: { color: '#3B82F6', label: 'Connecting...', pulse: true },
    scanning: { color: '#F59E0B', label: 'Scanning QR...', pulse: false },
    disconnected: { color: '#EF4444', label: 'Disconnected', pulse: false },
};

function SessionDropdown({ session, onReconnect, onNewQR, onDelete, onRename, onClose, canDelete, canRename }) {
    const dropdownRef = useRef(null);

    useEffect(() => {
        function handleClick(e) {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                onClose();
            }
        }
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [onClose]);

    const isDisconnected = session.status === 'disconnected';

    const items = [
        ...(isDisconnected
            ? [
                { icon: HiOutlineArrowPath, label: 'Reconnect', onClick: () => { onReconnect(session.id); onClose(); } },
                { icon: HiOutlineQrCode, label: 'New QR', onClick: () => { onNewQR(session.id); onClose(); } },
            ]
            : []),
        ...(canRename ? [{ icon: HiOutlinePencilSquare, label: 'Rename', onClick: () => { onRename(session); onClose(); } }] : []),
        ...(canDelete ? [{ icon: HiOutlineTrash, label: 'Delete', onClick: () => { onDelete(session.id); onClose(); }, danger: true }] : []),
    ];

    return (
        <div
            ref={dropdownRef}
            style={{
                position: 'absolute',
                right: 8,
                top: '100%',
                zIndex: 50,
                background: 'var(--bg-chat-header)',
                border: '1px solid var(--border-color)',
                borderRadius: 8,
                padding: 4,
                minWidth: 160,
                boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            }}
        >
            {items.map((item, i) => (
                <button
                    key={i}
                    onClick={item.onClick}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: 6,
                        border: 'none',
                        background: 'transparent',
                        color: item.danger ? '#EF4444' : 'var(--text-primary)',
                        fontSize: 13,
                        cursor: 'pointer',
                        transition: 'background 0.1s',
                    }}
                    onMouseEnter={(e) => e.target.style.background = 'var(--bg-contact-hover)'}
                    onMouseLeave={(e) => e.target.style.background = 'transparent'}
                >
                    <item.icon style={{ fontSize: 16, flexShrink: 0 }} />
                    {item.label}
                </button>
            ))}
        </div>
    );
}

function RenameInput({ session, onSave, onCancel }) {
    const [value, setValue] = useState(session.name);
    const inputRef = useRef(null);

    useEffect(() => { inputRef.current?.focus(); }, []);

    const handleSubmit = () => {
        if (value.trim() && value.trim() !== session.name) {
            onSave(session.id, value.trim());
        }
        onCancel();
    };

    return (
        <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={handleSubmit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmit();
                if (e.key === 'Escape') onCancel();
            }}
            style={{
                width: '100%',
                fontSize: 13,
                fontWeight: 500,
                color: 'var(--text-primary)',
                background: 'var(--bg-contact-hover)',
                border: '1px solid var(--accent-green)',
                borderRadius: 6,
                padding: '2px 8px',
                outline: 'none',
            }}
            onClick={(e) => e.stopPropagation()}
        />
    );
}

export default function Sidebar({
    sessions, contacts, selectedSession, onSelectSession,
    onAddSession, onDeleteSession, onReconnect, onNewQR, onRename,
    notificationsEnabled, onToggleNotifications,
    onLogout,
}) {
    const [openDropdown, setOpenDropdown] = useState(null);
    const [renamingSession, setRenamingSession] = useState(null);
    const [userMenuOpen, setUserMenuOpen] = useState(false);
    const [userStatus, setUserStatus] = useState('online');
    const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
    const userMenuRef = useRef(null);
    const avatarBtnRef = useRef(null);
    const { user, authFetch } = useAuth();
    const navigate = useNavigate();
    const { canDo, isSuperAdmin, isSupervisor } = useRole();

    const ROLE_BADGE = isSuperAdmin
        ? { label: '👑 Super Admin', bg: '#78350f', color: '#fcd34d' }
        : isSupervisor
            ? { label: '🔵 Supervisor', bg: '#1e3a5f', color: '#60a5fa' }
            : { label: '⚪ Agent', bg: '#1f2c33', color: '#8696a0' };

    // Close user menu on outside click
    useEffect(() => {
        function handleClick(e) {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
                setUserMenuOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    const handleStatusChange = async (newStatus) => {
        setUserStatus(newStatus);
        setUserMenuOpen(false);
        try {
            await authFetch(`${API_URL}/auth/status`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: newStatus }),
            });
        } catch (err) {
            console.error('Failed to update status:', err);
        }
    };

    const currentStatus = USER_STATUSES.find(s => s.value === userStatus) || USER_STATUSES[0];

    return (
        <aside style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
            {/* Header */}
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-color)', minHeight: 56 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                        style={{
                            width: 36, height: 36, borderRadius: 10,
                            background: 'var(--accent-green)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}
                    >
                        <BsWhatsapp style={{ color: '#fff', fontSize: 18 }} />
                    </div>
                    <div>
                        <h1 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                            WA Dashboard
                        </h1>
                        <p style={{ fontSize: 10, color: 'var(--text-secondary)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                            Multi-Number
                        </p>
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                    <button
                        onClick={onToggleNotifications}
                        title={notificationsEnabled ? 'Notifications ON' : 'Notifications OFF'}
                        style={{
                            background: 'transparent',
                            border: 'none',
                            color: notificationsEnabled ? 'var(--accent-green)' : 'var(--text-secondary)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: 6,
                            borderRadius: '50%',
                            transition: 'background 0.2s',
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-contact-hover)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        {notificationsEnabled ? <BsBell size={18} /> : <BsBellSlash size={18} />}
                    </button>
                    {/* Users nav (super_admin only) */}
                    {user?.role === 'super_admin' && (
                        <>
                            <button
                                onClick={() => navigate('/users')}
                                title="User Management"
                                style={{
                                    background: 'transparent', border: 'none',
                                    color: 'var(--text-secondary)', cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    padding: 6, borderRadius: '50%', transition: 'all 0.2s',
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-contact-hover)'; e.currentTarget.style.color = '#60a5fa'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                            >
                                <HiOutlineUsers size={18} />
                            </button>
                            <button
                                onClick={() => navigate('/audit-logs')}
                                title="Audit Log"
                                style={{
                                    background: 'transparent', border: 'none',
                                    color: 'var(--text-secondary)', cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    padding: 6, borderRadius: '50%', transition: 'all 0.2s',
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-contact-hover)'; e.currentTarget.style.color = '#a855f7'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                            >
                                <HiOutlineShieldCheck size={18} />
                            </button>
                        </>
                    )}
                    {/* ⚙️ Settings (super_admin only) */}
                    {user?.role === 'super_admin' && (
                        <button
                            onClick={() => navigate('/settings')}
                            title="Pengaturan"
                            style={{
                                background: 'transparent', border: 'none',
                                color: 'var(--text-secondary)', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                padding: 6, borderRadius: '50%', transition: 'all 0.2s',
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-contact-hover)'; e.currentTarget.style.color = '#94a3b8'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                        >
                            <HiOutlineCog6Tooth size={18} />
                        </button>
                    )}
                    {/* 📊 Monitoring (super_admin + supervisor) */}
                    {(user?.role === 'super_admin' || user?.role === 'supervisor') && (
                        <button
                            onClick={() => navigate('/monitoring')}
                            title="Monitor Dashboard"
                            style={{
                                background: 'transparent', border: 'none',
                                color: window.location.pathname === '/monitoring' ? '#10b981' : 'var(--text-secondary)',
                                cursor: 'pointer',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                padding: 6, borderRadius: '50%', transition: 'all 0.2s',
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-contact-hover)'; e.currentTarget.style.color = '#10b981'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = window.location.pathname === '/monitoring' ? '#10b981' : 'var(--text-secondary)'; }}
                        >
                            <HiOutlineChartBar size={18} />
                        </button>
                    )}
                    {/* 📊 Executive Dashboard (super_admin + supervisor) */}
                    {(user?.role === 'super_admin' || user?.role === 'supervisor') && (
                        <button
                            onClick={() => navigate('/executive-dashboard')}
                            title="Executive Dashboard"
                            style={{
                                background: 'transparent', border: 'none',
                                color: window.location.pathname === '/executive-dashboard' ? '#3b82f6' : 'var(--text-secondary)',
                                cursor: 'pointer',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                padding: 6, borderRadius: '50%', transition: 'all 0.2s',
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-contact-hover)'; e.currentTarget.style.color = '#3b82f6'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = window.location.pathname === '/executive-dashboard' ? '#3b82f6' : 'var(--text-secondary)'; }}
                        >
                            <HiOutlinePresentationChartBar size={18} />
                        </button>
                    )}
                    {/* ⚡ Canned Responses (super_admin + supervisor) */}
                    {(user?.role === 'super_admin' || user?.role === 'supervisor') && (
                        <button
                            onClick={() => navigate('/canned-responses')}
                            title="Template Cepat"
                            style={{
                                background: 'transparent', border: 'none',
                                color: 'var(--text-secondary)', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                padding: 6, borderRadius: '50%', transition: 'all 0.2s',
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-contact-hover)'; e.currentTarget.style.color = '#eab308'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                        >
                            <HiOutlineBolt size={18} />
                        </button>
                    )}

                    {/* User avatar + menu */}
                    <div ref={userMenuRef} style={{ position: 'relative' }}>
                        <button
                            ref={avatarBtnRef}
                            onClick={() => {
                                if (!userMenuOpen) {
                                    const rect = avatarBtnRef.current?.getBoundingClientRect();
                                    if (rect) {
                                        const dropdownWidth = 190;
                                        const left = Math.max(8, rect.right - dropdownWidth);
                                        setMenuPos({ top: rect.bottom + 8, left });
                                    }
                                }
                                setUserMenuOpen(o => !o);
                            }}
                            title={user?.name || 'User'}
                            style={{
                                width: 32, height: 32, borderRadius: '50%', border: `2px solid ${currentStatus.color}`,
                                background: '#2a3942', cursor: 'pointer', display: 'flex',
                                alignItems: 'center', justifyContent: 'center',
                                color: 'var(--text-primary)', fontSize: 13, fontWeight: 700,
                                transition: 'opacity 0.2s',
                            }}
                        >
                            {(user?.name || 'U')[0].toUpperCase()}
                        </button>

                        {userMenuOpen && (
                            <div style={{
                                position: 'fixed', top: menuPos.top, left: menuPos.left, zIndex: 1000,
                                background: '#233138', borderRadius: 12,
                                boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                                border: '1px solid #2a3942', minWidth: 180,
                                overflow: 'hidden',
                            }}>
                                {/* User info + role badge */}
                                <div style={{ padding: '12px 14px', borderBottom: '1px solid #2a3942' }}>
                                    <div style={{ color: 'var(--text-primary)', fontSize: 13, fontWeight: 600 }}>
                                        {user?.name || 'User'}
                                    </div>
                                    <div style={{ marginTop: 4 }}>
                                        <span style={{
                                            display: 'inline-flex', alignItems: 'center',
                                            padding: '2px 8px', borderRadius: 999,
                                            background: ROLE_BADGE.bg, color: ROLE_BADGE.color,
                                            fontSize: 10, fontWeight: 600,
                                        }}>
                                            {ROLE_BADGE.label}
                                        </span>
                                    </div>
                                </div>
                                {/* Status options */}
                                <div style={{ padding: '6px 0' }}>
                                    {USER_STATUSES.map(s => (
                                        <button
                                            key={s.value}
                                            onClick={() => handleStatusChange(s.value)}
                                            style={{
                                                width: '100%', padding: '8px 14px', background: userStatus === s.value ? 'rgba(255,255,255,0.06)' : 'transparent',
                                                border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                                                color: 'var(--text-primary)', fontSize: 13, textAlign: 'left',
                                                transition: 'background 0.15s',
                                            }}
                                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
                                            onMouseLeave={e => e.currentTarget.style.background = userStatus === s.value ? 'rgba(255,255,255,0.06)' : 'transparent'}
                                        >
                                            <span style={{ fontSize: 14 }}>{s.emoji}</span>
                                            <span>{s.label}</span>
                                            {userStatus === s.value && <span style={{ marginLeft: 'auto', color: '#00a884', fontSize: 12 }}>✓</span>}
                                        </button>
                                    ))}
                                </div>
                                {/* Logout */}
                                <div style={{ borderTop: '1px solid #2a3942', padding: '6px 0' }}>
                                    <button
                                        onClick={() => { setUserMenuOpen(false); onLogout?.(); }}
                                        style={{
                                            width: '100%', padding: '8px 14px', background: 'transparent',
                                            border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                                            color: '#ef4444', fontSize: 13, textAlign: 'left', transition: 'background 0.15s',
                                        }}
                                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(239,68,68,0.1)'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                    >
                                        <HiOutlineArrowRightOnRectangle size={16} />
                                        Logout
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>


            {/* Sessions list */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 8px' }}>
                <p style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 8px', marginBottom: 8 }}>
                    Sessions ({sessions.length})
                </p>
                {sessions.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '32px 16px' }}>
                        <div
                            style={{
                                width: 48, height: 48, borderRadius: 14,
                                background: 'var(--bg-contact-hover)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                margin: '0 auto 12px',
                            }}
                        >
                            <BsWhatsapp style={{ color: 'var(--text-secondary)', fontSize: 20 }} />
                        </div>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 12 }}>No sessions yet</p>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 10, marginTop: 4, opacity: 0.6 }}>
                            Click + to add a WhatsApp number
                        </p>
                    </div>
                )}
                {sessions.map((session) => {
                    const statusCfg = STATUS_CONFIG[session.status] || STATUS_CONFIG.disconnected;
                    const isActive = selectedSession?.id === session.id;

                    const sessionUnread = (contacts || [])
                        .filter(c => {
                            if (c.session_id !== session.id) return false;
                            // For agents: only count unread on THEIR assigned contacts
                            if (user?.role === 'agent') return c.assigned_to === user?.id;
                            return true;
                        })
                        .reduce((sum, c) => sum + (c.unread_count || 0), 0);

                    return (
                        <div key={session.id} style={{ position: 'relative', marginBottom: 2 }}>
                            <div
                                onClick={() => onSelectSession(session)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => e.key === 'Enter' && onSelectSession(session)}
                                style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 12,
                                    padding: '10px 12px',
                                    borderRadius: 10,
                                    border: 'none',
                                    textAlign: 'left',
                                    cursor: 'pointer',
                                    transition: 'background 0.15s',
                                    background: isActive ? 'var(--bg-contact-active)' : 'transparent',
                                    color: 'var(--text-primary)',
                                }}
                                onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = 'var(--bg-contact-hover)'; }}
                                onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
                            >
                                <div style={{ position: 'relative', flexShrink: 0 }}>
                                    <div
                                        style={{
                                            width: 32, height: 32, borderRadius: 8,
                                            background: isActive ? 'rgba(0,168,132,0.2)' : 'var(--bg-contact-hover)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        }}
                                    >
                                        <BsWhatsapp style={{ fontSize: 14, color: isActive ? 'var(--accent-green)' : 'var(--text-secondary)' }} />
                                    </div>
                                    <div
                                        className={statusCfg.pulse ? 'status-pulse' : ''}
                                        style={{
                                            position: 'absolute', bottom: -2, right: -2,
                                            width: 10, height: 10, borderRadius: '50%',
                                            background: statusCfg.color,
                                            border: '2px solid var(--bg-sidebar)',
                                        }}
                                    />
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                        {renamingSession === session.id ? (
                                            <RenameInput
                                                session={session}
                                                onSave={onRename}
                                                onCancel={() => setRenamingSession(null)}
                                            />
                                        ) : (
                                            <p style={{
                                                fontSize: 13, fontWeight: 500,
                                                color: isActive ? 'var(--text-primary)' : 'var(--text-primary)',
                                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                            }}>
                                                {session.name}
                                            </p>
                                        )}
                                        {sessionUnread > 0 && (
                                            <span style={{
                                                flexShrink: 0,
                                                minWidth: 18, height: 18, borderRadius: 9,
                                                background: 'var(--accent-green)',
                                                color: '#fff', fontSize: 9, fontWeight: 700,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                padding: '0 4px',
                                            }}>
                                                {sessionUnread > 99 ? '99+' : sessionUnread}
                                            </span>
                                        )}
                                    </div>
                                    <p style={{
                                        fontSize: 10,
                                        color: session.status === 'connected' ? 'var(--accent-green)'
                                            : session.status === 'disconnected' ? '#EF4444'
                                                : 'var(--text-secondary)',
                                    }}>
                                        {statusCfg.label}
                                    </p>
                                </div>
                                {/* Three-dot menu */}
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenDropdown(openDropdown === session.id ? null : session.id);
                                    }}
                                    style={{
                                        opacity: 0.3,
                                        padding: 4, borderRadius: 6, border: 'none',
                                        background: 'transparent', color: 'var(--text-secondary)',
                                        cursor: 'pointer', transition: 'opacity 0.15s',
                                    }}
                                    onMouseEnter={(e) => e.currentTarget.style.opacity = 1}
                                    onMouseLeave={(e) => e.currentTarget.style.opacity = 0.3}
                                    title="Options"
                                >
                                    <HiOutlineEllipsisVertical style={{ fontSize: 16 }} />
                                </button>
                            </div>

                            {openDropdown === session.id && (
                                <SessionDropdown
                                    session={session}
                                    onReconnect={onReconnect}
                                    onNewQR={onNewQR}
                                    onDelete={onDeleteSession}
                                    onRename={(s) => setRenamingSession(s.id)}
                                    onClose={() => setOpenDropdown(null)}
                                    canDelete={canDo('delete_session')}
                                    canRename={isSuperAdmin}
                                />
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Add button — super_admin / supervisor only */}
            {canDo('add_session') && (
                <div style={{ padding: '8px 12px', borderTop: '1px solid var(--border-color)' }}>
                    <button
                        onClick={onAddSession}
                        style={{
                            width: '100%',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                            padding: '10px 0',
                            borderRadius: 10,
                            border: 'none',
                            background: 'var(--accent-green)',
                            color: '#fff',
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: 'pointer',
                            transition: 'filter 0.15s',
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.filter = 'brightness(1.1)'}
                        onMouseLeave={(e) => e.currentTarget.style.filter = 'brightness(1)'}
                    >
                        <HiOutlinePlus style={{ fontSize: 18 }} />
                        Add Number
                    </button>
                </div>
            )}

            {/* ─────── User info + Logout — always visible for ALL roles ─────── */}
            <div style={{ padding: '10px 12px', borderTop: '1px solid var(--border-color)', flexShrink: 0 }}>
                <div style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '8px 10px', borderRadius: 10,
                    background: 'var(--bg-contact-hover)',
                }}>
                    {/* Avatar */}
                    <div style={{
                        width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                        background: '#2a3942', border: `2px solid ${currentStatus.color}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        color: 'var(--text-primary)', fontSize: 13, fontWeight: 700,
                    }}>
                        {(user?.name || 'U')[0].toUpperCase()}
                    </div>
                    {/* Name + Role */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {user?.name || 'User'}
                        </p>
                        <span style={{
                            fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 999,
                            background: ROLE_BADGE.bg, color: ROLE_BADGE.color,
                        }}>
                            {ROLE_BADGE.label}
                        </span>
                    </div>
                    {/* Logout button — always visible */}
                    <button
                        onClick={() => { onLogout?.(); }}
                        title="Keluar"
                        style={{
                            flexShrink: 0, padding: 7, borderRadius: 8, border: 'none',
                            background: 'transparent', color: '#ef4444',
                            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            transition: 'background 0.15s',
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(239,68,68,0.12)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        <HiOutlineArrowRightOnRectangle size={18} />
                    </button>
                </div>
            </div>
        </aside>
    );
}
