/**
 * ──────────────────────────────────────────────────────────────
 * Socket Room Manager — Enterprise-Grade Room & Presence Layer
 * ──────────────────────────────────────────────────────────────
 *
 * Centralizes:
 *   • In-memory online tracking (supports multiple tabs per user)
 *   • Socket.IO room-scoped emissions
 *   • Agent availability checks for auto-assign
 *
 * Room naming:
 *   • 'superadmin'        — all super_admin users
 *   • 'agent_{userId}'    — per-agent room (joins on connect)
 */

const { prisma } = require('../db');
const { ROLES, USER_STATUS } = require('./constants');

// ──────────── In-Memory Online Tracking ────────────
// Map<userId, Set<socketId>> — one user can have multiple tabs
const onlineUsers = new Map();

/**
 * Register a socket connection for a user
 */
function addSocket(userId, socketId) {
    if (!onlineUsers.has(userId)) {
        onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socketId);
}

/**
 * Remove a socket connection for a user.
 * Returns true if the user has NO remaining sockets (fully offline).
 */
function removeSocket(userId, socketId) {
    const sockets = onlineUsers.get(userId);
    if (!sockets) return true;
    sockets.delete(socketId);
    if (sockets.size === 0) {
        onlineUsers.delete(userId);
        return true; // fully offline
    }
    return false; // still has other tabs
}

/**
 * Check if a user has at least one active socket
 */
function isUserOnline(userId) {
    const sockets = onlineUsers.get(userId);
    return sockets ? sockets.size > 0 : false;
}

/**
 * Get all user IDs that are currently online
 */
function getOnlineUserIds() {
    return Array.from(onlineUsers.keys());
}

/**
 * Get all online user IDs that have the 'agent' role.
 * Cross-references in-memory sockets with DB role.
 */
async function getOnlineAgentIds() {
    const onlineIds = getOnlineUserIds();
    if (onlineIds.length === 0) return [];

    const agents = await prisma.user.findMany({
        where: {
            id: { in: onlineIds },
            role: ROLES.AGENT
        },
        select: { id: true }
    });
    return agents.map(a => a.id);
}

// ──────────── Room-Scoped Emission Helpers ────────────

/**
 * Emit to a specific user's room (agent_{userId})
 */
function emitToUser(io, userId, event, data) {
    io.to(`agent_${userId}`).emit(event, data);
}

/**
 * Emit to the super admin room
 */
function emitToSuperAdmins(io, event, data) {
    io.to('superadmin').emit(event, data);
}

/**
 * Emit to a specific user AND all super admins
 */
function emitToUserAndAdmins(io, userId, event, data) {
    emitToUser(io, userId, event, data);
    emitToSuperAdmins(io, event, data);
}

/**
 * Emit to the assigned agent of a contact + super admins.
 * If no agent is assigned, emit only to super admins.
 */
function emitToAssignedAndAdmins(io, assignedTo, event, data) {
    if (assignedTo) {
        emitToUser(io, assignedTo, event, data);
    }
    emitToSuperAdmins(io, event, data);
}

/**
 * Global broadcast — for events ALL connected clients need
 * (QR codes, connection-status, history-sync)
 */
function emitGlobal(io, event, data) {
    io.emit(event, data);
}

// ──────────── DB Status Sync Helpers ────────────

/**
 * Mark user as online in DB and emit status update
 */
async function markUserOnline(io, userId) {
    try {
        const user = await prisma.user.findUnique({ 
            where: { id: userId }, 
            select: { id: true, name: true, role: true, status: true }
        });
        if (!user) return;

        if (user.status === USER_STATUS.ONLINE) return;

        const changedAt = Math.floor(Date.now() / 1000);

        await prisma.user.update({
            where: { id: userId },
            data: { status: USER_STATUS.ONLINE }
        });

        // Log state transition for dashboard analytics
        prisma.agentStateLog.create({
            data: { userId, state: USER_STATUS.ONLINE, changedAt }
        }).catch(err => console.error('[SocketManager] AgentStateLog write failed:', err.message));

        emitToUserAndAdmins(io, user.id, 'user-status-update', {
            changedAt,
            userId: user.id,
            name: user.name,
            status: USER_STATUS.ONLINE,
        });
    } catch (error) {
        console.error('[SocketManager] Failed to mark user online:', error.message);
    }
}

/**
 * Mark user as offline in DB and emit status update.
 * Only call when user has NO remaining sockets.
 */
async function markUserOffline(io, userId) {
    try {
        const user = await prisma.user.findUnique({ 
            where: { id: userId }, 
            select: { id: true, name: true, role: true, status: true }
        });
        if (!user) return;

        if (user.status === USER_STATUS.OFFLINE) return;

        const changedAt = Math.floor(Date.now() / 1000);

        await prisma.user.update({
            where: { id: userId },
            data: { status: USER_STATUS.OFFLINE }
        });

        // Log state transition for dashboard analytics
        prisma.agentStateLog.create({
            data: { userId, state: USER_STATUS.OFFLINE, changedAt }
        }).catch(err => console.error('[SocketManager] AgentStateLog write failed:', err.message));

        emitToUserAndAdmins(io, user.id, 'user-status-update', {
            changedAt,
            userId: user.id,
            name: user.name,
            status: USER_STATUS.OFFLINE,
        });
    } catch (error) {
        console.error('[SocketManager] Failed to mark user offline:', error.message);
    }
}

module.exports = {
    // Online tracking
    addSocket,
    removeSocket,
    isUserOnline,
    getOnlineUserIds,
    getOnlineAgentIds,
    onlineUsers, // exposed for debugging

    // Emission helpers
    emitToUser,
    emitToSuperAdmins,
    emitToUserAndAdmins,
    emitToAssignedAndAdmins,
    emitGlobal,

    // DB status sync
    markUserOnline,
    markUserOffline,
};
