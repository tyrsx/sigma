/**
 * Layer service untuk modul Inventaris Aset SIGMA.
 * Menangani pencarian & penyaringan aset, penegakan aturan bisnis kondisi/status,
 * operasi CRUD berparameter, riwayat aset sesuai role, dan pembuatan QR Code.
 */

const QRCode = require('qrcode');
const { query } = require('../config/db');
const { AppError } = require('../config/errors');
const {
  ROLE_USER,
  STATUS_ASET,
  KATEGORI_ASET,
  KONDISI_ASET,
  KODE_ASET_REGEX,
  KONDISI_ASET_INPUT,
} = require('../config/constants');

/**
 * Mengambil daftar aset berdasarkan kata kunci pencarian dan filter opsional,
 * sekaligus menghitung ringkasan jumlah aset per status dari seluruh inventaris.
 */
async function listAssets({ q = '', kategori = '', status = '', kondisi = '' } = {}) {
  const cleanFilters = {
    q: typeof q === 'string' ? q.trim() : '',
    kategori: Object.values(KATEGORI_ASET).includes(kategori) ? kategori : '',
    status: Object.values(STATUS_ASET).includes(status) ? status : '',
    kondisi: Object.values(KONDISI_ASET).includes(kondisi) ? kondisi : '',
  };

  const conditions = [];
  const params = [];

  if (cleanFilters.q) {
    params.push(`%${cleanFilters.q}%`);
    const idx = params.length;
    conditions.push(`(kode_aset ILIKE $${idx} OR nama_aset ILIKE $${idx})`);
  }

  if (cleanFilters.kategori) {
    params.push(cleanFilters.kategori);
    conditions.push(`kategori = $${params.length}`);
  }

  if (cleanFilters.status) {
    params.push(cleanFilters.status);
    conditions.push(`status = $${params.length}`);
  }

  if (cleanFilters.kondisi) {
    params.push(cleanFilters.kondisi);
    conditions.push(`kondisi = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [listResult, summaryResult] = await Promise.all([
    query(
      `SELECT id, kode_aset, nama_aset, kategori, spesifikasi, kondisi, status, created_at, updated_at
       FROM assets
       ${whereClause}
       ORDER BY kode_aset ASC`,
      params
    ),
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = $1)::int AS tersedia,
         COUNT(*) FILTER (WHERE status = $2)::int AS digunakan,
         COUNT(*) FILTER (WHERE status = $3)::int AS pemeliharaan,
         COUNT(*) FILTER (WHERE status = $4)::int AS rusak
       FROM assets`,
      [
        STATUS_ASET.TERSEDIA,
        STATUS_ASET.DIGUNAKAN,
        STATUS_ASET.PEMELIHARAAN,
        STATUS_ASET.RUSAK,
      ]
    ),
  ]);

  const rawSummary = summaryResult.rows[0] || {};
  const counts = {
    total: rawSummary.total || 0,
    [STATUS_ASET.TERSEDIA]: rawSummary.tersedia || 0,
    [STATUS_ASET.DIGUNAKAN]: rawSummary.digunakan || 0,
    [STATUS_ASET.PEMELIHARAAN]: rawSummary.pemeliharaan || 0,
    [STATUS_ASET.RUSAK]: rawSummary.rusak || 0,
  };

  return {
    assets: listResult.rows,
    counts,
    filters: cleanFilters,
  };
}

/**
 * Mengambil satu data aset berdasarkan ID.
 * Melempar AppError 404 jika aset tidak ditemukan di database.
 */
async function getAssetById(id) {
  const result = await query(
    `SELECT id, kode_aset, nama_aset, kategori, spesifikasi, kondisi, status, created_at, updated_at
     FROM assets
     WHERE id = $1
     LIMIT 1`,
    [id]
  );

  const asset = result.rows[0];
  if (!asset) {
    throw new AppError('Data aset tidak ditemukan.', 404);
  }

  return asset;
}

/**
 * Mengambil 5 riwayat logbook dan 5 riwayat tiket pemeliharaan terakhir untuk satu aset.
 * Admin melihat seluruh riwayat beserta nama pengguna/pelapor, sedangkan User hanya
 * melihat logbook miliknya sendiri dan tiket pemeliharaan tanpa identitas pelapor/PIC.
 */
