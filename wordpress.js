// Integrasi WordPress REST API (Basic Auth Application Password) + fallback file .md
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, 'output');

function wpConfigured() {
  return !!(process.env.WP_SITE_URL && process.env.WP_USERNAME && process.env.WP_APP_PASSWORD);
}

const KEYS = [
  ['seoTitle', 'SEO Title'], ['metaDescription', 'Meta Description'], ['slug', 'Slug URL'],
  ['focusKeyword', 'Focus Keyword'], ['tags', 'Tags'], ['category', 'Kategori'], ['imageKeyword', 'Image Keyword'],
];

const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-[^-]*$/, (m, o, str) => (str.length >= 80 ? '' : m));

function cutMeta(s, n = 155) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
}

// Parse keluaran PM ("SEO Title: ...") menjadi objek
function parseSeo(text) {
  const out = {};
  for (const [k, label] of KEYS) {
    const m = new RegExp(`^[\\s*#>\\-]*${label}\\s*\\**\\s*:\\s*\\**\\s*(.+?)\\s*$`, 'im').exec(text || '');
    out[k] = m ? m[1].replace(/\*+$/, '').trim() : '';
  }
  return out;
}

// Normalisasi: meta maks 155 karakter, slug valid; kembalikan teks terformat
function normalizeSeo(text, articleTitle) {
  const o = parseSeo(text);
  o.seoTitle = o.seoTitle || articleTitle || '';
  o.metaDescription = cutMeta(o.metaDescription);
  o.slug = slugify(o.slug || o.seoTitle);
  return { obj: o, text: KEYS.map(([k, l]) => `${l}: ${o[k]}`).join('\n') };
}

