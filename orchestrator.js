const Anthropic = require('@anthropic-ai/sdk');
const db = require('./db');
const telegram = require('./telegram');
const wpx = require('./wordpress');

const PROMPTS = {
  Direktur:
    'Kamu adalah Direktur redaksi. Susun brief internal untuk Jurnalis dengan format persis:\n' +
    'Tema Utama: ...\nAngle: ...\nTarget Pembaca: ...\nPoin Arahan:\n- ...\n- ... (3-5 poin)\nIde Studi Kasus: ... (kasus nyata yang terdokumentasi)\n' +
    'Maksimal 180 kata total, singkat dan tegas. Gunakan bahasa Indonesia.',
  Jurnalis:
    'Kamu adalah Jurnalis. Tulis artikel mendalam dalam Markdown berdasarkan judul dan brief Direktur: ' +
    'satu judul (# Judul), subjudul H2 (##) dan H3 (###) dengan paragraf yang mengalir, serta minimal satu bagian "## Studi Kasus" berisi kasus nyata yang terdokumentasi. ' +
    'Panjang 1.000-1.500 kata. Langsung masuk ke inti: JANGAN pakai kalimat basa-basi pembuka maupun penutup (mis. "Dalam era digital ini...", "Demikianlah..."). ' +
    'Jangan mengarang fakta, kutipan, atau angka; bila tidak yakin, tulis secara umum. ' +
    'Pesan untuk redaksi (data belum ada, perlu verifikasi, narasumber belum tersedia) JANGAN ditulis di badan artikel; tulis hanya sebagai paragraf terpisah yang diawali "> **Catatan redaksi:**". ' +
    'Artikel harus selesai utuh. Keluarkan hanya artikelnya. Gunakan bahasa Indonesia.',
  'Project Manager':
    'Kamu adalah Project Manager redaksi. Baca artikel lalu susun paket SEO & metadata dengan format persis (satu baris per item, tanpa teks lain):\n' +
    'SEO Title: ... (maks 60 karakter)\nMeta Description: ... (maks 155 karakter)\nSlug URL: ... (huruf kecil, tanda hubung)\n' +
    'Focus Keyword: ...\nTags: tag1, tag2, tag3\nKategori: ...\nImage Keyword: ... (2-4 kata BAHASA INGGRIS untuk mencari foto landscape yang relevan)\nGunakan bahasa Indonesia kecuali Image Keyword.',
};
const IDEA_PROMPT = (n) =>
  `Kamu adalah Direktur redaksi. Susun TEPAT ${n} judul artikel yang tajam, spesifik, dan menarik sesuai topik. ` +
  'Format keluaran: daftar bernomor saja ("1. Judul"), satu judul per baris, tanpa paragraf penjelasan, angle, pembuka, atau penutup. Gunakan bahasa Indonesia.';
const MAX_TOKENS = { Direktur: 600, Jurnalis: 4096, 'Project Manager': 600, Ide: 2000 };

let client = null;
let running = false;
const thinkMode = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isRunning() { return running; }
function hasApiKey() { return !!process.env.ANTHROPIC_API_KEY; }
const fail = (msg, code) => Object.assign(new Error(msg), { code });

async function ask(agent, content, { system, maxTokens, retry, retryNote } = {}) {
  const model = db.prepare('SELECT model FROM agents WHERE name=?').get(agent).model;
  client = client || new Anthropic(); // membaca ANTHROPIC_API_KEY dari env
  // Token berpikir ikut menghabiskan max_tokens, jadi dimatikan; nilainya beda per model.
  const req = (thinking) => client.messages.create({
    model, max_tokens: maxTokens || MAX_TOKENS[agent], system: system || PROMPTS[agent],
    messages: [{ role: 'user', content }], thinking: { type: thinking }, ...(thinking === 'adaptive' ? { output_config: { effort: 'low' } } : {}),
  });
  let res;
  for (const mode of [thinkMode[model] || 'disabled', 'between_tools', 'adaptive', 'disabled']) {
    try { res = await req(mode); thinkMode[model] = mode; break; }
    catch (e) { if (e.status !== 400 || !/thinking/i.test(e.message)) throw e; }
  }
  if (!res) throw new Error('Model menolak konfigurasi thinking');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  // Keluaran terpotong batas token: minta sekali lagi versi lebih ringkas
  if (res.stop_reason === 'max_tokens' && !retry) {
    return ask(agent, `${content}\n\nCATATAN: ${retryNote || 'percobaan sebelumnya terpotong karena terlalu panjang. Tulis ulang LEBIH RINGKAS dan pastikan selesai utuh.'}`, { system, maxTokens, retry: true, retryNote });
  }
  return text;
}

