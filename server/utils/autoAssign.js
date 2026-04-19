const { prisma } = require('../db');
const { mapContact } = require('./fieldMapper');
const {
    getOnlineAgentIds,
    emitToUserAndAdmins,
    emitToSuperAdmins,
} = require('./socketRoomManager');

/**
 * ──────────────────────────────────────────────────────────────
 * Enterprise Least-Busy Agent Router
 * ──────────────────────────────────────────────────────────────
 *
 * Rules:
 *   1. Only users with role = 'agent' are eligible (superadmin excluded)
 *   2. Agent MUST be online (checked via in-memory socket tracker)
 *   3. Agents are sorted by active ticket load (open tickets ASC)
 *   4. Hard limit: if ticket_count >= max_tickets_per_agent → skip
 *   5. If no eligible agent → return null (contact stays unassigned)
 */
async function getAvailableAgent() {
    const maxSetting = await prisma.systemSetting.findUnique({ where: { key: 'max_tickets_per_agent' } });
    const maxTickets = parseInt(maxSetting?.value || '20');

    // Get online agent IDs from in-memory socket tracker
    const onlineAgentIds = await getOnlineAgentIds();

    if (onlineAgentIds.length === 0) {
        console.log('[AutoAssign] ⚠️  No online agents (in-memory check)');
        return null;
    }

    // Instead of raw query, we use Prisma to find agents and their ticket counts
    const agents = await prisma.user.findMany({
        where: {
            role: 'agent',
            status: 'online',
            id: { in: onlineAgentIds }
        },
        select: {
            id: true,
            name: true,
            status: true,
            _count: {
                select: {
                    contacts: { where: { ticketStatus: 'open' } }
                }
            }
        }
    });

    // Map the Prisma count into ticket_count
    const agentsWithCount = agents.map(a => ({
        id: a.id,
        name: a.name,
        status: a.status,
        ticket_count: a._count.contacts
    }));

    // Filter out agents exactly at or over max limit
    const eligibleAgents = agentsWithCount.filter(a => a.ticket_count < maxTickets);
    
    if (eligibleAgents.length > 0) {
        // Sort ascending by ticket count
        eligibleAgents.sort((a, b) => a.ticket_count - b.ticket_count);
        return eligibleAgents[0];
    }

    console.log(`[AutoAssign] ⚠️  All online agents at max capacity (${maxTickets} tickets). Contact stays UNASSIGNED.`);
    return null;
}

/**
 * Auto-assign an incoming contact to an available agent.
 * Only triggers when auto_assign_enabled = 'true' and contact is unassigned.
 */
async function autoAssignContact(sessionId, jid, io) {
    try {
        // Check 1: is auto-assign enabled?
        const setting = await prisma.systemSetting.findUnique({ where: { key: 'auto_assign_enabled' } });
        if (!setting || setting.value !== 'true') {
            console.log(`[AutoAssign] ℹ️  Skipped: auto_assign_enabled != 'true'`);
            return;
        }

        // Check 2: does the contact exist and is it unassigned?
        const contact = await prisma.contact.findUnique({
            where: { sessionId_jid: { sessionId, jid } }
        });

        if (!contact) {
            console.log(`[AutoAssign] ℹ️  Skipped: contact ${jid} not in DB yet`);
            return;
        }
        if (contact.assignedTo) {
            console.log(`[AutoAssign] ℹ️  Skipped: contact ${jid} already assigned to ${contact.assignedTo}`);
            return;
        }

        // Check 3: any available online agent?
        const agent = await getAvailableAgent();
        if (!agent) {
            // Notify super admins so the ticket doesn't become a ghost
            if (io) {
                emitToSuperAdmins(io, 'unassigned-ticket', { sessionId, jid });
            }
            return;
        }

        // Use Prisma updateMany to check conditions implicitly (race condition protection)
        const assignTs = Math.floor(Date.now() / 1000);
        const updateResult = await prisma.contact.updateMany({
            where: {
                sessionId,
                jid,
                assignedTo: null
            },
            data: {
                assignedTo: agent.id,
                assignedAt: assignTs
            }
        });

        // Verify if we actually assigned it (if another process beat us, this update will do nothing)
        if (updateResult.count === 0) {
            console.log(`[AutoAssign] ℹ️  Race condition prevented: ${jid} was assigned to someone else while processing.`);
            return;
        }

        const fullContact = await prisma.contact.findUnique({
            where: { sessionId_jid: { sessionId, jid } }
        });

        // Scoped emission: only to assigned agent + super admins
        emitToUserAndAdmins(io, agent.id, 'contact-assigned', {
            sessionId,
            jid,
            assignedTo: { id: agent.id, name: agent.name },
            fullContact: mapContact(fullContact)
        });

        console.log(`[AutoAssign] ✅ Contact ${jid} → agent "${agent.name}" (now ${agent.ticket_count + 1} tickets)`);
    } catch (err) {
        console.error('[AutoAssign] Error:', err.message);
    }
}

