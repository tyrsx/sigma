/**
 * Definisi rute modul Inventaris Aset (/assets).
 * Catatan urutan rute: rute statis /new wajib didaftarkan sebelum parameter dinamis /:id
 * agar Express tidak menganggap kata "new" sebagai nilai ID aset.
 */

const express = require('express');
const assetController = require('../controllers/assetController');
const { requireAuth, requireAdmin } = require('../middlewares/auth');

const router = express.Router();

// Rute baca & detail (dapat diakses oleh seluruh pengguna terautentikasi: Admin & User)
router.get('/', requireAuth, assetController.index);

// Rute tambah aset baru (khusus Admin; ditempatkan sebelum /:id)
router.get('/new', requireAuth, requireAdmin, assetController.showCreateForm);
router.post('/', requireAuth, requireAdmin, assetController.create);

// Rute detail, ubah, dan hapus aset berdasarkan ID
router.get('/:id', requireAuth, assetController.show);
router.get('/:id/edit', requireAuth, requireAdmin, assetController.showEditForm);
router.post('/:id/update', requireAuth, requireAdmin, assetController.update);
router.post('/:id/delete', requireAuth, requireAdmin, assetController.destroy);

module.exports = router;