/**
 * Layer service untuk proses autentikasi pengguna.
 * Memisahkan akses database dan perbandingan hash password dari controller HTTP.
 */

const bcrypt = require('bcryptjs');
const { query } = require('../config/db');

// Hash dummy berbiaya (cost) 10 yang dihasilkan sekali saat modul dimuat.
// Dipakai saat username tidak ditemukan agar waktu komputasi bcrypt tetap seimbang
// sehingga penyerang tidak bisa menebak keberadaan akun dari selisih waktu respons.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('sigma_dummy_timing_protection_key', 10);

/**
 * Memverifikasi username dan password pengguna.
 * Mengembalikan objek pengguna aman tanpa password_hash jika cocok, atau null jika gagal.
 */
async function authenticate(username, password) {
  const normalizedUsername = String(username || '').trim().toLowerCase();
  const plainPassword = String(password || '');

  if (!normalizedUsername || !plainPassword) {
    return null;
  }

  const result = await query(
    `SELECT id, name, username, password_hash, role
     FROM users
     WHERE username = $1
     LIMIT 1`,
    [normalizedUsername]
  );

  const user = result.rows[0] || null;
  const targetHash = user ? user.password_hash : DUMMY_PASSWORD_HASH;

  // Selalu jalankan perbandingan bcrypt baik user ditemukan maupun tidak
  const isPasswordValid = await bcrypt.compare(plainPassword, targetHash);

  if (!user || !isPasswordValid) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
  };
}

module.exports = {
  authenticate,
};