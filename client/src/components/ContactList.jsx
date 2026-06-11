import { useState, useMemo } from 'react';
import { HiOutlineMagnifyingGlass, HiOutlineUserGroup } from 'react-icons/hi2';
import { BsChatDots } from 'react-icons/bs';
import { useRole } from '../hooks/useRole';
import { useAuth } from '../context/AuthContext';

function formatTimestamp(ts) {
    if (!ts) return '';
    const date = new Date(ts * 1000);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function isValidChatJid(jid) {
    if (!jid) return false;
    if (jid === 'status@broadcast') return false;
    // @lid = Linked ID (Baileys 6.x) — valid 1:1 chat format
    if (jid.endsWith('@lid')) return true;
    if (jid.endsWith('@broadcast') && jid !== 'status@broadcast') return false;
    if (jid.endsWith('@s.whatsapp.net')) {
        const localPart = jid.split('@')[0];
        return /^\d+/.test(localPart);
    }
    if (jid.endsWith('@g.us')) return true;
    return false;
}

function isGroupJid(jid) {
    return jid?.endsWith('@g.us') || false;
}

function formatDisplayName(contact) {
    const name = contact.name || '';
    const jidNumber = contact.jid?.split('@')[0] || '';
    if (isGroupJid(contact.jid)) return name || jidNumber;
    if (name && !/^\d+$/.test(name)) return name;
    const number = name && /^\d+$/.test(name) ? name : jidNumber;
    if (number) return `+${number}`;
    return 'Unknown';
}

const TAG_CONFIG = {
    billing: { label: '💳 Billing', bg: 'rgba(234, 179, 8, 0.15)', color: '#eab308' },
    teknis: { label: '🔧 Teknis', bg: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' },
    komplain: { label: '😠 Komplain', bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' },
    refund: { label: '↩️ Refund', bg: 'rgba(168, 85, 247, 0.15)', color: '#a855f7' },
    umum: { label: '💬 Umum', bg: 'rgba(156, 163, 175, 0.15)', color: '#9ca3af' },
    urgent: { label: '🚨 URGENT', bg: 'rgba(239, 68, 68, 0.2)', color: '#f87171', bold: true },
};

const FILTER_STYLES = {
    open: { activeBg: 'rgba(0,168,132,0.2)', activeColor: 'var(--accent-green)' },
    closed: { activeBg: 'rgba(239,68,68,0.15)', activeColor: '#ef4444' }
};

const TAG_FILTERS = ['all', 'urgent', 'billing', 'teknis', 'komplain', 'refund', 'umum'];

export default function ContactList({ contacts, selectedContact, onSelectContact, sessionName, usersMap, ticketStatusFilter, onTicketStatusFilterChange }) {
    const [search, setSearch] = useState('');
    const [tagFilter, setTagFilter] = useState('all');
    const { isAgent } = useRole();
    const { user, authFetch } = useAuth();
    const canViewAll = !isAgent;

    // For agents: only show contacts assigned to them (contacts already fetched per-session from backend)
    const visibleContacts = useMemo(() => {
        const valid = (contacts || []).filter(c => isValidChatJid(c.jid));
        if (isAgent) return valid.filter(c => c.assigned_to === user?.id);
        return valid;
    }, [contacts, isAgent, user]);

    const filtered = useMemo(() => {
        let result = visibleContacts;
        if (tagFilter !== 'all') {
            result = result.filter(c => c.tag === tagFilter);
        }
        if (search.trim()) {
            const q = search.toLowerCase();
            result = result.filter(c => {
                const displayName = formatDisplayName(c).toLowerCase();
                const jidNum = c.jid?.split('@')[0] || '';
                return displayName.includes(q) || jidNum.includes(q);
            });
        }

        // Sort: Urgent first, then by last_timestamp
        return [...result].sort((a, b) => {
            if (a.tag === 'urgent' && b.tag !== 'urgent') return -1;
            if (b.tag === 'urgent' && a.tag !== 'urgent') return 1;
            return (b.last_timestamp || 0) - (a.last_timestamp || 0);
        });
    }, [visibleContacts, search, tagFilter]);

    // Tag counts calculation
    const tagCounts = useMemo(() => {
        const counts = { all: visibleContacts.length };
        visibleContacts.forEach(c => {
            if (c.tag && TAG_CONFIG[c.tag]) {
                counts[c.tag] = (counts[c.tag] || 0) + 1;
            }
        });
        return counts;
    }, [visibleContacts]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
            {/* Header */}
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-color)' }}>
                <h2 style={{
                    fontSize: 15, fontWeight: 700, color: 'var(--text-primary)',
                    marginBottom: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                    {sessionName || 'Select a session'}
                </h2>
                <div style={{ position: 'relative' }}>
                    <HiOutlineMagnifyingGlass style={{
                        position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
                        color: 'var(--text-secondary)', fontSize: 14,
                    }} />
                    <input
                        type="text"
                        placeholder="Search contacts..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        style={{
                            width: '100%',
                            paddingLeft: 36, paddingRight: 12, paddingTop: 8, paddingBottom: 8,
                            borderRadius: 10,
                            background: 'var(--bg-contact-hover)',
                            border: '1px solid var(--border-color)',
                            fontSize: 13, color: 'var(--text-primary)',
                            outline: 'none',
                        }}
                    />
                </div>
                {/* Tag Filters */}
                <div style={{
                    display: 'flex', gap: 6, overflowX: 'auto', marginTop: 12, paddingBottom: 4,
                    scrollbarWidth: 'none', msOverflowStyle: 'none'
                }} className="hide-scroll">
                    {TAG_FILTERS.map(t => {
                        const isActive = tagFilter === t;
                        const label = t === 'all' ? 'All' : (TAG_CONFIG[t]?.label.split(' ')[1] || t);
                        const count = tagCounts[t] || 0;
                        if (t !== 'all' && count === 0) return null; // Hide empty tags

                        return (
                            <button
                                key={t}
                                onClick={() => setTagFilter(t)}
                                style={{
                                    whiteSpace: 'nowrap', padding: '4px 10px',
                                    borderRadius: 12, fontSize: 11, fontWeight: isActive ? 600 : 500,
                                    border: '1px solid',
                                    borderColor: isActive ? 'var(--accent-green)' : 'rgba(255,255,255,0.1)',
                                    background: isActive ? 'rgba(0,168,132,0.15)' : 'transparent',
                                    color: isActive ? 'var(--accent-green)' : 'var(--text-secondary)',
                                    cursor: 'pointer', transition: 'all 0.2s',
                                }}
                            >
                                {label} {count > 0 && <span style={{ opacity: 0.7, marginLeft: 2 }}>({count})</span>}
                            </button>
                        );
                    })}
                </div>
                <style>{`.hide-scroll::-webkit-scrollbar { display: none; }`}</style>

                {/* Ticket Status Filter: Open / Closed */}
                <div style={{ display: 'flex', gap: 0, marginTop: 10, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                    {['open', 'closed'].map(st => {
                        const isActive = ticketStatusFilter === st;
                        const styleCfg = FILTER_STYLES[st];
                        return (
                            <button
                                key={st}
                                onClick={() => onTicketStatusFilterChange?.(st)}
                                style={{
                                    flex: 1, padding: '5px 0', fontSize: 11, fontWeight: 600,
                                    border: 'none', cursor: 'pointer', transition: 'all 0.2s',
                                    background: isActive ? styleCfg.activeBg : 'transparent',
                                    color: isActive ? styleCfg.activeColor : 'var(--text-secondary)',
                                }}
                            >
                            {st === 'open' ? '🟢 Open' : '🔴 Closed'}
                        </button>
                    )})}
                </div>
            </div>

            {/* Contact list */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
                {filtered.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{
                            width: 56, height: 56, borderRadius: 14,
                            background: 'var(--bg-contact-hover)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            margin: '0 auto 12px',
                        }}>
                            <BsChatDots style={{ color: 'var(--text-secondary)', fontSize: 24 }} />
                        </div>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 13, fontWeight: 500 }}>
                            {isAgent
                                ? (visibleContacts.length === 0 ? 'Belum ada chat yang di-assign' : 'No results found')
                                : (visibleContacts.length === 0 ? 'No messages yet' : 'No results found')
                            }
                        </p>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 11, marginTop: 4, opacity: 0.6 }}>
                            {isAgent && visibleContacts.length === 0
                                ? 'Chat masuk akan otomatis di-assign oleh sistem'
                                : (visibleContacts.length === 0 ? 'Incoming messages will appear here' : 'Try a different search')
                            }
                        </p>
                    </div>
                )}
                {filtered.map(contact => {
                    const isActive = selectedContact?.jid === contact.jid && selectedContact?.session_id === contact.session_id;
                    const displayName = formatDisplayName(contact);
                    const isGroup = isGroupJid(contact.jid);
                    const initial = displayName.charAt(0) === '+' ? displayName.charAt(1) : displayName.charAt(0);
                    const assignedUser = contact.assigned_to ? usersMap?.[contact.assigned_to] : null;

                    return (
                        <div
                            key={`${contact.session_id}-${contact.jid}`}
                            onClick={() => onSelectContact(contact)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={e => e.key === 'Enter' && onSelectContact(contact)}
                            style={{
                                width: '100%', display: 'flex', alignItems: 'center',
                                gap: 0, padding: '12px 16px', textAlign: 'left',
                                borderBottom: '1px solid rgba(255,255,255,0.06)',
                                cursor: 'pointer', transition: 'background 0.1s',
                                background: isActive ? 'var(--bg-contact-active)' : 'transparent',
                                color: 'var(--text-primary)', position: 'relative',
                            }}
                            onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = 'var(--bg-contact-hover)'; }}
                            onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
                        >
                            {/* Avatar */}
                            <div style={{ position: 'relative', marginRight: 12, flexShrink: 0 }}>
                                <div style={{
                                    minWidth: 42, width: 42, height: 42, borderRadius: '50%',
                                    background: isGroup ? '#1B3A2D' : 'var(--bg-contact-hover)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: 15, fontWeight: 600,
                                    color: isGroup ? 'var(--accent-green)' : 'var(--text-secondary)',
                                }}>
                                    {isGroup
                                        ? <HiOutlineUserGroup style={{ fontSize: 20 }} />
                                        : (initial || '?').toUpperCase()
                                    }
                                </div>
                            </div>

                            {/* Info */}
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <p style={{
                                        fontSize: 14, fontWeight: contact.unread_count > 0 ? 700 : 500,
                                        color: 'var(--text-primary)', lineHeight: 1.4,
                                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                    }}>
                                        {displayName}
                                    </p>
                                    <span style={{ fontSize: 11, color: contact.unread_count > 0 ? 'var(--accent-green)' : 'var(--text-secondary)', flexShrink: 0 }}>
                                        {formatTimestamp(contact.last_timestamp)}
                                    </span>
                                </div>

                                {/* Tag Badge */}
                                {contact.tag && TAG_CONFIG[contact.tag] && (
                                    <div style={{ marginTop: 2, marginBottom: 2 }}>
                                        <span style={{
                                            display: 'inline-block',
                                            padding: '2px 6px',
                                            borderRadius: 4,
                                            background: TAG_CONFIG[contact.tag].bg,
                                            color: TAG_CONFIG[contact.tag].color,
                                            fontSize: 9,
                                            fontWeight: TAG_CONFIG[contact.tag].bold ? 800 : 600,
                                        }}>
                                            {TAG_CONFIG[contact.tag].label}
                                        </span>
                                    </div>
                                )}

                                {/* Clean Sidebar, No assigned_to UI inside card */}

                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                                        {/* Ticket Number — muted monospace */}
                                        {contact.ticket_number && (
                                            <span style={{
                                                fontSize: 9, fontWeight: 600, fontFamily: 'monospace',
                                                color: '#00a884', opacity: 0.7, flexShrink: 0,
                                            }}>
                                                {contact.ticket_number}
                                            </span>
                                        )}
                                        <p style={{
                                            fontSize: 12, color: contact.unread_count > 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
                                            fontWeight: contact.unread_count > 0 ? 500 : 400, lineHeight: 1.4,
                                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                        }}>
                                            {contact.last_message || '...'}
                                        </p>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                        {contact.unread_count > 0 && (
                                            <span style={{
                                                minWidth: 20, height: 20, borderRadius: 10,
                                                background: 'var(--accent-green)',
                                                color: '#fff', fontSize: 10, fontWeight: 700,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                padding: '0 5px',
                                            }}>
                                                {contact.unread_count > 99 ? '99+' : contact.unread_count}
                                            </span>
                                        )}
                                        {/* Read-only unassigned indicator (admin/supervisor view only) */}
                                        {canViewAll && !contact.assigned_to && (
                                            <span style={{
                                                fontSize: 9, fontWeight: 600, padding: '2px 5px',
                                                borderRadius: 4, background: 'rgba(251,191,36,0.15)',
                                                color: '#fbbf24', letterSpacing: 0.3,
                                            }} title="Menunggu auto-assign">
                                                UNASSIGNED
                                            </span>
                                        )}
                                        {contact.ticket_status === 'closed' && (
                                            <span style={{
                                                fontSize: 9, fontWeight: 700, padding: '2px 5px',
                                                borderRadius: 4, background: 'rgba(239,68,68,0.15)',
                                                color: '#ef4444', letterSpacing: 0.3,
                                            }}>
                                                CLOSED
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
