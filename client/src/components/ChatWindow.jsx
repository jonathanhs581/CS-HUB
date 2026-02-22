import { useState, useRef, useEffect } from 'react';
import { HiOutlinePaperAirplane, HiOutlineArrowLeft, HiOutlineUserGroup } from 'react-icons/hi2';
import { BsChatDots } from 'react-icons/bs';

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

export default function ChatWindow({ messages, contact, onSendMessage, onBack }) {
    const [text, setText] = useState('');
    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    useEffect(() => {
        inputRef.current?.focus();
    }, [contact]);

    const handleSend = () => {
        const trimmed = text.trim();
        if (!trimmed) return;
        onSendMessage(trimmed);
        setText('');
    };

    const handleKeyDown = (e) => {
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
                    <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {displayName}
                    </h3>
                    <p style={{ fontSize: 11, color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                        {isGroup ? 'Group chat' : contact.jid?.split('@')[0]}
                    </p>
                </div>
            </div>

            {/* Messages */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
                {messages.map((msg, i) => {
                    const dateStr = formatDateSeparator(msg.timestamp);
                    let showDate = false;
                    if (dateStr !== lastDate) {
                        lastDate = dateStr;
                        showDate = true;
                    }
                    const isMe = msg.is_from_me;
                    const showSenderName = isGroup && !isMe && msg.sender;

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
                                    <p style={{
                                        fontSize: 14, lineHeight: 1.5,
                                        color: 'var(--text-primary)',
                                        whiteSpace: 'pre-wrap',
                                        wordBreak: 'break-word',
                                        overflowWrap: 'break-word',
                                        margin: 0,
                                    }}>
                                        {msg.message_text}
                                    </p>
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

            {/* Input */}
            <div style={{
                padding: '8px 16px',
                background: 'var(--bg-chat-header)',
                borderTop: '1px solid var(--border-color)',
                flexShrink: 0,
            }}>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                    <textarea
                        ref={inputRef}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Type a message..."
                        rows={1}
                        style={{
                            flex: 1, resize: 'none',
                            padding: '10px 16px',
                            borderRadius: 24,
                            background: 'var(--bg-contact-hover)',
                            border: '1px solid var(--border-color)',
                            fontSize: 14, color: 'var(--text-primary)',
                            outline: 'none',
                            minHeight: 42, maxHeight: 112,
                        }}
                    />
                    <button
                        onClick={handleSend}
                        disabled={!text.trim()}
                        style={{
                            width: 40, height: 40, borderRadius: '50%',
                            background: text.trim() ? 'var(--accent-green)' : 'var(--border-color)',
                            border: 'none',
                            cursor: text.trim() ? 'pointer' : 'not-allowed',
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
