const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

(async () => {
    const SQL = await initSqlJs();
    const buf = fs.readFileSync(path.join(__dirname, 'wa_dashboard.db'));
    const db = new SQL.Database(buf);

    function q(sql) {
        const stmt = db.prepare(sql);
        const r = [];
        while (stmt.step()) r.push(stmt.getAsObject());
        stmt.free();
        return r;
    }

    console.log('\n=== USERS ===');
    console.table(q("SELECT id,name,role,status FROM users"));

    console.log('\n=== SESSIONS ===');
    console.table(q("SELECT id,name,status FROM sessions"));

    console.log('\n=== OPEN CONTACTS (assigned) ===');
    console.table(q("SELECT session_id,jid,name,assigned_to,ticket_status,last_message FROM contacts WHERE assigned_to IS NOT NULL AND ticket_status='open' ORDER BY last_timestamp DESC LIMIT 10"));

    console.log('\n=== UNASSIGNED OPEN CONTACTS ===');
    console.table(q("SELECT session_id,jid,name,assigned_to,ticket_status,last_message FROM contacts WHERE assigned_to IS NULL AND ticket_status='open' ORDER BY last_timestamp DESC LIMIT 10"));

    db.close();
})();
