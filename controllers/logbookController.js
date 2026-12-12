/**
 * Controller untuk menangani seluruh permintaan HTTP modul Logbook Aset:
 * daftar & pemakaian aktif, check-in, detail, ubah keperluan, check-out, dan hapus.
 */

const logbookService = require('../services/logbookService');
const assetService = require('../services/assetService');
const { AppError } = require('../config/errors');
const {
  ROLE_USER,
  STATUS_ASET,
  STATUS_LOGBOOK,
  KONDISI_AKHIR,
} = require('../config/constants');

/**
 * Menangani error bisnis AppError secara seragam untuk rute tampilan GET/POST.
 */
function handleCommonAppError(err, res, fallbackRedirect = '/logbooks', req = null) {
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
 * Menampilkan daftar riwayat logbook dan ringkasan perangkat yang sedang aktif digunakan.
 */
async function index(req, res, next) {
  try {
    const { q, status } = req.query;
    const [{ logbooks, filters }, activeUsage] = await Promise.all([
      logbookService.listLogbooks(req.session.user, { q, status }),
      logbookService.getActiveUsageSummary(req.session.user),
    ]);

    return res.render('logbooks/index', {
      title: 'Logbook Aset',
      logbooks,
      activeUsage,
      filters,
      STATUS_LOGBOOK,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Menampilkan formulir pencatatan peminjaman baru (check-in).
 * Memeriksa status aset jika query ?asset_id diberikan agar pengguna mendapat
 * peringatan bila perangkat sedang tidak tersedia atau tidak ditemukan.
 */
async function showCreateForm(req, res, next) {
  try {
    const isAdmin = req.session.user.role === ROLE_USER.ADMIN;
    const [availableAssets, userOptions] = await Promise.all([
      logbookService.getAvailableAssets(),
      isAdmin ? logbookService.getUserOptions() : Promise.resolve([]),
    ]);

    const rawAssetId = String(req.query.asset_id || '').trim();
    let selectedAssetId = null;
    let warning = null;

    if (rawAssetId) {
      if (!/^[1-9]\d*$/.test(rawAssetId)) {
        warning = 'Aset tidak ditemukan.';
      } else {
        try {
          const asset = await assetService.getAssetById(Number(rawAssetId));
          if (asset.status !== STATUS_ASET.TERSEDIA) {
            warning = `Aset ${asset.kode_aset} tidak tersedia (status saat ini: ${asset.status}), sehingga tidak dapat di-check-in.`;
            selectedAssetId = null;
          } else {
            selectedAssetId = asset.id;
          }
        } catch (assetErr) {
          if (assetErr instanceof AppError && assetErr.status === 404) {
            warning = 'Aset tidak ditemukan.';
            selectedAssetId = null;
          } else {
            throw assetErr;
          }
        }
      }
    }

    return res.render('logbooks/form', {
      title: 'Check-In Peminjaman Aset',
      mode: 'create',
      logbook: {
        asset_id: selectedAssetId || '',
        keperluan: '',
        on_behalf_user_id: req.session.user.id,
      },
      selectedAssetId,
      warning,
      availableAssets,
      userOptions,
      errors: [],
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Memproses pengiriman formulir check-in peminjaman aset.
 */
async function create(req, res, next) {
  try {
    await logbookService.createLogbook(
      {
        assetId: req.body.asset_id,
        keperluan: req.body.keperluan,
        onBehalfUserId: req.body.on_behalf_user_id,
      },
      req.session.user
    );

    req.setFlash('success', 'Check-in berhasil. Status aset kini Digunakan.');
    return res.redirect('/logbooks');
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const isAdmin = req.session.user.role === ROLE_USER.ADMIN;
        const [availableAssets, userOptions] = await Promise.all([
          logbookService.getAvailableAssets(),
          isAdmin ? logbookService.getUserOptions() : Promise.resolve([]),
        ]);

        return res.status(422).render('logbooks/form', {
          title: 'Check-In Peminjaman Aset',
          mode: 'create',
          logbook: {
            asset_id: req.body.asset_id || '',
            keperluan: typeof req.body.keperluan === 'string' ? req.body.keperluan : '',
            on_behalf_user_id: req.body.on_behalf_user_id || req.session.user.id,
          },
          availableAssets,
          userOptions,
          errors: err.details.length > 0 ? err.details : [err.message],
        });
      } catch (loadErr) {
        return next(loadErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/logbooks', req);
    }

    return next(err);
  }
}

/**
 * Menampilkan detail satu catatan logbook peminjaman.
 */
async function show(req, res, next) {
  try {
    const logbook = await logbookService.getLogbookById(req.params.id, req.session.user);

    return res.render('logbooks/show', {
      title: `Detail Logbook #${logbook.id}`,
      logbook,
      STATUS_LOGBOOK,
      KONDISI_AKHIR,
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/logbooks', req);
    }
    return next(err);
  }
}

/**
 * Menampilkan formulir ubah keperluan untuk logbook yang masih berstatus Aktif.
 */
async function showEditForm(req, res, next) {
  try {
    const logbook = await logbookService.getLogbookById(req.params.id, req.session.user);

    if (logbook.status !== STATUS_LOGBOOK.AKTIF) {
      req.setFlash('error', 'Logbook yang sudah selesai tidak dapat diubah.');
      return res.redirect(`/logbooks/${logbook.id}`);
    }

    return res.render('logbooks/form', {
      title: `Ubah Logbook #${logbook.id}`,
      mode: 'edit',
      logbook,
      availableAssets: [],
      userOptions: [],
      errors: [],
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/logbooks', req);
    }
    return next(err);
  }
}

/**
 * Memproses pembaruan keterangan keperluan pada logbook Aktif.
 */
async function update(req, res, next) {
  try {
    const updated = await logbookService.updateLogbook(
      req.params.id,
      { keperluan: req.body.keperluan },
      req.session.user
    );

    req.setFlash('success', 'Keperluan logbook berhasil diperbarui.');
    return res.redirect(`/logbooks/${updated.id}`);
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const existingLogbook = await logbookService.getLogbookById(
          req.params.id,
          req.session.user
        );

        return res.status(422).render('logbooks/form', {
          title: `Ubah Logbook #${existingLogbook.id}`,
          mode: 'edit',
          logbook: {
            ...existingLogbook,
            keperluan: typeof req.body.keperluan === 'string' ? req.body.keperluan : existingLogbook.keperluan,
          },
          availableAssets: [],
          userOptions: [],
          errors: err.details.length > 0 ? err.details : [err.message],
        });
      } catch (fetchErr) {
        if (fetchErr instanceof AppError) {
          return handleCommonAppError(fetchErr, res, '/logbooks', req);
        }
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/logbooks', req);
    }

    return next(err);
  }
}

/**
 * Menampilkan formulir pengembalian aset (check-out) untuk logbook yang berstatus Aktif.
 */
async function showCheckoutForm(req, res, next) {
  try {
    const logbook = await logbookService.getLogbookById(req.params.id, req.session.user);

    if (logbook.status !== STATUS_LOGBOOK.AKTIF) {
      req.setFlash('error', 'Logbook ini sudah berstatus Selesai.');
      return res.redirect(`/logbooks/${logbook.id}`);
    }

    return res.render('logbooks/checkout', {
      title: `Check-Out Aset ${logbook.kode_aset}`,
      logbook,
      formData: {
        kondisi_akhir: KONDISI_AKHIR.NORMAL,
        catatan_kembali: '',
      },
      errors: [],
      KONDISI_AKHIR,
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/logbooks', req);
    }
    return next(err);
  }
}

/**
 * Memproses penyelesaian peminjaman aset (check-out) dan mengarahkan ke form laporan
 * kendala apabila kondisi akhir perangkat dilaporkan 'Ada Kendala'.
 */
async function checkout(req, res, next) {
  try {
    const { redirectToMaintenance, assetId } = await logbookService.completeLogbook(
      req.params.id,
      {
        kondisiAkhir: req.body.kondisi_akhir,
        catatanKembali: req.body.catatan_kembali,
      },
      req.session.user
    );

    if (redirectToMaintenance) {
      req.setFlash('info', 'Check-out dicatat. Silakan laporkan kendala aset.');
      return res.redirect(`/maintenances/new?asset_id=${assetId}`);
    }

    req.setFlash('success', 'Check-out berhasil. Aset kembali Tersedia.');
    return res.redirect('/logbooks');
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const logbook = await logbookService.getLogbookById(req.params.id, req.session.user);

        return res.status(422).render('logbooks/checkout', {
          title: `Check-Out Aset ${logbook.kode_aset}`,
          logbook,
          formData: {
            kondisi_akhir: typeof req.body.kondisi_akhir === 'string' ? req.body.kondisi_akhir : '',
            catatan_kembali: typeof req.body.catatan_kembali === 'string' ? req.body.catatan_kembali : '',
          },
          errors: err.details.length > 0 ? err.details : [err.message],
          KONDISI_AKHIR,
        });
      } catch (fetchErr) {
        if (fetchErr instanceof AppError) {
          return handleCommonAppError(fetchErr, res, '/logbooks', req);
        }
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/logbooks', req);
    }

    return next(err);
  }
}

/**
 * Membatalkan logbook aktif atau menghapus riwayat logbook selesai (khusus Admin).
 */
async function destroy(req, res, next) {
  try {
    const deleted = await logbookService.deleteLogbook(req.params.id, req.session.user);

    if (deleted.status === STATUS_LOGBOOK.AKTIF) {
      req.setFlash('success', 'Logbook aktif dibatalkan dan status aset kembali Tersedia.');
    } else {
      req.setFlash('success', 'Riwayat logbook berhasil dihapus.');
    }

    return res.redirect('/logbooks');
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/logbooks', req);
    }
    return next(err);
  }
}

module.exports = {
  index,
  showCreateForm,
  create,
  show,
  showEditForm,
  update,
  showCheckoutForm,
  checkout,
  destroy,
};