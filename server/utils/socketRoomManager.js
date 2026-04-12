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

const { dbRun, dbGet, saveDB } = require('../db');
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
function getOnlineAgentIds() {
    const onlineIds = getOnlineUserIds();
    if (onlineIds.length === 0) return [];

    // Query DB to filter only agents
    const placeholders = onlineIds.map(() => '?').join(',');
    const { dbAll } = require('../db');
    const agents = dbAll(
        `SELECT id FROM users WHERE id IN (${placeholders}) AND role = ?`,
        [...onlineIds, ROLES.AGENT]
    );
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
function markUserOnline(io, userId) {
    const user = dbGet('SELECT id, name, role, status FROM users WHERE id = ?', [userId]);
    if (!user) return;

    dbRun('UPDATE users SET status = ? WHERE id = ?', [USER_STATUS.ONLINE, userId]);
    saveDB();

    emitToSuperAdmins(io, 'user-status-update', {
        userId: user.id,
        name: user.name,
        status: USER_STATUS.ONLINE,
    });
}

/**
 * Mark user as offline in DB and emit status update.
 * Only call when user has NO remaining sockets.
 */
function markUserOffline(io, userId) {
    const user = dbGet('SELECT id, name, role, status FROM users WHERE id = ?', [userId]);
    if (!user) return;

    dbRun('UPDATE users SET status = ? WHERE id = ?', [USER_STATUS.OFFLINE, userId]);
    saveDB();

    emitToSuperAdmins(io, 'user-status-update', {
        userId: user.id,
        name: user.name,
        status: USER_STATUS.OFFLINE,
    });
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
