const { dbGet, dbAll, initDB } = require('./db');

async function main() {
    await initDB();
    console.log('auto_assign_enabled:', dbGet("SELECT value FROM system_settings WHERE key='auto_assign_enabled'"));
    console.log('max_tickets_per_agent:', dbGet("SELECT value FROM system_settings WHERE key='max_tickets_per_agent'"));
    console.log('agents:', dbAll("SELECT id, name, status, role FROM users WHERE role='agent'"));
}

main().catch(console.error);
