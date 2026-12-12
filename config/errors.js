/**
 * Kelas error khusus aplikasi SIGMA untuk membedakan kesalahan bisnis/validasi
 * (misalnya 400, 404, 422) dari kesalahan teknis server tak terduga (500).
 */

class AppError extends Error {
  constructor(message, status = 400, details = []) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.details = Array.isArray(details) ? details : [];
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = {
  AppError,
};