/**
 * When an agent comes online, try to assign unassigned contacts to them.
 */
async function assignPendingContactsToAgent(agentId, io) {
    try {
        const setting = await prisma.systemSetting.findUnique({ where: { key: 'auto_assign_enabled' } });
        if (setting?.value !== 'true') {
            console.log(`[AutoAssign:Online] ℹ️  Skipped: auto_assign_enabled is not 'true'`);
            return;
        }

        const maxSetting = await prisma.systemSetting.findUnique({ where: { key: 'max_tickets_per_agent' } });
        const maxTickets = parseInt(maxSetting?.value || '20');

        // How many tickets does this agent already have?
        const currentCount = await prisma.contact.count({
            where: {
                assignedTo: agentId,
                ticketStatus: 'open'
            }
        });

        const available = maxTickets - currentCount;
        if (available <= 0) {
            console.log(`[AutoAssign:Online] ℹ️  Skipped: agent ${agentId} already has ${currentCount} tickets (max ${maxTickets})`);
            return;
        }

        // Get unassigned contacts ordered by oldest first
        const unassigned = await prisma.contact.findMany({
            where: {
                assignedTo: null,
                ticketStatus: 'open'
            },
            orderBy: {
                lastTimestamp: 'asc'
            },
            take: available,
            select: { sessionId: true, jid: true }
        });

        if (unassigned.length === 0) {
            console.log(`[AutoAssign:Online] ℹ️  Agent ${agentId} is online, but NO unassigned contacts to distribute.`);
            return;
        }

        // Fetch agent name and status once for all emits
        const agent = await prisma.user.findUnique({ where: { id: agentId } });
        if (agent?.status !== 'online') {
            console.log(`[AutoAssign:Online] ℹ️  Agent ${agentId} connected, but status is '${agent?.status}', skipping assignment.`);
            return;
        }
        const agentName = agent.name || 'Agent';

        const batchTs = Math.floor(Date.now() / 1000);
        for (const c of unassigned) {
            // Race guard: only assign if the contact is still unassigned.
            // If another agent came online simultaneously and was assigned this
            // contact first, updateMany will return count=0 and we skip it.
            const result = await prisma.contact.updateMany({
                where: {
                    sessionId: c.sessionId,
                    jid: c.jid,
                    assignedTo: null,
                },
                data: {
                    assignedTo: agentId,
                    assignedAt: batchTs
                }
            });

            if (result.count === 0) {
                console.log(`[AutoAssign:Online] ℹ️  Skipped ${c.jid} — already assigned by another process`);
                continue;
            }
            
            const fullContact = await prisma.contact.findUnique({
                where: { sessionId_jid: { sessionId: c.sessionId, jid: c.jid } }
            });

            // Scoped emission: only to assigned agent + super admins
            emitToUserAndAdmins(io, agentId, 'contact-assigned', {
                sessionId: c.sessionId,
                jid: c.jid,
                assignedTo: { id: agentId, name: agentName },
                fullContact: mapContact(fullContact)
            });
        }

        console.log(`[AutoAssign] ✅ Assigned ${unassigned.length} pending contacts to agent ${agentName}`);
    } catch (err) {
        console.error('[AutoAssign] assignPendingContactsToAgent error:', err.message);
    }
}

module.exports = { autoAssignContact, getAvailableAgent, assignPendingContactsToAgent };
