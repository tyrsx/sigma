/**
 * Mengisi data awal (seeding) ke database SIGMA di dalam transaksi yang diberikan.
 * Dipanggil oleh database/init.js setelah struktur tabel selesai dibuat.
 */

const bcrypt = require('bcryptjs');
const {
  ROLE_USER,
  STATUS_ASET,
  KATEGORI_ASET,
  KONDISI_ASET,
  STATUS_LOGBOOK,
  KONDISI_AKHIR,
  JENIS_TIKET,
  STATUS_TIKET,
  STATUS_BA,
  HASIL_KELAYAKAN,
} = require('../config/constants');

async function seed(client) {
  const SALT_ROUNDS = 10;

  // 1. Seed pengguna awal (Admin sebagai PIC dan User sebagai peminjam/pelapor)
  const adminPasswordHash = await bcrypt.hash('admin123', SALT_ROUNDS);
  const userPasswordHash = await bcrypt.hash('user123', SALT_ROUNDS);

  const usersResult = await client.query(
    `INSERT INTO users (name, username, password_hash, role)
     VALUES
       ($1, $2, $3, $4),
       ($5, $6, $7, $8)
     RETURNING id, username`,
    [
      'Admin',
      'admin',
      adminPasswordHash,
      ROLE_USER.ADMIN,
      'User',
      'user',
      userPasswordHash,
      ROLE_USER.USER,
    ]
  );

  const userMap = {};
  for (const row of usersResult.rows) {
    userMap[row.username] = row.id;
  }

  // 2. Seed 10 aset inventaris ruang laboratorium infrastruktur TI
  const assetsData = [
    {
      kode_aset: 'HW-PC-01',
      nama_aset: 'PC Workstation Lab 1',
      kategori: KATEGORI_ASET.HARDWARE,
      spesifikasi: 'Intel Core i7-13700, RAM 32 GB DDR5, NVMe SSD 1 TB, Dual Boot Linux & Windows',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
    {
      kode_aset: 'HW-PC-04',
      nama_aset: 'PC Workstation Lab 4',
      kategori: KATEGORI_ASET.HARDWARE,
      spesifikasi: 'Intel Core i7-13700, RAM 32 GB DDR5, NVMe SSD 1 TB, Dual Boot Linux & Windows',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
    {
      kode_aset: 'HW-LPT-01',
      nama_aset: 'Laptop Praktikum',
      kategori: KATEGORI_ASET.HARDWARE,
      spesifikasi: 'Intel Core i5-1240P, RAM 16 GB, SSD 512 GB, Layar 14 inci FHD',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.DIGUNAKAN,
    },
    {
      kode_aset: 'HW-PRJ-01',
      nama_aset: 'Proyektor Ruang Lab',
      kategori: KATEGORI_ASET.HARDWARE,
      spesifikasi: 'Epson EB-X51 XGA 3800 Lumens, Input HDMI & VGA',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
    {
      kode_aset: 'HW-SRV-01',
      nama_aset: 'Server Rack 1U',
      kategori: KATEGORI_ASET.HARDWARE,
      spesifikasi: 'Dual Intel Xeon Silver, RAM 128 GB ECC, Storage SAS 4 TB RAID 10',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
    {
      kode_aset: 'NET-SW-01',
      nama_aset: 'Switch Managed 24 Port',
      kategori: KATEGORI_ASET.NETWORKING_TOOLS,
      spesifikasi: 'Cisco Catalyst 2960-X 24-Port Gigabit Ethernet + 4 Port SFP',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
    {
      kode_aset: 'NET-RTR-01',
      nama_aset: 'Router MikroTik',
      kategori: KATEGORI_ASET.NETWORKING_TOOLS,
      spesifikasi: 'MikroTik RB4011iGS+RM 10-Port Gigabit + 1 Port SFP+ 10Gbps',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
    {
      kode_aset: 'NET-AP-01',
      nama_aset: 'Access Point Dual Band',
      kategori: KATEGORI_ASET.NETWORKING_TOOLS,
      spesifikasi: 'Ubiquiti UniFi U6 Pro Wi-Fi 6 Dual-Band PoE',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.PEMELIHARAAN,
    },
    {
      kode_aset: 'NET-TST-01',
      nama_aset: 'LAN Tester',
      kategori: KATEGORI_ASET.NETWORKING_TOOLS,
      spesifikasi: 'Noyafa NF-8209 Network Cable Tester & PoE Detector',
      kondisi: KONDISI_ASET.RUSAK_BERAT,
      status: STATUS_ASET.RUSAK,
    },
    {
      kode_aset: 'NET-CRP-01',
      nama_aset: 'Crimping Tool Kit',
      kategori: KATEGORI_ASET.NETWORKING_TOOLS,
      spesifikasi: 'Tang Crimping RJ45/RJ11 Ratchet + Punch Down Tool + Cable Stripper',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
  ];

  const assetMap = {};
  for (const item of assetsData) {
    const res = await client.query(
      `INSERT INTO assets (kode_aset, nama_aset, kategori, spesifikasi, kondisi, status)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, kode_aset`,
      [item.kode_aset, item.nama_aset, item.kategori, item.spesifikasi, item.kondisi, item.status]
    );
    assetMap[res.rows[0].kode_aset] = res.rows[0].id;
  }

  // 3. Seed logbook peminjaman (1 aktif untuk HW-LPT-01, 1 selesai untuk HW-PC-01)
  await client.query(
    `INSERT INTO logbooks (
       asset_id, user_id, waktu_mulai, waktu_selesai, keperluan, kondisi_akhir, catatan_kembali, status
     )
     VALUES
       (
         $1, $2, NOW() - INTERVAL '2 hours', NULL,
         $3, NULL, NULL, $4
       ),
       (
         $5, $6, NOW() - INTERVAL '1 day' - INTERVAL '2 hours', NOW() - INTERVAL '1 day',
         $7, $8, $9, $10
       )`,
    [
      assetMap['HW-LPT-01'],
      userMap['user'],
      'Praktikum jaringan',
      STATUS_LOGBOOK.AKTIF,
      assetMap['HW-PC-01'],
      userMap['user'],
      'Praktikum jaringan',
      KONDISI_AKHIR.NORMAL,
      'Dikembalikan dalam kondisi baik',
      STATUS_LOGBOOK.SELESAI,
    ]
  );

  // 4. Seed 4 tiket pemeliharaan (Menunggu, Diproses, dan 2 Selesai lengkap dengan BA)
  await client.query(
    `INSERT INTO maintenances (
       asset_id, pelapor_id, pic_admin_id, jenis, deskripsi_kendala,
       bukti_url, sop_ref, no_berita_acara, status_ba, catatan_tindakan,
       hasil_kelayakan, status
     )
     VALUES
       ($1, $2, NULL, $3, $4, NULL, NULL, NULL, NULL, NULL, NULL, $5),
       ($6, $7, $8, $9, $10, NULL, $11, NULL, NULL, NULL, NULL, $12),
       ($13, $14, $15, $16, $17, NULL, $18, $19, $20, $21, $22, $23),
       ($24, $25, $26, $27, $28, NULL, $29, $30, $31, $32, $33, $34)`,
    [
      // Tiket (a): NET-SW-01 - Menunggu
      assetMap['NET-SW-01'],
      userMap['user'],
      JENIS_TIKET.TEMUAN,
      'Satu port tidak menyala',
      STATUS_TIKET.MENUNGGU,

      // Tiket (b): NET-AP-01 - Diproses
      assetMap['NET-AP-01'],
      userMap['user'],
      userMap['admin'],
      JENIS_TIKET.TEMUAN,
      'Sinyal Wi-Fi sering terputus',
      'SOP-RT-02',
      STATUS_TIKET.DIPROSES,

      // Tiket (c): HW-PRJ-01 - Selesai (Layak, Terverifikasi)
      assetMap['HW-PRJ-01'],
      userMap['admin'],
      userMap['admin'],
      JENIS_TIKET.RUTIN,
      'Pemeriksaan dan perawatan berkala proyektor ruang laboratorium',
      'SOP-RT-01',
      'BA/RT/001/XII/2026',
      STATUS_BA.TERVERIFIKASI,
      'Pembersihan filter dan uji proyeksi',
      HASIL_KELAYAKAN.LAYAK,
      STATUS_TIKET.SELESAI,

      // Tiket (d): NET-TST-01 - Selesai (Tidak Layak, Terbit)
      assetMap['NET-TST-01'],
      userMap['user'],
      userMap['admin'],
      JENIS_TIKET.TEMUAN,
      'Perangkat tidak merespons saat pengujian kontinuitas kabel LAN',
      'SOP-RT-05',
      'BA/RT/002/XII/2026',
      STATUS_BA.TERBIT,
      'Modul remote tidak menyala, diajukan penggantian',
      HASIL_KELAYAKAN.TIDAK_LAYAK,
      STATUS_TIKET.SELESAI,
    ]
  );

  // 5. Sinkronkan sequence nomor BA ke angka 2 agar penerbitan BA otomatis berikutnya menjadi 003
  await client.query(`SELECT setval('ba_number_seq', 2, true)`);
}

module.exports = {
  seed,
};