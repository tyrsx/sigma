/**
 * Middleware pesan notifikasi sekali tampil (flash message).
 * Menyimpan pesan sementara di dalam sesi saat redirect, lalu memindahkannya
 * ke res.locals.flash pada request berikutnya dan langsung menghapusnya dari sesi.
 */

const ALLOWED_FLASH_TYPES = new Set(['success', 'error', 'info']);

function flashMiddleware(req, res, next) {
  // Pasang helper req.setFlash agar controller/middleware mudah mengirim notifikasi
  req.setFlash = (type, message) => {
    if (!req.session) return;

    const normalizedType = ALLOWED_FLASH_TYPES.has(type) ? type : 'info';
    req.session.flash = {
      type: normalizedType,
      message: String(message || ''),
    };
  };

  // Pindahkan flash dari sesi ke view lokal lalu hapus agar tidak muncul dua kali
  if (req.session && req.session.flash) {
    res.locals.flash = req.session.flash;
    delete req.session.flash;
  } else {
    res.locals.flash = undefined;
  }

  next();
}

module.exports = flashMiddleware;