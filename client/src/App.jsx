import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Sidebar from './components/Sidebar';
import ContactList from './components/ContactList';
import ChatWindow from './components/ChatWindow';
import QRModal from './components/QRModal';
import useSocket from './hooks/useSocket';
import { useAuth } from './context/AuthContext';
import { useRole } from './hooks/useRole';
import { API_URL } from './config';

const API = API_URL;

export default function App() {
    const { logout, user, authFetch } = useAuth();
    const { isAgent } = useRole();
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
    const [agentList, setAgentList] = useState([]);
    const [cannedResponses, setCannedResponses] = useState([]);
    const [slaSettings, setSlaSettings] = useState({ sla_yellow_mins: 15, sla_red_mins: 60 });
    const [ticketStatusFilter, setTicketStatusFilter] = useState('open');
    const [toast, setToast] = useState(null);
    const toastTimerRef = useRef(null);

    const showToast = useCallback((message, duration = 4000) => {
        setToast(message);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToast(null), duration);
    }, []);
    const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
        const saved = localStorage.getItem('notif_enabled');
        return saved === null ? true : saved === 'true';
    });

    // Map userId → user for quick lookup
    const usersMap = useMemo(() => {
        const allUsers = [...agentList, ...users];
        return Object.fromEntries(allUsers.map(u => [u.id, u]));
    }, [agentList, users]);

    // ──────────── REFS for race-condition-free socket handlers ────────────
    const pendingSessionIdRef = useRef(null);
    const pendingSessionNameRef = useRef('');
    const showQRModalRef = useRef(false);
    const pendingContactRef = useRef(null);
    const selectedSessionIdRef = useRef(null);
    const historySyncTimerRef = useRef(null);

    // Keep refs in sync with state
    useEffect(() => { pendingSessionIdRef.current = pendingSessionId; }, [pendingSessionId]);
    useEffect(() => { pendingSessionNameRef.current = pendingSessionName; }, [pendingSessionName]);
    useEffect(() => { showQRModalRef.current = showQRModal; }, [showQRModal]);
    useEffect(() => { selectedSessionIdRef.current = selectedSession?.id || null; }, [selectedSession?.id]);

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
        if (!user) return;
        authFetch(`${API}/canned-responses`)
            .then(res => res?.json())
            .then(data => { if (Array.isArray(data)) setCannedResponses(data); })
            .catch(console.error);
    }, [user, authFetch]);

    // Load SLA settings once on mount
    useEffect(() => {
        if (!user) return;
        authFetch(`${API}/settings/sla`)
            .then(res => res?.json())
            .then(data => { if (data && data.sla_yellow_mins) setSlaSettings(data); })
            .catch(console.error);
    }, [user, authFetch]);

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
        // Update existing sessions, or ADD if not in state yet (e.g. server restarted)
        setSessions((prev) => {
            const exists = prev.find((s) => s.id === sessionId);
            if (exists) {
                return prev.map((s) => (s.id === sessionId ? { ...s, status } : s));
            }
            // Session not in state — add it so it appears in the sidebar
            return [...prev, { id: sessionId, name: sessionId, status }];
        });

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
            await authFetch(`${API}/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/read`, {
                method: 'POST',
            });
        } catch (err) {
            console.error('Error marking as read:', err);
        }
    }, [authFetch]);

    const handleNewMessage = useCallback(({ sessionId, remoteJid, sender, messageText, timestamp, isFromMe, messageId, mediaUrl, mediaType, mediaFilename, mediaSize }) => {
        // If this message belongs to the currently active chat, mark it as read immediately
        if (!isFromMe && selectedSession?.id === sessionId && selectedContact?.jid === remoteJid) {
            markAsRead(sessionId, remoteJid);
        }

        setContacts((prev) => {
            const existing = prev.find((c) => c.session_id === sessionId && c.jid === remoteJid);
            if (existing) {
                // Update existing contact
                return prev.map((c) =>
                    c.session_id === sessionId && c.jid === remoteJid
                        ? {
                            ...c,
                            // If SYSTEM, leave last_message alone. Else, update it.
                            last_message: sender === 'SYSTEM' ? c.last_message : (messageText || '[Media]'),
                            // Do not modify unread_count purely from a SYSTEM message; it was mapped by contact-assigned
                            unread_count: sender === 'SYSTEM' ? c.unread_count : (isFromMe ? 0 : (c.unread_count || 0) + 1),
                            last_timestamp: timestamp,
                            name: sender === 'SYSTEM' ? c.name : (sender || c.name),
                        }
                        : c
                ).sort((a, b) => (b.last_timestamp || 0) - (a.last_timestamp || 0));
            } else if (!isAgent && sender !== 'SYSTEM') {
                // Only super_admin/supervisor add new contacts from socket (exclude system messages from creating phantom contacts)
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


    // Called by ChatWindow after a successful transfer POST
    const handleTransferred = useCallback((transferredContact) => {
        // Remove the contact from current agent's list
        setContacts(prev => prev.filter(c =>
            !(c.session_id === transferredContact.session_id && c.jid === transferredContact.jid)
        ));
        // Deselect if it was active
        setSelectedContact(prev => {
            if (prev && prev.jid === transferredContact.jid && prev.session_id === transferredContact.session_id) {
                return null;
            }
            return prev;
        });
        showToast(`✅ Chat berhasil ditransfer`);
    }, [showToast]);

    const handleContactTagged = useCallback(({ sessionId, jid, tag }) => {
        setContacts(prev => prev.map(c =>
            c.session_id === sessionId && c.jid === jid
                ? { ...c, tag }
                : c
        ));
    }, []);

    // ──────────── Ticket Closed/Reopened Socket Handlers ────────────
    const handleTicketClosed = useCallback(({ sessionId, jid }) => {
        // Remove the closed ticket from the active contacts list
        setContacts(prev => prev.filter(c => !(c.session_id === sessionId && c.jid === jid)));
        // Deselect if it was the active chat
        setSelectedContact(prev => {
            if (prev && prev.jid === jid && prev.session_id === sessionId) return null;
            return prev;
        });
        showToast('✅ Tiket berhasil ditutup');
    }, [showToast]);

    const handleTicketReopened = useCallback(({ sessionId, jid, contact: reopenedContact }) => {
        if (!reopenedContact) return;
        // If the user is an agent and the ticket is not theirs, ignore
        if (isAgent && reopenedContact.assigned_to !== user?.id) return;
        // Add the reopened ticket back to the contacts list (or update if already there)
        setContacts(prev => {
            const existing = prev.find(c => c.session_id === sessionId && c.jid === jid);
            if (existing) {
                return prev.map(c => c.session_id === sessionId && c.jid === jid
                    ? { ...c, ...reopenedContact, ticket_status: 'open' }
                    : c
                );
            }
            return [{ ...reopenedContact, ticket_status: 'open' }, ...prev];
        });
        showToast('🔄 Tiket dibuka kembali');
    }, [showToast, isAgent, user?.id]);

    // Callback for ChatWindow close/reopen button
    const handleTicketClosedLocal = useCallback((closedContact) => {
        setContacts(prev => prev.filter(c =>
            !(c.session_id === closedContact.session_id && c.jid === closedContact.jid)
        ));
        setSelectedContact(null);
        showToast('✅ Tiket berhasil ditutup');
    }, [showToast]);

    const handleTicketReopenedLocal = useCallback((reopenedContact) => {
        setContacts(prev => prev.map(c =>
            c.session_id === reopenedContact.session_id && c.jid === reopenedContact.jid
                ? { ...c, ...reopenedContact, ticket_status: 'open' }
                : c
        ));
        // Update selected contact too
        setSelectedContact(prev => {
            if (prev && prev.jid === reopenedContact.jid && prev.session_id === reopenedContact.session_id) {
                return { ...prev, ...reopenedContact, ticket_status: 'open' };
            }
            return prev;
        });
        showToast('🔄 Tiket dibuka kembali');
    }, [showToast]);

    const fetchContacts = useCallback(async (sessionId, statusOverride) => {
        if (!sessionId) { setContacts([]); return; }
        const status = statusOverride || ticketStatusFilter;
        try {
            let r;
            // ALL roles use /assigned endpoint for consistent ticket_status filtering
            r = await authFetch(`${API}/sessions/assigned?sessionId=${encodeURIComponent(sessionId)}&status=${status}`);
            if (!r) return;
            const json = await r.json();
            // Backend now returns { data: [...], meta: {...} } — extract the array
            const contactsArray = Array.isArray(json) ? json : (json.data || []);
            setContacts(contactsArray);
        } catch (error) {
            console.error('Failed to fetch contacts:', error);
        }
    }, [authFetch, isAgent, ticketStatusFilter]);

    const handleHistorySync = useCallback(({ sessionId } = {}) => {
        const activeSessionId = selectedSessionIdRef.current;
        if (!activeSessionId || (sessionId && sessionId !== activeSessionId)) return;

        if (historySyncTimerRef.current) clearTimeout(historySyncTimerRef.current);
        historySyncTimerRef.current = setTimeout(() => {
            fetchContacts(activeSessionId);
        }, 250);
    }, [fetchContacts]);

    const handleContactAssigned = useCallback((data) => {
        console.log('[Socket] contact-assigned received!', data);
        const { sessionId, jid, assignedTo, fullContact } = data;
        setContacts(prev => {
            // ─── Agent-specific logic ───
            if (isAgent) {
                // Transferred AWAY from this agent: Remove from their list
                if (assignedTo.id !== user?.id) {
                    if (selectedContact?.jid === jid && selectedSession?.id === sessionId) {
                        setSelectedContact(null);
                    }
                    return prev.filter(c => !(c.session_id === sessionId && c.jid === jid));
                }
                // Transferred TO this agent: Add/update at top of list
                if (assignedTo.id === user?.id && fullContact) {
                    showToast(`🎫 New ticket assigned: ${fullContact.name || fullContact.jid.split('@')[0]}`);
                    
                    // Ensure we ONLY add it to the state if we are currently viewing the matching session
                    if (!selectedSession || selectedSession?.id !== sessionId) {
                        return prev;
                    }

                    const isCurrentlyOpen = selectedContact?.jid === jid && selectedSession?.id === sessionId;
                    const forcedUnreadCount = isCurrentlyOpen ? 0 : Math.max(1, parseInt(fullContact.unread_count) || 1);
                    const contactToPush = { ...fullContact, unread_count: forcedUnreadCount };
                    const filtered = prev.filter(c => !(c.session_id === sessionId && c.jid === jid));
                    return [contactToPush, ...filtered];
                }
                return prev;
            }

            // ─── Super Admin / Supervisor: Update in-place, NEVER remove ───
            const existing = prev.find(c => c.session_id === sessionId && c.jid === jid);
            if (existing) {
                // Update the assigned_to field in-place
                return prev.map(c =>
                    c.session_id === sessionId && c.jid === jid
                        ? { ...c, assigned_to: assignedTo?.id || null, ...(fullContact || {}) }
                        : c
                );
            } else if (fullContact) {
                // Contact not in list yet (rare) — add it
                return [{ ...fullContact, assigned_to: assignedTo?.id || null }, ...prev];
            }
            return prev;
        });
    }, [user?.id, isAgent, selectedContact, selectedSession?.id]);

    const { sendMessage } = useSocket({
        onQR: handleQR,
        onConnectionStatus: handleConnectionStatus,
        onNewMessage: handleNewMessage,
        onMessageSent: handleMessageSent,
        onMessageError: (err) => console.error('Socket error:', err),
        onSessionDeleted: handleSessionDeleted,
        onHistorySync: handleHistorySync,
        onUnreadUpdate: handleUnreadUpdate,
        onUnauthorized: logout,
        onContactAssigned: handleContactAssigned,
        onContactTagged: handleContactTagged,
        onTicketClosed: handleTicketClosed,
        onTicketReopened: handleTicketReopened,
    });

    // ──────────── Title Management ────────────
    useEffect(() => {
        const totalUnread = (contacts || []).reduce((sum, c) => sum + (c.unread_count || 0), 0);
        if (totalUnread > 0) {
            document.title = `(${totalUnread}) WA Dashboard`;
        } else {
            document.title = 'WA Dashboard';
        }
    }, [contacts]);

    useEffect(() => {
        return () => {
            if (historySyncTimerRef.current) clearTimeout(historySyncTimerRef.current);
        };
    }, []);

    // ──────────── Fetch Data ────────────

    // Fetch sessions
    useEffect(() => {
        if (!user) return;
        authFetch(`${API}/sessions`)
            .then(r => (r?.ok ? r.json() : []))
            .then(data => { if (Array.isArray(data)) setSessions(data); })
            .catch(console.error);
    }, [user, authFetch]);

    // Fetch full users list only where the API allows it. Agents still come from /users/agents below.
    useEffect(() => {
        if (!user || user.role !== 'super_admin') return;
        authFetch(`${API}/users`)
            .then(r => (r?.ok ? r.json() : []))
            .then(data => { if (Array.isArray(data)) setUsers(data.filter(u => u.role === 'agent')); })
            .catch(console.error);
    }, [user, authFetch]);

    // Fetch agents list for transfer dropdown (all roles)
    useEffect(() => {
        if (!user) return;
        authFetch(`${API}/users/agents`)
            .then(r => r?.json())
            .then(data => { if (Array.isArray(data)) setAgentList(data); })
            .catch(console.error);
    }, [user, authFetch]);

    // Re-fetch contacts when session or ticket status filter changes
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
    }, [selectedSession?.id, fetchContacts, ticketStatusFilter]);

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
            // Set the name ref and modal state BEFORE the POST
            // so QR events arriving during the fetch are accepted
            setPendingSessionName(name);
            pendingSessionNameRef.current = name;
            setShowQRModal(true);
            showQRModalRef.current = true; // Force-sync ref immediately (don't wait for useEffect)
            setModalStatus('scanning');

            const res = await authFetch(`${API}/sessions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
            if (!res) return;
            const data = await res.json();
            console.log('[Create session response]', data);

            // Set both state AND ref immediately after POST returns
            setPendingSessionId(data.id);
            pendingSessionIdRef.current = data.id;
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
                    agentList={agentList}
                    onTransferred={handleTransferred}
                    ticketStatusFilter={ticketStatusFilter}
                    onTicketStatusFilterChange={setTicketStatusFilter}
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
                    onTransferred={handleTransferred}
                    setSelectedContact={setSelectedContact}
                    slaSettings={slaSettings}
                    onTicketClosed={handleTicketClosedLocal}
                    onTicketReopened={handleTicketReopenedLocal}
                    showToast={showToast}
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
            {/* Transfer Toast Notification */}
            {toast && (
                <div style={{
                    position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
                    zIndex: 9999, padding: '12px 24px', borderRadius: 12,
                    background: '#1a2e22', border: '1px solid rgba(0,168,132,0.3)',
                    color: '#e9edef', fontSize: 14, fontWeight: 500,
                    boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                    animation: 'toastIn 0.3s ease-out',
                    display: 'flex', alignItems: 'center', gap: 8,
                }}>
                    {toast}
                    <button
                        onClick={() => setToast(null)}
                        style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', fontSize: 16, marginLeft: 8 }}
                    >✕</button>
                </div>
            )}
            <style>{`@keyframes toastIn { from { opacity: 0; transform: translateX(-50%) translateY(20px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }`}</style>
        </div>
    );
}
