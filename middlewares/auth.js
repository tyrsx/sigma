/**
 * Middleware autentikasi dan otorisasi berbasis role (RBAC) untuk rute SIGMA.
 */

const { ROLE_USER } = require('../config/constants');

/**
 * Memastikan pengguna sudah login sebelum mengakses halaman internal.
 */
function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    req.setFlash('error', 'Silakan login terlebih dahulu.');
    return res.redirect('/login');
  }

  return next();
}

/**
 * Memastikan halaman (seperti /login) hanya diakses oleh pengguna yang belum login.
 */
function requireGuest(req, res, next) {
  if (req.session && req.session.user) {
    return res.redirect('/dashboard');
  }

  return next();
}

/**
 * Membatasi akses rute tertentu hanya untuk pengguna dengan role admin.
 */
function requireAdmin(req, res, next) {
  if (!req.session || !req.session.user || req.session.user.role !== ROLE_USER.ADMIN) {
    return res.status(403).render('errors/403', {
      title: '403 Akses Ditolak',
      message: 'Anda tidak memiliki akses ke halaman ini',
    });
  }

  return next();
}

module.exports = {
  requireAuth,
  requireGuest,
  requireAdmin,
};