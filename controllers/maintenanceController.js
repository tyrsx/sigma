/**
 * Controller untuk menangani seluruh permintaan HTTP modul Pemeliharaan Aset:
 * daftar tiket, pembuatan laporan, ubah tiket menunggu, proses tiket (SOP),
 * penyelesaian tiket + Berita Acara, verifikasi BA, dan penghapusan tiket.
 */

const maintenanceService = require('../services/maintenanceService');
const assetService = require('../services/assetService');
const { AppError } = require('../config/errors');
const {
  STATUS_ASET,
  KONDISI_ASET,
  KONDISI_ASET_INPUT,
  JENIS_TIKET,
  STATUS_TIKET,
  STATUS_BA,
  HASIL_KELAYAKAN,
} = require('../config/constants');

/**
 * Menangani error bisnis AppError secara seragam untuk rute modul pemeliharaan.
 */
function handleCommonAppError(err, res, fallbackRedirect = '/maintenances', req = null) {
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
 * Menampilkan daftar tiket pemeliharaan beserta filter dan ringkasan jumlah per status.
 */
async function index(req, res, next) {
  try {
    const { q, status, jenis } = req.query;
    const { maintenances, counts, filters } = await maintenanceService.listMaintenances(
      req.session.user,
      { q, status, jenis }
    );

    return res.render('maintenances/index', {
      title: 'Pemeliharaan Aset',
      maintenances,
      counts,
      filters,
      STATUS_TIKET,
      JENIS_TIKET,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Menampilkan formulir pelaporan kendala atau pembuatan tiket pemeliharaan rutin.
 * Memeriksa query ?asset_id jika berasal dari halaman detail aset atau check-out berkendala.
 */
async function showCreateForm(req, res, next) {
  try {
    const eligibleAssets = await maintenanceService.getEligibleAssets();
    const rawAssetId = String(req.query.asset_id || '').trim();

    let selectedAssetId = null;
    let warning = null;

    if (rawAssetId) {
      if (!/^[1-9]\d*$/.test(rawAssetId)) {
        warning = 'Parameter aset tidak valid.';
      } else {
        try {
          const asset = await assetService.getAssetById(Number(rawAssetId));
          const hasOpenTicket = await maintenanceService.hasOpenMaintenance(asset.id);

          if (asset.status === STATUS_ASET.RUSAK) {
            warning = `Aset ${asset.kode_aset} berstatus Rusak sehingga tidak dapat dilaporkan lagi.`;
            selectedAssetId = null;
          } else if (hasOpenTicket) {
            warning = `Aset ${asset.kode_aset} sudah memiliki tiket pemeliharaan yang sedang berjalan.`;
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

    return res.render('maintenances/form', {
      title: 'Buat Laporan Pemeliharaan',
      mode: 'create',
      maintenance: {
        asset_id: selectedAssetId || '',
        jenis: JENIS_TIKET.TEMUAN,
        deskripsi_kendala: '',
        bukti_url: '',
      },
      selectedAssetId,
      warning,
      eligibleAssets,
      errors: [],
      JENIS_TIKET,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Memproses pengiriman formulir pelaporan pemeliharaan baru.
 */
async function create(req, res, next) {
  try {
    await maintenanceService.createMaintenance(
      {
        assetId: req.body.asset_id,
        jenis: req.body.jenis,
        deskripsiKendala: req.body.deskripsi_kendala,
        buktiUrl: req.body.bukti_url,
      },
      req.session.user
    );

    req.setFlash('success', 'Laporan berhasil dibuat dan menunggu diproses.');
    return res.redirect('/maintenances');
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const eligibleAssets = await maintenanceService.getEligibleAssets();
        const rawAssetId = String(req.body.asset_id || '').trim();
        const preservedAssetId = /^[1-9]\d*$/.test(rawAssetId) ? Number(rawAssetId) : null;

        return res.status(422).render('maintenances/form', {
          title: 'Buat Laporan Pemeliharaan',
          mode: 'create',
          maintenance: {
            asset_id: preservedAssetId || '',
            jenis: typeof req.body.jenis === 'string' ? req.body.jenis : JENIS_TIKET.TEMUAN,
            deskripsi_kendala:
              typeof req.body.deskripsi_kendala === 'string' ? req.body.deskripsi_kendala : '',
            bukti_url: typeof req.body.bukti_url === 'string' ? req.body.bukti_url : '',
          },
          selectedAssetId: preservedAssetId,
          warning: null,
          eligibleAssets,
          errors: err.details.length > 0 ? err.details : [err.message],
          JENIS_TIKET,
        });
      } catch (loadErr) {
        return next(loadErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }

    return next(err);
  }
}

/**
 * Menampilkan halaman detail tiket pemeliharaan dan Berita Acara jika sudah selesai.
 */
async function show(req, res, next) {
  try {
    const maintenance = await maintenanceService.getMaintenanceById(
      req.params.id,
      req.session.user
    );

    return res.render('maintenances/show', {
      title: `Detail Tiket #${maintenance.id}`,
      maintenance,
      STATUS_TIKET,
      JENIS_TIKET,
      STATUS_BA,
      HASIL_KELAYAKAN,
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }
    return next(err);
  }
}

/**
 * Menampilkan formulir ubah laporan untuk tiket yang masih berstatus Menunggu.
 */
async function showEditForm(req, res, next) {
  try {
    const maintenance = await maintenanceService.getMaintenanceById(
      req.params.id,
      req.session.user
    );

    if (maintenance.status !== STATUS_TIKET.MENUNGGU) {
      req.setFlash('error', 'Tiket yang sudah diproses atau selesai tidak dapat diubah.');
      return res.redirect(`/maintenances/${maintenance.id}`);
    }

    return res.render('maintenances/form', {
      title: `Ubah Tiket #${maintenance.id}`,
      mode: 'edit',
      maintenance,
      selectedAssetId: maintenance.asset_id,
      warning: null,
      eligibleAssets: [],
      errors: [],
      JENIS_TIKET,
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }
    return next(err);
  }
}

/**
 * Memproses pembaruan deskripsi kendala dan bukti pada tiket berstatus Menunggu.
 */
async function update(req, res, next) {
  try {
    const updated = await maintenanceService.updateMaintenance(
      req.params.id,
      {
        deskripsiKendala: req.body.deskripsi_kendala,
        buktiUrl: req.body.bukti_url,
      },
      req.session.user
    );

    req.setFlash('success', 'Laporan pemeliharaan berhasil diperbarui.');
    return res.redirect(`/maintenances/${updated.id}`);
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const existingTicket = await maintenanceService.getMaintenanceById(
          req.params.id,
          req.session.user
        );

        return res.status(422).render('maintenances/form', {
          title: `Ubah Tiket #${existingTicket.id}`,
          mode: 'edit',
          maintenance: {
            ...existingTicket,
            deskripsi_kendala:
              typeof req.body.deskripsi_kendala === 'string'
                ? req.body.deskripsi_kendala
                : existingTicket.deskripsi_kendala,
            bukti_url:
              typeof req.body.bukti_url === 'string'
                ? req.body.bukti_url
                : existingTicket.bukti_url,
          },
          selectedAssetId: existingTicket.asset_id,
          warning: null,
          eligibleAssets: [],
          errors: err.details.length > 0 ? err.details : [err.message],
          JENIS_TIKET,
        });
      } catch (fetchErr) {
        if (fetchErr instanceof AppError) {
          return handleCommonAppError(fetchErr, res, '/maintenances', req);
        }
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }

    return next(err);
  }
}

/**
 * Menghapus tiket pemeliharaan sesuai aturan status dan peran pengguna.
 */
async function destroy(req, res, next) {
  try {
    await maintenanceService.deleteMaintenance(req.params.id, req.session.user);
    req.setFlash('success', 'Tiket pemeliharaan berhasil dihapus.');
    return res.redirect('/maintenances');
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }
    return next(err);
  }
}

/**
 * Menampilkan formulir pemrosesan tiket oleh Admin (memilih referensi SOP).
 */
async function showProcessForm(req, res, next) {
  try {
    const maintenance = await maintenanceService.getMaintenanceById(
      req.params.id,
      req.session.user
    );

    if (maintenance.status !== STATUS_TIKET.MENUNGGU) {
      req.setFlash('error', 'Hanya tiket berstatus Menunggu yang dapat diproses.');
      return res.redirect(`/maintenances/${maintenance.id}`);
    }

    return res.render('maintenances/process', {
      title: `Proses Tiket #${maintenance.id}`,
      maintenance,
      sopOptions: maintenanceService.getSopOptions(),
      formData: { sop_ref: '' },
      errors: [],
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }
    return next(err);
  }
}

/**
 * Memproses tiket Menunggu menjadi Diproses oleh Admin dan mengubah status aset ke Pemeliharaan.
 */
async function process(req, res, next) {
  try {
    const updated = await maintenanceService.startMaintenance(
      req.params.id,
      { sopRef: req.body.sop_ref },
      req.session.user
    );

    req.setFlash('success', 'Tiket diproses. Status aset kini Pemeliharaan.');
    return res.redirect(`/maintenances/${updated.id}`);
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const maintenance = await maintenanceService.getMaintenanceById(
          req.params.id,
          req.session.user
        );

        return res.status(422).render('maintenances/process', {
          title: `Proses Tiket #${maintenance.id}`,
          maintenance,
          sopOptions: maintenanceService.getSopOptions(),
          formData: {
            sop_ref: typeof req.body.sop_ref === 'string' ? req.body.sop_ref : '',
          },
          errors: err.details.length > 0 ? err.details : [err.message],
        });
      } catch (fetchErr) {
        if (fetchErr instanceof AppError) {
          return handleCommonAppError(fetchErr, res, '/maintenances', req);
        }
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }

    return next(err);
  }
}

/**
 * Menampilkan formulir penyelesaian tiket oleh Admin untuk menerbitkan Berita Acara.
 */
async function showCompleteForm(req, res, next) {
  try {
    const maintenance = await maintenanceService.getMaintenanceById(
      req.params.id,
      req.session.user
    );

    if (maintenance.status !== STATUS_TIKET.DIPROSES) {
      req.setFlash('error', 'Hanya tiket berstatus Diproses yang dapat diselesaikan.');
      return res.redirect(`/maintenances/${maintenance.id}`);
    }

    return res.render('maintenances/complete', {
      title: `Selesaikan Tiket #${maintenance.id}`,
      maintenance,
      sopOptions: maintenanceService.getSopOptions(),
      KONDISI_ASET_INPUT,
      HASIL_KELAYAKAN,
      STATUS_BA,
      formData: {
        sop_ref: maintenance.sop_ref || '',
        catatan_tindakan: '',
        hasil_kelayakan: HASIL_KELAYAKAN.LAYAK,
        kondisi_akhir: KONDISI_ASET.BAIK,
        status_ba: STATUS_BA.TERBIT,
      },
      errors: [],
    });
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }
    return next(err);
  }
}

/**
 * Memproses penyelesaian tiket pemeliharaan dan penerbitan nomor Berita Acara otomatis.
 */
async function complete(req, res, next) {
  try {
    const completed = await maintenanceService.completeMaintenance(
      req.params.id,
      {
        catatanTindakan: req.body.catatan_tindakan,
        hasilKelayakan: req.body.hasil_kelayakan,
        kondisiAkhir: req.body.kondisi_akhir,
        statusBa: req.body.status_ba,
        sopRef: req.body.sop_ref,
      },
      req.session.user
    );

    req.setFlash('success', `Tiket selesai. Nomor BA: ${completed.no_berita_acara}.`);
    return res.redirect(`/maintenances/${completed.id}`);
  } catch (err) {
    if (err instanceof AppError && [400, 409, 422].includes(err.status)) {
      try {
        const maintenance = await maintenanceService.getMaintenanceById(
          req.params.id,
          req.session.user
        );

        return res.status(422).render('maintenances/complete', {
          title: `Selesaikan Tiket #${maintenance.id}`,
          maintenance,
          sopOptions: maintenanceService.getSopOptions(),
          KONDISI_ASET_INPUT,
          HASIL_KELAYAKAN,
          STATUS_BA,
          formData: {
            sop_ref: typeof req.body.sop_ref === 'string' ? req.body.sop_ref : maintenance.sop_ref || '',
            catatan_tindakan:
              typeof req.body.catatan_tindakan === 'string' ? req.body.catatan_tindakan : '',
            hasil_kelayakan:
              typeof req.body.hasil_kelayakan === 'string' ? req.body.hasil_kelayakan : '',
            kondisi_akhir:
              typeof req.body.kondisi_akhir === 'string' ? req.body.kondisi_akhir : '',
            status_ba: typeof req.body.status_ba === 'string' ? req.body.status_ba : '',
          },
          errors: err.details.length > 0 ? err.details : [err.message],
        });
      } catch (fetchErr) {
        if (fetchErr instanceof AppError) {
          return handleCommonAppError(fetchErr, res, '/maintenances', req);
        }
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      return handleCommonAppError(err, res, '/maintenances', req);
    }

    return next(err);
  }
}

/**
 * Memverifikasi Berita Acara yang berstatus Terbit menjadi Terverifikasi (khusus Admin).
 */
async function verifyBa(req, res, next) {
  try {
    const verified = await maintenanceService.verifyBa(req.params.id, req.session.user);
    req.setFlash('success', 'BA diverifikasi.');
    return res.redirect(`/maintenances/${verified.id}`);
  } catch (err) {
    if (err instanceof AppError) {
      return handleCommonAppError(err, res, `/maintenances/${req.params.id}`, req);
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
  destroy,
  showProcessForm,
  process,
  showCompleteForm,
  complete,
  verifyBa,
};