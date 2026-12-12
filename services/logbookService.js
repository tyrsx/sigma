/**
 * Layer service untuk modul Logbook Aset SIGMA.
 * Seluruh operasi yang mengubah status logbook dan aset dijalankan di dalam
 * transaksi PostgreSQL (withTransaction) dengan urutan penguncian baris yang
 * konsisten (assets lebih dulu, lalu logbooks) untuk mencegah race condition dan deadlock.
 */

const { query, withTransaction } = require('../config/db');
const { AppError } = require('../config/errors');
const {
  ROLE_USER,
  STATUS_ASET,
  STATUS_LOGBOOK,
  KONDISI_AKHIR,
} = require('../config/constants');

/**
 * Memvalidasi ID numerik bulat positif.
 * Melempar AppError 404 jika format parameter ID tidak valid.
 */
function ensurePositiveIntId(rawId, notFoundMessage = 'Data logbook tidak ditemukan.') {
  const trimmed = String(rawId || '').trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new AppError(notFoundMessage, 404);
  }
  return Number(trimmed);
}

/**
 * Mencatat peminjaman aset baru (check-in) dan mengubah status aset menjadi 'Digunakan'.
 */
async function createLogbook({ assetId, keperluan, onBehalfUserId }, currentUser) {
  // Validasi awal ID aset sebelum membuka transaksi atau menjalankan query database
  const trimmedAssetId = String(assetId ?? '').trim();
  if (!/^[1-9]\d*$/.test(trimmedAssetId)) {
    throw new AppError('Pilih aset terlebih dahulu.', 400);
  }
  const parsedAssetId = Number(trimmedAssetId);

  const errors = [];
  const cleanKeperluan = typeof keperluan === 'string' ? keperluan.trim() : '';
  if (!cleanKeperluan) {
    errors.push('Keperluan peminjaman wajib diisi.');
  } else if (cleanKeperluan.length > 500) {
    errors.push('Keperluan peminjaman maksimal 500 karakter.');
  }

  if (errors.length > 0) {
    throw new AppError('Validasi data check-in gagal.', 422, errors);
  }

  return withTransaction(async (client) => {
    // 1. Kunci baris aset terlebih dahulu sebelum membuat logbook aktif
    const assetRes = await client.query(
      `SELECT id, kode_aset, nama_aset, status
       FROM assets
       WHERE id = $1
       FOR UPDATE`,
      [parsedAssetId]
    );

    const asset = assetRes.rows[0];
    if (!asset) {
      throw new AppError('Data aset tidak ditemukan.', 404);
    }

    if (asset.status !== STATUS_ASET.TERSEDIA) {
      const msg = `Aset tidak tersedia (status saat ini: ${asset.status})`;
      throw new AppError(msg, 409, [msg]);
    }

    // 2. Tentukan pemilik logbook (Admin boleh mencatat atas nama pengguna lain yang valid)
    let targetUserId = currentUser.id;
    const isAdmin = currentUser && currentUser.role === ROLE_USER.ADMIN;
    const rawOnBehalf = String(onBehalfUserId || '').trim();

    if (isAdmin && rawOnBehalf) {
      if (!/^[1-9]\d*$/.test(rawOnBehalf)) {
        throw new AppError('Pengguna peminjam yang dipilih tidak valid.', 422, [
          'Pengguna peminjam yang dipilih tidak valid.',
        ]);
      }

      const userCheckRes = await client.query(
        'SELECT id FROM users WHERE id = $1 LIMIT 1',
        [Number(rawOnBehalf)]
      );

      if (!userCheckRes.rows[0]) {
        throw new AppError('Pengguna peminjam yang dipilih tidak ditemukan.', 422, [
          'Pengguna peminjam yang dipilih tidak ditemukan.',
        ]);
      }

      targetUserId = Number(rawOnBehalf);
    }

    // 3. Simpan catatan logbook baru dengan status Aktif
    let insertedLogbook;
    try {
      const insertRes = await client.query(
        `INSERT INTO logbooks (asset_id, user_id, waktu_mulai, keperluan, status)
         VALUES ($1, $2, NOW(), $3, $4)
         RETURNING id, asset_id, user_id, waktu_mulai, waktu_selesai, keperluan, kondisi_akhir, catatan_kembali, status, created_at`,
        [parsedAssetId, targetUserId, cleanKeperluan, STATUS_LOGBOOK.AKTIF]
      );
      insertedLogbook = insertRes.rows[0];
    } catch (err) {
      // Tangkap pelanggaran unique index parsial jika aset sudah memiliki logbook aktif
      if (err.code === '23505') {
        throw new AppError('Aset sudah memiliki logbook aktif.', 409, [
          'Aset sudah memiliki logbook aktif.',
        ]);
      }
      throw err;
    }

    // 4. Perbarui status aset menjadi Digunakan
    await client.query(
      `UPDATE assets
       SET status = $1, updated_at = NOW()
       WHERE id = $2`,
      [STATUS_ASET.DIGUNAKAN, parsedAssetId]
    );

    return insertedLogbook;
  });
}

