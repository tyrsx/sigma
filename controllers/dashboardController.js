/**
 * Controller untuk menampilkan halaman Dashboard sesuai peran pengguna (Admin atau User).
 * Mengirimkan objek chartData berisi data grafik donat dan batang khusus untuk Admin.
 */

const dashboardService = require('../services/dashboardService');
const { ROLE_USER, STATUS_ASET } = require('../config/constants');

/**
 * Merender halaman utama Dashboard setelah login.
 */
async function index(req, res, next) {
  try {
    const currentUser = req.session.user;
    const isAdmin = currentUser && currentUser.role === ROLE_USER.ADMIN;

    if (isAdmin) {
      const data = await dashboardService.getAdminDashboard();

      const chartData = {
        donut: {
          labels: [
            STATUS_ASET.TERSEDIA,
            STATUS_ASET.DIGUNAKAN,
            STATUS_ASET.PEMELIHARAAN,
            STATUS_ASET.RUSAK,
          ],
          values: [
            data.assetCounts[STATUS_ASET.TERSEDIA],
            data.assetCounts[STATUS_ASET.DIGUNAKAN],
            data.assetCounts[STATUS_ASET.PEMELIHARAAN],
            data.assetCounts[STATUS_ASET.RUSAK],
          ],
        },
        bar: {
          labels: data.usageLast7Days.map((item) => item.tanggal),
          values: data.usageLast7Days.map((item) => item.jumlah),
        },
      };

      return res.render('dashboard/index', {
        title: 'Dashboard',
        data,
        chartData,
      });
    }

    const data = await dashboardService.getUserDashboard(currentUser.id);

    return res.render('dashboard/index', {
      title: 'Dashboard',
      data,
      chartData: null,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  index,
};