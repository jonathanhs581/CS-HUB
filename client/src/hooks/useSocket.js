import { useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';

const SOCKET_URL = 'http://localhost:3001';

export default function useSocket({
    onQR,
    onConnectionStatus,
    onNewMessage,
    onMessageSent,
    onMessageError,
    onSessionDeleted,
    onHistorySync,
}) {
    const socketRef = useRef(null);

    // Use refs to always call the LATEST callback, avoiding stale closures
    const callbackRefs = useRef({});
    callbackRefs.current = {
        onQR,
        onConnectionStatus,
        onNewMessage,
        onMessageSent,
        onMessageError,
        onSessionDeleted,
    };

    useEffect(() => {
        const socket = io(SOCKET_URL, {
            transports: ['websocket', 'polling'],
        });
        socketRef.current = socket;

        socket.on('connect', () => {
            console.log('Socket connected:', socket.id);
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

        return () => {
            socket.disconnect();
        };
    }, []);

    const sendMessage = useCallback((sessionId, jid, text) => {
        if (socketRef.current) {
            socketRef.current.emit('send-message', { sessionId, jid, text });
        }
    }, []);

    return { sendMessage };
}
