import { useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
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
    const { getToken, isSignedIn } = useClerkAuth();

    const canConnect = isSignedIn && !!token;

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
        if (!canConnect) return;

        const socket = io(SOCKET_URL, {
            transports: ['websocket', 'polling'],
            auth: async (callback) => {
                try {
                    const freshToken = await getToken();
                    callback({ token: freshToken });
                } catch (err) {
                    console.error('Failed to get socket auth token:', err.message);
                    callback({});
                }
            },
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
    }, [canConnect, getToken]);

    const sendMessage = useCallback((sessionId, jid, text) => {
        if (socketRef.current) {
            socketRef.current.emit('send-message', { sessionId, jid, text });
        }
    }, []);

    return { sendMessage };
}
