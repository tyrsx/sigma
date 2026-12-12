/**
 * Rute sementara (placeholder) untuk modul yang dikerjakan pada Langkah 5 dan Langkah 6.
 * Catatan: Rute placeholder ini akan diganti dengan rute modul asli di Langkah 5-6,
 * dan rute /uji-akses-admin akan dihapus pada Langkah 6.
 */

const express = require('express');
const { requireAuth, requireAdmin } = require('../middlewares/auth');

const router = express.Router();

// Placeholder sementara untuk pengalihan setelah check-out dengan kendala; akan diganti di langkah 5
router.get('/maintenances/new', requireAuth, (req, res) => {
  res.render('errors/coming-soon', { title: 'Laporan Kendala' });
});

router.get('/maintenances', requireAuth, (req, res) => {
  res.render('errors/coming-soon', { title: 'Pemeliharaan Aset' });
});

router.get('/profile', requireAuth, (req, res) => {
  res.render('errors/coming-soon', { title: 'Profil Saya' });
});

// Rute pengujian sementara untuk memverifikasi middleware RBAC requireAdmin
router.get('/uji-akses-admin', requireAuth, requireAdmin, (req, res) => {
  res.send('Akses admin OK');
});

module.exports = router;