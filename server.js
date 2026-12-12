/**
 * Entry point utama aplikasi web SIGMA.
 * Catatan: Pada Langkah 1 ini server.js masih versi minimal untuk menguji koneksi HTTP dan database.
 * File ini akan dilengkapi dengan middleware session, EJS, static files, routes, dan error handler di Langkah 2.
 */

require('dotenv').config();
const express = require('express');
const { query } = require('./config/db');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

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

app.listen(PORT, () => {
  console.log(`SIGMA berjalan di http://localhost:${PORT}`);
});