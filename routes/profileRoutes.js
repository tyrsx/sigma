/**
 * Definisi rute modul Profil Pengguna (/profile).
 * Seluruh rute membutuhkan pengguna dalam keadaan login (requireAuth).
 */

const express = require('express');
const profileController = require('../controllers/profileController');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

router.get('/', requireAuth, profileController.show);
router.post('/update-name', requireAuth, profileController.updateName);
router.post('/change-password', requireAuth, profileController.changePassword);

module.exports = router;