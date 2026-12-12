/**
 * Middleware proteksi Cross-Site Request Forgery (CSRF).
 * Membuat token acak per sesi dan memverifikasi input tersembunyi _csrf
 * pada setiap request yang mengubah state (POST, PUT, PATCH, DELETE).
 */

const crypto = require('crypto');

const PROTECTED_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function csrfMiddleware(req, res, next) {
  if (!req.session) {
    return next(new Error('Middleware session harus dijalankan sebelum middleware CSRF.'));
  }

  // Buat token CSRF 32 byte (64 karakter hex) jika sesi belum memilikinya
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  // Sediakan token ke seluruh template EJS lewat res.locals.csrfToken
  res.locals.csrfToken = req.session.csrfToken;

  // Metode baca seperti GET dan HEAD tidak perlu divalidasi tokennya
  if (!PROTECTED_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  const submittedToken = req.body && typeof req.body._csrf === 'string' ? req.body._csrf : '';
  const sessionToken = req.session.csrfToken;

  const submittedBuffer = Buffer.from(submittedToken, 'utf8');
  const sessionBuffer = Buffer.from(sessionToken, 'utf8');

  // crypto.timingSafeEqual mewajibkan panjang kedua buffer sama persis
  const isValid =
    submittedBuffer.length === sessionBuffer.length &&
    crypto.timingSafeEqual(submittedBuffer, sessionBuffer);

  if (!isValid) {
    return res.status(403).render('errors/403', {
      title: '403 Akses Ditolak',
      message: 'Sesi formulir tidak valid, silakan muat ulang halaman',
    });
  }

  return next();
}

module.exports = csrfMiddleware;