async function getAssetHistory(assetId, currentUser) {
  const isAdmin = currentUser && currentUser.role === ROLE_USER.ADMIN;

  if (isAdmin) {
    const [logbookRes, maintenanceRes] = await Promise.all([
      query(
        `SELECT
           l.id,
           l.waktu_mulai,
           l.waktu_selesai,
           l.keperluan,
           l.kondisi_akhir,
           l.catatan_kembali,
           l.status,
           u.name AS user_name,
           u.username AS user_username
         FROM logbooks l
         INNER JOIN users u ON l.user_id = u.id
         WHERE l.asset_id = $1
         ORDER BY l.waktu_mulai DESC, l.id DESC
         LIMIT 5`,
        [assetId]
      ),
      query(
        `SELECT
           m.id,
           m.jenis,
           m.deskripsi_kendala,
           m.sop_ref,
           m.no_berita_acara,
           m.status,
           m.created_at,
           pelapor.name AS pelapor_name,
           pic.name AS pic_admin_name
         FROM maintenances m
         INNER JOIN users pelapor ON m.pelapor_id = pelapor.id
         LEFT JOIN users pic ON m.pic_admin_id = pic.id
         WHERE m.asset_id = $1
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 5`,
        [assetId]
      ),
    ]);

    return {
      logbooks: logbookRes.rows,
      maintenances: maintenanceRes.rows,
    };
  }

  // Untuk role User: hanya logbook milik user tersebut dan tiket tanpa nama pelapor/PIC
  const userId = currentUser ? currentUser.id : null;
  const [logbookRes, maintenanceRes] = await Promise.all([
    query(
      `SELECT
         id,
         waktu_mulai,
         waktu_selesai,
         keperluan,
         kondisi_akhir,
         catatan_kembali,
         status
       FROM logbooks
       WHERE asset_id = $1 AND user_id = $2
       ORDER BY waktu_mulai DESC, id DESC
       LIMIT 5`,
      [assetId, userId]
    ),
    query(
      `SELECT
         id,
         jenis,
         status,
         created_at
       FROM maintenances
       WHERE asset_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 5`,
      [assetId]
    ),
  ]);

  return {
    logbooks: logbookRes.rows,
    maintenances: maintenanceRes.rows,
  };
}

/**
 * Memvalidasi dan menormalisasi input form tambah/ubah aset sesuai aturan bisnis SIGMA.
 * Mengembalikan objek { errors, clean } agar semua pesan kesalahan bisa ditampilkan sekaligus.
 */
function validateAssetInput(data = {}, { isEdit = false, existingAsset = null } = {}) {
  const errors = [];

  // 1. Validasi kode_aset (hanya saat tambah baru; diabaikan saat edit)
  let kodeAset = '';
  if (isEdit && existingAsset) {
    kodeAset = existingAsset.kode_aset;
  } else {
    kodeAset = typeof data.kode_aset === 'string' ? data.kode_aset.trim().toUpperCase() : '';
    if (!kodeAset) {
      errors.push('Kode aset wajib diisi.');
    } else if (!KODE_ASET_REGEX.test(kodeAset)) {
      errors.push('Format kode aset tidak valid (contoh yang benar: HW-PC-01 atau NET-SW-01).');
    }
  }

  // 2. Validasi nama_aset (wajib, maksimal 150 karakter)
  const namaAset = typeof data.nama_aset === 'string' ? data.nama_aset.trim() : '';
  if (!namaAset) {
    errors.push('Nama aset wajib diisi.');
  } else if (namaAset.length > 150) {
    errors.push('Nama aset maksimal 150 karakter.');
  }

  // 3. Validasi kategori (harus salah satu nilai KATEGORI_ASET)
  const kategori = typeof data.kategori === 'string' ? data.kategori.trim() : '';
  if (!Object.values(KATEGORI_ASET).includes(kategori)) {
    errors.push('Kategori aset wajib dipilih (Hardware atau Networking & Tools).');
  }

  // 4. Normalisasi spesifikasi (opsional)
  const rawSpesifikasi = typeof data.spesifikasi === 'string' ? data.spesifikasi.trim() : '';
  const spesifikasi = rawSpesifikasi ? rawSpesifikasi : null;

  // 5. Validasi kondisi aset sesuai konteks tambah baru vs edit & status aktif
  let kondisi = KONDISI_ASET.BAIK;
  const rawKondisi = typeof data.kondisi === 'string' ? data.kondisi.trim() : '';

  if (isEdit && existingAsset) {
    // Jika aset sedang Digunakan, Pemeliharaan, atau Rusak, perubahan kondisi lewat form diabaikan
    if (existingAsset.status !== STATUS_ASET.TERSEDIA) {
      kondisi = existingAsset.kondisi;
    } else if (!rawKondisi) {
      kondisi = existingAsset.kondisi;
    } else if (!KONDISI_ASET_INPUT.includes(rawKondisi)) {
      errors.push('Kondisi aset hanya boleh diisi Baik atau Rusak Ringan.');
    } else {
      kondisi = rawKondisi;
    }
  } else {
    // Tambah aset baru: default 'Baik' jika kosong, selain itu wajib 'Baik' atau 'Rusak Ringan'
    const candidateKondisi = rawKondisi || KONDISI_ASET.BAIK;
    if (!KONDISI_ASET_INPUT.includes(candidateKondisi)) {
      errors.push('Kondisi awal aset hanya boleh Baik atau Rusak Ringan.');
    } else {
      kondisi = candidateKondisi;
    }
  }

  return {
    errors,
    clean: {
      kode_aset: kodeAset,
      nama_aset: namaAset,
      kategori,
      spesifikasi,
      kondisi,
    },
  };
}

