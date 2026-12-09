require("dotenv").config();
const express = require("express");
const path = require("path");
const db = require("./db");
const orchestrator = require("./orchestrator");
const telegram = require("./telegram");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const STATUSES = ["idle", "working", "discussing"];
const ROOMS = ["director", "meeting", "work"];
const HOME = {
  Direktur: "director",
  "Project Manager": "meeting",
  Jurnalis: "work",
};

function addLog(agent, message) {
  db.prepare("INSERT INTO logs (agent_name, message) VALUES (?,?)").run(
    agent,
    message,
  );
}

app.get("/api/state", (req, res) => {
  const agents = db.prepare("SELECT * FROM agents ORDER BY id").all();
  const logs = db.prepare("SELECT * FROM logs ORDER BY id DESC LIMIT 15").all();
  return res.json({
    agents,
    logs,
    busy: orchestrator.isRunning(),
    apiKey: orchestrator.hasApiKey(),
  });
});

// Body: { agent, status, task_summary?, room? }
app.post("/api/simulate", (req, res) => {
  const { agent, status, task_summary, room } = req.body || {};
  const row = db.prepare("SELECT * FROM agents WHERE name = ?").get(agent);
  if (!row) return res.status(404).json({ error: "Agen tidak ditemukan" });
  if (!STATUSES.includes(status))
    return res
      .status(400)
      .json({ error: `status harus salah satu: ${STATUSES.join(", ")}` });
  if (room && !ROOMS.includes(room))
    return res
      .status(400)
      .json({ error: `room harus salah satu: ${ROOMS.join(", ")}` });

  const newRoom =
    room ||
    (status === "discussing" ? "meeting" : HOME[agent] || row.current_room);
  const summary = task_summary || row.task_summary;
  db.prepare(
    "UPDATE agents SET status=?, current_room=?, task_summary=?, updated_at=datetime('now') WHERE name=?",
  ).run(status, newRoom, summary, agent);
  addLog(agent, `[${status}] ${summary}`);
  return res.json(db.prepare("SELECT * FROM agents WHERE name = ?").get(agent));
});

app.post("/api/task", (req, res) => {
  const command = String((req.body && req.body.command) || "").trim();
  if (!command) return res.status(400).json({ error: "command wajib diisi" });
  if (command.length > 2000)
    return res.status(400).json({ error: "command maks 2000 karakter" });
  orchestrator
    .handleCommand(command)
    .then((r) => res.status(202).json(r))
    .catch((e) => res.status(e.code || 500).json({ error: e.message }));
});

app.get("/api/ideas", (req, res) => res.json(orchestrator.latestIdeas()));

app.get("/api/result", (req, res) => {
  const t = db.prepare("SELECT * FROM tasks ORDER BY id DESC LIMIT 1").get();
  res.json(t || null);
});

// Riwayat semua artikel/tugas (terbaru dulu)
app.get("/api/articles", (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, command, status, tema_direktur, isi_artikel, seo_metadata, wp_post_url, output_file,
            final_note, revisi_count, image_keyword, featured_image_url, featured_image_credit, error, created_at FROM tasks ORDER BY id DESC LIMIT 50`,
    )
    .all();
  res.json(rows);
});

const send = (res, fn) =>
  Promise.resolve()
    .then(fn)
    .then((r) => res.json(r))
    .catch((e) => res.status(e.code || 500).json({ error: e.message }));

app.post("/api/revisi", (req, res) => {
  const note = String((req.body && req.body.note) || "").trim();
  if (!note) return res.status(400).json({ error: "note wajib diisi" });
  if (note.length > 2000)
    return res.status(400).json({ error: "note maks 2000 karakter" });
  send(res, () => ({ id: orchestrator.startRevision(note, req.body.id) }));
});

app.post("/api/publish", (req, res) => {
  const b = req.body || {};
  send(res, () => orchestrator.publish(b.id, { publish: !!b.publish }));
});

const tgErr = (e) => console.warn("[telegram] perintah gagal:", e.message);
telegram.init({
  ide: (topic) => Promise.resolve().then(() => orchestrator.startIdeas(topic)),
  pilih: (n) => Promise.resolve().then(() => orchestrator.startPick(n)),
  task: (text) => Promise.resolve().then(() => orchestrator.startTask(text)),
  revisi: (note) =>
    Promise.resolve().then(() => orchestrator.startRevision(note)),
  publish: (now) =>
    orchestrator.publish(null, { publish: now }).catch((e) => {
      tgErr(e);
      throw e;
    }),
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () =>
  console.log(`Office server di http://localhost:${PORT}`),
);
