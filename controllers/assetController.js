/**
 * Controller untuk menangani seluruh alur HTTP modul Inventaris Aset:
 * daftar + filter aset, detail + QR Code, serta tambah/ubah/hapus aset oleh Admin.
 */

const assetService = require('../services/assetService');
const { AppError } = require('../config/errors');
const {
  STATUS_ASET,
  KATEGORI_ASET,
  KATEGORI_ASET_LABELS,
  KONDISI_ASET,
  KONDISI_ASET_INPUT,
} = require('../config/constants');

/**
 * Memvalidasi parameter :id agar dipastikan berupa bilangan bulat positif.
 * Melempar AppError 404 jika format ID tidak valid.
 */
function parsePositiveIntId(rawId) {
  const trimmed = String(rawId || '').trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new AppError('Data aset tidak ditemukan.', 404);
  }
  return Number(trimmed);
}

/**
 * Menampilkan halaman utama daftar inventaris aset beserta pencarian, filter, dan ringkasan status.
 */
async function index(req, res, next) {
  try {
    const { q, kategori, status, kondisi } = req.query;
    const { assets, counts, filters } = await assetService.listAssets({
      q,
      kategori,
      status,
      kondisi,
    });

    return res.render('assets/index', {
      title: 'Inventaris Aset',
      assets,
      counts,
      filters,
      KATEGORI_ASET,
      KATEGORI_ASET_LABELS,
      STATUS_ASET,
      KONDISI_ASET,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Menampilkan formulir penambahan aset baru (khusus Admin).
 */
function showCreateForm(req, res) {
  return res.render('assets/form', {
    title: 'Tambah Aset',
    mode: 'create',
    asset: {
      kode_aset: '',
      nama_aset: '',
      kategori: '',
      spesifikasi: '',
      kondisi: KONDISI_ASET.BAIK,
      status: STATUS_ASET.TERSEDIA,
    },
    errors: [],
    KATEGORI_ASET,
    KATEGORI_ASET_LABELS,
    KONDISI_ASET_INPUT,
    STATUS_ASET,
  });
}

/**
 * Memproses pengiriman formulir penambahan aset baru (khusus Admin).
 */
async function create(req, res, next) {
  try {
    const newAsset = await assetService.createAsset(req.body);
    req.setFlash('success', 'Aset berhasil ditambahkan.');
    return res.redirect(`/assets/${newAsset.id}`);
  } catch (err) {
    if (err instanceof AppError && err.status === 422) {
      return res.status(422).render('assets/form', {
        title: 'Tambah Aset',
        mode: 'create',
        asset: {
          kode_aset: typeof req.body.kode_aset === 'string' ? req.body.kode_aset.trim().toUpperCase() : '',
          nama_aset: typeof req.body.nama_aset === 'string' ? req.body.nama_aset : '',
          kategori: typeof req.body.kategori === 'string' ? req.body.kategori : '',
          spesifikasi: typeof req.body.spesifikasi === 'string' ? req.body.spesifikasi : '',
          kondisi: typeof req.body.kondisi === 'string' ? req.body.kondisi : KONDISI_ASET.BAIK,
          status: STATUS_ASET.TERSEDIA,
        },
        errors: err.details.length > 0 ? err.details : [err.message],
        KATEGORI_ASET,
        KATEGORI_ASET_LABELS,
        KONDISI_ASET_INPUT,
        STATUS_ASET,
      });
    }

    if (err instanceof AppError) {
      req.setFlash('error', err.message);
      return res.redirect('/assets');
    }

    return next(err);
  }
}

/**
 * Menampilkan detail spesifikasi aset, riwayat peminjaman/pemeliharaan sesuai role, dan QR Code.
 */
async function show(req, res, next) {
  try {
    const id = parsePositiveIntId(req.params.id);
    const asset = await assetService.getAssetById(id);
    const history = await assetService.getAssetHistory(id, req.session.user);

    const configuredBaseUrl = process.env.APP_URL ? process.env.APP_URL.trim().replace(/\/+$/, '') : '';
    const baseUrl = configuredBaseUrl || `${req.protocol}://${req.get('host')}`;
    const qrTarget = `${baseUrl}/assets/${id}`;
    const qrDataUrl = await assetService.generateQrDataUrl(qrTarget);

    return res.render('assets/show', {
      title: `${asset.kode_aset} - ${asset.nama_aset}`,
      asset,
      history,
      qrDataUrl,
      qrTarget,
      KATEGORI_ASET_LABELS,
      STATUS_ASET,
    });
  } catch (err) {
    if (err instanceof AppError && err.status === 404) {
      return res.status(404).render('errors/404', {
        title: '404 Halaman Tidak Ditemukan',
        message: err.message,
      });
    }

    if (err instanceof AppError) {
      req.setFlash('error', err.message);
      return res.redirect('/assets');
    }

    return next(err);
  }
}

/**
 * Menampilkan formulir ubah data aset (khusus Admin).
 */
async function showEditForm(req, res, next) {
  try {
    const id = parsePositiveIntId(req.params.id);
    const asset = await assetService.getAssetById(id);

    return res.render('assets/form', {
      title: `Edit Aset ${asset.kode_aset}`,
      mode: 'edit',
      asset,
      errors: [],
      KATEGORI_ASET,
      KATEGORI_ASET_LABELS,
      KONDISI_ASET_INPUT,
      STATUS_ASET,
    });
  } catch (err) {
    if (err instanceof AppError && err.status === 404) {
      return res.status(404).render('errors/404', {
        title: '404 Halaman Tidak Ditemukan',
        message: err.message,
      });
    }

    if (err instanceof AppError) {
      req.setFlash('error', err.message);
      return res.redirect('/assets');
    }

    return next(err);
  }
}

/**
 * Memproses pembaruan data aset yang sudah ada (khusus Admin).
 */
async function update(req, res, next) {
  let id;
  try {
    id = parsePositiveIntId(req.params.id);
    await assetService.updateAsset(id, req.body);

    req.setFlash('success', 'Data aset berhasil diperbarui.');
    return res.redirect(`/assets/${id}`);
  } catch (err) {
    if (err instanceof AppError && err.status === 404) {
      return res.status(404).render('errors/404', {
        title: '404 Halaman Tidak Ditemukan',
        message: err.message,
      });
    }

    if (err instanceof AppError && err.status === 422) {
      try {
        const existingAsset = await assetService.getAssetById(id);
        const canEditKondisi = existingAsset.status === STATUS_ASET.TERSEDIA;

        return res.status(422).render('assets/form', {
          title: `Edit Aset ${existingAsset.kode_aset}`,
          mode: 'edit',
          asset: {
            ...existingAsset,
            nama_aset: typeof req.body.nama_aset === 'string' ? req.body.nama_aset : existingAsset.nama_aset,
            kategori: typeof req.body.kategori === 'string' ? req.body.kategori : existingAsset.kategori,
            spesifikasi: typeof req.body.spesifikasi === 'string' ? req.body.spesifikasi : existingAsset.spesifikasi,
            kondisi:
              canEditKondisi && typeof req.body.kondisi === 'string'
                ? req.body.kondisi
                : existingAsset.kondisi,
          },
          errors: err.details.length > 0 ? err.details : [err.message],
          KATEGORI_ASET,
          KATEGORI_ASET_LABELS,
          KONDISI_ASET_INPUT,
          STATUS_ASET,
        });
      } catch (fetchErr) {
        return next(fetchErr);
      }
    }

    if (err instanceof AppError) {
      req.setFlash('error', err.message);
      return res.redirect(`/assets/${id}`);
    }

    return next(err);
  }
}

/**
 * Menghapus aset dari inventaris setelah lolos seluruh pengecekan integritas (khusus Admin).
 */
async function destroy(req, res, next) {
  try {
    const id = parsePositiveIntId(req.params.id);
    await assetService.deleteAsset(id);

    req.setFlash('success', 'Aset berhasil dihapus.');
    return res.redirect('/assets');
  } catch (err) {
    if (err instanceof AppError && err.status === 404) {
      return res.status(404).render('errors/404', {
        title: '404 Halaman Tidak Ditemukan',
        message: err.message,
      });
    }

    if (err instanceof AppError) {
      req.setFlash('error', err.message);
      return res.redirect('/assets');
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
};