/**
 * Menyimpan aset baru ke database dengan status awal selalu 'Tersedia'.
 */
async function createAsset(data) {
  const { errors, clean } = validateAssetInput(data, { isEdit: false });
  if (errors.length > 0) {
    throw new AppError('Validasi data aset gagal.', 422, errors);
  }

  try {
    const result = await query(
      `INSERT INTO assets (kode_aset, nama_aset, kategori, spesifikasi, kondisi, status)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, kode_aset, nama_aset, kategori, spesifikasi, kondisi, status, created_at, updated_at`,
      [
        clean.kode_aset,
        clean.nama_aset,
        clean.kategori,
        clean.spesifikasi,
        clean.kondisi,
        STATUS_ASET.TERSEDIA,
      ]
    );

    return result.rows[0];
  } catch (err) {
    // Tangkap pelanggaran constraint UNIQUE pada kode_aset (kode error PostgreSQL 23505)
    if (err.code === '23505') {
      throw new AppError('Kode aset sudah dipakai aset lain.', 422, [
        'Kode aset sudah dipakai aset lain.',
      ]);
    }
    throw err;
  }
}

/**
 * Memperbarui data aset yang sudah ada tanpa mengubah kode_aset dan status.
 */
async function updateAsset(id, data) {
  const existingAsset = await getAssetById(id);
  const { errors, clean } = validateAssetInput(data, {
    isEdit: true,
    existingAsset,
  });

  if (errors.length > 0) {
    throw new AppError('Validasi data aset gagal.', 422, errors);
  }

  const result = await query(
    `UPDATE assets
     SET nama_aset = $1,
         kategori = $2,
         spesifikasi = $3,
         kondisi = $4,
         updated_at = NOW()
     WHERE id = $5
     RETURNING id, kode_aset, nama_aset, kategori, spesifikasi, kondisi, status, created_at, updated_at`,
    [clean.nama_aset, clean.kategori, clean.spesifikasi, clean.kondisi, id]
  );

  return result.rows[0];
}

/**
 * Menghapus aset secara permanen jika berstatus 'Tersedia' dan tidak memiliki
 * riwayat logbook maupun tiket pemeliharaan.
 */
async function deleteAsset(id) {
  const existingAsset = await getAssetById(id);

  if (existingAsset.status !== STATUS_ASET.TERSEDIA) {
    throw new AppError(
      `Aset ${existingAsset.kode_aset} tidak dapat dihapus karena sedang berstatus "${existingAsset.status}". Hanya aset berstatus Tersedia yang dapat dihapus.`,
      400
    );
  }

  const historyCountRes = await query(
    `SELECT
       (SELECT COUNT(*)::int FROM logbooks WHERE asset_id = $1) AS logbook_count,
       (SELECT COUNT(*)::int FROM maintenances WHERE asset_id = $1) AS maintenance_count`,
    [id]
  );

  const { logbook_count, maintenance_count } = historyCountRes.rows[0];
  if (logbook_count > 0 || maintenance_count > 0) {
    throw new AppError(
      `Aset ${existingAsset.kode_aset} tidak dapat dihapus karena sudah memiliki ${logbook_count} riwayat logbook dan ${maintenance_count} riwayat pemeliharaan.`,
      400
    );
  }

  try {
    await query('DELETE FROM assets WHERE id = $1', [id]);
    return existingAsset;
  } catch (err) {
    // Cadangan perlindungan integritas referensial jika ada relasi aktif (kode PostgreSQL 23503)
    if (err.code === '23503') {
      throw new AppError(
        `Aset ${existingAsset.kode_aset} tidak dapat dihapus karena masih memiliki riwayat transaksi terkait.`,
        400
      );
    }
    throw err;
  }
}

/**
 * Menghasilkan gambar QR Code dalam format Data URL (base64 PNG) untuk tautan detail aset.
 */
async function generateQrDataUrl(text) {
  return QRCode.toDataURL(text, {
    width: 320,
    margin: 1,
    errorCorrectionLevel: 'M',
  });
}

module.exports = {
  listAssets,
  getAssetById,
  getAssetHistory,
  validateAssetInput,
  createAsset,
  updateAsset,
  deleteAsset,
  generateQrDataUrl,
};