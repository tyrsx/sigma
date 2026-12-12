/**
 * Definisi rute modul Logbook Aset (/logbooks).
 * Seluruh rute mewajibkan pengguna sudah login (requireAuth), dan rute statis /new
 * ditempatkan sebelum parameter dinamis /:id agar tidak tertangkap sebagai ID.
 */

const express = require('express');
const logbookController = require('../controllers/logbookController');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

router.get('/', requireAuth, logbookController.index);
router.get('/new', requireAuth, logbookController.showCreateForm);
router.post('/', requireAuth, logbookController.create);

router.get('/:id', requireAuth, logbookController.show);
router.get('/:id/edit', requireAuth, logbookController.showEditForm);
router.post('/:id/update', requireAuth, logbookController.update);
router.get('/:id/checkout', requireAuth, logbookController.showCheckoutForm);
router.post('/:id/checkout', requireAuth, logbookController.checkout);
router.post('/:id/delete', requireAuth, logbookController.destroy);

module.exports = router;