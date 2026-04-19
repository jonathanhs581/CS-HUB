import { useState, useRef, useEffect, useCallback } from 'react';
import { HiOutlinePaperAirplane, HiOutlineArrowLeft, HiOutlineUserGroup, HiOutlineTrash, HiOutlinePaperClip } from 'react-icons/hi2';
import { BsChatDots } from 'react-icons/bs';
import { useRole } from '../hooks/useRole';
import { useAuth } from '../context/AuthContext';
import AssignModal from './AssignModal';
import { API_URL, API_BASE } from '../config';

const API = API_URL;

const getFileUrl = (url) => {
    if (!url) return '';
    console.log("RAW URL FROM DB:", url);
    if (url.startsWith('http')) return url;
    return `${API_BASE}${url}`;
};

const TAG_CONFIG = {
    billing: { label: '💳 Billing', bg: 'rgba(234, 179, 8, 0.15)', color: '#eab308' },
    teknis: { label: '🔧 Teknis', bg: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' },
    komplain: { label: '😠 Komplain', bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' },
    refund: { label: '↩️ Refund', bg: 'rgba(168, 85, 247, 0.15)', color: '#a855f7' },
    umum: { label: '💬 Umum', bg: 'rgba(156, 163, 175, 0.15)', color: '#9ca3af' },
    urgent: { label: '🚨 URGENT', bg: 'rgba(239, 68, 68, 0.2)', color: '#f87171', bold: true },
};
const TAG_FILTERS = ['billing', 'teknis', 'komplain', 'refund', 'umum', 'urgent'];

function formatTime(ts) {
    if (!ts) return '';
    const date = new Date(ts * 1000);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateSeparator(ts) {
    const date = new Date(ts * 1000);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) return 'Today';
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

// Generate a consistent color for a sender name
const SENDER_COLORS = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
    '#FFEAA7', '#74B9FF', '#A29BFE', '#FD79A8',
    '#FDCB6E', '#6C5CE7', '#00B894', '#E17055',
];

function getSenderColor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return SENDER_COLORS[Math.abs(hash) % SENDER_COLORS.length];
}

export default function ChatWindow({ messages, contact, onSendMessage, onBack, usersMap, cannedResponses = [], selectedSessionId, onTransferred, setSelectedContact, slaSettings, onTicketClosed, onTicketReopened, showToast }) {
    const { token, user, authFetch } = useAuth();
    const { canDo, isSuperAdmin } = useRole();
    const [text, setText] = useState('');
    const messagesEndRef = useRef(null);
    const messagesContainerRef = useRef(null);
    const inputRef = useRef(null);
    const [showNewMessageBtn, setShowNewMessageBtn] = useState(false);

    // Canned response popup state
    const [showCanned, setShowCanned] = useState(false);
    const [cannedQuery, setCannedQuery] = useState('');
    const [cannedHighlight, setCannedHighlight] = useState(0);
    const cannedListRef = useRef(null);

    // Filter canned responses for current session
    const filteredCanned = cannedResponses
        .filter(r => !selectedSessionId || r.session_id === null || r.session_id === selectedSessionId)
        .filter(r => !cannedQuery || r.shortcut.toLowerCase().includes(cannedQuery.toLowerCase()) || r.title.toLowerCase().includes(cannedQuery.toLowerCase()));

    const openCannedPopup = (query = '') => {
        setCannedQuery(query);
        setCannedHighlight(0);
        setShowCanned(true);
    };

    const closeCannedPopup = () => {
        setShowCanned(false);
        setCannedQuery('');
        inputRef.current?.focus();
    };

    const insertCannedResponse = (content) => {
        setText(content);
        closeCannedPopup();
        // Move cursor to end on next tick
        setTimeout(() => {
            if (inputRef.current) {
                inputRef.current.focus();
                inputRef.current.setSelectionRange(content.length, content.length);
            }
        }, 10);
    };

    // Notes & Tag state
    const [showPanel, setShowPanel] = useState(false);
    const [notes, setNotes] = useState([]);
    const [newNote, setNewNote] = useState('');
    const [isSavingNote, setIsSavingNote] = useState(false);

    // Transfer state
    const [showTransferModal, setShowTransferModal] = useState(false);
    const [transferAgentList, setTransferAgentList] = useState([]);
    const [isClosing, setIsClosing] = useState(false);
    const [isReopening, setIsReopening] = useState(false);

    // SLA Timer state
    const [slaElapsed, setSlaElapsed] = useState(0);
    const isClosed = contact?.ticket_status === 'closed';

    // SLA Timer effect — ticks every second
    useEffect(() => {
        if (!contact?.assigned_at || isClosed) {
            setSlaElapsed(0);
            return;
        }
        const calc = () => Math.max(0, Math.floor(Date.now() / 1000) - contact.assigned_at);
        setSlaElapsed(calc());
        const interval = setInterval(() => setSlaElapsed(calc()), 1000);
        return () => clearInterval(interval);
    }, [contact?.assigned_at, contact?.jid, isClosed]);

    // SLA color logic
    const yellowSecs = (slaSettings?.sla_yellow_mins || 15) * 60;
    const redSecs = (slaSettings?.sla_red_mins || 60) * 60;
    let slaColor = '#22c55e'; // green
    let slaBg = 'rgba(34,197,94,0.15)';
    let slaLabel = 'ON TIME';
    if (slaElapsed >= redSecs) {
        slaColor = '#ef4444'; slaBg = 'rgba(239,68,68,0.15)'; slaLabel = 'BREACHED';
    } else if (slaElapsed >= yellowSecs) {
        slaColor = '#eab308'; slaBg = 'rgba(234,179,8,0.15)'; slaLabel = 'WARNING';
    }
    const slaMinutes = Math.floor(slaElapsed / 60);
    const slaSeconds = slaElapsed % 60;
    const slaDisplay = `${String(slaMinutes).padStart(2, '0')}:${String(slaSeconds).padStart(2, '0')}`;

    const handleOpenTransfer = async () => {
        if (isClosed) return; // Cannot transfer closed tickets
        try {
            const res = await authFetch(`${API}/users/agents`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                let list = await res.json();
                list = list.filter(a => a.id !== user?.id); // exclude self
                setTransferAgentList(list);
                setShowTransferModal(true);
            }
        } catch (error) {
            console.error('Failed to load agents', error);
        }
    };

    const fetchNotes = useCallback(async () => {
        if (!contact || !token) return;
        try {
            const res = await authFetch(`${API}/sessions/${contact.session_id}/contacts/${encodeURIComponent(contact.jid)}/notes`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) setNotes(await res.json());
        } catch (err) { console.error(err); }
    }, [contact, token]);

    useEffect(() => {
        if (contact && showPanel) {
            fetchNotes();
        }
    }, [contact, showPanel, fetchNotes]);

    const handleSaveNote = async () => {
        if (!newNote.trim()) return;
        setIsSavingNote(true);
        try {
            const res = await authFetch(`${API}/sessions/${contact.session_id}/contacts/${encodeURIComponent(contact.jid)}/notes`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ note: newNote })
            });
            if (res.ok) {
                const created = await res.json();
                setNotes([created, ...notes]);
            } else {
                const err = await res.json();
                showToast(err.error || 'Gagal menyimpan catatan', 4000);
            }
        } catch (err) { 
            console.error(err); 
            showToast('Gagal menyimpan catatan', 4000); 
        } finally { setIsSavingNote(false); }
    };

    const handleDeleteNote = async (noteId) => {
        if (!confirm('Hapus catatan ini?')) return;
        try {
            const res = await authFetch(`${API}/sessions/${contact.session_id}/contacts/${encodeURIComponent(contact.jid)}/notes/${noteId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                setNotes(notes.filter(n => n.id !== noteId));
            } else {
                const err = await res.json();
                showToast(err.error || 'Gagal menghapus catatan', 4000);
            }
        } catch (err) { 
            console.error(err); 
            showToast('Gagal menghapus catatan', 4000); 
        }
    };

    const handleSetTag = async (tag) => {
        // Tag is updated optimistically via App.js socket handler when server emits
        try {
            await authFetch(`${API}/sessions/${contact.session_id}/contacts/${encodeURIComponent(contact.jid)}/tag`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ tag })
            });
            if (!res.ok) {
                const err = await res.json();
                showToast(err.error || 'Gagal mengubah label chat', 4000);
            }
        } catch (err) { 
            console.error(err); 
            showToast('Gagal mengubah label chat', 4000); 
        }
    };

    const isNearBottom = () => {
        const el = messagesContainerRef.current;
        if (!el) return true;
        return el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    };

    const scrollToBottom = (behavior = 'instant') => {
        messagesEndRef.current?.scrollIntoView({ behavior });
    };

    const handleScroll = () => {
        if (isNearBottom()) {
            setShowNewMessageBtn(false);
        }
    };

    const lastContactRef = useRef(null);

    // Initial load vs new message logic
    useEffect(() => {
        if (!messages || messages.length === 0 || !contact) return;

        const isNewContact = lastContactRef.current !== contact.jid;

        // Small timeout to allow DOM to render the new messages before measuring/scrolling
        setTimeout(() => {
            if (isNewContact) {
                // First time rendering messages for this contact: instant jump
                scrollToBottom('instant');
                lastContactRef.current = contact.jid;
                setShowNewMessageBtn(false);
            } else {
                // A new message arrived in the already active contact
                if (isNearBottom()) {
                    scrollToBottom('smooth');
                } else {
                    setShowNewMessageBtn(true);
                }
            }
        }, 10);
    }, [messages, contact]);

    // Handle initial contact change (reset scroll state early)
    useEffect(() => {
        if (!contact) return;
        lastContactRef.current = null;
        setShowNewMessageBtn(false);
    }, [contact?.jid]);

    useEffect(() => {
        inputRef.current?.focus();
    }, [contact]);

    const handleSend = () => {
        const trimmed = text.trim();
        if (!trimmed) return;
        onSendMessage(trimmed);
        setText('');
    };

    const [isUploading, setIsUploading] = useState(false);

    const handleFileSelect = async (e) => {
        const file = e.target.files[0];
        if (!file || !contact) return;

        if (file.size > 16 * 1024 * 1024) {
            alert('File terlalu besar. Maksimal 16MB.');
            e.target.value = '';
            return;
        }

        setIsUploading(true);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('jid', contact.jid);
        formData.append('caption', text.trim());

        try {
            const res = await authFetch(`${API}/sessions/${contact.session_id}/send-media`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData
            });

            if (res.ok) {
                setText('');
            } else {
                const errData = await res.json();
                showToast(`Gagal mengirim media: ${errData.error || 'Unknown error'}`, 4000);
            }
        } catch (err) {
            console.error('Upload error:', err);
            showToast('Gagal mengirim media.', 4000);
        } finally {
            setIsUploading(false);
            e.target.value = '';
        }
    };

    const handleTextChange = (e) => {
        const val = e.target.value;
        setText(val);

        // Trigger canned popup when '/' is the first and only non-space prefix
        if (val.startsWith('/')) {
            openCannedPopup(val);
        } else if (showCanned) {
            closeCannedPopup();
        }
    };

    const handleKeyDown = (e) => {
        // Canned popup keyboard navigation
        if (showCanned) {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCannedHighlight(i => Math.min(i + 1, filteredCanned.length - 1));
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCannedHighlight(i => Math.max(i - 1, 0));
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                if (filteredCanned[cannedHighlight]) {
                    insertCannedResponse(filteredCanned[cannedHighlight].content);
                }
                return;
            }
            if (e.key === 'Escape') {
                closeCannedPopup();
                return;
            }
        }
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const isGroup = contact?.jid?.endsWith('@g.us') || false;

    // No contact selected
    if (!contact) {
        return (
            <div style={{
                flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: '100%', height: '100%', background: 'var(--bg-chat)',
            }}>
                <div style={{ textAlign: 'center' }}>
                    <div style={{
                        width: 80, height: 80, borderRadius: 24,
                        background: 'var(--bg-chat-header)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        margin: '0 auto 16px',
                    }}>
                        <BsChatDots style={{ fontSize: 28, color: 'var(--text-secondary)' }} />
                    </div>
                    <h3 style={{ fontSize: 18, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                        Select a conversation
                    </h3>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                        Choose a contact from the list to start chatting
                    </p>
                </div>
            </div>
        );
    }

    const displayName = contact.name || contact.jid?.split('@')[0] || 'Unknown';
    let lastDate = '';

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', background: 'var(--bg-chat)' }}>
            {/* Header */}
            <div style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '10px 16px',
                background: 'var(--bg-chat-header)',
                borderBottom: '1px solid var(--border-color)',
                flexShrink: 0,
            }}>
                {/* Back button — mobile only */}
                <button
                    onClick={onBack}
                    className="md:hidden"
                    style={{
                        width: 32, height: 32, borderRadius: '50%',
                        background: 'rgba(255,255,255,0.1)',
                        border: 'none', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0,
                    }}
                >
                    <HiOutlineArrowLeft style={{ color: 'var(--text-primary)', fontSize: 18 }} />
                </button>

                <div style={{
                    width: 40, height: 40, borderRadius: '50%',
                    background: isGroup ? '#1B3A2D' : 'var(--bg-contact-hover)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 15, fontWeight: 600, color: isGroup ? 'var(--accent-green)' : 'var(--text-secondary)',
                    flexShrink: 0,
                }}>
                    {isGroup
                        ? <HiOutlineUserGroup style={{ fontSize: 20 }} />
                        : displayName.charAt(0).toUpperCase()
                    }
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {displayName}
                        </h3>
                        {/* Ticket Number Badge */}
                        {contact.ticket_number && (
                            <span style={{
                                fontSize: 10, fontWeight: 700, fontFamily: 'monospace',
                                padding: '2px 8px', borderRadius: 6,
                                background: 'rgba(0,168,132,0.12)', color: '#00a884',
                                border: '1px solid rgba(0,168,132,0.25)',
                                whiteSpace: 'nowrap', letterSpacing: 0.5,
                                flexShrink: 0,
                            }}>
                                🎫 {contact.ticket_number}
                            </span>
                        )}
                    </div>
                    {/* Assigned agent info — visible to admin/supervisor */}
                    {canDo('view_all_chats') && contact.assigned_to && usersMap?.[contact.assigned_to] ? (
                        <p style={{ fontSize: 10, color: '#60a5fa', fontWeight: 500 }}>
                            👤 Ditangani: {usersMap[contact.assigned_to].name}
                        </p>
                    ) : (
                        <p style={{ fontSize: 11, color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                            {isGroup ? 'Group chat' : contact.jid?.split('@')[0]}
                        </p>
                    )}
                </div>

                {/* SLA Timer — only show for open assigned tickets */}
                {contact.assigned_at && !isClosed && (
                    <div style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '4px 10px', borderRadius: 8,
                        background: slaBg, border: `1px solid ${slaColor}30`,
                        flexShrink: 0, marginRight: 4,
                    }}>
                        <span style={{
                            width: 7, height: 7, borderRadius: '50%',
                            background: slaColor,
                            animation: slaElapsed >= yellowSecs ? 'slaPulse 1.5s infinite' : 'none',
                        }} />
                        <span style={{ fontSize: 11, fontWeight: 700, color: slaColor, fontFamily: 'monospace', letterSpacing: 1 }}>
                            {slaDisplay}
                        </span>
                        <span style={{ fontSize: 9, fontWeight: 600, color: slaColor, opacity: 0.8 }}>
                            {slaLabel}
                        </span>
                    </div>
                )}

                {/* Closed badge */}
                {isClosed && (
                    <span style={{
                        padding: '4px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                        background: 'rgba(239,68,68,0.15)', color: '#ef4444',
                        border: '1px solid rgba(239,68,68,0.3)', flexShrink: 0, marginRight: 4,
                    }}>🔴 CLOSED</span>
                )}

                {/* Close / Reopen ticket button */}
                {!isClosed ? (
                    <button
                        onClick={async () => {
                            if (isClosing) return;
                            setIsClosing(true);
                            try {
                                const res = await authFetch(`${API}/sessions/${contact.session_id}/contacts/${encodeURIComponent(contact.jid)}/close`, {
                                    method: 'POST',
                                    headers: { Authorization: `Bearer ${token}` }
                                });
                                if (res.ok) {
                                    onTicketClosed?.(contact);
                                } else {
                                    const err = await res.json();
                                    showToast(err.error || 'Gagal menutup tiket', 4000);
                                }
                            } catch (e) { console.error(e); showToast('Gagal menutup tiket', 4000); }
                            finally { setIsClosing(false); }
                        }}
                        disabled={isClosing}
                        style={{
                            padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                            border: '1px solid rgba(0,168,132,0.4)', background: 'rgba(0,168,132,0.1)',
                            color: 'var(--accent-green)', cursor: isClosing ? 'wait' : 'pointer',
                            transition: 'all 0.2s', marginRight: 4, flexShrink: 0,
                        }}
                    >
                        {isClosing ? '⏳' : '✅'} Selesai
                    </button>
                ) : (
                    /* Strict SLA: Closed tickets cannot be reopened manually.
                       A new ticket is created automatically when a customer sends a new message. */
                    <span style={{
                        padding: '4px 10px', borderRadius: 8, fontSize: 10, fontWeight: 600,
                        background: 'rgba(107,114,128,0.1)', color: '#9ca3af',
                        border: '1px solid rgba(107,114,128,0.2)', flexShrink: 0, marginRight: 4,
                    }}>
                        🔒 Sealed
                    </span>
                )}

                {/* SLA pulse animation */}
                <style>{`@keyframes slaPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }`}</style>
                {user?.role === 'agent' && !isClosed && (
                    <button
                        onClick={handleOpenTransfer}
                        style={{
                            padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                            border: '1px solid var(--border-color)', background: 'transparent',
                            color: 'var(--text-secondary)', cursor: 'pointer',
                            transition: 'all 0.2s', marginRight: 8,
                        }}
                    >
                        🔄 Transfer
                    </button>
                )}
                <button
                    onClick={() => setShowPanel(p => !p)}
                    style={{
                        padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                        border: '1px solid var(--border-color)', background: showPanel ? 'var(--bg-contact-hover)' : 'transparent',
                        color: showPanel ? 'var(--text-primary)' : 'var(--text-secondary)', cursor: 'pointer',
                        transition: 'all 0.2s',
                    }}
                >
                    📋 Notes & Tag
                </button>
            </div>

            {/* Transfer Modal */}
            {showTransferModal && (
                <AssignModal
                    contact={contact}
                    sessionId={selectedSessionId}
                    agents={transferAgentList}
                    onClose={() => setShowTransferModal(false)}
                    onAssigned={() => {
                        setShowTransferModal(false);
                        if (setSelectedContact) setSelectedContact(null);
                        else if (onTransferred) onTransferred(contact);
                    }}
                    token={token}
                />
            )}

            {/* Notes & Tag Panel */}
            {showPanel && (
                <div style={{
                    display: 'flex', flexDirection: 'column', gap: 16, borderBottom: '1px solid var(--border-color)',
                    background: 'var(--bg-chat-header)', padding: '16px', maxHeight: '40%', overflowY: 'auto'
                }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>

                        {/* LEFT: Internal Notes */}
                        <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <h4 style={{ fontSize: 13, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Internal Notes</h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 150, overflowY: 'auto', paddingRight: 4 }}>
                                {notes.length === 0 ? (
                                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', opacity: 0.7 }}>Belum ada catatan.</p>
                                ) : (
                                    notes.map(n => {
                                        const date = new Date(n.created_at);
                                        const isCreatorOrAdmin = user?.id === n.created_by_id || isSuperAdmin;
                                        return (
                                            <div key={n.id} style={{
                                                background: 'var(--bg-contact-hover)', padding: '10px 12px',
                                                borderRadius: 8, position: 'relative', group: 'note'
                                            }}>
                                                <p style={{ fontSize: 13, color: 'var(--text-primary)', whiteSpace: 'pre-wrap', marginBottom: 4 }}>
                                                    {n.note}
                                                </p>
                                                <p style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                                                    — {n.created_by_name}, {date.toLocaleDateString()} {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </p>
                                                {isCreatorOrAdmin && (
                                                    <button onClick={() => handleDeleteNote(n.id)} title="Hapus catatan" style={{
                                                        position: 'absolute', top: 8, right: 8, background: 'transparent',
                                                        border: 'none', color: '#ef4444', cursor: 'pointer', opacity: 0.6,
                                                    }}>
                                                        <HiOutlineTrash size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <textarea
                                    value={newNote} onChange={e => setNewNote(e.target.value)}
                                    placeholder="Tambah catatan internal..." rows={2} maxLength={1000}
                                    style={{
                                        width: '100%', padding: '8px 12px', borderRadius: 8, background: 'var(--bg-chat)',
                                        border: '1px solid var(--border-color)', color: 'var(--text-primary)',
                                        fontSize: 13, resize: 'none', outline: 'none'
                                    }}
                                />
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: 11, color: newNote.length > 950 ? '#ef4444' : 'var(--text-secondary)' }}>
                                        {newNote.length}/1000
                                    </span>
                                    <button
                                        onClick={handleSaveNote} disabled={!newNote.trim() || isSavingNote}
                                        style={{
                                            padding: '4px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                                            background: newNote.trim() ? 'var(--accent-green)' : 'var(--bg-contact-hover)',
                                            color: newNote.trim() ? '#fff' : 'var(--text-secondary)',
                                            border: 'none', cursor: newNote.trim() ? 'pointer' : 'not-allowed',
                                        }}
                                    >
                                        {isSavingNote ? 'Menyimpan...' : 'Simpan'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* RIGHT: Tag */}
                        <div style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <h4 style={{ fontSize: 13, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1 }}>Label Chat</h4>
                            {canDo('assign_chat') ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                    {TAG_FILTERS.map(t => {
                                        const isSelected = contact.tag === t;
                                        return (
                                            <button key={t} onClick={() => handleSetTag(t)} style={{
                                                padding: '4px 10px', borderRadius: 12, fontSize: 12, fontWeight: isSelected ? 700 : 500,
                                                border: '1px solid', borderColor: isSelected ? TAG_CONFIG[t].color : 'rgba(255,255,255,0.1)',
                                                background: isSelected ? TAG_CONFIG[t].bg : 'transparent',
                                                color: isSelected ? TAG_CONFIG[t].color : 'var(--text-secondary)',
                                                cursor: 'pointer', transition: 'all 0.2s',
                                            }}>
                                                {TAG_CONFIG[t].label}
                                            </button>
                                        );
                                    })}
                                    {contact.tag && (
                                        <button onClick={() => handleSetTag(null)} style={{
                                            padding: '4px 10px', borderRadius: 12, fontSize: 12, fontWeight: 500,
                                            border: '1px dashed var(--text-secondary)', background: 'transparent',
                                            color: 'var(--text-secondary)', cursor: 'pointer'
                                        }}>
                                            ✕ Hapus Label
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <div>
                                    {contact.tag && TAG_CONFIG[contact.tag] ? (
                                        <span style={{
                                            padding: '4px 12px', borderRadius: 12, fontSize: 13, fontWeight: 600,
                                            background: TAG_CONFIG[contact.tag].bg, color: TAG_CONFIG[contact.tag].color,
                                        }}>
                                            {TAG_CONFIG[contact.tag].label}
                                        </span>
                                    ) : (
                                        <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Tidak ada label</span>
                                    )}
                                </div>
                            )}
                        </div>

                    </div>
                </div>
            )}

            {/* Messages */}
            <div
                ref={messagesContainerRef}
                onScroll={handleScroll}
                style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', position: 'relative' }}
            >
                {messages.map((msg, i) => {
                    const dateStr = formatDateSeparator(msg.timestamp);
                    let showDate = false;
                    if (dateStr !== lastDate) {
                        lastDate = dateStr;
                        showDate = true;
                    }
                    const isMe = msg.is_from_me;
                    const showSenderName = isGroup && !isMe && msg.sender;

                    if (msg.sender === 'SYSTEM') {
                        return (
                            <div key={msg.id || i} style={{ display: 'flex', justifyContent: 'center', margin: '20px 0', width: '100%' }}>
                                <span style={{ background: '#202c33', color: '#ffd279', padding: '6px 16px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' }}>
                                    {msg.message_text || msg.messageText}
                                </span>
                            </div>
                        );
                    }

                    return (
                        <div key={msg.id || msg.message_id || i}>
                            {showDate && (
                                <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0' }}>
                                    <span style={{
                                        fontSize: 11, fontWeight: 500,
                                        padding: '4px 12px', borderRadius: 6,
                                        background: 'var(--bg-chat-header)',
                                        color: 'var(--text-secondary)',
                                    }}>
                                        {dateStr}
                                    </span>
                                </div>
                            )}
                            <div style={{
                                display: 'flex',
                                justifyContent: isMe ? 'flex-end' : 'flex-start',
                                marginBottom: 4,
                            }}>
                                <div style={{
                                    maxWidth: '70%',
                                    padding: '7px 10px 4px 10px',
                                    borderRadius: isMe ? '10px 10px 2px 10px' : '10px 10px 10px 2px',
                                    background: isMe ? 'var(--bg-bubble-sent)' : 'var(--bg-bubble-received)',
                                    boxShadow: '0 1px 1px rgba(0,0,0,0.15)',
                                    wordBreak: 'break-word',
                                    overflowWrap: 'break-word',
                                }}>
                                    {/* Sender name for group received messages */}
                                    {showSenderName && (
                                        <p style={{
                                            fontSize: 12,
                                            fontWeight: 600,
                                            color: getSenderColor(msg.sender),
                                            marginBottom: 2,
                                            lineHeight: 1.3,
                                        }}>
                                            {msg.sender}
                                        </p>
                                    )}

                                    {/* Media Renderer */}
                                    {msg.media_url && (() => {
                                        console.log("DEBUG MEDIA URL:", msg.media_url);
                                        return (
                                        <div style={{ marginBottom: 4, marginTop: showSenderName ? 4 : 0 }}>
                                            {(msg.media_type?.includes('image') || msg.media_url?.match(/\.(jpg|jpeg|png|gif)$/i)) ? (
                                                <img
                                                    src={getFileUrl(msg.media_url)}
                                                    alt="Image"
                                                    style={{ maxWidth: '280px', maxHeight: '240px', borderRadius: '8px', cursor: 'pointer', objectFit: 'cover' }}
                                                    onClick={() => window.open(getFileUrl(msg.media_url), '_blank')}
                                                />
                                            ) : (msg.media_type?.includes('video') || msg.media_url?.match(/\.(mp4|mov|avi)$/i)) ? (
                                                <video src={getFileUrl(msg.media_url)} style={{ maxWidth: '280px', borderRadius: '8px' }} controls />
                                            ) : (msg.media_type?.includes('audio') || msg.media_url?.match(/\.(mp3|ogg|m4a|wav)$/i)) ? (
                                                <audio controls style={{ width: '220px', height: '36px' }}>
                                                    <source src={getFileUrl(msg.media_url)} />
                                                </audio>
                                            ) : (msg.media_type === 'sticker' || msg.media_url?.match(/\.webp$/i)) ? (
                                                <img src={getFileUrl(msg.media_url)}
                                                    style={{ width: '120px', height: '120px', objectFit: 'contain', background: 'transparent' }}
                                                    alt="Sticker" />
                                            ) : (
                                                <div style={{
                                                    display: 'flex', alignItems: 'center', gap: '8px', padding: '10px',
                                                    background: 'rgba(255,255,255,0.1)', borderRadius: '8px', cursor: 'pointer'
                                                }} onClick={() => window.open(getFileUrl(msg.media_url), '_blank')}>
                                                    <span style={{ fontSize: '24px' }}>📄</span>
                                                    <div>
                                                        <div style={{ fontWeight: 'bold', fontSize: '13px' }}>
                                                            {msg.media_filename || 'Document'}
                                                        </div>
                                                        <div style={{ fontSize: '11px', color: '#8696A0' }}>
                                                            {msg.media_size ? (msg.media_size / 1024).toFixed(1) + ' KB' : 'Download'}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                        );
                                    })()}

                                    {msg.message_text && !['[Media]', '[Image]', '[Video]', '[Document]', '[Audio]', '📎 Media'].includes(msg.message_text) && (
                                        <p style={{
                                            fontSize: 14, lineHeight: 1.5,
                                            color: 'var(--text-primary)',
                                            whiteSpace: 'pre-wrap',
                                            wordBreak: 'break-word',
                                            overflowWrap: 'break-word',
                                            margin: 0,
                                            marginTop: msg.media_url ? '4px' : '0'
                                        }}>
                                            {msg.message_text}
                                        </p>
                                    )}
                                    <p style={{
                                        fontSize: 10, color: 'var(--text-secondary)',
                                        textAlign: 'right', marginTop: 2, lineHeight: 1,
                                    }}>
                                        {formatTime(msg.timestamp)}
                                    </p>
                                </div>
                            </div>
                        </div>
                    );
                })}
                <div ref={messagesEndRef} />
            </div>

            {/* Floating New Message Button */}
            {showNewMessageBtn && (
                <div style={{
                    position: 'absolute', bottom: 85, right: 24, zIndex: 10
                }}>
                    <button
                        onClick={() => {
                            scrollToBottom('smooth');
                            setShowNewMessageBtn(false);
                        }}
                        style={{
                            background: '#00A884', color: '#fff', border: 'none',
                            padding: '8px 16px', borderRadius: 20, fontSize: 13,
                            fontWeight: 600, cursor: 'pointer',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                            display: 'flex', alignItems: 'center', gap: 6,
                            transition: 'transform 0.2s',
                        }}
                        onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
                        onMouseLeave={e => e.currentTarget.style.transform = 'translateY(0)'}
                    >
                        ↓ Pesan baru
                    </button>
                </div>
            )}

            {/* Input */}
            <div style={{
                padding: '8px 16px',
                background: 'var(--bg-chat-header)',
                borderTop: '1px solid var(--border-color)',
                flexShrink: 0,
                position: 'relative',
            }}>
                {/* Canned Response Popup */}
                {showCanned && (
                    <div
                        ref={cannedListRef}
                        style={{
                            position: 'absolute', bottom: '100%', left: 16, right: 16,
                            background: 'var(--bg-secondary, #1a2733)', border: '1px solid var(--border-color)',
                            borderRadius: 10, maxHeight: 300, overflowY: 'auto',
                            boxShadow: '0 -4px 20px rgba(0,0,0,0.3)', zIndex: 999,
                            marginBottom: 4,
                        }}
                    >
                        {filteredCanned.length === 0 ? (
                            <div style={{ padding: '12px 16px', fontSize: 13, color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                                Tidak ada template untuk &quot;{cannedQuery}&quot;
                            </div>
                        ) : (
                            filteredCanned.map((r, idx) => (
                                <div
                                    key={r.id}
                                    onClick={() => insertCannedResponse(r.content)}
                                    style={{
                                        padding: '10px 16px', cursor: 'pointer',
                                        borderLeft: idx === cannedHighlight ? '3px solid var(--accent-green)' : '3px solid transparent',
                                        background: idx === cannedHighlight ? 'rgba(0,168,132,0.1)' : 'transparent',
                                        transition: 'background 0.12s',
                                        display: 'flex', flexDirection: 'column', gap: 2,
                                    }}
                                    onMouseEnter={() => setCannedHighlight(idx)}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                        <span style={{
                                            fontSize: 11, fontFamily: 'monospace', fontWeight: 700,
                                            color: 'var(--accent-green)', background: 'rgba(0,168,132,0.12)',
                                            padding: '2px 7px', borderRadius: 5
                                        }}>{r.shortcut}</span>
                                        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{r.title}</span>
                                    </div>
                                    <span style={{ fontSize: 12, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {r.content.substring(0, 70)}{r.content.length > 70 ? '…' : ''}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                )}

                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                    {/* ⚡ Canned Response Trigger Button */}
                    <button
                        onClick={() => showCanned ? closeCannedPopup() : openCannedPopup('')}
                        title="Template Cepat"
                        style={{
                            width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
                            background: showCanned ? 'rgba(0,168,132,0.2)' : 'transparent',
                            border: '1px solid var(--border-color)',
                            color: showCanned ? 'var(--accent-green)' : 'var(--text-secondary)',
                            cursor: 'pointer', display: 'flex', alignItems: 'center',
                            justifyContent: 'center', fontSize: 18, transition: 'all 0.15s',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(0,168,132,0.15)'; e.currentTarget.style.color = 'var(--accent-green)'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = showCanned ? 'rgba(0,168,132,0.2)' : 'transparent'; e.currentTarget.style.color = showCanned ? 'var(--accent-green)' : 'var(--text-secondary)'; }}
                    >
                        ⚡
                    </button>

                    {/* ATTACHMENT BUTTON */}
                    <input
                        type="file"
                        id="media-upload"
                        style={{ display: 'none' }}
                        onChange={handleFileSelect}
                        accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                        disabled={isUploading}
                    />
                    <label htmlFor="media-upload" style={{
                        width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
                        background: 'transparent',
                        border: '1px solid var(--border-color)',
                        color: isUploading ? 'var(--accent-green)' : 'var(--text-secondary)',
                        cursor: isUploading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center',
                        justifyContent: 'center', fontSize: 20, transition: 'all 0.15s',
                        opacity: isUploading ? 0.7 : 1
                    }}
                        onMouseEnter={e => { if (!isUploading) e.currentTarget.style.color = 'var(--text-primary)' }}
                        onMouseLeave={e => { if (!isUploading) e.currentTarget.style.color = 'var(--text-secondary)' }}
                        title={isUploading ? "Mengirim..." : "Kirim Media"}>
                        <HiOutlinePaperClip />
                    </label>

                    <textarea
                        ref={inputRef}
                        value={text}
                        onChange={handleTextChange}
                        onKeyDown={handleKeyDown}
                        placeholder={isClosed ? 'Tiket sudah ditutup' : "Type a message or '/' for templates..."}
                        rows={1}
                        disabled={isClosed}
                        style={{
                            flex: 1, resize: 'none',
                            padding: '10px 16px',
                            borderRadius: 24,
                            background: isClosed ? 'rgba(239,68,68,0.05)' : 'var(--bg-contact-hover)',
                            border: `1px solid ${isClosed ? 'rgba(239,68,68,0.2)' : 'var(--border-color)'}`,
                            fontSize: 14, color: isClosed ? 'var(--text-secondary)' : 'var(--text-primary)',
                            outline: 'none',
                            minHeight: 42, maxHeight: 112,
                            cursor: isClosed ? 'not-allowed' : 'text',
                            opacity: isClosed ? 0.6 : 1,
                        }}
                    />
                    <button
                        onClick={handleSend}
                        disabled={!text.trim() || isClosed}
                        style={{
                            width: 40, height: 40, borderRadius: '50%',
                            background: (text.trim() && !isClosed) ? 'var(--accent-green)' : 'var(--border-color)',
                            border: 'none',
                            cursor: (text.trim() && !isClosed) ? 'pointer' : 'not-allowed',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            flexShrink: 0,
                            transition: 'background 0.15s',
                        }}
                    >
                        <HiOutlinePaperAirplane style={{ color: '#fff', fontSize: 18 }} />
                    </button>
                </div>
            </div>
        </div>
    );
}
