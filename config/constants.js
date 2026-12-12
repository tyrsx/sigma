/**
 * Satu sumber kebenaran (single source of truth) untuk seluruh nilai enum,
 * status alur kerja, aturan format kode, dan daftar SOP di aplikasi SIGMA.
 * Tujuannya mencegah salah ketik string literal di layer controller, service, maupun view.
 */

const ROLE_USER = Object.freeze({
  ADMIN: 'admin',
  USER: 'user',
});

const STATUS_ASET = Object.freeze({
  TERSEDIA: 'Tersedia',
  DIGUNAKAN: 'Digunakan',
  PEMELIHARAAN: 'Pemeliharaan',
  RUSAK: 'Rusak',
});

const KATEGORI_ASET = Object.freeze({
  HARDWARE: 'hardware',
  NETWORKING_TOOLS: 'networking_tools',
});

// Label ramah pengguna untuk menampilkan nilai kategori database di antarmuka EJS
const KATEGORI_ASET_LABELS = Object.freeze({
  [KATEGORI_ASET.HARDWARE]: 'Hardware',
  [KATEGORI_ASET.NETWORKING_TOOLS]: 'Networking & Tools',
});

const KONDISI_ASET = Object.freeze({
  BAIK: 'Baik',
  RUSAK_RINGAN: 'Rusak Ringan',
  RUSAK_BERAT: 'Rusak Berat',
});

// Pola format baku kode aset (contoh: HW-PC-01, NET-SW-01)
const KODE_ASET_REGEX = /^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2,3}$/;

// Pilihan kondisi aset yang diizinkan saat input atau edit melalui form inventaris
const KONDISI_ASET_INPUT = Object.freeze([
  KONDISI_ASET.BAIK,
  KONDISI_ASET.RUSAK_RINGAN,
]);

const STATUS_LOGBOOK = Object.freeze({
  AKTIF: 'Aktif',
  SELESAI: 'Selesai',
});

const KONDISI_AKHIR = Object.freeze({
  NORMAL: 'Normal',
  ADA_KENDALA: 'Ada Kendala',
});

const JENIS_TIKET = Object.freeze({
  RUTIN: 'Rutin',
  TEMUAN: 'Temuan',
});

const STATUS_TIKET = Object.freeze({
  MENUNGGU: 'Menunggu',
  DIPROSES: 'Diproses',
  SELESAI: 'Selesai',
});

const STATUS_BA = Object.freeze({
  DRAFT: 'Draft',
  TERBIT: 'Terbit',
  TERVERIFIKASI: 'Terverifikasi',
});

const HASIL_KELAYAKAN = Object.freeze({
  LAYAK: 'Layak',
  TIDAK_LAYAK: 'Tidak Layak',
});

// Daftar contoh Standar Operasional Prosedur (SOP) tata kelola pemeliharaan laboratorium.
// Catatan: Daftar SOP ini merupakan contoh untuk keperluan simulasi tata kelola di SIGMA.
const SOP_LIST = Object.freeze([
  Object.freeze({
    kode: 'SOP-RT-01',
    nama: 'Pemeriksaan Rutin Perangkat Keras',
  }),
  Object.freeze({
    kode: 'SOP-RT-02',
    nama: 'Pemeliharaan Perangkat Jaringan',
  }),
  Object.freeze({
    kode: 'SOP-RT-03',
    nama: 'Penanganan Kendala Daya dan Kabel',
  }),
  Object.freeze({
    kode: 'SOP-RT-04',
    nama: 'Pembersihan dan Perawatan Fisik Perangkat',
  }),
  Object.freeze({
    kode: 'SOP-RT-05',
    nama: 'Penanganan Aset Rusak Permanen',
  }),
]);

// Kumpulan array nilai valid untuk mempermudah validasi input dan iterasi dropdown di EJS
const ENUM_VALUES = Object.freeze({
  ROLE_USER: Object.values(ROLE_USER),
  STATUS_ASET: Object.values(STATUS_ASET),
  KATEGORI_ASET: Object.values(KATEGORI_ASET),
  KONDISI_ASET: Object.values(KONDISI_ASET),
  KONDISI_ASET_INPUT,
  STATUS_LOGBOOK: Object.values(STATUS_LOGBOOK),
  KONDISI_AKHIR: Object.values(KONDISI_AKHIR),
  JENIS_TIKET: Object.values(JENIS_TIKET),
  STATUS_TIKET: Object.values(STATUS_TIKET),
  STATUS_BA: Object.values(STATUS_BA),
  HASIL_KELAYAKAN: Object.values(HASIL_KELAYAKAN),
  SOP_KODES: SOP_LIST.map((item) => item.kode),
});

module.exports = {
  ROLE_USER,
  STATUS_ASET,
  KATEGORI_ASET,
  KATEGORI_ASET_LABELS,
  KONDISI_ASET,
  KODE_ASET_REGEX,
  KONDISI_ASET_INPUT,
  STATUS_LOGBOOK,
  KONDISI_AKHIR,
  JENIS_TIKET,
  STATUS_TIKET,
  STATUS_BA,
  HASIL_KELAYAKAN,
  SOP_LIST,
  ENUM_VALUES,
};