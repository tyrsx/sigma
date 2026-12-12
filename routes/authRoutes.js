/**
 * Definisi rute autentikasi pengguna (/login dan /logout).
 */

const express = require('express');
const authController = require('../controllers/authController');
const { requireAuth, requireGuest } = require('../middlewares/auth');

const router = express.Router();

router.get('/login', requireGuest, authController.showLogin);
router.post('/login', requireGuest, authController.login);
router.post('/logout', requireAuth, authController.logout);

module.exports = router;