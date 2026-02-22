const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, 'wa_dashboard.db');

let db = null;
let saveTimer = null;
const SAVE_DEBOUNCE_MS = 2000; // Batch disk writes — save at most every 2s

async function initDB() {
  const SQL = await initSqlJs();

  // Load existing DB or create new one
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  // Create tables
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT DEFAULT 'disconnected',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      jid TEXT NOT NULL,
      name TEXT DEFAULT '',
      last_message TEXT DEFAULT '',
      last_timestamp INTEGER DEFAULT 0,
      unread_count INTEGER DEFAULT 0,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
      UNIQUE(session_id, jid)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      remote_jid TEXT NOT NULL,
      sender TEXT DEFAULT '',
      message_text TEXT DEFAULT '',
      timestamp INTEGER NOT NULL,
      is_from_me INTEGER DEFAULT 0,
      message_id TEXT DEFAULT '',
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    )
  `);

  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_session_jid ON messages(session_id, remote_jid)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(session_id, remote_jid, timestamp)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_contacts_session ON contacts(session_id)`);

  saveToDisk();
  return db;
}

/**
 * Actually write DB to disk (synchronous, called sparingly)
 */
function saveToDisk() {
  if (!db) return;
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  } catch (err) {
    console.error('[DB] Save error:', err.message);
  }
}

/**
 * Schedule a debounced save — batches multiple writes into one disk write
 */
function saveDB() {
  if (saveTimer) return; // already scheduled
  saveTimer = setTimeout(() => {
    saveToDisk();
    saveTimer = null;
  }, SAVE_DEBOUNCE_MS);
}

/**
 * Force immediate save (for critical operations like delete)
 */
function saveDBNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveToDisk();
}

function getDB() {
  return db;
}

/**
 * Run a write query (INSERT/UPDATE/DELETE).
 * Does NOT write to disk immediately — call saveDB() when ready.
 */
function dbRun(sql, params = []) {
  db.run(sql, params);
}

/**
 * Run multiple statements in a transaction (much faster for bulk inserts)
 */
function dbTransaction(fn) {
  db.run('BEGIN TRANSACTION');
  try {
    fn();
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

// Helper: get all rows
function dbAll(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

// Helper: get one row
function dbGet(sql, params = []) {
  const rows = dbAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

// Save on process exit
process.on('exit', () => saveToDisk());
process.on('SIGINT', () => { saveToDisk(); process.exit(0); });
process.on('SIGTERM', () => { saveToDisk(); process.exit(0); });

module.exports = { initDB, getDB, saveDB, saveDBNow, dbRun, dbAll, dbGet, dbTransaction };
