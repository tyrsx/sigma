/**
 * Layer service untuk modul Pemeliharaan Aset SIGMA.
 * Seluruh operasi pengubah status dijalankan dalam transaksi atomik (withTransaction)
 * dengan urutan penguncian baris yang konsisten (assets dulu, lalu maintenances)
 * untuk mencegah race condition dan deadlock.
 */

const { query, withTransaction } = require('../config/db');
const { AppError } = require('../config/errors');
const {
  ROLE_USER,
  STATUS_ASET,
  KONDISI_ASET,
  KONDISI_ASET_INPUT,
  JENIS_TIKET,
  STATUS_TIKET,
  STATUS_BA,
  HASIL_KELAYAKAN,
  SOP_LIST,
  ENUM_VALUES,
} = require('../config/constants');

const ROMAN_MONTHS = Object.freeze([
  'I', 'II', 'III', 'IV', 'V', 'VI',
  'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
]);

/**
 * Memvalidasi ID numerik bulat positif.
 * Melempar AppError 404 jika format parameter ID tidak valid.
 */
function ensurePositiveIntId(rawId, notFoundMessage = 'Data tiket pemeliharaan tidak ditemukan.') {
  const trimmed = String(rawId ?? '').trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new AppError(notFoundMessage, 404);
  }
  return Number(trimmed);
}

/**
 * Membangun nomor Berita Acara otomatis berformat BA/RT/003/XII/2026
 * berdasarkan nilai sequence PostgreSQL dan bulan/tahun zona waktu Asia/Jakarta.
 */
function formatBeritaAcaraNumber(seqNumber, referenceDate = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    month: 'numeric',
    year: 'numeric',
  });

  const parts = {};
  for (const part of formatter.formatToParts(referenceDate)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  const monthIndex = Number(parts.month) - 1;
  const romanMonth = ROMAN_MONTHS[monthIndex] || 'I';
  const year = parts.year;
  const paddedSeq = String(seqNumber).padStart(3, '0');

  return `BA/RT/${paddedSeq}/${romanMonth}/${year}`;
}

/**
 * Memvalidasi input deskripsi kendala dan tautan bukti pendukung.
 */
function validateReportFields({ deskripsiKendala, buktiUrl }) {
  const errors = [];

  const cleanDeskripsi = typeof deskripsiKendala === 'string' ? deskripsiKendala.trim() : '';
  if (!cleanDeskripsi) {
    errors.push('Deskripsi kendala wajib diisi.');
  } else if (cleanDeskripsi.length < 5 || cleanDeskripsi.length > 1000) {
    errors.push('Deskripsi kendala harus terdiri dari 5 sampai 1000 karakter.');
  }

  const rawBukti = typeof buktiUrl === 'string' ? buktiUrl.trim() : '';
  if (rawBukti.length > 500) {
    errors.push('URL atau keterangan bukti maksimal 500 karakter.');
  }

  return {
    errors,
    cleanDeskripsi,
    cleanBuktiUrl: rawBukti || null,
  };
}

/**
 * Membuat laporan / tiket pemeliharaan baru berstatus 'Menunggu' tanpa mengubah status aset.
 */
