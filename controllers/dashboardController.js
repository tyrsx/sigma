/**
 * Controller halaman utama Dashboard SIGMA.
 * Catatan: Ringkasan statistik aset, logbook aktif, dan grafik pemeliharaan
 * akan ditambahkan pada Langkah 6.
 */

function index(req, res) {
  return res.render('dashboard/index', {
    title: 'Dashboard',
  });
}

module.exports = {
  index,
};