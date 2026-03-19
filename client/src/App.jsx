import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Sidebar from './components/Sidebar';
import ContactList from './components/ContactList';
import ChatWindow from './components/ChatWindow';
import QRModal from './components/QRModal';
import useSocket from './hooks/useSocket';
import { useAuth } from './context/AuthContext';
import { useRole } from './hooks/useRole';

const API = 'http://localhost:3001/api';

export default function App() {
    const { token, logout, user } = useAuth();
    const { isAgent, canDo } = useRole();

    // Helper: fetch with auth header, auto-logout on 401
    const authFetch = useCallback(async (url, opts = {}) => {
        const res = await fetch(url, {
            ...opts,
            headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) { logout(); return null; }
        return res;
    }, [token, logout]);
    const [sessions, setSessions] = useState([]);
    const [selectedSession, setSelectedSession] = useState(null);
    const [contacts, setContacts] = useState([]);
    const [selectedContact, setSelectedContact] = useState(null);
    const [messages, setMessages] = useState([]);
    const [showQRModal, setShowQRModal] = useState(false);
    const [qrData, setQrData] = useState(null);
    const [pendingSessionId, setPendingSessionId] = useState(null);
    const [pendingSessionName, setPendingSessionName] = useState('');
    const [isCreating, setIsCreating] = useState(false);
    const [modalStatus, setModalStatus] = useState('');
    const [users, setUsers] = useState([]);
    const [cannedResponses, setCannedResponses] = useState([]);
    const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
        const saved = localStorage.getItem('notif_enabled');
        return saved === null ? true : saved === 'true';
    });

    // Map userId → user for quick lookup
    const usersMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);

    // ──────────── REFS for race-condition-free socket handlers ────────────
    const pendingSessionIdRef = useRef(null);
    const pendingSessionNameRef = useRef('');
    const showQRModalRef = useRef(false);
    const pendingContactRef = useRef(null);

    // Keep refs in sync with state
    useEffect(() => { pendingSessionIdRef.current = pendingSessionId; }, [pendingSessionId]);
    useEffect(() => { pendingSessionNameRef.current = pendingSessionName; }, [pendingSessionName]);
    useEffect(() => { showQRModalRef.current = showQRModal; }, [showQRModal]);

    useEffect(() => {
        localStorage.setItem('notif_enabled', notificationsEnabled);
    }, [notificationsEnabled]);

    useEffect(() => {
        if (notificationsEnabled && Notification.permission === 'default') {
            Notification.requestPermission();
        }
    }, [notificationsEnabled]);

    // Load canned responses once on mount
    useEffect(() => {
        if (!token) return;
        fetch('http://localhost:3001/api/canned-responses', { headers: { Authorization: `Bearer ${token}` } })
            .then(res => res.json())
            .then(data => { if (Array.isArray(data)) setCannedResponses(data); })
            .catch(console.error);
    }, [token]);

    // ──────────── Socket Events (use refs, NOT state) ────────────

    const handleQR = useCallback(({ sessionId, qr }) => {
        console.log('[QR received]', sessionId, 'pending:', pendingSessionIdRef.current, 'modal:', showQRModalRef.current);
        // Accept QR if: it matches our pending session, OR modal is open and we have no pending yet
        const pending = pendingSessionIdRef.current;
        if (pending === sessionId || (showQRModalRef.current && !pending)) {
            console.log('[QR accepted] showing QR code');
            if (!pending) pendingSessionIdRef.current = sessionId;
            setPendingSessionId((prev) => prev || sessionId);
            setQrData(qr);
            setModalStatus('scanning');
        }
    }, []); // No deps — uses refs

    const handleConnectionStatus = useCallback(({ sessionId, status }) => {
        console.log('[Connection status]', sessionId, status);
        // Update existing sessions
        setSessions((prev) =>
            prev.map((s) => (s.id === sessionId ? { ...s, status } : s))
        );

        const pending = pendingSessionIdRef.current;
        if (pending === sessionId && status === 'connected') {
            const name = pendingSessionNameRef.current;
            setModalStatus('connected');
            // Add session to sidebar NOW
            setSessions((prev) => {
                const exists = prev.find((s) => s.id === sessionId);
                if (exists) {
                    return prev.map((s) => (s.id === sessionId ? { ...s, status: 'connected' } : s));
                }
                return [...prev, { id: sessionId, name: name, status: 'connected' }];
            });
            // Auto-close modal
            setTimeout(() => {
                setShowQRModal(false);
                setQrData(null);
                setPendingSessionId(null);
                setPendingSessionName('');
                setModalStatus('');
                pendingSessionIdRef.current = null;
                pendingSessionNameRef.current = '';
            }, 1200);
        }
    }, []); // No deps — uses refs

    const handleUnreadUpdate = useCallback(({ sessionId, remoteJid, unreadCount }) => {
        setContacts((prev) =>
            prev.map((c) =>
                c.session_id === sessionId && c.jid === remoteJid
                    ? { ...c, unread_count: unreadCount }
                    : c
            )
        );
    }, []);

    const markAsRead = useCallback(async (sessionId, jid) => {
        if (!sessionId || !jid) return;

        // Optimistic UI update
        setContacts((prev) =>
            prev.map((c) =>
                c.session_id === sessionId && c.jid === jid
                    ? { ...c, unread_count: 0 }
                    : c
            )
        );

        try {
            await fetch(`http://localhost:3001/api/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/read`, {
                method: 'POST'
            });
        } catch (err) {
            console.error('Error marking as read:', err);
        }
    }, []);

    const handleNewMessage = useCallback(({ sessionId, remoteJid, sender, messageText, timestamp, isFromMe, messageId, mediaUrl, mediaType, mediaFilename, mediaSize }) => {
        // If this message belongs to the currently active chat, mark it as read immediately
        if (!isFromMe && selectedSession?.id === sessionId && selectedContact?.jid === remoteJid) {
            markAsRead(sessionId, remoteJid);
        }

        setContacts((prev) => {
            const existing = prev.find((c) => c.session_id === sessionId && c.jid === remoteJid);
            if (existing) {
                // Update existing contact's last message and sort
                return prev.map((c) =>
                    c.session_id === sessionId && c.jid === remoteJid
                        ? {
                            ...c,
                            last_message: messageText || '[Media]',
                            last_timestamp: timestamp,
                            name: sender || c.name,
                        }
                        : c
                ).sort((a, b) => (b.last_timestamp || 0) - (a.last_timestamp || 0));
            } else if (!isAgent) {
                // Only super_admin/supervisor add new contacts from socket
                return [
                    {
                        session_id: sessionId,
                        jid: remoteJid,
                        name: sender,
                        last_message: messageText || '[Media]',
                        last_timestamp: timestamp,
                        unread_count: isFromMe ? 0 : 1
                    },
                    ...prev
                ];
            }
            return prev;
        });

        // Browser Notification Logic
        if (!isFromMe && notificationsEnabled && Notification.permission === 'granted') {
            const isHidden = document.visibilityState !== 'visible' || !document.hasFocus();
            const isActive = selectedSession?.id === sessionId && selectedContact?.jid === remoteJid;

            if (isHidden || !isActive) {
                const session = sessions.find(s => s.id === sessionId);
                const contact = contacts.find(c => c.jid === remoteJid);
                const isGroup = remoteJid.endsWith('@g.us');

                const title = isGroup
                    ? (contact?.name || remoteJid.split('@')[0])
                    : `${session?.name || 'WA'} — ${sender || remoteJid.split('@')[0]}`;

                let body = messageText || '[Media]';
                if (isGroup) body = `${sender}: ${body}`;
                if (body.length > 100) body = body.substring(0, 100) + '...';

                const notification = new Notification(title, {
                    body,
                    icon: '/favicon.ico',
                    tag: remoteJid,
                    silent: false,
                });

                notification.onclick = () => {
                    window.focus();
                    if (session) {
                        setSelectedSession(session);
                        pendingContactRef.current = remoteJid;
                        markAsRead(sessionId, remoteJid);
                    }
                    notification.close();
                };
            }
        }

        setMessages((prev) => [
            ...prev,
            {
                session_id: sessionId,
                remote_jid: remoteJid,
                sender,
                message_text: messageText,
                timestamp,
                is_from_me: isFromMe ? 1 : 0,
                message_id: messageId,
                media_url: mediaUrl,
                media_type: mediaType,
                media_filename: mediaFilename,
                media_size: mediaSize
            },
        ]);
    }, [selectedSession, selectedContact, markAsRead, notificationsEnabled, sessions, isAgent]);

    const handleMessageSent = useCallback(({ sessionId, remoteJid, messageText, timestamp, messageId }) => {
        setContacts((prev) => {
            const existing = prev.find((c) => c.jid === remoteJid);
            if (existing) {
                return prev.map((c) =>
                    c.jid === remoteJid ? { ...c, last_message: messageText, last_timestamp: timestamp } : c
                ).sort((a, b) => (b.last_timestamp || 0) - (a.last_timestamp || 0));
            }
            return prev;
        });

        setMessages((prev) => [
            ...prev,
            {
                session_id: sessionId,
                remote_jid: remoteJid,
                sender: 'me',
                message_text: messageText,
                timestamp,
                is_from_me: 1,
                message_id: messageId,
            },
        ]);
    }, []);

    const handleSessionDeleted = useCallback(({ sessionId }) => {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    }, []);

    const handleContactAssigned = useCallback(({ sessionId, jid, assignedTo }) => {
        setContacts(prev => {
            const exists = prev.find(c => c.session_id === sessionId && c.jid === jid);
            if (exists) {
                // Update assigned_to on existing contact
                return prev.map(c =>
                    c.session_id === sessionId && c.jid === jid
                        ? { ...c, assigned_to: assignedTo?.id || null }
                        : c
                );
            }
            // Contact not in local state → schedule a fresh fetch to get it with all fields
            return prev; // return unchanged; fetch below will update
        });
        // Always do a fresh fetch so agents see newly assigned contacts immediately
        // Use setTimeout to let the DB settle before fetching
        setTimeout(async () => {
            try {
                const r = await authFetch(`${API}/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}`);
                if (r && r.ok) {
                    const freshContact = await r.json();
                    setContacts(prev => {
                        const exists = prev.find(c => c.session_id === sessionId && c.jid === jid);
                        if (exists) {
                            return prev.map(c => c.session_id === sessionId && c.jid === jid ? { ...c, ...freshContact } : c);
                        }
                        // Add to front
                        return [freshContact, ...prev];
                    });
                }
            } catch (_) { }
        }, 200);
    }, [authFetch]);

    const handleContactTagged = useCallback(({ sessionId, jid, tag }) => {
        setContacts(prev => prev.map(c =>
            c.session_id === sessionId && c.jid === jid
                ? { ...c, tag }
                : c
        ));
    }, []);

    const fetchContacts = useCallback(async (sessionId) => {
        if (!sessionId) { setContacts([]); return; }
        try {
            let r;
            if (isAgent) {
                // Agents: fetch only their assigned contacts FOR THIS SPECIFIC SESSION
                r = await authFetch(`${API}/sessions/assigned?sessionId=${encodeURIComponent(sessionId)}`);
            } else {
                r = await authFetch(`${API}/sessions/${sessionId}/contacts`);
            }
            if (!r) return;
            const data = await r.json();
            setContacts(data);
        } catch (error) {
            console.error('Failed to fetch contacts:', error);
        }
    }, [authFetch, isAgent]);

    const { sendMessage } = useSocket({
        token,
        onQR: handleQR,
        onConnectionStatus: handleConnectionStatus,
        onNewMessage: handleNewMessage,
        onMessageSent: handleMessageSent,
        onMessageError: (err) => console.error('Socket error:', err),
        onSessionDeleted: handleSessionDeleted,
        onHistorySync: () => fetchContacts(selectedSession?.id),
        onUnreadUpdate: handleUnreadUpdate,
        onUnauthorized: logout,
        onContactAssigned: handleContactAssigned,
        onContactTagged: handleContactTagged,
    });

    // ──────────── Title Management ────────────
    useEffect(() => {
        const totalUnread = contacts.reduce((sum, c) => sum + (c.unread_count || 0), 0);
        if (totalUnread > 0) {
            document.title = `(${totalUnread}) WA Dashboard`;
        } else {
            document.title = 'WA Dashboard';
        }
    }, [contacts]);

    // ──────────── Fetch Data ────────────

    // Fetch sessions
    useEffect(() => {
        if (!token) return;
        authFetch(`${API}/sessions`)
            .then(r => r?.json())
            .then(data => { if (data) setSessions(data.filter(s => s.status !== 'scanning')); })
            .catch(console.error);
    }, [token, authFetch]);

    // Fetch users list (super_admin + supervisor, for usersMap — read-only display)
    useEffect(() => {
        if (!token || !canDo('view_all_chats')) return;
        authFetch(`${API}/users`)
            .then(r => r?.json())
            .then(data => { if (data) setUsers(data.filter(u => u.role === 'agent')); })
            .catch(console.error);
    }, [token, canDo, authFetch]);

    useEffect(() => {
        if (!selectedSession) {
            setContacts([]);
            return;
        }
        fetchContacts(selectedSession.id).then(() => {
            if (pendingContactRef.current) {
                // When switching sessions via notification, try to select contact once fetched
                setContacts(prev => {
                    const contact = prev.find(c => c.jid === pendingContactRef.current);
                    if (contact) setSelectedContact(contact);
                    pendingContactRef.current = null;
                    return prev;
                });
            }
        });
        setSelectedContact(null);
        setMessages([]);
    }, [selectedSession?.id, fetchContacts]);

    useEffect(() => {
        if (!selectedSession || !selectedContact) {
            setMessages([]);
            return;
        }
        authFetch(`${API}/sessions/${selectedSession.id}/messages/${encodeURIComponent(selectedContact.jid)}`)
            .then((r) => r?.json())
            .then((data) => { if (data) setMessages(data); })
            .catch(console.error);
    }, [selectedSession?.id, selectedContact?.jid]);

    // ──────────── Actions ────────────

    const handleAddSession = () => {
        setQrData(null);
        setPendingSessionId(null);
        setPendingSessionName('');
        pendingSessionIdRef.current = null;
        pendingSessionNameRef.current = '';
        setIsCreating(false);
        setModalStatus('');
        setShowQRModal(true);
    };

    const handleCreateSession = async (name) => {
        setIsCreating(true);
        try {
            // Set the name ref BEFORE the POST so we have it ready
            setPendingSessionName(name);
            pendingSessionNameRef.current = name;

            const res = await authFetch(`${API}/sessions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
            if (!res) return;
            const data = await res.json();
            console.log('[Create session response]', data);

            // Set both state AND ref immediately
            setPendingSessionId(data.id);
            pendingSessionIdRef.current = data.id;
            setModalStatus('scanning');
        } catch (err) {
            console.error('Failed to create session:', err);
            setModalStatus('');
        } finally {
            setIsCreating(false);
        }
    };

    const handleDeleteSession = async (sessionId) => {
        if (!confirm('Remove this WhatsApp session? This will disconnect and delete all data.')) return;
        try {
            await authFetch(`${API}/sessions/${sessionId}`, { method: 'DELETE' });
            setSessions((prev) => prev.filter((s) => s.id !== sessionId));
            if (selectedSession?.id === sessionId) {
                setSelectedSession(null);
                setContacts([]);
                setSelectedContact(null);
                setMessages([]);
            }
        } catch (err) {
            console.error('Failed to delete session:', err);
        }
    };

    const handleReconnect = async (sessionId) => {
        try {
            await authFetch(`${API}/sessions/${sessionId}/reconnect`, { method: 'POST' });
        } catch (err) {
            console.error('Failed to reconnect:', err);
        }
    };

    const handleNewQR = async (sessionId) => {
        try {
            // Set refs BEFORE the POST
            setPendingSessionId(sessionId);
            pendingSessionIdRef.current = sessionId;
            setQrData(null);
            setModalStatus('scanning');
            setShowQRModal(true);

            const res = await authFetch(`${API}/sessions/${sessionId}/new-qr`, { method: 'POST' });
            if (!res) return;
            const data = await res.json();
            setPendingSessionName(data.name || '');
            pendingSessionNameRef.current = data.name || '';
        } catch (err) {
            console.error('Failed to generate new QR:', err);
        }
    };

    const handleSendMessage = (text) => {
        if (!selectedContact) return;
        // ALWAYS use the contact's own session_id — never the sidebar's selectedSession
        // This guarantees the reply goes through the same WA number the customer messaged
        const sessionId = selectedContact.session_id;
        if (!sessionId) return;
        sendMessage(sessionId, selectedContact.jid, text);
    };

    const handleRename = async (sessionId, newName) => {
        try {
            const res = await authFetch(`${API}/sessions/${sessionId}/rename`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newName }),
            });
            if (!res) return;
            const data = await res.json();
            if (data.success) {
                setSessions((prev) =>
                    prev.map((s) => (s.id === sessionId ? { ...s, name: newName } : s))
                );
                if (selectedSession?.id === sessionId) {
                    setSelectedSession((prev) => ({ ...prev, name: newName }));
                }
            }
        } catch (err) {
            console.error('Failed to rename session:', err);
        }
    };

    const handleToggleNotifications = () => {
        setNotificationsEnabled(prev => !prev);
    };

    // ──────────── Render ────────────

    return (
        <div className={`app-layout ${selectedContact ? 'chat-active' : ''}`}>
            <div className="panel-sidebar flex flex-col">
                <Sidebar
                    sessions={sessions}
                    contacts={contacts}
                    selectedSession={selectedSession}
                    onSelectSession={setSelectedSession}
                    onAddSession={() => {
                        setQrData(null);
                        setPendingSessionId(null);
                        setPendingSessionName('');
                        setModalStatus('');
                        setShowQRModal(true);
                    }}
                    onDeleteSession={handleDeleteSession}
                    onReconnect={handleReconnect}
                    onNewQR={handleNewQR}
                    onRename={handleRename}
                    notificationsEnabled={notificationsEnabled}
                    onToggleNotifications={handleToggleNotifications}
                    token={token}
                    onLogout={logout}
                />
            </div>
            <div className="panel-contacts flex flex-col">
                <ContactList
                    contacts={contacts}
                    selectedContact={selectedContact}
                    onSelectContact={setSelectedContact}
                    sessionName={selectedSession?.name}
                    usersMap={usersMap}
                />
            </div>
            <div className="panel-chat flex flex-col">
                <ChatWindow
                    messages={messages}
                    contact={selectedContact}
                    onSendMessage={handleSendMessage}
                    onBack={() => setSelectedContact(null)}
                    usersMap={usersMap}
                    cannedResponses={cannedResponses}
                    selectedSessionId={selectedSession?.id}
                />
            </div>

            {showQRModal && (
                <QRModal
                    qrData={qrData}
                    onClose={() => {
                        setShowQRModal(false);
                        setQrData(null);
                        setPendingSessionId(null);
                        setPendingSessionName('');
                        setModalStatus('');
                        pendingSessionIdRef.current = null;
                        pendingSessionNameRef.current = '';
                    }}
                    onSubmit={handleCreateSession}
                    isCreating={isCreating}
                    modalStatus={modalStatus}
                />
            )}
        </div>
    );
}
