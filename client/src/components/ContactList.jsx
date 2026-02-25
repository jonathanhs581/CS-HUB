import { useState, useMemo } from 'react';
import { HiOutlineMagnifyingGlass, HiOutlineUserGroup } from 'react-icons/hi2';
import { BsChatDots } from 'react-icons/bs';

function formatTimestamp(ts) {
    if (!ts) return '';
    const date = new Date(ts * 1000);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) {
        return 'Yesterday';
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/**
 * Filter valid chat JIDs — allow personal chats AND groups
 * Skip: status@broadcast, @lid, @broadcast (non-status)
 */
function isValidChatJid(jid) {
    if (!jid) return false;
    if (jid === 'status@broadcast') return false;
    if (jid.endsWith('@lid')) return false;
    if (jid.endsWith('@broadcast') && jid !== 'status@broadcast') return false;
    // Allow @s.whatsapp.net (DMs) and @g.us (groups)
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

    if (isGroupJid(contact.jid)) {
        // For groups, show group name or fallback to JID
        return name || jidNumber;
    }

    // DM: if we have a real name (not just a number), use it
    if (name && name !== jidNumber && !/^\d+$/.test(name)) {
        return name;
    }
    const number = name && /^\d+$/.test(name) ? name : jidNumber;
    if (number) return `+${number}`;
    return 'Unknown';
}

export default function ContactList({ contacts, selectedContact, onSelectContact, sessionName }) {
    const [search, setSearch] = useState('');

    // Filter: valid personal chats + groups
    const validContacts = useMemo(() => {
        return contacts.filter((c) => isValidChatJid(c.jid));
    }, [contacts]);

    const filtered = useMemo(() => {
        if (!search.trim()) return validContacts;
        const q = search.toLowerCase();
        return validContacts.filter((c) => {
            const displayName = formatDisplayName(c).toLowerCase();
            const jidNum = c.jid?.split('@')[0] || '';
            return displayName.includes(q) || jidNum.includes(q);
        });
    }, [validContacts, search]);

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
                    <HiOutlineMagnifyingGlass
                        style={{
                            position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
                            color: 'var(--text-secondary)', fontSize: 14,
                        }}
                    />
                    <input
                        type="text"
                        placeholder="Search contacts..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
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
            </div>

            {/* Contact list */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
                {filtered.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div
                            style={{
                                width: 56, height: 56, borderRadius: 14,
                                background: 'var(--bg-contact-hover)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                margin: '0 auto 12px',
                            }}
                        >
                            <BsChatDots style={{ color: 'var(--text-secondary)', fontSize: 24 }} />
                        </div>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 13, fontWeight: 500 }}>
                            {validContacts.length === 0 ? 'No messages yet' : 'No results found'}
                        </p>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 11, marginTop: 4, opacity: 0.6 }}>
                            {validContacts.length === 0 ? 'Incoming messages will appear here' : 'Try a different search'}
                        </p>
                    </div>
                )}
                {filtered.map((contact) => {
                    const isActive = selectedContact?.jid === contact.jid;
                    const displayName = formatDisplayName(contact);
                    const isGroup = isGroupJid(contact.jid);
                    const initial = displayName.charAt(0) === '+' ? displayName.charAt(1) : displayName.charAt(0);

                    return (
                        <button
                            key={contact.jid}
                            onClick={() => onSelectContact(contact)}
                            style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 0,
                                padding: '14px 16px',
                                textAlign: 'left',
                                border: 'none',
                                borderBottom: '1px solid rgba(255,255,255,0.06)',
                                cursor: 'pointer',
                                transition: 'background 0.1s',
                                background: isActive ? 'var(--bg-contact-active)' : 'transparent',
                                color: 'var(--text-primary)',
                            }}
                            onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = 'var(--bg-contact-hover)'; }}
                            onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = isActive ? 'var(--bg-contact-active)' : 'transparent'; }}
                        >
                            {/* Avatar */}
                            <div style={{ position: 'relative', marginRight: 12, flexShrink: 0 }}>
                                <div
                                    style={{
                                        minWidth: 42, width: 42, height: 42,
                                        borderRadius: '50%',
                                        background: isGroup ? '#1B3A2D' : 'var(--bg-contact-hover)',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        fontSize: 15, fontWeight: 600,
                                        color: isGroup ? 'var(--accent-green)' : 'var(--text-secondary)',
                                    }}
                                >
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
                                        color: 'var(--text-primary)',
                                        lineHeight: 1.4,
                                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                    }}>
                                        {displayName}
                                    </p>
                                    <span style={{ fontSize: 11, color: contact.unread_count > 0 ? 'var(--accent-green)' : 'var(--text-secondary)', flexShrink: 0 }}>
                                        {formatTimestamp(contact.last_timestamp)}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                                    <p style={{
                                        fontSize: 12, color: contact.unread_count > 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
                                        fontWeight: contact.unread_count > 0 ? 500 : 400,
                                        lineHeight: 1.4,
                                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                    }}>
                                        {contact.last_message || '...'}
                                    </p>
                                    {contact.unread_count > 0 && (
                                        <span style={{
                                            flexShrink: 0,
                                            minWidth: 20, height: 20, borderRadius: 10,
                                            background: 'var(--accent-green)',
                                            color: '#fff', fontSize: 10, fontWeight: 700,
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            padding: '0 5px',
                                        }}>
                                            {contact.unread_count > 99 ? '99+' : contact.unread_count}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
