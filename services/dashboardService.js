/**
 * Layer service untuk agregasi data halaman Dashboard SIGMA.
 * Menyediakan metrik inventaris, tren peminjaman 7 hari terakhir, daftar perhatian,
 * dan aktivitas terkini secara terpisah untuk peran Admin maupun User biasa.
 */

const { query } = require('../config/db');
const { AppError } = require('../config/errors');
const {
  STATUS_ASET,
  STATUS_LOGBOOK,
  STATUS_TIKET,
} = require('../config/constants');

const DISPLAY_TIMEZONE = 'Asia/Jakarta';

/**
 * Memvalidasi ID numerik bulat positif pengguna.
 */
function ensurePositiveIntId(rawId, notFoundMessage = 'Pengguna tidak ditemukan.') {
  const trimmed = String(rawId ?? '').trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new AppError(notFoundMessage, 404);
  }
  return Number(trimmed);
}

/**
 * Mengambil seluruh data ringkasan dan grafik untuk Dashboard Admin.
 */
async function getAdminDashboard() {
  const [
    assetCountsRes,
    usage7DaysRes,
    tiketMenungguRes,
    logbookLamaRes,
    recentActivityRes,
  ] = await Promise.all([
    // 1. Jumlah aset per status dan total keseluruhan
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

    // 2. Tren jumlah logbook dimulai dalam 7 hari terakhir (zona waktu Asia/Jakarta)
    query(
      `WITH days AS (
         SELECT generate_series(
           (NOW() AT TIME ZONE $1)::date - INTERVAL '6 days',
           (NOW() AT TIME ZONE $1)::date,
           INTERVAL '1 day'
         )::date AS hari
       )
       SELECT
         TO_CHAR(d.hari, 'DD/MM') AS tanggal,
         COUNT(l.id)::int AS jumlah
       FROM days d
       LEFT JOIN logbooks l
         ON (l.waktu_mulai AT TIME ZONE $1)::date = d.hari
       GROUP BY d.hari
       ORDER BY d.hari ASC`,
      [DISPLAY_TIMEZONE]
    ),

    // 3. Maksimal 5 tiket Menunggu terlama yang membutuhkan tindak lanjut
    query(
      `SELECT
         m.id,
         a.kode_aset,
         a.nama_aset,
         m.jenis,
         m.created_at
       FROM maintenances m
       INNER JOIN assets a ON m.asset_id = a.id
       WHERE m.status = $1
       ORDER BY m.created_at ASC, m.id ASC
       LIMIT 5`,
      [STATUS_TIKET.MENUNGGU]
    ),

    // 4. Logbook Aktif yang berjalan lebih dari 24 jam
    query(
      `SELECT
         l.id,
         a.kode_aset,
         a.nama_aset,
         u.name AS nama_pengguna,
         u.name AS user_name,
         l.waktu_mulai,
         GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - l.waktu_mulai))))::int AS durasi_detik
       FROM logbooks l
       INNER JOIN assets a ON l.asset_id = a.id
       INNER JOIN users u ON l.user_id = u.id
       WHERE l.status = $1
         AND l.waktu_mulai < NOW() - INTERVAL '24 hours'
       ORDER BY l.waktu_mulai ASC, l.id ASC`,
      [STATUS_LOGBOOK.AKTIF]
    ),

    // 5. Gabungan 5 aktivitas terbaru dari logbook check-in dan laporan tiket
    query(
      `SELECT *
       FROM (
         SELECT
           'Logbook'::text AS jenis,
           (u.name || ' check-in ' || a.kode_aset) AS teks,
           l.waktu_mulai AS waktu,
           ('/logbooks/' || l.id) AS url
         FROM logbooks l
         INNER JOIN users u ON l.user_id = u.id
         INNER JOIN assets a ON l.asset_id = a.id

         UNION ALL

         SELECT
           'Tiket'::text AS jenis,
           (u.name || ' melaporkan ' || a.kode_aset || ' (' || m.jenis || ')') AS teks,
           m.created_at AS waktu,
           ('/maintenances/' || m.id) AS url
         FROM maintenances m
         INNER JOIN users u ON m.pelapor_id = u.id
         INNER JOIN assets a ON m.asset_id = a.id
       ) aktivitas
       ORDER BY aktivitas.waktu DESC
       LIMIT 5`
    ),
  ]);

  const rawCounts = assetCountsRes.rows[0] || {};
  const assetCounts = {
    [STATUS_ASET.TERSEDIA]: rawCounts.tersedia || 0,
    [STATUS_ASET.DIGUNAKAN]: rawCounts.digunakan || 0,
    [STATUS_ASET.PEMELIHARAAN]: rawCounts.pemeliharaan || 0,
    [STATUS_ASET.RUSAK]: rawCounts.rusak || 0,
    total: rawCounts.total || 0,
  };

  return {
    assetCounts,
    usageLast7Days: usage7DaysRes.rows,
    attention: {
      tiketMenunggu: tiketMenungguRes.rows,
      logbookLama: logbookLamaRes.rows,
    },
    recentActivity: recentActivityRes.rows,
  };
}

