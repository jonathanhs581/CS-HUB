import { useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { getMemoryToken } from '../context/AuthContext';
import { API_BASE } from '../config';

const SOCKET_URL = API_BASE;

export default function useSocket({
    token,
    onQR,
    onConnectionStatus,
    onNewMessage,
    onMessageSent,
    onMessageError,
    onSessionDeleted,
    onHistorySync,
    onUnreadUpdate,
    onUnauthorized,
    onContactAssigned,
    onContactTagged,
    onUserStatusUpdate,
    onTicketClosed,
    onTicketReopened,
}) {
    const socketRef = useRef(null);

    // Only track whether we HAVE a token, not its value.
    // This prevents the socket from disconnecting and reconnecting
    // every time the token refreshes (~50s interval). The backend
    // only verifies the token during the handshake, so the socket
    // remains valid for the entire session.
    const hasToken = !!token;

    // Use refs to always call the LATEST callback, avoiding stale closures
    const callbackRefs = useRef({});
    callbackRefs.current = {
        onQR,
        onConnectionStatus,
        onNewMessage,
        onMessageSent,
        onMessageError,
        onSessionDeleted,
        onHistorySync,
        onUnreadUpdate,
        onUnauthorized,
        onContactAssigned,
        onContactTagged,
        onUserStatusUpdate,
        onTicketClosed,
        onTicketReopened,
    };

    useEffect(() => {
        if (!hasToken) return; // Don't connect without a token

        // Use the latest memory token at connection time
        const currentToken = getMemoryToken() || token;

        const socket = io(SOCKET_URL, {
            transports: ['websocket', 'polling'],
            auth: { token: currentToken },
        });
        socketRef.current = socket;

        socket.on('connect', () => {
            console.log('Socket connected:', socket.id);
        });

        socket.on('connect_error', (err) => {
            console.error('Socket connect error:', err.message);
            if (err.message === 'Unauthorized') {
                callbackRefs.current.onUnauthorized?.();
            }
        });

        // All handlers go through refs → always fresh closures
        socket.on('qr', (data) => callbackRefs.current.onQR?.(data));
        socket.on('connection-status', (data) => callbackRefs.current.onConnectionStatus?.(data));
        socket.on('new-message', (data) => callbackRefs.current.onNewMessage?.(data));
        socket.on('message-sent', (data) => callbackRefs.current.onMessageSent?.(data));
        socket.on('message-error', (data) => callbackRefs.current.onMessageError?.(data));
        socket.on('session-deleted', (data) => callbackRefs.current.onSessionDeleted?.(data));
        socket.on('history-sync', (data) => callbackRefs.current.onHistorySync?.(data));
        socket.on('unread-update', (data) => callbackRefs.current.onUnreadUpdate?.(data));
        socket.on('contact-assigned', (data) => callbackRefs.current.onContactAssigned?.(data));
        socket.on('contact-tagged', (data) => callbackRefs.current.onContactTagged?.(data));
        socket.on('user-status-update', (data) => callbackRefs.current.onUserStatusUpdate?.(data));
        socket.on('ticket-closed', (data) => callbackRefs.current.onTicketClosed?.(data));
        socket.on('ticket-reopened', (data) => callbackRefs.current.onTicketReopened?.(data));

        return () => {
            socket.disconnect();
        };
    }, [hasToken]); // Only reconnect on sign-in/sign-out, NOT token rotation

    const sendMessage = useCallback((sessionId, jid, text) => {
        if (socketRef.current) {
            socketRef.current.emit('send-message', { sessionId, jid, text });
        }
    }, []);

    return { sendMessage };
}
