// Integrasi Telegram opsional. Tanpa token, semua fungsi menjadi no-op.
const TelegramBot = require('node-telegram-bot-api');

const bots = {};
let groupId = null;

// handlers: { ide(topic), pilih(n), task(text), revisi(note), publish(publishNow) } -> Promise
function init(handlers) {
  groupId = process.env.TG_GROUP_ID || null;
  const tokens = {
    Direktur: process.env.TG_TOKEN_DIREKTUR,
    'Project Manager': process.env.TG_TOKEN_PM,
    Jurnalis: process.env.TG_TOKEN_JURNALIS,
  };
  for (const [name, token] of Object.entries(tokens)) {
    if (!token) continue;
    try {
      // Hanya bot Direktur yang polling (menerima perintah); bot lain cukup mengirim.
      const bot = new TelegramBot(token, { polling: name === 'Direktur' });
      bot.on('polling_error', (e) => console.warn(`[telegram:${name}] polling error: ${e.message}`));
      bots[name] = bot;
    } catch (e) {
      console.warn(`[telegram:${name}] gagal init: ${e.message}`);
    }
  }
  const active = Object.keys(bots);
  if (!active.length) return console.log('[telegram] tidak ada bot aktif (token kosong/gagal init), mode web saja');
  if (!groupId) console.warn('[telegram] TG_GROUP_ID kosong, pesan tidak akan dikirim');
  console.log(`[telegram] aktif: ${active.join(', ')}`);
  if (!bots.Direktur || !handlers) return;

  const username = (process.env.TG_BOT_USERNAME || 'gio_direktur_bot').replace(/^@/, '');
  const mention = new RegExp(`@${username}\\b`, 'ig');
  const fmt = (e) => send('Direktur', `Gagal: ${e.message}`);

  // Hanya "/task ...", "/revisi ...", "/publish", atau mention @bot yang diproses. Obrolan lain diabaikan.
  bots.Direktur.on('message', (msg) => {
    if (msg.from && msg.from.is_bot) return;
    if (!msg.text) return;
    if (groupId && String(msg.chat.id) !== String(groupId)) return;
    const text = msg.text.trim();
    let m;
    if ((m = /^\/task(?:@\w+)?\s+([\s\S]+)/i.exec(text))) {
      const cmd = m[1].replace(mention, '').trim();
      return cmd && handlers.task(cmd).catch(fmt);
    }
    if ((m = /^\/ide(?:@\w+)?\s+([\s\S]+)/i.exec(text))) {
      const topic = m[1].replace(mention, '').trim();
      return topic && handlers.ide(topic).catch(fmt);
    }
    if ((m = /^\/pilih(?:@\w+)?\s+(\d+)/i.exec(text))) return handlers.pilih(m[1]).catch(fmt);
    if ((m = /^\/revisi(?:@\w+)?\s+([\s\S]+)/i.exec(text))) {
      const note = m[1].replace(mention, '').trim();
      return note && handlers.revisi(note).catch(fmt);
    }
    if ((m = /^\/publish(?:@\w+)?(?:\s+(.*))?$/i.exec(text))) {
      const now = /\b(now|langsung|live|publish)\b/i.test(m[1] || '');
      return handlers.publish(now).catch(fmt);
    }
    if (text.startsWith('/')) return; // perintah lain: abaikan
    mention.lastIndex = 0;
    if (mention.test(text)) {
      mention.lastIndex = 0;
      const cmd = text.replace(mention, '').trim();
      if (cmd) handlers.task(cmd).catch(fmt);
    }
  });
}

async function send(agent, text) {
  const bot = bots[agent];
  if (!bot || !groupId) return;
  try {
    // Telegram membatasi 4096 karakter per pesan
    for (let i = 0; i < text.length; i += 4000) {
      const body = `${agent}:\n${text.slice(i, i + 4000)}`;
      try { await bot.sendMessage(groupId, body); }
      catch { await new Promise((r) => setTimeout(r, 1500)); await bot.sendMessage(groupId, body); } // retry sekali
    }
  } catch (e) {
    console.warn(`[telegram:${agent}] kirim gagal: ${e.message}`);
  }
}

module.exports = { init, send };