/**
 * Mengambil ringkasan data pribadi dan ketersediaan perangkat untuk Dashboard User.
 */
async function getUserDashboard(userId) {
  const parsedUserId = ensurePositiveIntId(userId);

  const [
    activeLogbooksRes,
    ticketCountsRes,
    availableAssetsRes,
    recentLogbooksRes,
    recentTicketsRes,
  ] = await Promise.all([
    // 1. Jumlah logbook Aktif milik pengguna
    query(
      `SELECT COUNT(*)::int AS total
       FROM logbooks
       WHERE user_id = $1 AND status = $2`,
      [parsedUserId, STATUS_LOGBOOK.AKTIF]
    ),

    // 2. Jumlah tiket milik pengguna per status (Menunggu, Diproses, Selesai)
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status = $2)::int AS menunggu,
         COUNT(*) FILTER (WHERE status = $3)::int AS diproses,
         COUNT(*) FILTER (WHERE status = $4)::int AS selesai
       FROM maintenances
       WHERE pelapor_id = $1`,
      [
        parsedUserId,
        STATUS_TIKET.MENUNGGU,
        STATUS_TIKET.DIPROSES,
        STATUS_TIKET.SELESAI,
      ]
    ),

    // 3. Jumlah aset laboratorium yang sedang Tersedia untuk dipakai
    query(
      `SELECT COUNT(*)::int AS total
       FROM assets
       WHERE status = $1`,
      [STATUS_ASET.TERSEDIA]
    ),

    // 4. 5 catatan logbook terbaru milik pengguna
    query(
      `SELECT
         l.id,
         a.kode_aset,
         a.nama_aset,
         l.status,
         l.waktu_mulai
       FROM logbooks l
       INNER JOIN assets a ON l.asset_id = a.id
       WHERE l.user_id = $1
       ORDER BY l.waktu_mulai DESC, l.id DESC
       LIMIT 5`,
      [parsedUserId]
    ),

    // 5. 5 tiket pemeliharaan terbaru yang dilaporkan oleh pengguna
    query(
      `SELECT
         m.id,
         a.kode_aset,
         a.nama_aset,
         m.jenis,
         m.status,
         m.created_at
       FROM maintenances m
       INNER JOIN assets a ON m.asset_id = a.id
       WHERE m.pelapor_id = $1
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 5`,
      [parsedUserId]
    ),
  ]);

  const rawTicketCounts = ticketCountsRes.rows[0] || {};

  return {
    activeLogbooks: activeLogbooksRes.rows[0] ? activeLogbooksRes.rows[0].total : 0,
    ticketCounts: {
      [STATUS_TIKET.MENUNGGU]: rawTicketCounts.menunggu || 0,
      [STATUS_TIKET.DIPROSES]: rawTicketCounts.diproses || 0,
      [STATUS_TIKET.SELESAI]: rawTicketCounts.selesai || 0,
    },
    availableAssets: availableAssetsRes.rows[0] ? availableAssetsRes.rows[0].total : 0,
    recentLogbooks: recentLogbooksRes.rows,
    recentTickets: recentTicketsRes.rows,
  };
}

module.exports = {
  getAdminDashboard,
  getUserDashboard,
};