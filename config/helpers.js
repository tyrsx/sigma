/**
 * Kumpulan fungsi bantu (helper) global untuk pemformatan tampilan di EJS.
 * Disuntikkan ke res.locals pada server.js agar bisa dipanggil langsung dari seluruh view.
 */

const {
  STATUS_ASET,
  STATUS_LOGBOOK,
  STATUS_TIKET,
} = require('./constants');

/**
 * Mengembalikan nama kelas CSS lencana (badge) berdasarkan status aset, logbook, atau tiket.
 */
function statusBadge(status) {
  switch (status) {
    case STATUS_ASET.TERSEDIA:
    case STATUS_TIKET.SELESAI: // Mencakup STATUS_LOGBOOK.SELESAI ('Selesai')
      return 'badge-sigma-success';

    case STATUS_ASET.DIGUNAKAN:
    case STATUS_TIKET.DIPROSES:
    case STATUS_LOGBOOK.AKTIF:
      return 'badge-sigma-info';

    case STATUS_ASET.PEMELIHARAAN:
      return 'badge-sigma-warning';

    case STATUS_TIKET.MENUNGGU:
      return 'badge-sigma-secondary';

    case STATUS_ASET.RUSAK:
      return 'badge-sigma-danger';

    default:
      return 'badge-sigma-secondary';
  }
}

/**
 * Memecah objek Date menjadi komponen tanggal dan waktu pada zona Asia/Jakarta (WIB).
 * Memakai formatToParts agar pemisah waktu selalu titik dua (:) di semua versi Node.js.
 */
function getJakartaDateParts(dateInput) {
  if (!dateInput) return null;

  const parsedDate = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsedDate.getTime())) return null;

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(parsedDate)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  return parts;
}

/**
 * Memformat tanggal dan waktu menjadi "dd/mm/yyyy HH:mm" (WIB).
 * Mengembalikan '-' jika nilai tanggal kosong atau tidak valid.
 */
function formatDateTime(date) {
  const parts = getJakartaDateParts(date);
  if (!parts) return '-';

  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/**
 * Memformat tanggal menjadi "dd/mm/yyyy" (WIB).
 * Mengembalikan '-' jika nilai tanggal kosong atau tidak valid.
 */
function formatDate(date) {
  const parts = getJakartaDateParts(date);
  if (!parts) return '-';

  return `${parts.day}/${parts.month}/${parts.year}`;
}

module.exports = {
  statusBadge,
  formatDateTime,
  formatDate,
};