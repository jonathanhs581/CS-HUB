const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

(async () => {
    const SQL = await initSqlJs();
    const dbPath = path.join(__dirname, 'wa_dashboard.db');
    const buf = fs.readFileSync(dbPath);
    const db = new SQL.Database(buf);

    console.log('Checking ghost tickets...');
    const stmt = db.prepare("SELECT COUNT(*) as count FROM contacts WHERE (last_message = '' OR last_message IS NULL) AND ticket_status = 'open'");
    let count = 0;
    while(stmt.step()) { count = stmt.getAsObject().count; }
    stmt.free();
    
    console.log(`Found ${count} ghost tickets. Deleting...`);
    
    db.run("DELETE FROM contacts WHERE (last_message = '' OR last_message IS NULL) AND ticket_status = 'open'");
    
    const data = db.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
    console.log('Cleanup completed and database saved.');
})();