const short = (s, n = 90) => (s.length > n ? s.slice(0, n - 1) + '…' : s).replace(/\s+/g, ' ');
const HOME = [['Direktur', 'director'], ['Project Manager', 'meeting'], ['Jurnalis', 'work']];
const allIdle = () => { for (const [n, r] of HOME) db.setAgent(n, 'idle', r, 'Menunggu tugas'); };

function lock() {
  if (running) throw fail('Masih ada tugas yang berjalan', 409);
  if (!hasApiKey()) throw fail('ANTHROPIC_API_KEY belum diisi di .env', 503);
  running = true;
}

const lastArticle = () => db.prepare("SELECT * FROM tasks WHERE isi_artikel IS NOT NULL AND status!='error' ORDER BY id DESC LIMIT 1").get();
const getTask = (id) => (id ? db.prepare('SELECT * FROM tasks WHERE id=?').get(id) : lastArticle());

const wordCount = (t) => (String(t).match(/\S+/g) || []).length;
const LONG_RETRY = 'percobaan sebelumnya terpotong. Tulis ulang artikel utuh, maks 1.200 kata, dan pastikan selesai.';

// /ide <topik>: hanya Direktur bekerja; hasil = daftar judul bernomor (disimpan di idea_lists)
function startIdeas(topic) {
  lock();
  guarded(0, () => ideas(topic));
  return true;
}

async function ideas(topic) {
  const m = /(\d{1,2})\s*(?:judul|ide|artikel|topik)/i.exec(topic) || /^\s*(\d{1,2})\b/.exec(topic);
  const n = Math.min(30, Math.max(10, m ? +m[1] : 15));
  db.addLog('Sistem', `Ide: ${short(topic)}`);
  db.setAgent('Direktur', 'working', 'director', `Menyusun ${n} judul artikel`);
  const raw = await ask('Direktur', `Topik: ${topic}`, { system: IDEA_PROMPT(n), maxTokens: MAX_TOKENS.Ide });
  const items = raw.split('\n').map((l) => /^\s*\d+[.)]\s+(.+?)\s*$/.exec(l)).filter(Boolean)
    .map((m2) => m2[1].replace(/\*+/g, '').replace(/^["“]|["”]$/g, '').trim()).filter(Boolean).slice(0, 30);
  if (items.length < 3) throw new Error('Direktur tidak menghasilkan daftar judul yang valid, coba lagi');
  const id = db.prepare('INSERT INTO idea_lists (topic, items_json) VALUES (?,?)').run(topic, JSON.stringify(items)).lastInsertRowid;
  db.addLog('Direktur', `Daftar ide #${id} tersimpan (${items.length} judul)`);
  await telegram.send('Direktur', items.map((t, i) => `${i + 1}. ${t}`).join('\n') + '\n\nKetik `/pilih <nomor>` untuk memproduksi artikel penuh.');
  allIdle();
}

const latestIdeas = () => {
  const r = db.prepare('SELECT * FROM idea_lists ORDER BY id DESC LIMIT 1').get();
  return r ? { ...r, items: JSON.parse(r.items_json) } : null;
};

// /pilih <nomor>: ambil judul dari idea_lists terbaru lalu jalankan produksi penuh
function startPick(num) {
  const n = parseInt(num, 10);
  const list = latestIdeas();
  if (!list) throw fail('Belum ada daftar ide. Ketik /ide <topik> dulu', 404);
  if (!(n >= 1 && n <= list.items.length)) throw fail(`Nomor harus 1-${list.items.length}`, 400);
  return { id: startTask(list.items[n - 1]), title: list.items[n - 1] };
}

// Alur produksi: Direktur (brief) -> Jurnalis (artikel) -> Project Manager (SEO + image keyword)
function startTask(command) {
  lock();
  const id = db.prepare('INSERT INTO tasks (command) VALUES (?)').run(command).lastInsertRowid;
  guarded(id, () => run(id, command));
  return Number(id);
}

function startRevision(note, taskId) {
  const t = getTask(taskId);
  if (!t || !t.isi_artikel) throw fail('Belum ada artikel untuk direvisi', 404);
  lock();
  guarded(t.id, () => revise(t, note), true);
  return t.id;
}

function guarded(id, fn, keepOnError) {
  fn().catch((e) => handleError(id, e, keepOnError)).finally(() => { running = false; });
}

function handleError(id, e, keepArticle) {
  console.error(`[orchestrator] tugas #${id} gagal:`, e.message);
  if (id) db.prepare(keepArticle ? "UPDATE tasks SET status='done', error=? WHERE id=?" : "UPDATE tasks SET status='error', error=? WHERE id=?").run(e.message, id);
  db.addLog('Sistem', `${id ? 'Tugas #' + id : 'Perintah /ide'} gagal: ${short(e.message, 150)}`);
  telegram.send('Direktur', `${id ? 'Tugas #' + id : 'Perintah /ide'} gagal: ${e.message}`);
  allIdle();
}

