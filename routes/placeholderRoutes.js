/**
 * Rute sementara (placeholder) untuk modul yang dikerjakan pada Langkah 6.
 * Catatan: Rute placeholder ini akan diganti dengan rute modul asli di Langkah 6,
 * dan rute /uji-akses-admin akan dihapus pada Langkah 6.
 */

const express = require('express');
const { requireAuth, requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/profile', requireAuth, (req, res) => {
  res.render('errors/coming-soon', { title: 'Profil Saya' });
});

// Rute pengujian sementara untuk memverifikasi middleware RBAC requireAdmin
router.get('/uji-akses-admin', requireAuth, requireAdmin, (req, res) => {
  res.send('Akses admin OK');
});

module.exports = router;