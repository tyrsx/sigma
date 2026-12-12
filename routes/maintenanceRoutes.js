/**
 * Definisi rute modul Pemeliharaan Aset (/maintenances).
 * Rute statis /new didaftarkan sebelum /:id agar tidak terbaca sebagai ID tiket.
 * Tindakan pemrosesan, penyelesaian, dan verifikasi Berita Acara dibatasi untuk Admin.
 */

const express = require('express');
const maintenanceController = require('../controllers/maintenanceController');
const { requireAuth, requireAdmin } = require('../middlewares/auth');

const router = express.Router();

// Rute laporan & tampilan umum (semua pengguna terautentikasi)
router.get('/', requireAuth, maintenanceController.index);
router.get('/new', requireAuth, maintenanceController.showCreateForm);
router.post('/', requireAuth, maintenanceController.create);

router.get('/:id', requireAuth, maintenanceController.show);
router.get('/:id/edit', requireAuth, maintenanceController.showEditForm);
router.post('/:id/update', requireAuth, maintenanceController.update);
router.post('/:id/delete', requireAuth, maintenanceController.destroy);

// Rute tindak lanjut teknis dan Berita Acara (khusus Admin)
router.get('/:id/process', requireAuth, requireAdmin, maintenanceController.showProcessForm);
router.post('/:id/process', requireAuth, requireAdmin, maintenanceController.process);
router.get('/:id/complete', requireAuth, requireAdmin, maintenanceController.showCompleteForm);
router.post('/:id/complete', requireAuth, requireAdmin, maintenanceController.complete);
router.post('/:id/verify-ba', requireAuth, requireAdmin, maintenanceController.verifyBa);

module.exports = router;