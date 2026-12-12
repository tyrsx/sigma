/**
 * Entry point utama aplikasi web SIGMA (Sistem Inventaris, Governance, dan Manajemen Aset).
 * Mengonfigurasi view engine EJS, aset statis, parser body form, sesi PostgreSQL,
 * proteksi CSRF, variabel lokal global, perutean, serta penanganan error 404/500.
 */

require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);

const { pool, query } = require('./config/db');
const { statusBadge, formatDateTime, formatDate, formatDuration } = require('./config/helpers');
const flashMiddleware = require('./middlewares/flash');
const csrfMiddleware = require('./middlewares/csrf');
const routes = require('./routes');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Konfigurasi template engine EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Percayai reverse proxy pertama di produksi agar cookie secure HTTPS bekerja
if (isProduction) {
  app.set('trust proxy', 1);
}

// Middleware penyaji file statis dan parser body form HTML (application/x-www-form-urlencoded)
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));

// Endpoint pengecekan kesehatan aplikasi dan koneksi ke database PostgreSQL
app.get('/health', async (req, res) => {
  try {
    await query('SELECT 1');

    const countResult = await query(`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS users_count,
        (SELECT COUNT(*)::int FROM assets) AS assets_count
    `);

    const { users_count, assets_count } = countResult.rows[0];

    return res.status(200).json({
      status: 'ok',
      aplikasi: 'SIGMA',
      database: 'terhubung',
      users: users_count,
      assets: assets_count,
    });
  } catch (err) {
    console.error('[Health Check Error]', err.message);
    return res.status(500).json({
      status: 'error',
      aplikasi: 'SIGMA',
      database: 'terputus',
      pesan: err.message,
    });
  }
});

// Konfigurasi sesi server-side yang disimpan persisten di tabel session PostgreSQL
app.use(
  session({
    store: new pgSession({
      pool,
      tableName: 'session',
      createTableIfMissing: false,
      pruneSessionInterval: 900, // Bersihkan sesi kedaluwarsa tiap 15 menit (900 detik)
    }),
    name: 'sigma.sid',
    secret: process.env.SESSION_SECRET || 'sigma_fallback_secret_key',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 8 * 60 * 60 * 1000, // Masa berlaku sesi 8 jam
    },
  })
);

// Middleware flash message sekali tampil
app.use(flashMiddleware);

// Suntikkan konstanta aplikasi, data pengguna aktif, dan helper ke seluruh view EJS
app.use((req, res, next) => {
  res.locals.APP_NAME = 'SIGMA';
  res.locals.APP_FULLNAME = 'Sistem Inventaris, Governance, dan Manajemen Aset';
  res.locals.currentUser = (req.session && req.session.user) || null;
  res.locals.currentPath = req.path;
  res.locals.statusBadge = statusBadge;
  res.locals.formatDateTime = formatDateTime;
  res.locals.formatDate = formatDate;
  res.locals.formatDuration = formatDuration;
  next();
});

// Middleware pembuatan dan validasi token CSRF untuk seluruh request pengubah data
app.use(csrfMiddleware);

// Daftarkan seluruh rute aplikasi SIGMA
app.use('/', routes);

// Penanganan rute tidak ditemukan (404)
app.use((req, res) => {
  return res.status(404).render('errors/404', {
    title: '404 Halaman Tidak Ditemukan',
  });
});

// Penanganan kesalahan internal server (500)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);

  return res.status(500).render('errors/500', {
    title: '500 Kesalahan Server',
    error: process.env.NODE_ENV !== 'production' ? err : null,
  });
});

app.listen(PORT, () => {
  console.log(`SIGMA berjalan di http://localhost:${PORT}`);
});