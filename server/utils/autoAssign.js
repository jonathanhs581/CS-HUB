const { dbRun, dbAll, dbGet, saveDB } = require('../db');

/**
 * Get the online agent with the fewest active tickets below the configured max.
 */
function getAvailableAgent() {
    const maxSetting = dbGet("SELECT value FROM system_settings WHERE key='max_tickets_per_agent'");
    const maxTickets = parseInt(maxSetting?.value || '20');

    const agents = dbAll(`
        SELECT u.id, u.name, u.status,
        COUNT(c.id) as ticket_count
        FROM users u
        LEFT JOIN contacts c ON c.assigned_to = u.id
        WHERE u.role = 'agent'
        AND u.status = 'online'
        GROUP BY u.id
        HAVING ticket_count < ?
        ORDER BY ticket_count ASC
    `, [maxTickets]);

    return agents[0] || null;
}

/**
 * Auto-assign an incoming contact to an available agent.
 * Only triggers when auto_assign_enabled = 'true' and contact is unassigned.
 */
function autoAssignContact(sessionId, jid, io) {
    try {
        // Check 1: is auto-assign enabled?
        const setting = dbGet("SELECT value FROM system_settings WHERE key='auto_assign_enabled'");
        if (!setting) {
            console.log(`[AutoAssign] ⚠️  system_settings row not found — DB not initialized yet?`);
            return;
        }
        if (setting.value !== 'true') {
            console.log(`[AutoAssign] ℹ️  Skipped: auto_assign_enabled = "${setting.value}" (not 'true')`);
            return;
        }

        // Check 2: does the contact exist and is it unassigned?
        const contact = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
        if (!contact) {
            console.log(`[AutoAssign] ℹ️  Skipped: contact ${jid} not in DB yet`);
            return;
        }
        if (contact.assigned_to) {
            console.log(`[AutoAssign] ℹ️  Skipped: contact ${jid} already assigned to ${contact.assigned_to}`);
            return;
        }

        // Check 3: any available online agent?
        const agent = getAvailableAgent();
        if (!agent) {
            // Log all agents to help debug
            const allAgents = dbAll(`SELECT id, name, status, (SELECT COUNT(*) FROM contacts WHERE assigned_to = u.id) as cnt FROM users u WHERE role = 'agent'`);
            console.log(`[AutoAssign] ⚠️  No available agent. All agents:`, JSON.stringify(allAgents));
            return;
        }

        // Use atomic UPDATE with row check to prevent race conditions
        dbRun(
            'UPDATE contacts SET assigned_to = ? WHERE session_id = ? AND jid = ? AND assigned_to IS NULL',
            [agent.id, sessionId, jid]
        );

        // Verify if we actually assigned it (if another process beat us, this update will do nothing)
        const check = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
        if (check?.assigned_to !== agent.id) {
            console.log(`[AutoAssign] ℹ️  Race condition prevented: ${jid} was assigned to someone else while processing.`);
            return;
        }

        saveDB();

        io.emit('contact-assigned', {
            sessionId,
            jid,
            assignedTo: { id: agent.id, name: agent.name }
        });

        console.log(`[AutoAssign] ✅ Contact ${jid} → agent "${agent.name}" (now ${agent.ticket_count + 1} tickets)`);
    } catch (err) {
        console.error('[AutoAssign] Error:', err.message);
    }
}

/**
 * When an agent comes online, try to assign unassigned contacts to them.
 */
function assignPendingContactsToAgent(agentId, io) {
    try {
        const setting = dbGet("SELECT value FROM system_settings WHERE key='auto_assign_enabled'");
        if (setting?.value !== 'true') {
            console.log(`[AutoAssign:Online] ℹ️  Skipped: auto_assign_enabled is not 'true'`);
            return;
        }

        const maxSetting = dbGet("SELECT value FROM system_settings WHERE key='max_tickets_per_agent'");
        const maxTickets = parseInt(maxSetting?.value || '20');

        // How many tickets does this agent already have?
        const currentCount = dbGet('SELECT COUNT(*) as cnt FROM contacts WHERE assigned_to = ?', [agentId]);
        const available = maxTickets - (currentCount?.cnt || 0);
        if (available <= 0) {
            console.log(`[AutoAssign:Online] ℹ️  Skipped: agent ${agentId} already has ${currentCount?.cnt} tickets (max ${maxTickets})`);
            return;
        }

        // Get unassigned contacts ordered by oldest first
        const unassigned = dbAll(
            'SELECT session_id, jid FROM contacts WHERE assigned_to IS NULL ORDER BY last_timestamp ASC LIMIT ?',
            [available]
        );

        if (unassigned.length === 0) {
            console.log(`[AutoAssign:Online] ℹ️  Agent ${agentId} is online, but NO unassigned contacts to distribute.`);
            return;
        }

        // Fetch agent name once for all emits
        const agent = dbGet('SELECT name FROM users WHERE id = ?', [agentId]);
        const agentName = agent?.name || 'Agent';

        for (const c of unassigned) {
            dbRun('UPDATE contacts SET assigned_to = ? WHERE session_id = ? AND jid = ?', [agentId, c.session_id, c.jid]);
            io.emit('contact-assigned', {
                sessionId: c.session_id,
                jid: c.jid,
                assignedTo: { id: agentId, name: agentName }
            });
        }

        saveDB();
        console.log(`[AutoAssign] ✅ Assigned ${unassigned.length} pending contacts to agent ${agentName}`);
    } catch (err) {
        console.error('[AutoAssign] assignPendingContactsToAgent error:', err.message);
    }
}

module.exports = { autoAssignContact, getAvailableAgent, assignPendingContactsToAgent };
