/**
 * Layer service untuk modul Profil Pengguna & Penggantian Password SIGMA.
 * Menangani pembaruan nama pengguna dan penggantian password secara aman
 * dengan pencabutan seluruh sesi lain yang masih aktif pada perangkat berbeda.
 */

const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../config/db');
const { AppError } = require('../config/errors');

const BCRYPT_COST = 10;

/**
 * Memvalidasi ID numerik bulat positif pengguna.
 */
function ensurePositiveIntId(rawId, notFoundMessage = 'Profil pengguna tidak ditemukan.') {
  const trimmed = String(rawId ?? '').trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new AppError(notFoundMessage, 404);
  }
  return Number(trimmed);
}

/**
 * Mengambil informasi profil pengguna berdasarkan ID.
 */
async function getProfile(userId) {
  const parsedUserId = ensurePositiveIntId(userId);

  const result = await query(
    `SELECT id, name, username, role, created_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [parsedUserId]
  );

  const user = result.rows[0];
  if (!user) {
    throw new AppError('Profil pengguna tidak ditemukan.', 404);
  }

  return user;
}

/**
 * Memperbarui nama lengkap pengguna (wajib 2 sampai 100 karakter setelah trim).
 */
async function updateName(userId, name) {
  const parsedUserId = ensurePositiveIntId(userId);
  const cleanName = typeof name === 'string' ? name.trim() : '';

  const errors = [];
  if (!cleanName) {
    errors.push('Nama lengkap wajib diisi.');
  } else if (cleanName.length < 2 || cleanName.length > 100) {
    errors.push('Nama lengkap harus terdiri dari 2 sampai 100 karakter.');
  }

  if (errors.length > 0) {
    throw new AppError('Validasi pembaruan nama gagal.', 422, errors);
  }

  const result = await query(
    `UPDATE users
     SET name = $1,
         updated_at = NOW()
     WHERE id = $2
     RETURNING id, name, username, role, created_at, updated_at`,
    [cleanName, parsedUserId]
  );

  const updatedUser = result.rows[0];
  if (!updatedUser) {
    throw new AppError('Profil pengguna tidak ditemukan.', 404);
  }

  return updatedUser;
}

/**
 * Mengubah password pengguna dan menghapus sesi lain milik pengguna tersebut
 * di dalam satu transaksi database.
 */
async function changePassword(userId, { oldPassword, newPassword, confirmPassword }, currentSessionId) {
  const parsedUserId = ensurePositiveIntId(userId);

  const rawOld = typeof oldPassword === 'string' ? oldPassword : '';
  const rawNew = typeof newPassword === 'string' ? newPassword : '';
  const rawConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';

  const errors = [];
  if (!rawOld) {
    errors.push('Password lama wajib diisi.');
  }
  if (!rawNew) {
    errors.push('Password baru wajib diisi.');
  }
  if (!rawConfirm) {
    errors.push('Konfirmasi password baru wajib diisi.');
  }

  if (rawNew && (rawNew.length < 8 || rawNew.length > 72)) {
    errors.push('Password baru harus terdiri dari 8 sampai 72 karakter.');
  }

  if (rawNew && rawConfirm && rawNew !== rawConfirm) {
    errors.push('Konfirmasi password baru tidak sama dengan password baru.');
  }

  if (rawOld && rawNew && rawOld === rawNew) {
    errors.push('Password baru harus berbeda dari password lama.');
  }

  if (errors.length > 0) {
    throw new AppError('Validasi perubahan password gagal.', 422, errors);
  }

  return withTransaction(async (client) => {
    const userRes = await client.query(
      `SELECT id, password_hash
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [parsedUserId]
    );

    const user = userRes.rows[0];
    if (!user) {
      throw new AppError('Profil pengguna tidak ditemukan.', 404);
    }

    const isOldValid = await bcrypt.compare(rawOld, user.password_hash);
    if (!isOldValid) {
      const msg = 'Password lama tidak sesuai.';
      throw new AppError(msg, 422, [msg]);
    }

    const newHash = await bcrypt.hash(rawNew, BCRYPT_COST);

    await client.query(
      `UPDATE users
       SET password_hash = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [newHash, parsedUserId]
    );

    // Hapus seluruh sesi lain milik pengguna yang sama selain sesi saat ini
    if (currentSessionId) {
      await client.query(
        `DELETE FROM session
         WHERE (sess->'user'->>'id') = $1
           AND sid <> $2`,
        [String(parsedUserId), String(currentSessionId)]
      );
    } else {
      await client.query(
        `DELETE FROM session
         WHERE (sess->'user'->>'id') = $1`,
        [String(parsedUserId)]
      );
    }

    return true;
  });
}

module.exports = {
  getProfile,
  updateName,
  changePassword,
};