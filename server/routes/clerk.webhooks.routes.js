const { prisma } = require('../db');
const { Webhook } = require('svix');
const { logAudit } = require('../utils/auditLogger');

async function clerkWebhookHandler(req, res) {
    const webhookSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    if (!webhookSecret) {
        return res.status(500).json({ error: 'Webhook secret is not configured' });
    }

    const svixId = req.headers['svix-id'];
    const svixTimestamp = req.headers['svix-timestamp'];
    const svixSignature = req.headers['svix-signature'];

    if (!svixId || !svixTimestamp || !svixSignature) {
        return res.status(400).json({ error: 'Missing svix headers' });
    }

    let evt;
    try {
        const wh = new Webhook(webhookSecret);
        evt = wh.verify(req.body, {
            'svix-id': svixId,
            'svix-timestamp': svixTimestamp,
            'svix-signature': svixSignature,
        });
    } catch (err) {
        return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    if (evt.type !== 'user.created') {
        return res.status(200).json({ received: true, ignored: true });
    }

    const data = evt.data || {};
    const clerkUserId = data.id;
    const primaryEmail =
        data.email_addresses?.find((item) => item.id === data.primary_email_address_id)?.email_address
        || data.email_addresses?.[0]?.email_address
        || null;

    if (!clerkUserId || !primaryEmail) {
        return res.status(400).json({ error: 'Invalid user payload from Clerk' });
    }

    const fallbackName = [data.first_name, data.last_name].filter(Boolean).join(' ').trim();
    const publicMeta = data.public_metadata || {};
    const name = publicMeta.invitedName || fallbackName || data.username || primaryEmail;
    const now = Math.floor(Date.now() / 1000);
    const bootstrapEmail = (process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL || '').toLowerCase().trim();
    
    // Role priority: 1) publicMetadata from invitation, 2) bootstrap super admin email, 3) default 'agent'
    let role = 'agent';
    if (publicMeta.role && ['super_admin', 'supervisor', 'agent'].includes(publicMeta.role)) {
        role = publicMeta.role;
    } else if (bootstrapEmail && primaryEmail.toLowerCase().trim() === bootstrapEmail) {
        role = 'super_admin';
    }

    try {
        const user = await prisma.user.upsert({
            where: { id: clerkUserId },
            update: {
                email: primaryEmail.toLowerCase().trim(),
                name,
            },
            create: {
                id: clerkUserId,
                email: primaryEmail.toLowerCase().trim(),
                name,
                role,
                status: 'offline',
                createdAt: now,
            },
        });

        logAudit({
            userId: user.id,
            userName: user.name,
            userRole: user.role,
            action: 'clerk_user_synced',
            detail: 'User synced from Clerk user.created webhook',
        }).catch(() => {});

        return res.status(200).json({ success: true, userId: user.id });
    } catch (dbErr) {
        console.error('[Webhook] DB upsert failed:', dbErr.message);
        // Return 500 so Clerk retries the webhook according to its retry policy
        return res.status(500).json({ error: 'Database sync failed' });
    }
}

module.exports = { clerkWebhookHandler };
