import { useState, useRef, useEffect } from 'react';
import { HiOutlinePlus, HiOutlineTrash, HiOutlineArrowPath, HiOutlineQrCode, HiOutlineEllipsisVertical, HiOutlinePencilSquare } from 'react-icons/hi2';
import { BsWhatsapp, BsBell, BsBellSlash } from 'react-icons/bs';

const STATUS_CONFIG = {
    connected: { color: '#00A884', label: 'Connected', pulse: true },
    scanning: { color: '#F59E0B', label: 'Scanning...', pulse: false },
    disconnected: { color: '#EF4444', label: 'Disconnected', pulse: false },
};

function SessionDropdown({ session, onReconnect, onNewQR, onDelete, onRename, onClose }) {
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
        { icon: HiOutlinePencilSquare, label: 'Rename', onClick: () => { onRename(session); onClose(); } },
        { icon: HiOutlineTrash, label: 'Delete', onClick: () => { onDelete(session.id); onClose(); }, danger: true },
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
    sessions,
    contacts,
    selectedSession,
    onSelectSession,
    onAddSession,
    onDeleteSession,
    onReconnect,
    onNewQR,
    onRename,
    notificationsEnabled,
    onToggleNotifications,
}) {
    const [openDropdown, setOpenDropdown] = useState(null);
    const [renamingSession, setRenamingSession] = useState(null);

    return (
        <aside style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
            {/* Header */}
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-color)' }}>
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                    <button
                        onClick={onAddSession}
                        style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--accent-green)',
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
                        <HiOutlinePlus size={20} />
                    </button>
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

                    const sessionUnread = contacts
                        .filter(c => c.session_id === session.id)
                        .reduce((sum, c) => sum + (c.unread_count || 0), 0);

                    return (
                        <div key={session.id} style={{ position: 'relative', marginBottom: 2 }}>
                            <button
                                onClick={() => onSelectSession(session)}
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
                            </button>

                            {openDropdown === session.id && (
                                <SessionDropdown
                                    session={session}
                                    onReconnect={onReconnect}
                                    onNewQR={onNewQR}
                                    onDelete={onDeleteSession}
                                    onRename={(s) => setRenamingSession(s.id)}
                                    onClose={() => setOpenDropdown(null)}
                                />
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Add button */}
            <div style={{ padding: 12, borderTop: '1px solid var(--border-color)' }}>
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
        </aside>
    );
}
