/**
 * Controller untuk menangani tampilan halaman login, proses autentikasi masuk,
 * dan pengakhiran sesi keluar (logout).
 */

const authService = require('../services/authService');

/**
 * Memvalidasi bahwa URL tujuan setelah login adalah path internal yang aman
 * (mencegah open redirect dan pengalihan berulang ke /login atau /logout).
 */
  function isSafeReturnTo(url) {
    if (typeof url !== 'string') return false;
    if (!url.startsWith('/')) return false;
    if (url.startsWith('//') || url.startsWith('/\\')) return false;
    if (url.includes('://')) return false;
    if (/[\x00-\x1F\x7F]/.test(url)) return false;

    const pathname = url.split('?')[0].split('#')[0];
    if (pathname === '/login' || pathname === '/logout') return false;

    return true;
  }

/**
 * Menampilkan halaman form login mandiri (tanpa layout navbar/sidebar).
 */
function showLogin(req, res) {
  // Jika pengguna baru saja logout, tampilkan pesan informasi keluar
  if (req.query.keluar === '1' && !res.locals.flash) {
    res.locals.flash = {
      type: 'info',
      message: 'Anda telah keluar.',
    };
  }

  return res.render('auth/login', {
    title: 'Masuk',
    error: null,
    oldInput: { username: '' },
  });
}

/**
 * Memproses pengiriman form login, memvalidasi kredensial, dan membuat sesi baru.
 */
async function login(req, res, next) {
  try {
    const rawUsername = typeof req.body.username === 'string' ? req.body.username : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const trimmedUsername = rawUsername.trim();

    if (!trimmedUsername || !password) {
      return res.status(401).render('auth/login', {
        title: 'Masuk',
        error: 'Username dan password wajib diisi.',
        oldInput: { username: trimmedUsername },
      });
    }

    const user = await authService.authenticate(trimmedUsername, password);

    if (!user) {
      // Gunakan pesan umum agar tidak membocorkan apakah username atau password yang keliru
      return res.status(401).render('auth/login', {
        title: 'Masuk',
        error: 'Username atau password salah.',
        oldInput: { username: trimmedUsername },
      });
    }

    // Simpan nilai returnTo ke variabel lokal sebelum sesi diregenerasi
    const rawReturnTo = req.session ? req.session.returnTo : null;
    if (req.session) {
      delete req.session.returnTo;
    }

    return req.session.regenerate((regenErr) => {
      if (regenErr) {
        return next(regenErr);
      }

      req.session.user = {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
      };

      const redirectTarget = isSafeReturnTo(rawReturnTo) ? rawReturnTo : '/dashboard';

      return req.session.save((saveErr) => {
        if (saveErr) {
          return next(saveErr);
        }
        return res.redirect(redirectTarget);
      });
    });

    // Regenerasi ID sesi setelah login berhasil untuk mencegah serangan session fixation
    return req.session.regenerate((regenErr) => {
      if (regenErr) {
        return next(regenErr);
      }

      req.session.user = {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
      };

      req.setFlash('success', `Selamat datang, ${user.name}.`);

      // Pastikan data sesi tersimpan ke PostgreSQL sebelum mengarahkan browser
      return req.session.save((saveErr) => {
        if (saveErr) {
          return next(saveErr);
        }

        return res.redirect('/dashboard');
      });
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Menghancurkan sesi aktif di server, menghapus cookie sesi, dan mengarahkan ke halaman login.
 */
function logout(req, res, next) {
  req.session.destroy((err) => {
    if (err) {
      return next(err);
    }

    res.clearCookie('sigma.sid');
    return res.redirect('/login?keluar=1');
  });
}

module.exports = {
  showLogin,
  login,
  logout,
};