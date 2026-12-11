const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'office.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle',
  current_room TEXT NOT NULL,
  task_summary TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  command TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  brief TEXT,
  points TEXT,
  result TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS idea_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  items_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Migrasi kolom alur redaksi (tema_direktur, isi_artikel, seo_metadata, wp_post_url, dst.)
const cols = new Set(db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name));
for (const [name, type] of [
  ['tema_direktur', 'TEXT'], ['isi_artikel', 'TEXT'], ['seo_metadata', 'TEXT'],
  ['wp_post_url', 'TEXT'], ['wp_post_id', 'INTEGER'], ['output_file', 'TEXT'],
  ['final_note', 'TEXT'], ['image_keyword', 'TEXT'], ['featured_image_url', 'TEXT'], ['featured_media_id', 'INTEGER'], ['featured_image_credit', 'TEXT'], ['revisi_count', 'INTEGER NOT NULL DEFAULT 0'],
]) if (!cols.has(name)) db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
// Data lama (alur brief/points/result) dipetakan ke kolom baru
db.exec("UPDATE tasks SET tema_direktur=brief WHERE tema_direktur IS NULL AND brief IS NOT NULL");
db.exec("UPDATE tasks SET isi_artikel=result WHERE isi_artikel IS NULL AND result IS NOT NULL");

// Tugas yang masih 'running' saat server mulai = terhenti karena restart
db.exec("UPDATE tasks SET status=CASE WHEN isi_artikel IS NULL THEN 'error' ELSE 'done' END, error='Terhenti karena server di-restart' WHERE status='running'");

// Ruang: director | meeting | work
const seed = [
  ['Direktur', 'Direktur (meja eksekutif)', 'claude-opus-5-5', 'idle', 'director'],
  ['Project Manager', 'Project Manager', 'claude-sonnet-5-5', 'idle', 'meeting'],
  ['Jurnalis', 'Jurnalis (meja riset)', 'claude-sonnet-5-5', 'idle', 'work'],
];
const insert = db.prepare(
  'INSERT OR IGNORE INTO agents (name, role, model, status, current_room, task_summary) VALUES (?,?,?,?,?,?)'
);
// Migrasi: ID model lama sudah tidak tersedia (404)
db.prepare("UPDATE agents SET model='claude-opus-5-5' WHERE model='claude-opus-4-5'").run();
db.prepare("UPDATE agents SET model='claude-sonnet-5-5' WHERE model='claude-sonnet-4-5'").run();
for (const [n, r, m, s, room] of seed) insert.run(n, r, m, s, room, 'Menunggu tugas');

function addLog(agent, message) {
  db.prepare('INSERT INTO logs (agent_name, message) VALUES (?,?)').run(agent, message);
}

function setAgent(name, status, room, summary) {
  db.prepare(
    "UPDATE agents SET status=?, current_room=?, task_summary=?, updated_at=datetime('now') WHERE name=?"
  ).run(status, room, summary, name);
  addLog(name, `[${status}] ${summary}`);
}

module.exports = db;
module.exports.addLog = addLog;
module.exports.setAgent = setAgent;
