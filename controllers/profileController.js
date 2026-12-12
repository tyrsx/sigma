/**
 * Controller untuk menangani halaman Profil Pengguna, pembaruan nama,
 * serta penggantian kata sandi dengan rotasi ID sesi.
 */

const profileService = require('../services/profileService');
const { AppError } = require('../config/errors');

/**
 * Menangani error AppError umum (404/403) secara konsisten.
 */
function handleCommonAppError(err, res, fallbackRedirect = '/profile', req = null) {
  if (err.status === 404) {
    return res.status(404).render('errors/404', {
      title: '404 Halaman Tidak Ditemukan',
      message: err.message,
    });
  }

  if (err.status === 403) {
    return res.status(403).render('errors/403', {
      title: '403 Akses Ditolak',
      message: err.message,
    });
  }

  if (req && typeof req.setFlash === 'function') {
    req.setFlash('error', err.message);
  }
  return res.redirect(fallbackRedirect);
}

/**
 * Menampilkan halaman profil pengguna yang sedang masuk.
 */
async function show(req, res, next) {
  try {
    const profile = await profileService.getProfile(req.session.user.id);

    return res.render('profile/index', {
      title: 'Profil Saya',
      profile,
      nameForm: { name: profile.name },
      nameErrors: [],
      passwordErrors: [],
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/dashboard', req);
    }
    return next(err);
  }
}

/**
 * Memproses pembaruan nama pengguna dan menyinkronkannya ke dalam sesi aktif.
 */
async function updateName(req, res, next) {
  try {
    const updatedUser = await profileService.updateName(
      req.session.user.id,
      req.body.name
    );

    req.session.user.name = updatedUser.name;
    return req.session.save((saveErr) => {
      if (saveErr) {
        return next(saveErr);
      }

      req.setFlash('success', 'Nama berhasil diperbarui.');
      return res.redirect('/profile');
    });
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const profile = await profileService.getProfile(req.session.user.id);
        return res.status(422).render('profile/index', {
          title: 'Profil Saya',
          profile,
          nameForm: {
            name: typeof req.body.name === 'string' ? req.body.name : profile.name,
          },
          nameErrors: err.details.length > 0 ? err.details : [err.message],
          passwordErrors: [],
        });
      } catch (fetchErr) {
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/profile', req);
    }

    return next(err);
  }
}

/**
 * Memproses penggantian password pengguna dan membuat ID sesi baru (session regeneration).
 */
async function changePassword(req, res, next) {
  try {
    const currentSessionId = req.sessionID || req.session.id;

    await profileService.changePassword(
      req.session.user.id,
      {
        oldPassword: req.body.old_password ?? req.body.oldPassword,
        newPassword: req.body.new_password ?? req.body.newPassword,
        confirmPassword: req.body.confirm_password ?? req.body.confirmPassword,
      },
      currentSessionId
    );

    const preservedUser = { ...req.session.user };

    return req.session.regenerate((regenErr) => {
      if (regenErr) {
        return next(regenErr);
      }

      req.session.user = preservedUser;
      req.setFlash('success', 'Password berhasil diubah.');

      return req.session.save((saveErr) => {
        if (saveErr) {
          return next(saveErr);
        }
        return res.redirect('/profile');
      });
    });
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const profile = await profileService.getProfile(req.session.user.id);
        return res.status(422).render('profile/index', {
          title: 'Profil Saya',
          profile,
          nameForm: { name: profile.name },
          nameErrors: [],
          passwordErrors: err.details.length > 0 ? err.details : [err.message],
        });
      } catch (fetchErr) {
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/profile', req);
    }

    return next(err);
  }
}

module.exports = {
  show,
  updateName,
  changePassword,
};