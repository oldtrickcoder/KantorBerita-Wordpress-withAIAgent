<div align="center">

<!-- Ganti dengan URL logo atau banner pixel-art Anda jika sudah ada --> <img src="https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Objects/Newspaper.png" alt="Logo Redaksi AI" width="90" height="90" />

# 🏢 Retro AI Newsroom — Autonomous Editorial Workstation

**Sistem Otomasi Redaksi Jurnalistik Multi-Agen berbasis AI dengan Visual Kantor 2D Interaktif, Kendali Jarak Jauh via Telegram, dan Publikasi Otomatis ke WordPress.**

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/) [![Express.js](https://img.shields.io/badge/Express.js-4.x-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/) [![Phaser 3](https://img.shields.io/badge/Phaser_3-2D_Office-8B5CF6?style=for-the-badge&logo=phaser&logoColor=white)](https://phaser.io/) [![SQLite](https://img.shields.io/badge/SQLite-Database-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/) [![Telegram Bot API](https://img.shields.io/badge/Telegram-Remote_Control-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://core.telegram.org/bots/api) [![WordPress REST API](https://img.shields.io/badge/WordPress-Auto_Publish-21759B?style=for-the-badge&logo=wordpress&logoColor=white)](https://developer.wordpress.org/rest-api/)

[Fitur Utama](#-fitur-utama) • [Demo & Tampilan](#-demo--tampilan) • [Arsitektur Alur Kerja](#-arsitektur-alur-kerja) • [Instalasi](#-instalasi--konfigurasi) • [Perintah Telegram](#-perintah-telegram) • [Keamanan Repo](#-catatan-keamanan-sebelum-push)

</div>

---

## 📖 Tentang Proyek

**Retro AI Newsroom** adalah simulasi ruang redaksi berita otonom yang menggabungkan orkestrasi **Multi-Agent AI**, antarmuka **kantor 2D bergaya retro-pixel (Phaser.js)**, bot kendali grup **Telegram**, serta integrasi langsung ke **WordPress REST API**.

Setiap agen AI memiliki peran, ruang kerja, dan tanggung jawab spesifik yang bergerak secara _real-time_ di layar desktop saat Anda memberikan perintah riset ide, penulisan artikel mendalam lengkap dengan studi kasus, revisi naskah, hingga unggah draf beserta _featured image_ ke blog WordPress.

---

## 🎬 Demo & Tampilan

> **Tips:** Rekam layar `localhost:3000` saat ketiga agen sedang berpindah ruangan dan berdiskusi menggunakan [ScreenToGif](https://www.screentogif.com/) atau OBS, lalu simpan ke folder `docs/demo.gif` agar langsung tampil di sini!

<div align="center"> <img src="https://res.cloudinary.com/dhf32pf3z/image/upload/v1796838435/ScreenShot_20261209230512_hmggkk.png" alt="Demo Kantor Redaksi AI 2D" width="85%" /> <br /> <sub><i>Simulasi alur kerja real-time: Direktur menyusun brief, Jurnalis menulis artikel, dan Project Manager menyiapkan metadata SEO.</i></sub> </div>

<br />

|                                                           Kantor 2D Interaktif (Phaser.js)                                                            |                                                          Modal Baca & Editorial Review                                                           |
| :---------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="https://res.cloudinary.com/dhf32pf3z/image/upload/v1796838436/ScreenShot_20261209223211_c94eyx.png" alt="Tampilan Kantor 2D" width="420" /> | <img src="https://res.cloudinary.com/dhf32pf3z/image/upload/v1796838443/ScreenShot_20261209220026_h41h8r.png" alt="Modal Artikel" width="420" /> |

---

## ✨ Fitur Utama

- **🎭 Orkestrasi 3 Agen Redaksi Otonom:**
  - **Direktur (`@direktur_bot`):** Melakukan _brainstorming_ daftar ide judul, menyusun _brief_ editorial, mengoordinasikan alur revisi, dan mengeksekusi publikasi ke WordPress.
  - **Jurnalis (`@jurnalis_bot`):** Menulis artikel jurnalistik mendalam (1.000–1.500 kata) dengan struktur subjudul H2/H3 dan bagian **Studi Kasus** nyata.
  - **Project Manager (`@pm_bot`):** Meracik _SEO Title_, _Meta Description_, _Slug_, _Tags_, _Kategori_, serta kata kunci ilustrasi visual.
- **🕹️ Visualisasi Kantor 2D Real-Time:** Ruang Direktur, Ruang Rapat, dan Area Kerja yang menampilkan pergerakan avatar, status aktivitas (`idle`, `discussing`, `working`), dan _Activity Log_ secara langsung.
- **📱 Alur Kerja Dua Pintu (Telegram + Web Dashboard):**
  - Kendalikan tim redaksi dari mana saja lewat grup Telegram dengan notifikasi ringkas bebas _spam_.
  - Tinjau naskah lengkap dengan tipografi modern yang nyaman dibaca melalui web dashboard responsif.
- **🖼️ Otomasi WordPress & Featured Image:** Mengunggah artikel sebagai `draft` atau `publish` via WordPress REST API (_Application Passwords_), lengkap dengan pencarian dan pengunggahan otomatis _featured image_ ke Media Library.
- **💾 Persistensi Lokal dengan SQLite:** Seluruh daftar ide judul, riwayat tugas, versi revisi artikel, dan log aktivitas tersimpan aman di database lokal.

---

## 🧠 Arsitektur Alur Kerja

```mermaid
flowchart LR
    User([👤 Pemimpin Redaksi<br/>Telegram / Web UI]) -->|/ide topik| Dir[🎩 Direktur AI]
    Dir -->|Daftar Judul Bernomor| User
    User -->|/pilih nomor| Dir
    Dir -->|1. Brief Editorial| Jur[✍️ Jurnalis AI]
    Jur -->|2. Naskah + Studi Kasus| PM[📊 Project Manager AI]
    PM -->|3. Paket SEO + Keyword Gambar| DB[(🗄️ SQLite DB)]
    DB -->|Notifikasi Ringkas| User
    User -->|/revisi catatan| Jur
    User -->|/publish| WP[(🌐 WordPress REST API<br/>Post + Featured Media)]
```

---

## 🛠️ Teknologi yang Digunakan

| Lapisan                    | Teknologi                                                  |
| :------------------------- | :--------------------------------------------------------- |
| **Backend & Server**       | Node.js, Express.js                                        |
| **Frontend & Game Engine** | HTML5, CSS3 (Responsive Grid/Flexbox), Phaser 3            |
| **Database**               | SQLite (`better-sqlite3` / `sqlite3`)                      |
| **Integrasi Bot**          | `node-telegram-bot-api` (Long Polling)                     |
| **Integrasi CMS**          | WordPress REST API v2 (Basic Auth / Application Passwords) |

---

## 🚀 Instalasi & Konfigurasi

### 1. Prasyarat

- **Node.js** versi `18.x` atau `20.x` ke atas
- **3 Bot Telegram** yang dibuat melalui [@BotFather](https://t.me/BotFather) dan dimasukkan ke dalam satu grup Telegram
- **API Key LLM** (Anthropic Claude / OpenAI sesuai konfigurasi provider)
- Situs **WordPress** dengan fitur _Application Passwords_ aktif (role minimal `Author`)

### 2. Clone Repositori & Instal Dependensi

```bash
git clone https://github.com/USERNAME_ANDA/retro-ai-newsroom.git
cd retro-ai-newsroom
npm install
```

### 3. Konfigurasi Environment Variables

Salin berkas contoh `.env.example` menjadi `.env`, lalu isi dengan kredensial Anda:

```bash
cp .env.example .env
```

```env
# Server
PORT=3000

# AI Provider API Key
ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxxxxxxxxxxxxxx

# Telegram Bot Tokens & Group ID
TG_GROUP_ID=-100xxxxxxxxxx
TG_TOKEN_DIREKTUR=123456789:AABBCCDDEEFF_direktur
TG_TOKEN_JURNALIS=123456789:AABBCCDDEEFF_jurnalis
TG_TOKEN_PM=123456789:AABBCCDDEEFF_pm

# WordPress REST API
WP_SITE_URL=https://domain-blog-anda.com
WP_USERNAME=username_author_wp
WP_APP_PASSWORD=xxxxxxxxxxxxxxxxxxxxxxxx

# Opsional: API Key Pexels untuk Featured Image (otomatis fallback ke Wikimedia jika kosong)
PEXELS_API_KEY=
```

### 4. Jalankan Aplikasi

```bash
node server.js
```

Buka browser dan akses **`http://localhost:3000`** untuk melihat ruang kantor redaksi 2D.

---

## 💬 Perintah Telegram

Gunakan perintah berikut di dalam grup Telegram redaksi Anda (atau melalui bilah input pada tampilan web):

| Perintah            | Contoh                                                            | Fungsi                                                                     |
| :------------------ | :---------------------------------------------------------------- | :------------------------------------------------------------------------- |
| `/ide <topik>`      | `/ide 15 artikel seputar efisiensi AI untuk bisnis`               | Direktur menyusun daftar judul bernomor sesuai topik.                      |
| `/pilih <nomor>`    | `/pilih 4`                                                        | Memproduksi artikel lengkap + studi kasus + paket SEO dari judul terpilih. |
| `/task <judul>`     | `/task Masa Depan Energi Terbarukan di Asia Tenggara`             | Langsung memproduksi artikel dari judul bebas tanpa lewat `/ide`.          |
| `/revisi <catatan>` | `/revisi Tambahkan studi kasus perusahaan lokal di bagian tengah` | Meminta Jurnalis menyunting dan memperluas artikel terakhir.               |
| `/publish`          | `/publish`                                                        | Mengunggah artikel + _featured image_ ke WordPress sebagai Draft.          |

---

## 🔒 Catatan Keamanan Sebelum Push ke Public Repo

Sebelum menjalankan `git push` ke GitHub publik, pastikan berkas sensitif berikut sudah tercantum di dalam **`.gitignore`** dan **tidak pernah ikut ter-commit**:

```gitignore
node_modules/
.env
*.db
*.sqlite
*.log
output/
```

> **Checklist Cepat:**
>
> - \[ \] File `.env` yang berisi Token Bot Telegram, API Key AI, dan _Application Password_ WordPress sudah di-ignore.
> - \[ \] File `.env.example` hanya berisi placeholder kosong tanpa kredensial asli.
> - \[ \] Database lokal (`office.db`) tidak ikut terunggah ke repositori publik.

---

## 📄 Lisensi

Proyek ini dirilis di bawah lisensi [MIT](LICENSE). Silakan gunakan, modifikasi, dan kembangkan lebih lanjut untuk kebutuhan otomasi konten Anda.
