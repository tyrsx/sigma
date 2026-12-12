/**
 * Kumpulan fungsi bantu (helper) global untuk pemformatan tampilan di EJS.
 * Disuntikkan ke res.locals pada server.js agar bisa dipanggil langsung dari seluruh view.
 */

const {
  STATUS_ASET,
  STATUS_LOGBOOK,
  STATUS_TIKET,
  STATUS_BA,
  HASIL_KELAYAKAN,
} = require('./constants');

/**
 * Mengembalikan nama kelas CSS lencana (badge) berdasarkan status aset, logbook,
 * tiket pemeliharaan, status Berita Acara, maupun hasil kelayakan.
 */
function statusBadge(status) {
  switch (status) {
    case STATUS_ASET.TERSEDIA:
    case STATUS_TIKET.SELESAI: // Mencakup STATUS_LOGBOOK.SELESAI ('Selesai')
    case STATUS_BA.TERVERIFIKASI:
    case HASIL_KELAYAKAN.LAYAK:
      return 'badge-sigma-success';

    case STATUS_ASET.DIGUNAKAN:
    case STATUS_TIKET.DIPROSES:
    case STATUS_LOGBOOK.AKTIF:
    case STATUS_BA.TERBIT:
      return 'badge-sigma-info';

    case STATUS_ASET.PEMELIHARAAN:
      return 'badge-sigma-warning';

    case STATUS_TIKET.MENUNGGU:
    case STATUS_BA.DRAFT:
      return 'badge-sigma-secondary';

    case STATUS_ASET.RUSAK:
    case HASIL_KELAYAKAN.TIDAK_LAYAK:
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

/**
 * Mengubah durasi dalam satuan detik menjadi teks bahasa Indonesia yang mudah dibaca,
 * misalnya "2 jam 15 menit", "35 menit", atau "kurang dari 1 menit".
 */
function formatDuration(detik) {
  if (detik === null || detik === undefined || Number.isNaN(Number(detik))) {
    return '-';
  }

  const totalSeconds = Math.max(0, Math.floor(Number(detik)));
  const totalMinutes = Math.floor(totalSeconds / 60);

  if (totalMinutes < 1) {
    return 'kurang dari 1 menit';
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} menit`;
  }

  if (minutes === 0) {
    return `${hours} jam`;
  }

  return `${hours} jam ${minutes} menit`;
}

module.exports = {
  statusBadge,
  formatDateTime,
  formatDate,
  formatDuration,
};