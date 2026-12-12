/**
 * Definisi rute halaman Dashboard SIGMA.
 */

const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

router.get('/dashboard', requireAuth, dashboardController.index);

module.exports = router; 