function missingSeo(o) {
  return KEYS.filter(([k]) => !o[k] && k !== 'imageKeyword').map(([, l]) => l);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');

function articleTitle(md) {
  const m = /^#\s+(.+)$/m.exec(md || '');
  return m ? m[1].replace(/\*+/g, '').trim() : '';
}

// Markdown sederhana -> HTML (H1 dibuang karena dipakai sebagai judul post)
function mdToHtml(md) {
  const html = [];
  let para = [], list = [];
  const flush = () => {
    if (para.length) html.push(`<p>${inline(para.join(' '))}</p>`);
    if (list.length) html.push(`<ul>${list.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`);
    para = []; list = [];
  };
  for (const raw of String(md).split('\n')) {
    const line = raw.trim();
    let m;
    if (!line) flush();
    else if (/^#\s+/.test(line)) flush();
    else if ((m = /^(#{2,4})\s+(.+)$/.exec(line))) { flush(); html.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if ((m = /^[-*]\s+(.+)$/.exec(line))) { if (para.length) flush(); list.push(m[1]); }
    else { if (list.length) flush(); para.push(line); }
  }
  flush();
  return html.join('\n');
}

async function wp(pathname, method = 'GET', body) {
  const base = process.env.WP_SITE_URL.replace(/\/+$/, '');
  const auth = Buffer.from(`${process.env.WP_USERNAME}:${process.env.WP_APP_PASSWORD}`).toString('base64');
  const res = await fetch(`${base}/wp-json/wp/v2/${pathname}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WordPress ${res.status}: ${data.message || res.statusText}`);
  return data;
}

// Cari term (tag/kategori) berdasarkan nama; buat jika belum ada
async function ensureTerm(kind, name) {
  const list = await wp(`${kind}?per_page=100&search=${encodeURIComponent(name)}`);
  const hit = list.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (hit) return hit.id;
  return (await wp(kind, 'POST', { name })).id;
}

async function terms(kind, names) {
  const ids = [];
  for (const n of names) {
    try { ids.push(await ensureTerm(kind, n)); } catch (e) { console.warn(`[wp] ${kind} "${n}" dilewati: ${e.message}`); }
  }
  return ids;
}

const plain = (h) => String(h || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
// Kredit dibuat dari metadata sumber (bukan ditulis AI) agar akurat
function openverseCredit(p) {
  const lic = p.license ? `CC ${String(p.license).toUpperCase()}${p.license_version ? ' ' + p.license_version : ''}` : '';
  return `Foto: ${plain(p.creator) || 'tidak diketahui'}${lic ? ', ' + lic : ''}, via ${p.source || p.provider || 'Openverse'} (${p.foreign_landing_url || p.url})`;
}
const UA = 'WorkstationBot/1.0 (editorial automation)';
const MAX_IMG = 8 * 1024 * 1024;

// Cari gambar landscape: Pexels (jika PEXELS_API_KEY) lalu fallback Wikimedia Commons. Kembalikan { url } atau null
async function findImage(keyword) {
  const q = String(keyword || '').trim();
  if (!q) return null;
  if (process.env.PEXELS_API_KEY) {
    try {
      const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=landscape&per_page=5`,
        { headers: { Authorization: process.env.PEXELS_API_KEY, 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`Pexels ${r.status}`);
      const p = ((await r.json()).photos || []).find((x) => x.width > x.height);
      if (p) return { url: p.src.large2x || p.src.large || p.src.original, source: 'pexels', credit: `Foto oleh ${p.photographer || 'fotografer'} di Pexels (${p.url})` };
    } catch (e) { console.warn(`[image] Pexels gagal: ${e.message}`); }
  }
  try { // Openverse (tanpa key): hanya lisensi yang boleh dipakai komersial
    const r = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&aspect_ratio=wide&extension=jpg,png&license_type=commercial&mature=false&page_size=10`,
      { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Openverse ${r.status}`);
    const p = ((await r.json()).results || []).find((x) => x.width > x.height && x.width >= 800 && x.url);
    if (p) return { url: p.url, source: 'openverse', credit: openverseCredit(p) };
  } catch (e) { console.warn(`[image] Openverse gagal: ${e.message}`); }
  try {
    const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=15'
      + `&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1600`;
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Wikimedia ${r.status}`);
    const pages = Object.values(((await r.json()).query || {}).pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    for (const pg of pages) {
      const i = (pg.imageinfo || [])[0];
      if (!i || !/\.(jpe?g|png)$/i.test(pg.title) || !/^image\/(jpeg|png)$/.test(i.mime)) continue;
      if (!(i.width > i.height) || i.width < 800) continue;
      const md = i.extmetadata || {};
      const who = plain((md.Artist || {}).value) || 'kontributor Wikimedia Commons';
      const lic = plain((md.LicenseShortName || {}).value);
      return { url: i.thumburl || i.url, source: 'wikimedia', credit: `Foto: ${who}${lic ? ', ' + lic : ''}, via Wikimedia Commons (${i.descriptionurl || 'commons.wikimedia.org'})` };
    }
  } catch (e) { console.warn(`[image] Wikimedia gagal: ${e.message}`); }
  return null;
}

// Unduh gambar lalu unggah ke WP media library. Kembalikan { id, url } atau null jika gagal (tidak melempar)
async function uploadFeaturedImage(keyword, slug) {
  try {
    const img = await findImage(keyword);
    if (!img) return null;
    const d = await fetch(img.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    if (!d.ok) throw new Error(`unduh ${d.status}`);
    const mime = /png/i.test(d.headers.get('content-type') || '') ? 'image/png' : 'image/jpeg';
    const buf = Buffer.from(await d.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMG) throw new Error('ukuran gambar tidak valid');
    const base = process.env.WP_SITE_URL.replace(/\/+$/, '');
    const auth = Buffer.from(`${process.env.WP_USERNAME}:${process.env.WP_APP_PASSWORD}`).toString('base64');
    const name = `${slug || 'featured'}.${mime === 'image/png' ? 'png' : 'jpg'}`;
    const res = await fetch(`${base}/wp-json/wp/v2/media`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': mime, 'Content-Disposition': `attachment; filename="${name}"` },
      body: buf, signal: AbortSignal.timeout(60000),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`media ${res.status}: ${j.message || res.statusText}`);
    // caption & alt di media library
    await fetch(`${base}/wp-json/wp/v2/media/${j.id}`, { method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ caption: img.credit, alt_text: String(keyword || '').slice(0, 120) }), signal: AbortSignal.timeout(15000) }).catch(() => {});
    return { id: j.id, url: j.source_url, credit: img.credit };
  } catch (e) { console.warn(`[image] featured image dilewati: ${e.message}`); return null; }
}

// Upload artikel + SEO ke WordPress. Kembalikan { id, url, media }
async function upload(task, { publish = false } = {}) {
  const seo = parseSeo(task.seo_metadata);
  const title = articleTitle(task.isi_artikel) || seo.seoTitle || `Artikel #${task.id}`;
  const post = {
    title,
    content: '',
    excerpt: cutMeta(seo.metaDescription),
    slug: slugify(seo.slug || seo.seoTitle || title),
    status: publish ? 'publish' : 'draft',
  };
  const tagNames = seo.tags.split(',').map((t) => t.trim()).filter(Boolean);
  if (tagNames.length) post.tags = await terms('tags', tagNames);
  if (seo.category) { const c = await terms('categories', [seo.category]); if (c.length) post.categories = c; }
  let media = task.featured_media_id ? { id: task.featured_media_id, url: task.featured_image_url, credit: task.featured_image_credit } : null;
  if (!media) media = await uploadFeaturedImage(task.image_keyword || seo.imageKeyword, post.slug);
  if (media && media.id) post.featured_media = media.id;
  post.content = mdToHtml(task.isi_artikel)
    + (media && media.credit ? `\n<p><small><em>Kredit gambar: ${esc(media.credit)}</em></small></p>` : '');
  const r = await wp(task.wp_post_id ? `posts/${task.wp_post_id}` : 'posts', 'POST', post);
  return { id: r.id, url: r.link, media };
}

// Fallback tanpa kredensial WP: simpan .md di output/
function saveMarkdown(task) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const seo = parseSeo(task.seo_metadata);
  const file = path.join(OUT_DIR, `${String(task.id).padStart(3, '0')}-${slugify(seo.slug || articleTitle(task.isi_artikel)) || 'artikel'}.md`);
  const front = ['---', ...KEYS.map(([k, l]) => `${l}: ${JSON.stringify(seo[k])}`), '---', ''].join('\n');
  fs.writeFileSync(file, `${front}\n${task.isi_artikel}\n\n<!--\nPaket SEO (PM)\n${task.seo_metadata}\n-->\n`);
  return file;
}

module.exports = { findImage, wpConfigured, upload, saveMarkdown, parseSeo, normalizeSeo, missingSeo, articleTitle, cutMeta };
