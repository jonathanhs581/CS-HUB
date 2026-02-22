import { useState, useEffect, useCallback, useRef } from 'react';
import Sidebar from './components/Sidebar';
import ContactList from './components/ContactList';
import ChatWindow from './components/ChatWindow';
import QRModal from './components/QRModal';
import useSocket from './hooks/useSocket';

const API = 'http://localhost:3001/api';

export default function App() {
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

    // ──────────── REFS for race-condition-free socket handlers ────────────
    const pendingSessionIdRef = useRef(null);
    const pendingSessionNameRef = useRef('');
    const showQRModalRef = useRef(false);

    // Keep refs in sync with state
    useEffect(() => { pendingSessionIdRef.current = pendingSessionId; }, [pendingSessionId]);
    useEffect(() => { pendingSessionNameRef.current = pendingSessionName; }, [pendingSessionName]);
    useEffect(() => { showQRModalRef.current = showQRModal; }, [showQRModal]);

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

    const handleNewMessage = useCallback(({ sessionId, remoteJid, sender, messageText, timestamp, isFromMe, messageId }) => {
        setContacts((prev) => {
            const existing = prev.find((c) => c.jid === remoteJid);
            if (existing) {
                return prev.map((c) =>
                    c.jid === remoteJid
                        ? {
                            ...c,
                            last_message: messageText,
                            last_timestamp: timestamp,
                            name: sender || c.name,
                            unread_count: isFromMe ? c.unread_count : (c.unread_count || 0) + 1,
                        }
                        : c
                ).sort((a, b) => (b.last_timestamp || 0) - (a.last_timestamp || 0));
            } else {
                return [
                    {
                        session_id: sessionId,
                        jid: remoteJid,
                        name: sender,
                        last_message: messageText,
                        last_timestamp: timestamp,
                        unread_count: isFromMe ? 0 : 1,
                    },
                    ...prev,
                ];
            }
        });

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
            },
        ]);
    }, []);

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

    const handleHistorySync = useCallback(({ sessionId }) => {
        console.log('[History sync]', sessionId);
        // Re-fetch contacts for the currently selected session
        setSessions((prev) => {
            const session = prev.find((s) => s.id === sessionId);
            if (session) {
                // Trigger a contact refresh by briefly updating the session
                return prev.map((s) => s.id === sessionId ? { ...s, _synced: Date.now() } : s);
            }
            return prev;
        });
    }, []);

    const { sendMessage } = useSocket({
        onQR: handleQR,
        onConnectionStatus: handleConnectionStatus,
        onNewMessage: handleNewMessage,
        onMessageSent: handleMessageSent,
        onMessageError: (data) => console.error('Message error:', data.error),
        onSessionDeleted: handleSessionDeleted,
        onHistorySync: handleHistorySync,
    });

    // ──────────── Fetch Data ────────────

    useEffect(() => {
        fetch(`${API}/sessions`)
            .then((r) => r.json())
            .then((data) => {
                setSessions(data.filter((s) => s.status !== 'scanning'));
            })
            .catch(console.error);
    }, []);

    useEffect(() => {
        if (!selectedSession) {
            setContacts([]);
            return;
        }
        fetch(`${API}/sessions/${selectedSession.id}/contacts`)
            .then((r) => r.json())
            .then(setContacts)
            .catch(console.error);
        setSelectedContact(null);
        setMessages([]);
    }, [selectedSession?.id, selectedSession?._synced]);

    useEffect(() => {
        if (!selectedSession || !selectedContact) {
            setMessages([]);
            return;
        }
        fetch(`${API}/sessions/${selectedSession.id}/messages/${encodeURIComponent(selectedContact.jid)}`)
            .then((r) => r.json())
            .then(setMessages)
            .catch(console.error);

        setContacts((prev) =>
            prev.map((c) => (c.jid === selectedContact.jid ? { ...c, unread_count: 0 } : c))
        );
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

            const res = await fetch(`${API}/sessions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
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
            await fetch(`${API}/sessions/${sessionId}`, { method: 'DELETE' });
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
            await fetch(`${API}/sessions/${sessionId}/reconnect`, { method: 'POST' });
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

            const res = await fetch(`${API}/sessions/${sessionId}/new-qr`, { method: 'POST' });
            const data = await res.json();
            setPendingSessionName(data.name || '');
            pendingSessionNameRef.current = data.name || '';
        } catch (err) {
            console.error('Failed to generate new QR:', err);
        }
    };

    const handleSendMessage = (text) => {
        if (!selectedSession || !selectedContact) return;
        sendMessage(selectedSession.id, selectedContact.jid, text);
    };

    const handleRename = async (sessionId, newName) => {
        try {
            await fetch(`${API}/sessions/${sessionId}/rename`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newName }),
            });
            setSessions((prev) =>
                prev.map((s) => (s.id === sessionId ? { ...s, name: newName } : s))
            );
            if (selectedSession?.id === sessionId) {
                setSelectedSession((prev) => ({ ...prev, name: newName }));
            }
        } catch (err) {
            console.error('Failed to rename session:', err);
        }
    };

    return (
        <div className={`app-layout ${selectedContact ? 'chat-active' : ''}`}>
            <div className="panel-sidebar flex flex-col">
                <Sidebar
                    sessions={sessions}
                    selectedSession={selectedSession}
                    onSelectSession={setSelectedSession}
                    onAddSession={handleAddSession}
                    onDeleteSession={handleDeleteSession}
                    onReconnect={handleReconnect}
                    onNewQR={handleNewQR}
                    onRename={handleRename}
                />
            </div>
            <div className="panel-contacts flex flex-col">
                <ContactList
                    contacts={contacts}
                    selectedContact={selectedContact}
                    onSelectContact={setSelectedContact}
                    sessionName={selectedSession?.name}
                />
            </div>
            <div className="panel-chat flex flex-col">
                <ChatWindow
                    messages={messages}
                    contact={selectedContact}
                    onSendMessage={handleSendMessage}
                    onBack={() => setSelectedContact(null)}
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