async function createMaintenance({ assetId, jenis, deskripsiKendala, buktiUrl }, currentUser) {
  const trimmedAssetId = String(assetId ?? '').trim();
  if (!/^[1-9]\d*$/.test(trimmedAssetId)) {
    throw new AppError('Pilih aset terlebih dahulu.', 400, ['Pilih aset terlebih dahulu.']);
  }
  const parsedAssetId = Number(trimmedAssetId);

  const isAdmin = currentUser && currentUser.role === ROLE_USER.ADMIN;
  const rawJenis = typeof jenis === 'string' ? jenis.trim() : '';

  // Role user selalu menghasilkan jenis 'Temuan'; Admin boleh memilih 'Rutin' atau 'Temuan'
  let cleanJenis = JENIS_TIKET.TEMUAN;
  const errors = [];

  if (isAdmin && rawJenis) {
    if (!Object.values(JENIS_TIKET).includes(rawJenis)) {
      errors.push('Jenis tiket pemeliharaan tidak valid.');
    } else {
      cleanJenis = rawJenis;
    }
  }

  const fieldCheck = validateReportFields({ deskripsiKendala, buktiUrl });
  errors.push(...fieldCheck.errors);

  if (errors.length > 0) {
    throw new AppError('Validasi laporan pemeliharaan gagal.', 422, errors);
  }

  return withTransaction(async (client) => {
    // 1. Kunci baris aset terlebih dahulu sebelum memeriksa tiket terbuka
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

    if (asset.status === STATUS_ASET.RUSAK) {
      const msg = 'Aset berstatus Rusak tidak dapat dilaporkan lagi.';
      throw new AppError(msg, 409, [msg]);
    }

    // 2. Pastikan aset belum memiliki tiket terbuka (Menunggu atau Diproses)
    const openTicketRes = await client.query(
      `SELECT id
       FROM maintenances
       WHERE asset_id = $1 AND status IN ($2, $3)
       LIMIT 1`,
      [parsedAssetId, STATUS_TIKET.MENUNGGU, STATUS_TIKET.DIPROSES]
    );

    if (openTicketRes.rows[0]) {
      const msg = 'Aset ini sudah memiliki tiket yang sedang berjalan.';
      throw new AppError(msg, 409, [msg]);
    }

    // 3. Simpan tiket pemeliharaan baru berstatus Menunggu
    try {
      const insertRes = await client.query(
        `INSERT INTO maintenances (
           asset_id, pelapor_id, jenis, deskripsi_kendala, bukti_url, status
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          parsedAssetId,
          currentUser.id,
          cleanJenis,
          fieldCheck.cleanDeskripsi,
          fieldCheck.cleanBuktiUrl,
          STATUS_TIKET.MENUNGGU,
        ]
      );

      return insertRes.rows[0];
    } catch (err) {
      // Cadangan perlindungan apabila unique index parsial tiket terbuka terpicu
      if (err.code === '23505') {
        const msg = 'Aset ini sudah memiliki tiket yang sedang berjalan.';
        throw new AppError(msg, 409, [msg]);
      }
      throw err;
    }
  });
}

/**
 * Memperbarui deskripsi kendala dan bukti pada tiket yang masih berstatus 'Menunggu'.
 */
async function updateMaintenance(id, { deskripsiKendala, buktiUrl }, currentUser) {
  const maintenanceId = ensurePositiveIntId(id);

  const fieldCheck = validateReportFields({ deskripsiKendala, buktiUrl });
  if (fieldCheck.errors.length > 0) {
    throw new AppError('Validasi perubahan tiket gagal.', 422, fieldCheck.errors);
  }

  return withTransaction(async (client) => {
    const lookupRes = await client.query(
      'SELECT asset_id FROM maintenances WHERE id = $1',
      [maintenanceId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    // Kunci baris aset lebih dulu, kemudian baris tiket
    await client.query('SELECT id FROM assets WHERE id = $1 FOR UPDATE', [lookup.asset_id]);

    const ticketRes = await client.query(
      `SELECT id, asset_id, pelapor_id, status
       FROM maintenances
       WHERE id = $1
       FOR UPDATE`,
      [maintenanceId]
    );
    const ticket = ticketRes.rows[0];
    if (!ticket) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    const isReporter = ticket.pelapor_id === currentUser.id;
    const isAdmin = currentUser.role === ROLE_USER.ADMIN;
    if (!isReporter && !isAdmin) {
      throw new AppError('Anda tidak berhak mengubah tiket pemeliharaan ini.', 403);
    }

    if (ticket.status !== STATUS_TIKET.MENUNGGU) {
      const msg = 'Tiket yang sudah diproses atau selesai tidak dapat diubah.';
      throw new AppError(msg, 409, [msg]);
    }

    const updateRes = await client.query(
      `UPDATE maintenances
       SET deskripsi_kendala = $1,
           bukti_url = $2,
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [fieldCheck.cleanDeskripsi, fieldCheck.cleanBuktiUrl, maintenanceId]
    );

    return updateRes.rows[0];
  });
}

/**
 * Memulai penanganan tiket oleh Admin: menetapkan kode SOP, mencatat PIC Admin,
 * dan mengubah status tiket menjadi 'Diproses' serta status aset menjadi 'Pemeliharaan'.
 */
async function startMaintenance(id, { sopRef }, currentUser) {
  if (!currentUser || currentUser.role !== ROLE_USER.ADMIN) {
    throw new AppError('Hanya Admin yang dapat memproses tiket pemeliharaan.', 403);
  }

  const maintenanceId = ensurePositiveIntId(id);
  const cleanSop = typeof sopRef === 'string' ? sopRef.trim() : '';

  if (!cleanSop || !ENUM_VALUES.SOP_KODES.includes(cleanSop)) {
    const msg = 'Referensi SOP wajib dipilih dari daftar SOP yang valid.';
    throw new AppError(msg, 422, [msg]);
  }

  return withTransaction(async (client) => {
    const lookupRes = await client.query(
      'SELECT asset_id FROM maintenances WHERE id = $1',
      [maintenanceId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    // Kunci baris aset lebih dulu, kemudian baris tiket
    const assetRes = await client.query(
      `SELECT id, kode_aset, nama_aset, status
       FROM assets
       WHERE id = $1
       FOR UPDATE`,
      [lookup.asset_id]
    );
    const asset = assetRes.rows[0];
    if (!asset) {
      throw new AppError('Data aset tidak ditemukan.', 404);
    }

    const ticketRes = await client.query(
      `SELECT id, asset_id, status
       FROM maintenances
       WHERE id = $1
       FOR UPDATE`,
      [maintenanceId]
    );
    const ticket = ticketRes.rows[0];
    if (!ticket) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    if (ticket.status !== STATUS_TIKET.MENUNGGU) {
      const msg = 'Hanya tiket berstatus Menunggu yang dapat diproses.';
      throw new AppError(msg, 409, [msg]);
    }

    if (asset.status === STATUS_ASET.DIGUNAKAN) {
      const msg = 'Aset sedang digunakan (logbook aktif). Tunggu sampai check-out.';
      throw new AppError(msg, 409, [msg]);
    }

    if (asset.status !== STATUS_ASET.TERSEDIA) {
      const msg = `Aset tidak dapat diproses (status saat ini: ${asset.status}).`;
      throw new AppError(msg, 409, [msg]);
    }

    const updatedTicketRes = await client.query(
      `UPDATE maintenances
       SET status = $1,
           sop_ref = $2,
           pic_admin_id = $3,
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [STATUS_TIKET.DIPROSES, cleanSop, currentUser.id, maintenanceId]
    );

    await client.query(
      `UPDATE assets
       SET status = $1, updated_at = NOW()
       WHERE id = $2`,
      [STATUS_ASET.PEMELIHARAAN, asset.id]
    );

    return updatedTicketRes.rows[0];
  });
}

/**
 * Menyelesaikan tiket pemeliharaan oleh Admin, menerbitkan nomor Berita Acara otomatis,
 * dan memperbarui status serta kondisi akhir perangkat.
 */
async function completeMaintenance(
  id,
  { catatanTindakan, hasilKelayakan, kondisiAkhir, statusBa, sopRef },
  currentUser
) {
  if (!currentUser || currentUser.role !== ROLE_USER.ADMIN) {
    throw new AppError('Hanya Admin yang dapat menyelesaikan tiket pemeliharaan.', 403);
  }

  const maintenanceId = ensurePositiveIntId(id);
  const errors = [];

  const cleanCatatan = typeof catatanTindakan === 'string' ? catatanTindakan.trim() : '';
  if (!cleanCatatan) {
    errors.push('Catatan tindakan pemeliharaan wajib diisi.');
  } else if (cleanCatatan.length < 5 || cleanCatatan.length > 1000) {
    errors.push('Catatan tindakan harus terdiri dari 5 sampai 1000 karakter.');
  }

  const cleanHasil = typeof hasilKelayakan === 'string' ? hasilKelayakan.trim() : '';
  if (!Object.values(HASIL_KELAYAKAN).includes(cleanHasil)) {
    errors.push('Hasil kelayakan wajib dipilih (Layak atau Tidak Layak).');
  }

  const cleanStatusBa = typeof statusBa === 'string' ? statusBa.trim() : '';
  const allowedFinalBa = [STATUS_BA.TERBIT, STATUS_BA.TERVERIFIKASI];
  if (!allowedFinalBa.includes(cleanStatusBa)) {
    errors.push('Status Berita Acara wajib dipilih (Terbit atau Terverifikasi).');
  }

  const cleanKondisiAkhir = typeof kondisiAkhir === 'string' ? kondisiAkhir.trim() : '';
  if (cleanHasil === HASIL_KELAYAKAN.LAYAK && !KONDISI_ASET_INPUT.includes(cleanKondisiAkhir)) {
    errors.push('Untuk hasil Layak, kondisi akhir aset wajib dipilih (Baik atau Rusak Ringan).');
  }

  const cleanSop = typeof sopRef === 'string' ? sopRef.trim() : '';
  if (cleanSop && !ENUM_VALUES.SOP_KODES.includes(cleanSop)) {
    errors.push('Referensi SOP yang dipilih tidak valid.');
  }

  if (errors.length > 0) {
    throw new AppError('Validasi penyelesaian tiket gagal.', 422, errors);
  }

  return withTransaction(async (client) => {
    const lookupRes = await client.query(
      'SELECT asset_id FROM maintenances WHERE id = $1',
      [maintenanceId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    // Kunci baris aset lebih dulu, kemudian baris tiket
    const assetRes = await client.query(
      `SELECT id, kode_aset, status, kondisi
       FROM assets
       WHERE id = $1
       FOR UPDATE`,
      [lookup.asset_id]
    );
    const asset = assetRes.rows[0];
    if (!asset) {
      throw new AppError('Data aset tidak ditemukan.', 404);
    }

    const ticketRes = await client.query(
      `SELECT id, asset_id, sop_ref, status
       FROM maintenances
       WHERE id = $1
       FOR UPDATE`,
      [maintenanceId]
    );
    const ticket = ticketRes.rows[0];
    if (!ticket) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    if (ticket.status !== STATUS_TIKET.DIPROSES) {
      const msg = 'Hanya tiket berstatus Diproses yang dapat diselesaikan.';
      throw new AppError(msg, 409, [msg]);
    }

    const finalSopRef = cleanSop || ticket.sop_ref;
    if (!finalSopRef) {
      const msg = 'Referensi SOP wajib diisi sebelum menyelesaikan tiket.';
      throw new AppError(msg, 422, [msg]);
    }

    // Ambil nomor urut berikutnya dari sequence PostgreSQL di dalam transaksi
    const seqRes = await client.query("SELECT nextval('ba_number_seq')::int AS next_num");
    const noBeritaAcara = formatBeritaAcaraNumber(seqRes.rows[0].next_num);

    let updatedTicket;
    try {
      const updateTicketRes = await client.query(
        `UPDATE maintenances
         SET status = $1,
             catatan_tindakan = $2,
             hasil_kelayakan = $3,
             status_ba = $4,
             no_berita_acara = $5,
             sop_ref = $6,
             updated_at = NOW()
         WHERE id = $7
         RETURNING *`,
        [
          STATUS_TIKET.SELESAI,
          cleanCatatan,
          cleanHasil,
          cleanStatusBa,
          noBeritaAcara,
          finalSopRef,
          maintenanceId,
        ]
      );
      updatedTicket = updateTicketRes.rows[0];
    } catch (err) {
      if (err.code === '23505') {
        throw new AppError('Nomor BA bentrok, silakan coba lagi.', 409, [
          'Nomor BA bentrok, silakan coba lagi.',
        ]);
      }
      throw err;
    }

    // Perbarui status dan kondisi akhir aset sesuai hasil kelayakan
    const nextAssetStatus =
      cleanHasil === HASIL_KELAYAKAN.LAYAK ? STATUS_ASET.TERSEDIA : STATUS_ASET.RUSAK;
    const nextAssetKondisi =
      cleanHasil === HASIL_KELAYAKAN.LAYAK ? cleanKondisiAkhir : KONDISI_ASET.RUSAK_BERAT;

    await client.query(
      `UPDATE assets
       SET status = $1,
           kondisi = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [nextAssetStatus, nextAssetKondisi, asset.id]
    );

    return updatedTicket;
  });
}

/**
 * Memverifikasi dokumen Berita Acara yang berstatus 'Terbit' menjadi 'Terverifikasi'.
 */
async function verifyBa(id, currentUser) {
  if (!currentUser || currentUser.role !== ROLE_USER.ADMIN) {
    throw new AppError('Hanya Admin yang dapat memverifikasi Berita Acara.', 403);
  }

  const maintenanceId = ensurePositiveIntId(id);

  return withTransaction(async (client) => {
    const lookupRes = await client.query(
      'SELECT asset_id FROM maintenances WHERE id = $1',
      [maintenanceId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    // Kunci baris aset lebih dulu, kemudian baris tiket
    await client.query('SELECT id FROM assets WHERE id = $1 FOR UPDATE', [lookup.asset_id]);

    const ticketRes = await client.query(
      `SELECT id, status, status_ba
       FROM maintenances
       WHERE id = $1
       FOR UPDATE`,
      [maintenanceId]
    );
    const ticket = ticketRes.rows[0];
    if (!ticket) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    if (ticket.status !== STATUS_TIKET.SELESAI || ticket.status_ba !== STATUS_BA.TERBIT) {
      throw new AppError(
        'Hanya Berita Acara berstatus Terbit pada tiket Selesai yang dapat diverifikasi.',
        409
      );
    }

    const updateRes = await client.query(
      `UPDATE maintenances
       SET status_ba = $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [STATUS_BA.TERVERIFIKASI, maintenanceId]
    );

    return updateRes.rows[0];
  });
}

/**
 * Menghapus tiket pemeliharaan (Menunggu: pelapor/Admin; Selesai: hanya Admin; Diproses: ditolak).
 * Penghapusan tiket tidak mengubah status aset saat ini.
 */
async function deleteMaintenance(id, currentUser) {
  const maintenanceId = ensurePositiveIntId(id);

  return withTransaction(async (client) => {
    const lookupRes = await client.query(
      'SELECT asset_id FROM maintenances WHERE id = $1',
      [maintenanceId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    // Kunci baris aset lebih dulu, kemudian baris tiket
    await client.query('SELECT id FROM assets WHERE id = $1 FOR UPDATE', [lookup.asset_id]);

    const ticketRes = await client.query(
      `SELECT id, asset_id, pelapor_id, status
       FROM maintenances
       WHERE id = $1
       FOR UPDATE`,
      [maintenanceId]
    );
    const ticket = ticketRes.rows[0];
    if (!ticket) {
      throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
    }

    if (ticket.status === STATUS_TIKET.DIPROSES) {
      throw new AppError(
        'Tiket yang sedang diproses tidak dapat dihapus, selesaikan terlebih dahulu.',
        409
      );
    }

    const isReporter = ticket.pelapor_id === currentUser.id;
    const isAdmin = currentUser.role === ROLE_USER.ADMIN;

    if (ticket.status === STATUS_TIKET.MENUNGGU) {
      if (!isReporter && !isAdmin) {
        throw new AppError('Anda tidak berhak menghapus tiket pemeliharaan ini.', 403);
      }
    } else if (ticket.status === STATUS_TIKET.SELESAI) {
      if (!isAdmin) {
        throw new AppError('Hanya Admin yang dapat menghapus tiket yang sudah selesai.', 403);
      }
    }

    await client.query('DELETE FROM maintenances WHERE id = $1', [maintenanceId]);
    return ticket;
  });
}

/**
 * Mengambil daftar tiket pemeliharaan sesuai cakupan pengguna, filter pencarian,
 * serta ringkasan jumlah tiket per status.
 */
async function listMaintenances(currentUser, { q = '', status = '', jenis = '' } = {}) {
  const isAdmin = currentUser && currentUser.role === ROLE_USER.ADMIN;
  const cleanFilters = {
    q: typeof q === 'string' ? q.trim() : '',
    status: Object.values(STATUS_TIKET).includes(status) ? status : '',
    jenis: Object.values(JENIS_TIKET).includes(jenis) ? jenis : '',
  };

  const conditions = [];
  const params = [];

  if (!isAdmin) {
    params.push(currentUser.id);
    conditions.push(`m.pelapor_id = $${params.length}`);
  }

  if (cleanFilters.q) {
    params.push(`%${cleanFilters.q}%`);
    const idx = params.length;
    conditions.push(`(a.kode_aset ILIKE $${idx} OR a.nama_aset ILIKE $${idx} OR m.deskripsi_kendala ILIKE $${idx})`);
  }

  if (cleanFilters.status) {
    params.push(cleanFilters.status);
    conditions.push(`m.status = $${params.length}`);
  }

  if (cleanFilters.jenis) {
    params.push(cleanFilters.jenis);
    conditions.push(`m.jenis = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Kueri ringkasan jumlah per status mengikuti cakupan akses pengguna (tanpa filter pencarian)
  const countParams = isAdmin ? [] : [currentUser.id];
  const countScopeWhere = isAdmin ? '' : 'WHERE pelapor_id = $1';

  const [listRes, countRes] = await Promise.all([
    query(
      `SELECT
         m.id,
         m.asset_id,
         m.pelapor_id,
         m.pic_admin_id,
         m.jenis,
         m.deskripsi_kendala,
         m.bukti_url,
         m.sop_ref,
         m.no_berita_acara,
         m.status_ba,
         m.catatan_tindakan,
         m.hasil_kelayakan,
         m.status,
         m.created_at,
         m.updated_at,
         a.kode_aset,
         a.nama_aset,
         a.status AS asset_status,
         pelapor.name AS pelapor_name,
         pic.name AS pic_admin_name
       FROM maintenances m
       INNER JOIN assets a ON m.asset_id = a.id
       INNER JOIN users pelapor ON m.pelapor_id = pelapor.id
       LEFT JOIN users pic ON m.pic_admin_id = pic.id
       ${whereClause}
       ORDER BY m.created_at DESC, m.id DESC`,
      params
    ),
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = '${STATUS_TIKET.MENUNGGU}')::int AS menunggu,
         COUNT(*) FILTER (WHERE status = '${STATUS_TIKET.DIPROSES}')::int AS diproses,
         COUNT(*) FILTER (WHERE status = '${STATUS_TIKET.SELESAI}')::int AS selesai
       FROM maintenances
       ${countScopeWhere}`,
      countParams
    ),
  ]);

  const rawCounts = countRes.rows[0] || {};
  const counts = {
    total: rawCounts.total || 0,
    [STATUS_TIKET.MENUNGGU]: rawCounts.menunggu || 0,
    [STATUS_TIKET.DIPROSES]: rawCounts.diproses || 0,
    [STATUS_TIKET.SELESAI]: rawCounts.selesai || 0,
  };

  return {
    maintenances: listRes.rows,
    counts,
    filters: cleanFilters,
  };
}

/**
 * Mengambil detail satu tiket pemeliharaan beserta informasi aset, pelapor, PIC, dan nama SOP.
 */
async function getMaintenanceById(id, currentUser) {
  const maintenanceId = ensurePositiveIntId(id);

  const result = await query(
    `SELECT
       m.id,
       m.asset_id,
       m.pelapor_id,
       m.pic_admin_id,
       m.jenis,
       m.deskripsi_kendala,
       m.bukti_url,
       m.sop_ref,
       m.no_berita_acara,
       m.status_ba,
       m.catatan_tindakan,
       m.hasil_kelayakan,
       m.status,
       m.created_at,
       m.updated_at,
       a.kode_aset,
       a.nama_aset,
       a.status AS asset_status,
       a.kondisi AS asset_kondisi,
       pelapor.name AS pelapor_name,
       pelapor.username AS pelapor_username,
       pic.name AS pic_admin_name
     FROM maintenances m
     INNER JOIN assets a ON m.asset_id = a.id
     INNER JOIN users pelapor ON m.pelapor_id = pelapor.id
     LEFT JOIN users pic ON m.pic_admin_id = pic.id
     WHERE m.id = $1
     LIMIT 1`,
    [maintenanceId]
  );

  const ticket = result.rows[0];
  if (!ticket) {
    throw new AppError('Data tiket pemeliharaan tidak ditemukan.', 404);
  }

  const isReporter = ticket.pelapor_id === currentUser.id;
  const isAdmin = currentUser.role === ROLE_USER.ADMIN;
  if (!isReporter && !isAdmin) {
    throw new AppError('Anda tidak memiliki akses ke tiket pemeliharaan ini.', 403);
  }

  const matchedSop = ticket.sop_ref
    ? SOP_LIST.find((item) => item.kode === ticket.sop_ref) || null
    : null;

  return {
    ...ticket,
    sop_nama: matchedSop ? matchedSop.nama : null,
  };
}

/**
 * Mengecek apakah sebuah aset sedang memiliki tiket terbuka (Menunggu atau Diproses).
 */
async function hasOpenMaintenance(assetId) {
  const res = await query(
    `SELECT id
     FROM maintenances
     WHERE asset_id = $1 AND status IN ($2, $3)
     LIMIT 1`,
    [assetId, STATUS_TIKET.MENUNGGU, STATUS_TIKET.DIPROSES]
  );

  return Boolean(res.rows[0]);
}

/**
 * Mengambil daftar aset yang layak dilaporkan (tidak berstatus Rusak dan
 * tidak memiliki tiket Menunggu/Diproses) diurutkan berdasarkan kode aset.
 */
async function getEligibleAssets() {
  const result = await query(
    `SELECT a.id, a.kode_aset, a.nama_aset, a.status, a.kondisi
     FROM assets a
     WHERE a.status <> $1
       AND NOT EXISTS (
         SELECT 1
         FROM maintenances m
         WHERE m.asset_id = a.id
           AND m.status IN ($2, $3)
       )
     ORDER BY a.kode_aset ASC`,
    [STATUS_ASET.RUSAK, STATUS_TIKET.MENUNGGU, STATUS_TIKET.DIPROSES]
  );

  return result.rows;
}

/**
 * Mengembalikan daftar pilihan Standar Operasional Prosedur (SOP) dari konstanta.
 */
function getSopOptions() {
  return SOP_LIST;
}

module.exports = {
  createMaintenance,
  updateMaintenance,
  startMaintenance,
  completeMaintenance,
  verifyBa,
  deleteMaintenance,
  listMaintenances,
  getMaintenanceById,
  hasOpenMaintenance,
  getEligibleAssets,
  getSopOptions,
};