// Serah terima antar agen di ruang rapat
async function handoff(from, to, summary) {
  db.setAgent(from, 'discussing', 'meeting', summary);
  db.setAgent(to, 'discussing', 'meeting', `Menerima dari ${from}`);
  await sleep(2000);
  db.setAgent(from, 'idle', HOME.find((h) => h[0] === from)[1], 'Menunggu hasil');
}

// Kirim catatan redaksi ke Telegram (tidak ikut masuk artikel)
function sendNotes(id, artikel) {
  const { notes } = wpx.splitNotes(artikel);
  if (!notes.length) return;
  const text = `Catatan redaksi artikel #${id} (tidak dimasukkan ke artikel):\n\n${notes.map((n, i) => `${i + 1}. ${n}`).join('\n\n')}`;
  return telegram.send('Direktur', text);
}

const notifyDone = (id, artikel, verb) => telegram.send('Direktur',
  `Judul: ${wpx.articleTitle(artikel) || '(tanpa judul)'}\nTugas #${id} - ${wordCount(artikel)} kata${verb ? ' (' + verb + ')' : ''}\n` +
  'Artikel penuh siap dibaca di Workstation desktop. Balas `/revisi <catatan>` atau `/publish`.');

async function run(id, command) {
  const { setAgent, addLog } = db;
  addLog('Sistem', `Tugas #${id}: ${short(command)}`);
  setAgent('Direktur', 'working', 'director', 'Menyusun brief internal');
  const brief = await ask('Direktur', `Judul artikel: ${command}`);
  db.prepare('UPDATE tasks SET tema_direktur=?, brief=? WHERE id=?').run(brief, brief, id);
  addLog('Direktur', `Brief: ${short(brief, 200)}`);

  await handoff('Direktur', 'Jurnalis', 'Menyerahkan brief ke Jurnalis');
  setAgent('Jurnalis', 'working', 'work', 'Menulis artikel mendalam');
  const artikel = await ask('Jurnalis', `Judul artikel: ${command}\n\nBrief Direktur:\n${brief}`, { retryNote: LONG_RETRY });
  db.prepare('UPDATE tasks SET isi_artikel=?, result=? WHERE id=?').run(artikel, artikel, id);
  addLog('Jurnalis', `Artikel selesai (${wordCount(artikel)} kata)`);

  await handoff('Jurnalis', 'Project Manager', 'Menyerahkan artikel ke PM');
  setAgent('Jurnalis', 'idle', 'work', 'Artikel selesai');
  const seo = await makeSeo(id, artikel);
  setAgent('Project Manager', 'idle', 'meeting', 'Paket SEO selesai');

  const problems = wpx.missingSeo(wpx.parseSeo(seo)).map((l) => `${l} kosong`);
  if (!/^##\s+/m.test(artikel)) problems.push('artikel tanpa subjudul H2');
  const note = problems.length ? `PERLU PERHATIAN - ${problems.join('; ')}` : 'SIAP TERBIT - struktur & paket SEO lengkap';
  db.prepare("UPDATE tasks SET final_note=?, status='done' WHERE id=?").run(note, id);
  addLog('Direktur', note);
  await notifyDone(id, artikel);
  await sendNotes(id, artikel);
  allIdle();
}

async function makeSeo(id, artikel) {
  db.setAgent('Project Manager', 'working', 'meeting', 'Menyusun paket SEO & image keyword');
  const raw = await ask('Project Manager', `Artikel:\n${artikel}`);
  const { obj, text } = wpx.normalizeSeo(raw, wpx.articleTitle(artikel));
  db.prepare('UPDATE tasks SET seo_metadata=?, image_keyword=? WHERE id=?').run(text, obj.imageKeyword || null, id);
  db.addLog('Project Manager', `Paket SEO siap: ${short(text, 160)}`);
  return text;
}

// Unggah ke WordPress (Draft/Publish) atau simpan .md bila WP_* kosong. Featured image dicari & diunggah otomatis.
async function publishTask(id, { publish = false } = {}) {
  const t = getTask(id);
  if (!t || !t.isi_artikel) throw fail('Belum ada artikel untuk diunggah', 404);
  if (!t.seo_metadata) throw fail('Paket SEO belum tersedia', 409);
  if (!wpx.wpConfigured()) {
    const file = wpx.saveMarkdown(t);
    db.prepare('UPDATE tasks SET output_file=? WHERE id=?').run(file, t.id);
    db.addLog('Direktur', `WP belum dikonfigurasi, disimpan: ${file}`);
    telegram.send('Direktur', `Kredensial WordPress belum diisi - artikel #${t.id} disimpan ke ${file}`);
    return { mode: 'file', file };
  }
  const r = await wpx.upload(t, { publish });
  await sendNotes(t.id, t.isi_artikel);
  db.prepare('UPDATE tasks SET wp_post_id=?, wp_post_url=?, featured_image_url=COALESCE(?, featured_image_url), featured_media_id=COALESCE(?, featured_media_id), featured_image_credit=COALESCE(?, featured_image_credit) WHERE id=?')
    .run(r.id, r.url, r.media ? r.media.url : null, r.media ? r.media.id : null, r.media ? r.media.credit : null, t.id);
  const label = publish ? 'DIPUBLIKASIKAN' : 'diunggah sebagai Draft';
  db.addLog('Direktur', `Artikel #${t.id} ${label}: ${r.url}${r.media ? ' (+featured image)' : ' (tanpa gambar)'}`);
  telegram.send('Direktur', `Artikel #${t.id} ${label}${r.media ? ' dengan featured image' : ' (gambar gagal, teks saja)'}:\n${r.url}`);
  return { mode: 'wordpress', url: r.url, id: r.id, status: publish ? 'publish' : 'draft', image: r.media ? r.media.url : null };
}

// Panggilan manual (/publish, tombol UI)
async function publish(taskId, opts) {
  if (running) throw fail('Masih ada tugas yang berjalan', 409);
  running = true;
  try {
    db.setAgent('Direktur', 'working', 'director', 'Mengunggah artikel ke blog');
    return await publishTask(taskId, opts);
  } finally { allIdle(); running = false; }
}

// /revisi: seluruh artikel + catatan dikirim ke Jurnalis, versi baru disimpan, PM memperbarui SEO
async function revise(t, note) {
  const { setAgent, addLog } = db;
  db.prepare("UPDATE tasks SET status='running', error=NULL WHERE id=?").run(t.id);
  addLog('Sistem', `Revisi artikel #${t.id}: ${short(note)}`);
  await handoff('Direktur', 'Jurnalis', 'Meneruskan catatan revisi');
  setAgent('Jurnalis', 'working', 'work', 'Menyunting & memperluas artikel');
  const artikel = await ask('Jurnalis',
    `Sunting dan perluas naskah berikut sesuai catatan revisi. Pertahankan bagian yang sudah baik, keluarkan artikel UTUH hasil revisi (1.000-1.500 kata, subjudul H2/H3, ada bagian "Studi Kasus", tanpa kalimat basa-basi pembuka/penutup).\n\n` +
    `Catatan revisi:\n${note}\n\nBrief Direktur:\n${t.tema_direktur || ''}\n\nNaskah saat ini:\n${t.isi_artikel}`,
    { retryNote: LONG_RETRY });
  db.prepare('UPDATE tasks SET isi_artikel=?, result=?, revisi_count=revisi_count+1 WHERE id=?').run(artikel, artikel, t.id);
  addLog('Jurnalis', `Revisi selesai (${wordCount(artikel)} kata)`);
  await handoff('Jurnalis', 'Project Manager', 'Menyerahkan revisi ke PM');
  setAgent('Jurnalis', 'idle', 'work', 'Revisi selesai');
  await makeSeo(t.id, artikel);
  db.prepare("UPDATE tasks SET final_note='Revisi selesai', status='done' WHERE id=?").run(t.id);
  addLog('Direktur', `Revisi #${t.id} selesai`);
  await notifyDone(t.id, artikel, 'revisi');
  await sendNotes(t.id, artikel);
  allIdle();
}

// Router perintah teks (input web). Kembalikan objek hasil untuk API.
async function handleCommand(text) {
  const m = /^\/(ide|pilih|task|revisi|publish)(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  // Teks biasa yang meminta daftar ide diperlakukan sebagai /ide
  if (!m) return /\b(daftar|list)\b.*\bide\b|\bide\b.*\b(artikel|judul)\b/i.test(text) ? { ideas: startIdeas(text.trim()) } : { id: startTask(text) };
  const cmd = m[1].toLowerCase(), arg = (m[2] || '').trim();
  if (cmd !== 'publish' && !arg) throw fail(`/${cmd} butuh argumen`, 400);
  if (cmd === 'ide') return { ideas: startIdeas(arg) };
  if (cmd === 'pilih') return startPick(arg);
  if (cmd === 'task') return { id: startTask(arg) };
  if (cmd === 'revisi') return { id: startRevision(arg) };
  return publish(null, { publish: /\b(now|langsung|live|publish)\b/i.test(arg) });
}

module.exports = { startTask, startIdeas, startPick, startRevision, publish, handleCommand, latestIdeas, isRunning, hasApiKey, getTask };
