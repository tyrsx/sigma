/**
 * Pusat penggabungan seluruh rute aplikasi SIGMA.
 * Seluruh rute placeholder telah dibersihkan dan digantikan oleh modul lengkap.
 */

const express = require('express');
const authRoutes = require('./authRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const assetRoutes = require('./assetRoutes');
const logbookRoutes = require('./logbookRoutes');
const maintenanceRoutes = require('./maintenanceRoutes');
const profileRoutes = require('./profileRoutes');

const router = express.Router();

// Arahkan halaman akar (/) sesuai status login pengguna
router.get('/', (req, res) => {
  if (req.session && req.session.user) {
    return res.redirect('/dashboard');
  }

  return res.redirect('/login');
});

router.use('/', authRoutes);
router.use('/', dashboardRoutes);
router.use('/assets', assetRoutes);
router.use('/logbooks', logbookRoutes);
router.use('/maintenances', maintenanceRoutes);
router.use('/profile', profileRoutes);

module.exports = router;