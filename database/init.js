/**
 * Skrip inisialisasi dan reset database SIGMA.
 * Membaca database/schema.sql, menjalankannya di dalam transaksi bersama database/seed.js,
 * lalu mencetak ringkasan jumlah data tiap tabel serta akun uji.
 */

const fs = require('fs');
const path = require('path');
const { pool, query, withTransaction } = require('../config/db');
const { seed } = require('./seed');

/**
 * Menerjemahkan kode error PostgreSQL/jaringan menjadi pesan bahasa Indonesia yang mudah dipahami.
 */
function formatDbErrorMessage(err) {
  if (!err || !err.code) {
    return err ? err.message : 'Terjadi kesalahan yang tidak diketahui.';
  }

  switch (err.code) {
    case '28P01':
      return 'Autentikasi PostgreSQL gagal (username atau password pada file .env salah).';
    case '3D000':
      return `Database "${process.env.DB_NAME || 'sigma'}" belum dibuat. Silakan buat database terlebih dahulu melalui pgAdmin atau perintah CREATE DATABASE sigma;.`;
    case 'ECONNREFUSED':
      return `Koneksi ke server PostgreSQL ditolak (${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}). Pastikan layanan PostgreSQL sedang berjalan.`;
    case 'ENOTFOUND':
      return `Host PostgreSQL "${process.env.DB_HOST}" tidak ditemukan. Periksa pengaturan DB_HOST pada file .env.`;
    default:
      return `${err.message} (Kode PostgreSQL: ${err.code})`;
  }
}

async function initDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  console.log('=== Inisialisasi Database SIGMA ===');
  console.log('Menjalankan skema tabel dan pengisian data awal dalam satu transaksi...');

  try {
    await withTransaction(async (client) => {
      await client.query(schemaSql);
      await seed(client);
    });

    // Hitung ringkasan baris pada seluruh tabel setelah transaksi berhasil di-commit
    const summaryRes = await query(`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM assets) AS assets,
        (SELECT COUNT(*)::int FROM logbooks) AS logbooks,
        (SELECT COUNT(*)::int FROM maintenances) AS maintenances,
        (SELECT COUNT(*)::int FROM session) AS session,
        (SELECT last_value FROM ba_number_seq) AS last_ba_seq
    `);

    const summary = summaryRes.rows[0];

    console.log('\nInisialisasi database SIGMA berhasil!');
    console.log('----------------------------------------');
    console.log('Ringkasan Jumlah Baris Tabel:');
    console.log(`- users        : ${summary.users} baris`);
    console.log(`- assets       : ${summary.assets} baris`);
    console.log(`- logbooks     : ${summary.logbooks} baris`);
    console.log(`- maintenances : ${summary.maintenances} baris`);
    console.log(`- session      : ${summary.session} baris`);
    console.log(`- ba_number_seq: ${summary.last_ba_seq} (nomor BA berikutnya: 00${Number(summary.last_ba_seq) + 1})`);
    console.log('----------------------------------------');
    console.log('Akun Uji Tersedia:');
    console.log('- Admin : username "admin" | password "admin123"');
    console.log('- User  : username "user"  | password "user123"');
    console.log('----------------------------------------');
  } catch (err) {
    console.error('\n[GAGAL] Inisialisasi database SIGMA dibatalkan (ROLLBACK dijalankan).');
    console.error('Penyebab:', formatDbErrorMessage(err));
    if (err.detail) {
      console.error('Detail  :', err.detail);
    }
    process.exitCode = 1;
  } finally {
    // Tutup seluruh koneksi pool agar skrip CLI langsung berhenti dengan bersih
    await pool.end();
  }
}

// Jalankan langsung jika file dieksekusi lewat terminal (node database/init.js)
if (require.main === module) {
  initDatabase();
}

module.exports = {
  initDatabase,
};