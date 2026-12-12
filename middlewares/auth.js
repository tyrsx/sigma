/**
 * Middleware autentikasi dan otorisasi berbasis role (RBAC) untuk rute SIGMA.
 */

const { ROLE_USER } = require('../config/constants');

/**
 * Memastikan pengguna sudah login sebelum mengakses rute terproteksi.
 * Menyimpan URL tujuan (khusus metode GET) ke sesi agar pengguna dapat
 * dikembalikan ke halaman tersebut setelah berhasil login.
 */
function requireAuth(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }

  // Simpan URL tujuan hanya untuk permintaan GET yang bukan halaman login/logout
  if (req.session && req.method === 'GET') {
    const targetUrl = typeof req.originalUrl === 'string' ? req.originalUrl : '';
    const pathname = targetUrl.split('?')[0].split('#')[0];

    if (
      targetUrl.startsWith('/') &&
      !targetUrl.startsWith('//') &&
      !targetUrl.startsWith('/\\') &&
      !targetUrl.includes('://') &&
      !/[\x00-\x1F\x7F]/.test(targetUrl) &&
      pathname !== '/login' &&
      pathname !== '/logout'
    ) {
      req.session.returnTo = targetUrl;
      return req.session.save((err) => {
        if (err) {
          return next(err);
        }
        return res.redirect('/login');
      });
    }
  }

  return res.redirect('/login');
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