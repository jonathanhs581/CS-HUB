const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { hashPassword } = require('./auth');

const DB_PATH = path.join(__dirname, 'wa_dashboard.db');

let db = null;
let saveTimer = null;
const SAVE_DEBOUNCE_MS = 1000; // Batch disk writes — save at most every 1s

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

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'agent',
      status TEXT NOT NULL DEFAULT 'offline',
      created_at INTEGER NOT NULL
    )
  `);

  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_session_jid ON messages(session_id, remote_jid)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(session_id, remote_jid, timestamp)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_contacts_session ON contacts(session_id)`);

  // Migration: add assigned_to column if not exists (safe — no-op on subsequent restarts)
  try { db.run(`ALTER TABLE contacts ADD COLUMN assigned_to TEXT DEFAULT NULL`); } catch (_) { }
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_contacts_assigned ON contacts(assigned_to)`); } catch (_) { }

  // Migration: add tag column to contacts
  try { db.run(`ALTER TABLE contacts ADD COLUMN tag TEXT DEFAULT NULL`); } catch (_) { }

  // Migration: add priority column to contacts
  try { db.run(`ALTER TABLE contacts ADD COLUMN priority TEXT DEFAULT 'normal'`); } catch (_) { }

  // Migration: add SLA & ticket management columns
  try { db.run(`ALTER TABLE contacts ADD COLUMN assigned_at INTEGER DEFAULT NULL`); } catch (_) { }
  try { db.run(`ALTER TABLE contacts ADD COLUMN ticket_status TEXT DEFAULT 'open'`); } catch (_) { }

  // Migration: add media columns to messages
  try { db.run(`ALTER TABLE messages ADD COLUMN media_url TEXT DEFAULT NULL`); } catch (_) { }
  try { db.run(`ALTER TABLE messages ADD COLUMN media_type TEXT DEFAULT NULL`); } catch (_) { }
  try { db.run(`ALTER TABLE messages ADD COLUMN media_filename TEXT DEFAULT NULL`); } catch (_) { }
  try { db.run(`ALTER TABLE messages ADD COLUMN media_size INTEGER DEFAULT NULL`); } catch (_) { }

  // Internal notes table
  db.run(`
    CREATE TABLE IF NOT EXISTS internal_notes (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      contact_jid TEXT NOT NULL,
      note TEXT NOT NULL,
      created_by_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )
  `);
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_notes_contact ON internal_notes(session_id, contact_jid)`); } catch (_) { }

  // Audit logs table
  db.run(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      target_label TEXT,
      detail TEXT,
      ip_address TEXT,
      created_at INTEGER NOT NULL
    )
  `);
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_audit_user_id ON audit_logs(user_id)`); } catch (_) { }
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action)`); } catch (_) { }
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at)`); } catch (_) { }

  // Canned responses table
  db.run(`
    CREATE TABLE IF NOT EXISTS canned_responses (
      id TEXT PRIMARY KEY,
      session_id TEXT DEFAULT NULL,
      title TEXT NOT NULL,
      shortcut TEXT NOT NULL,
      content TEXT NOT NULL,
      category TEXT DEFAULT 'umum',
      created_by_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )
  `);
  try { db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_canned_shortcut ON canned_responses(shortcut)`); } catch (_) { }
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_canned_category ON canned_responses(category)`); } catch (_) { }

  // Login attempts table for persistent rate limiting
  db.run(`
    CREATE TABLE IF NOT EXISTS login_attempts (
      email TEXT PRIMARY KEY,
      attempts INTEGER DEFAULT 0,
      locked_until INTEGER DEFAULT 0,
      last_attempt INTEGER DEFAULT 0
    )
  `);

  // Seed default canned responses
  await seedDefaultCannedResponses();

  // System settings table
  db.run(`
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by TEXT,
      updated_at INTEGER
    )
  `);
  // Seed default settings (use INSERT OR IGNORE so they're never overwritten on restart)
  const seedTimestamp = Math.floor(Date.now() / 1000);
  dbRun('INSERT OR IGNORE INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)', ['max_tickets_per_agent', '20', 'system', seedTimestamp]);
  dbRun('INSERT OR IGNORE INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)', ['auto_assign_enabled', 'true', 'system', seedTimestamp]);
  dbRun('INSERT OR IGNORE INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)', ['sla_yellow_mins', '15', 'system', seedTimestamp]);
  dbRun('INSERT OR IGNORE INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)', ['sla_red_mins', '60', 'system', seedTimestamp]);

  // Seed default super admin on first run
  await seedDefaultAdmin();

  saveToDisk();
  return db;
}

async function seedDefaultCannedResponses() {
  const existing = dbAll('SELECT id FROM canned_responses LIMIT 1');
  if (existing.length > 0) return; // already seeded

  const now = Date.now();
  const defaults = [
    {
      id: crypto.randomUUID(), session_id: null, title: 'Salam Pembuka', shortcut: '/halo',
      content: 'Halo! Selamat datang, ada yang bisa kami bantu? 😊', category: 'umum',
      created_by_id: 'system', created_by_name: 'System', created_at: now,
    },
    {
      id: crypto.randomUUID(), session_id: null, title: 'Mohon Tunggu', shortcut: '/tunggu',
      content: 'Baik, mohon ditunggu sebentar ya kak, kami sedang cek terlebih dahulu 🙏', category: 'umum',
      created_by_id: 'system', created_by_name: 'System', created_at: now,
    },
    {
      id: crypto.randomUUID(), session_id: null, title: 'Penutup', shortcut: '/selesai',
      content: 'Terima kasih sudah menghubungi kami kak! Jika ada pertanyaan lain jangan ragu untuk chat kembali ya 😊', category: 'umum',
      created_by_id: 'system', created_by_name: 'System', created_at: now,
    },
    {
      id: crypto.randomUUID(), session_id: null, title: 'Cek Data', shortcut: '/cek',
      content: 'Boleh kami minta nomor order / email yang terdaftar kak?', category: 'umum',
      created_by_id: 'system', created_by_name: 'System', created_at: now,
    },
  ];

  for (const r of defaults) {
    dbRun(
      'INSERT INTO canned_responses (id, session_id, title, shortcut, content, category, created_by_id, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [r.id, r.session_id, r.title, r.shortcut, r.content, r.category, r.created_by_id, r.created_by_name, r.created_at]
    );
  }
  saveToDisk();
  console.log('[SETUP] ✅ Default canned responses seeded.');
}

async function seedDefaultAdmin() {
  const existing = dbAll('SELECT id FROM users LIMIT 1');
  if (existing.length > 0) return; // already seeded

  const id = 'user_' + crypto.randomBytes(6).toString('hex');
  const hash = await hashPassword('Admin1234!');
  const now = Math.floor(Date.now() / 1000);

  dbRun(
    'INSERT INTO users (id, name, email, password_hash, role, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, 'Super Admin', 'admin@wadashboard.com', hash, 'super_admin', 'offline', now]
  );
  saveToDisk();

  console.log('\n[SETUP] ✅ Default admin created: admin@wadashboard.com / [HIDDEN]');
  console.log('[SETUP] ⚠️  Please change this password after first login!\n');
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
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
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
  if (!db) throw new Error('Database not initialized. Call initDB() first.');
  db.run(sql, params);
}

/**
 * Run multiple statements in a transaction (much faster for bulk inserts)
 */
function dbTransaction(fn) {
  if (!db) throw new Error('Database not initialized. Call initDB() first.');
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
  if (!db) throw new Error('Database not initialized. Call initDB() first.');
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
