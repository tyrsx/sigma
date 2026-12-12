/**
 * Konfigurasi koneksi PostgreSQL menggunakan connection pool (pg).
 * Pool dipakai agar koneksi database dapat digunakan ulang secara efisien
 * tanpa overhead membuka-menutup koneksi TCP di setiap request HTTP.
 */

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'sigma',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Menangkap error tak terduga pada koneksi menganggur agar proses Node.js tidak berhenti mendadak
pool.on('error', (err) => {
  console.error('[DB Pool Error] Terjadi gangguan pada koneksi idle PostgreSQL:', err.message);
});

/**
 * Menjalankan satu query SQL berparameter ($1, $2, ...) untuk operasi tunggal
 * yang tidak memerlukan transaksi multi-tabel.
 */
async function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Membungkus beberapa operasi database dalam satu transaksi atomik (BEGIN/COMMIT/ROLLBACK).
 * Menjamin perubahan lintas tabel (misal logbook + status aset) sukses semua atau batal semua,
 * serta memastikan koneksi client selalu dikembalikan ke pool pada blok finally.
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query,
  withTransaction,
};