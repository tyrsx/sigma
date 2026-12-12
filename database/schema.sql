-- ============================================================================
-- SKEMA DATABASE SIGMA (Sistem Inventaris, Governance, dan Manajemen Aset)
-- Target DBMS: PostgreSQL 18
-- Catatan: Kolom updated_at pada tabel dikelola eksplisit dari layer aplikasi
-- saat operasi UPDATE (tanpa trigger database) agar perubahan mudah dilacak.
-- ============================================================================

-- Hapus objek lama terlebih dahulu agar skrip ini aman dijalankan ulang (idempotent)
DROP TABLE IF EXISTS session CASCADE;
DROP TABLE IF EXISTS maintenances CASCADE;
DROP TABLE IF EXISTS logbooks CASCADE;
DROP TABLE IF EXISTS assets CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP SEQUENCE IF EXISTS ba_number_seq CASCADE;

-- 1. Tabel pengguna sistem (Admin PIC Laboratorium dan User Peminjam/Pelapor)
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'user'
    CONSTRAINT chk_users_role CHECK (role IN ('admin', 'user')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel master inventaris aset infrastruktur TI
CREATE TABLE assets (
  id SERIAL PRIMARY KEY,
  kode_aset VARCHAR(30) NOT NULL UNIQUE
    CONSTRAINT chk_assets_kode_format CHECK (kode_aset ~ '^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2,3}$'),
  nama_aset VARCHAR(150) NOT NULL,
  kategori VARCHAR(30) NOT NULL
    CONSTRAINT chk_assets_kategori CHECK (kategori IN ('hardware', 'networking_tools')),
  spesifikasi TEXT NULL,
  kondisi VARCHAR(20) NOT NULL DEFAULT 'Baik'
    CONSTRAINT chk_assets_kondisi CHECK (kondisi IN ('Baik', 'Rusak Ringan', 'Rusak Berat')),
  status VARCHAR(20) NOT NULL DEFAULT 'Tersedia'
    CONSTRAINT chk_assets_status CHECK (status IN ('Tersedia', 'Digunakan', 'Pemeliharaan', 'Rusak')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel pencatatan peminjaman dan pengembalian aset (Logbook)
CREATE TABLE logbooks (
  id SERIAL PRIMARY KEY,
  asset_id INT NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  waktu_mulai TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  waktu_selesai TIMESTAMPTZ NULL,
  keperluan TEXT NOT NULL,
  kondisi_akhir VARCHAR(20) NULL
    CONSTRAINT chk_logbooks_kondisi_akhir CHECK (kondisi_akhir IN ('Normal', 'Ada Kendala')),
  catatan_kembali TEXT NULL,
  status VARCHAR(15) NOT NULL DEFAULT 'Aktif'
    CONSTRAINT chk_logbooks_status CHECK (status IN ('Aktif', 'Selesai')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Menjamin data pengembalian lengkap saat status logbook ditutup menjadi Selesai
  CONSTRAINT chk_logbooks_selesai_lengkap CHECK (
    status <> 'Selesai'
    OR (waktu_selesai IS NOT NULL AND kondisi_akhir IS NOT NULL)
  )
);

-- Mencegah satu aset dipinjam dalam dua logbook aktif secara bersamaan
CREATE UNIQUE INDEX idx_logbooks_single_active_asset
  ON logbooks (asset_id)
  WHERE status = 'Aktif';

-- Index pendukung percepatan join dan riwayat per aset atau per pengguna
CREATE INDEX idx_logbooks_asset_id ON logbooks (asset_id);
CREATE INDEX idx_logbooks_user_id ON logbooks (user_id);

-- 4. Tabel tiket pemeliharaan aset dan penerbitan Berita Acara (BA)
CREATE TABLE maintenances (
  id SERIAL PRIMARY KEY,
  asset_id INT NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  pelapor_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  pic_admin_id INT NULL REFERENCES users(id) ON DELETE SET NULL,
  jenis VARCHAR(15) NOT NULL
    CONSTRAINT chk_maintenances_jenis CHECK (jenis IN ('Rutin', 'Temuan')),
  deskripsi_kendala TEXT NOT NULL,
  bukti_url TEXT NULL,
  sop_ref VARCHAR(100) NULL,
  no_berita_acara VARCHAR(50) NULL UNIQUE,
  status_ba VARCHAR(20) NULL
    CONSTRAINT chk_maintenances_status_ba CHECK (status_ba IN ('Draft', 'Terbit', 'Terverifikasi')),
  catatan_tindakan TEXT NULL,
  hasil_kelayakan VARCHAR(20) NULL
    CONSTRAINT chk_maintenances_hasil_kelayakan CHECK (hasil_kelayakan IN ('Layak', 'Tidak Layak')),
  status VARCHAR(15) NOT NULL DEFAULT 'Menunggu'
    CONSTRAINT chk_maintenances_status CHECK (status IN ('Menunggu', 'Diproses', 'Selesai')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Menjamin tiket yang sudah diproses atau selesai wajib merujuk kode SOP
  CONSTRAINT chk_maintenances_sop_wajib CHECK (
    status = 'Menunggu' OR sop_ref IS NOT NULL
  ),
  -- Menjamin dokumen Berita Acara terisi lengkap saat tiket ditutup menjadi Selesai
  CONSTRAINT chk_maintenances_selesai_lengkap CHECK (
    status <> 'Selesai'
    OR (
      no_berita_acara IS NOT NULL
      AND status_ba IS NOT NULL
      AND hasil_kelayakan IS NOT NULL
      AND catatan_tindakan IS NOT NULL
      AND status_ba IN ('Terbit', 'Terverifikasi')
    )
  )
);

-- Mencegah satu aset memiliki lebih dari satu tiket pemeliharaan terbuka secara bersamaan
CREATE UNIQUE INDEX idx_maintenances_single_open_asset
  ON maintenances (asset_id)
  WHERE status IN ('Menunggu', 'Diproses');

-- Index pendukung percepatan pencarian tiket berdasarkan aset, pelapor, dan PIC admin
CREATE INDEX idx_maintenances_asset_id ON maintenances (asset_id);
CREATE INDEX idx_maintenances_pelapor_id ON maintenances (pelapor_id);
CREATE INDEX idx_maintenances_pic_admin_id ON maintenances (pic_admin_id);

-- 5. Sequence penomoran urut Berita Acara otomatis (format BA/RT/001/XII/2026)
CREATE SEQUENCE ba_number_seq
  START WITH 1
  INCREMENT BY 1
  MINVALUE 1
  NO MAXVALUE
  CACHE 1;

-- 6. Tabel penyimpanan sesi HTTP untuk pustaka connect-pg-simple
CREATE TABLE session (
  sid VARCHAR NOT NULL PRIMARY KEY,
  sess JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);

-- Index untuk mempercepat pembersihan sesi kedaluwarsa oleh connect-pg-simple
CREATE INDEX idx_session_expire ON session (expire);