/**
 * Mengubah keterangan keperluan pada catatan logbook yang masih berstatus 'Aktif'.
 */
async function updateLogbook(id, { keperluan }, currentUser) {
  const logbookId = ensurePositiveIntId(id);

  const cleanKeperluan = typeof keperluan === 'string' ? keperluan.trim() : '';
  const errors = [];
  if (!cleanKeperluan) {
    errors.push('Keperluan peminjaman wajib diisi.');
  } else if (cleanKeperluan.length > 500) {
    errors.push('Keperluan peminjaman maksimal 500 karakter.');
  }

  if (errors.length > 0) {
    throw new AppError('Validasi perubahan logbook gagal.', 422, errors);
  }

  return withTransaction(async (client) => {
    // Ambil asset_id terlebih dahulu agar urutan penguncian tetap assets -> logbooks
    const lookupRes = await client.query(
      'SELECT asset_id FROM logbooks WHERE id = $1',
      [logbookId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data logbook tidak ditemukan.', 404);
    }

    await client.query('SELECT id FROM assets WHERE id = $1 FOR UPDATE', [lookup.asset_id]);

    const logRes = await client.query(
      `SELECT id, asset_id, user_id, status
       FROM logbooks
       WHERE id = $1
       FOR UPDATE`,
      [logbookId]
    );

    const logbook = logRes.rows[0];
    if (!logbook) {
      throw new AppError('Data logbook tidak ditemukan.', 404);
    }

    const isOwner = logbook.user_id === currentUser.id;
    const isAdmin = currentUser.role === ROLE_USER.ADMIN;
    if (!isOwner && !isAdmin) {
      throw new AppError('Anda tidak berhak mengubah logbook ini.', 403);
    }

    if (logbook.status !== STATUS_LOGBOOK.AKTIF) {
      throw new AppError('Logbook yang sudah selesai tidak dapat diubah.', 409, [
        'Logbook yang sudah selesai tidak dapat diubah.',
      ]);
    }

    const updateRes = await client.query(
      `UPDATE logbooks
       SET keperluan = $1
       WHERE id = $2
       RETURNING id, asset_id, user_id, waktu_mulai, waktu_selesai, keperluan, kondisi_akhir, catatan_kembali, status, created_at`,
      [cleanKeperluan, logbookId]
    );

    return updateRes.rows[0];
  });
}

/**
 * Menyelesaikan peminjaman aset (check-out) dan mengembalikan status aset menjadi 'Tersedia'
 * apabila status aset saat ini masih 'Digunakan'.
 */
async function completeLogbook(id, { kondisiAkhir, catatanKembali }, currentUser) {
  const logbookId = ensurePositiveIntId(id);

  const cleanKondisi = typeof kondisiAkhir === 'string' ? kondisiAkhir.trim() : '';
  const cleanCatatan = typeof catatanKembali === 'string' ? catatanKembali.trim() : '';
  const errors = [];

  if (!Object.values(KONDISI_AKHIR).includes(cleanKondisi)) {
    errors.push('Kondisi akhir perangkat wajib dipilih (Normal atau Ada Kendala).');
  }

  if (cleanKondisi === KONDISI_AKHIR.ADA_KENDALA && cleanCatatan.length < 5) {
    errors.push('Catatan pengembalian wajib diisi minimal 5 karakter jika ada kendala.');
  }

  if (errors.length > 0) {
    throw new AppError('Validasi check-out gagal.', 422, errors);
  }

  return withTransaction(async (client) => {
    const lookupRes = await client.query(
      'SELECT asset_id FROM logbooks WHERE id = $1',
      [logbookId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data logbook tidak ditemukan.', 404);
    }

    // Kunci baris aset lebih dulu, baru baris logbook
    const assetRes = await client.query(
      'SELECT id, status FROM assets WHERE id = $1 FOR UPDATE',
      [lookup.asset_id]
    );
    const asset = assetRes.rows[0];

    const logRes = await client.query(
      `SELECT id, asset_id, user_id, status
       FROM logbooks
       WHERE id = $1
       FOR UPDATE`,
      [logbookId]
    );
    const logbook = logRes.rows[0];
    if (!logbook) {
      throw new AppError('Data logbook tidak ditemukan.', 404);
    }

    const isOwner = logbook.user_id === currentUser.id;
    const isAdmin = currentUser.role === ROLE_USER.ADMIN;
    if (!isOwner && !isAdmin) {
      throw new AppError('Anda tidak berhak menyelesaikan logbook ini.', 403);
    }

    if (logbook.status !== STATUS_LOGBOOK.AKTIF) {
      throw new AppError('Logbook ini sudah selesai dan tidak dapat di-checkout ulang.', 409, [
        'Logbook ini sudah selesai dan tidak dapat di-checkout ulang.',
      ]);
    }

    const updatedLogRes = await client.query(
      `UPDATE logbooks
       SET waktu_selesai = NOW(),
           kondisi_akhir = $1,
           catatan_kembali = $2,
           status = $3
       WHERE id = $4
       RETURNING id, asset_id, user_id, waktu_mulai, waktu_selesai, keperluan, kondisi_akhir, catatan_kembali, status, created_at`,
      [cleanKondisi, cleanCatatan || null, STATUS_LOGBOOK.SELESAI, logbookId]
    );

    // Kembalikan status aset menjadi Tersedia hanya jika saat ini berstatus Digunakan
    if (asset && asset.status === STATUS_ASET.DIGUNAKAN) {
      await client.query(
        `UPDATE assets
         SET status = $1, updated_at = NOW()
         WHERE id = $2`,
        [STATUS_ASET.TERSEDIA, asset.id]
      );
    }

    return {
      logbook: updatedLogRes.rows[0],
      redirectToMaintenance: cleanKondisi === KONDISI_AKHIR.ADA_KENDALA,
      assetId: logbook.asset_id,
    };
  });
}

/**
 * Membatalkan logbook aktif (mengembalikan status aset ke Tersedia) atau
 * menghapus riwayat logbook selesai (khusus Admin tanpa mengubah status aset).
 */
async function deleteLogbook(id, currentUser) {
  const logbookId = ensurePositiveIntId(id);

  return withTransaction(async (client) => {
    const lookupRes = await client.query(
      'SELECT asset_id FROM logbooks WHERE id = $1',
      [logbookId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data logbook tidak ditemukan.', 404);
    }

    // Kunci baris aset lebih dulu, baru baris logbook
    const assetRes = await client.query(
      'SELECT id, status FROM assets WHERE id = $1 FOR UPDATE',
      [lookup.asset_id]
    );
    const asset = assetRes.rows[0];

    const logRes = await client.query(
      `SELECT id, asset_id, user_id, status
       FROM logbooks
       WHERE id = $1
       FOR UPDATE`,
      [logbookId]
    );
    const logbook = logRes.rows[0];
    if (!logbook) {
      throw new AppError('Data logbook tidak ditemukan.', 404);
    }

    const isOwner = logbook.user_id === currentUser.id;
    const isAdmin = currentUser.role === ROLE_USER.ADMIN;

    if (logbook.status === STATUS_LOGBOOK.AKTIF) {
      if (!isOwner && !isAdmin) {
        throw new AppError('Anda tidak berhak membatalkan logbook ini.', 403);
      }

      await client.query('DELETE FROM logbooks WHERE id = $1', [logbookId]);

      if (asset && asset.status === STATUS_ASET.DIGUNAKAN) {
        await client.query(
          `UPDATE assets
           SET status = $1, updated_at = NOW()
           WHERE id = $2`,
          [STATUS_ASET.TERSEDIA, asset.id]
        );
      }

      return logbook;
    }

    // Untuk logbook berstatus Selesai: hanya Admin yang boleh menghapus riwayatnya
    if (!isAdmin) {
      throw new AppError('Hanya Admin yang dapat menghapus logbook yang sudah selesai.', 403);
    }

    await client.query('DELETE FROM logbooks WHERE id = $1', [logbookId]);
    return logbook;
  });
}

/**
 * Mengambil daftar riwayat dan logbook aktif sesuai peran pengguna,
 * dilengkapi pencarian kata kunci, filter status, dan durasi pemakaian dalam detik.
 */
async function listLogbooks(currentUser, { q = '', status = '' } = {}) {
  const isAdmin = currentUser && currentUser.role === ROLE_USER.ADMIN;
  const cleanFilters = {
    q: typeof q === 'string' ? q.trim() : '',
    status: Object.values(STATUS_LOGBOOK).includes(status) ? status : '',
  };

  const conditions = [];
  const params = [];

  if (!isAdmin) {
    params.push(currentUser.id);
    conditions.push(`l.user_id = $${params.length}`);
  }

  if (cleanFilters.q) {
    params.push(`%${cleanFilters.q}%`);
    const idx = params.length;
    if (isAdmin) {
      conditions.push(`(a.kode_aset ILIKE $${idx} OR a.nama_aset ILIKE $${idx} OR u.name ILIKE $${idx})`);
    } else {
      conditions.push(`(a.kode_aset ILIKE $${idx} OR a.nama_aset ILIKE $${idx})`);
    }
  }

  if (cleanFilters.status) {
    params.push(cleanFilters.status);
    conditions.push(`l.status = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const userSelectFields = isAdmin ? ', u.name AS user_name, u.username AS user_username' : '';

  const result = await query(
    `SELECT
       l.id,
       l.asset_id,
       l.user_id,
       l.waktu_mulai,
       l.waktu_selesai,
       l.keperluan,
       l.kondisi_akhir,
       l.catatan_kembali,
       l.status,
       l.created_at,
       a.kode_aset,
       a.nama_aset,
       a.kategori,
       a.status AS asset_status,
       EXTRACT(EPOCH FROM (COALESCE(l.waktu_selesai, NOW()) - l.waktu_mulai))::int AS durasi_detik
       ${userSelectFields}
     FROM logbooks l
     INNER JOIN assets a ON l.asset_id = a.id
     INNER JOIN users u ON l.user_id = u.id
     ${whereClause}
     ORDER BY l.waktu_mulai DESC, l.id DESC`,
    params
  );

  return {
    logbooks: result.rows,
    filters: cleanFilters,
  };
}

/**
 * Mengambil ringkasan daftar aset yang saat ini sedang digunakan (logbook Aktif).
 * Identitas peminjam hanya disertakan apabila pemanggil adalah Admin.
 */
async function getActiveUsageSummary(currentUser) {
  const isAdmin = currentUser && currentUser.role === ROLE_USER.ADMIN;
  const userSelectFields = isAdmin ? ', u.name AS user_name' : '';

  const result = await query(
    `SELECT
       l.id AS logbook_id,
       l.asset_id,
       a.kode_aset,
       a.nama_aset,
       l.waktu_mulai,
       EXTRACT(EPOCH FROM (NOW() - l.waktu_mulai))::int AS durasi_detik
       ${userSelectFields}
     FROM logbooks l
     INNER JOIN assets a ON l.asset_id = a.id
     INNER JOIN users u ON l.user_id = u.id
     WHERE l.status = $1
     ORDER BY l.waktu_mulai DESC, l.id DESC`,
    [STATUS_LOGBOOK.AKTIF]
  );

  return result.rows;
}

/**
 * Mengambil detail satu catatan logbook beserta informasi aset dan peminjam.
 * Melempar AppError 404 jika tidak ditemukan dan 403 jika diakses selain pemilik/Admin.
 */
async function getLogbookById(id, currentUser) {
  const logbookId = ensurePositiveIntId(id);

  const result = await query(
    `SELECT
       l.id,
       l.asset_id,
       l.user_id,
       l.waktu_mulai,
       l.waktu_selesai,
       l.keperluan,
       l.kondisi_akhir,
       l.catatan_kembali,
       l.status,
       l.created_at,
       a.kode_aset,
       a.nama_aset,
       a.kategori,
       a.kondisi AS asset_kondisi,
       a.status AS asset_status,
       u.name AS user_name,
       u.username AS user_username,
       EXTRACT(EPOCH FROM (COALESCE(l.waktu_selesai, NOW()) - l.waktu_mulai))::int AS durasi_detik
     FROM logbooks l
     INNER JOIN assets a ON l.asset_id = a.id
     INNER JOIN users u ON l.user_id = u.id
     WHERE l.id = $1
     LIMIT 1`,
    [logbookId]
  );

  const logbook = result.rows[0];
  if (!logbook) {
    throw new AppError('Data logbook tidak ditemukan.', 404);
  }

  const isOwner = logbook.user_id === currentUser.id;
  const isAdmin = currentUser.role === ROLE_USER.ADMIN;
  if (!isOwner && !isAdmin) {
    throw new AppError('Anda tidak memiliki akses ke logbook ini.', 403);
  }

  return logbook;
}

/**
 * Mengambil daftar aset yang berstatus 'Tersedia' untuk pilihan dropdown check-in.
 */
async function getAvailableAssets() {
  const result = await query(
    `SELECT id, kode_aset, nama_aset, kategori, kondisi
     FROM assets
     WHERE status = $1
     ORDER BY kode_aset ASC`,
    [STATUS_ASET.TERSEDIA]
  );

  return result.rows;
}

/**
 * Mengambil daftar seluruh pengguna untuk pilihan peminjam oleh Admin saat check-in.
 */
async function getUserOptions() {
  const result = await query(
    `SELECT id, name, username
     FROM users
     ORDER BY name ASC, username ASC`
  );

  return result.rows;
}

module.exports = {
  createLogbook,
  updateLogbook,
  completeLogbook,
  deleteLogbook,
  listLogbooks,
  getActiveUsageSummary,
  getLogbookById,
  getAvailableAssets,
  getUserOptions,
};