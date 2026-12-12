/**
 * Skrip interaktivitas antarmuka pengguna SIGMA (Vanilla JS, tanpa jQuery).
 * Mengatur:
 * 1. Collapse sidebar desktop (tersimpan di localStorage) dan off-canvas sidebar mobile.
 * 2. Tombol lihat/sembunyikan kata sandi pada halaman login dan ubah password.
 * 3. Pengisian dinamis modal konfirmasi generik (#confirmModal) lewat atribut data-confirm-*.
 * 4. Penutupan otomatis notifikasi flash setelah 5 detik.
 */

document.addEventListener('DOMContentLoaded', () => {
  const STORAGE_KEY = 'sigma.sidebar';
  const DESKTOP_BREAKPOINT = 992;

  // =========================================================================
  // 1. TOGGLE SIDEBAR (DESKTOP COLLAPSE + LOCALSTORAGE & MOBILE OFF-CANVAS)
  // =========================================================================
  const sidebarToggleBtn = document.getElementById('sidebarToggle');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');

  // Sinkronkan status awal desktop dari localStorage
  if (window.innerWidth >= DESKTOP_BREAKPOINT) {
    const savedState = localStorage.getItem(STORAGE_KEY);
    if (savedState === 'collapsed') {
      document.body.classList.add('sidebar-collapsed');
    } else {
      document.body.classList.remove('sidebar-collapsed');
    }
  }

  if (sidebarToggleBtn) {
    sidebarToggleBtn.addEventListener('click', () => {
      if (window.innerWidth >= DESKTOP_BREAKPOINT) {
        const isCollapsed = document.body.classList.toggle('sidebar-collapsed');
        localStorage.setItem(STORAGE_KEY, isCollapsed ? 'collapsed' : 'expanded');
      } else {
        document.body.classList.toggle('sidebar-mobile-open');
      }
    });
  }

  // Tutup sidebar mobile ketika area gelap (backdrop) diklik
  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', () => {
      document.body.classList.remove('sidebar-mobile-open');
    });
  }

  // Rapikan status off-canvas mobile saat ukuran layar diperbesar ke desktop
  window.addEventListener('resize', () => {
    if (window.innerWidth >= DESKTOP_BREAKPOINT) {
      document.body.classList.remove('sidebar-mobile-open');
      if (localStorage.getItem(STORAGE_KEY) === 'collapsed') {
        document.body.classList.add('sidebar-collapsed');
      } else {
        document.body.classList.remove('sidebar-collapsed');
      }
    }
  });

  // =========================================================================
  // 2. TOMBOL MATA LIHAT / SEMBUNYIKAN KATA SANDI
  // =========================================================================
  document.addEventListener('click', (event) => {
    const toggleBtn = event.target.closest('.js-toggle-password');
    if (!toggleBtn) return;

    const targetSelector = toggleBtn.getAttribute('data-target');
    const passwordInput = targetSelector ? document.querySelector(targetSelector) : null;
    if (!passwordInput) return;

    const iconEl = toggleBtn.querySelector('i');
    const isHidden = passwordInput.type === 'password';

    passwordInput.type = isHidden ? 'text' : 'password';

    if (iconEl) {
      iconEl.classList.toggle('bi-eye', !isHidden);
      iconEl.classList.toggle('bi-eye-slash', isHidden);
    }
  });

  // =========================================================================
  // 3. PENGIKAT MODAL KONFIRMASI GENERIK (#confirmModal)
  // =========================================================================
  const confirmModalEl = document.getElementById('confirmModal');
  const confirmModalTitle = document.getElementById('confirmModalTitle');
  const confirmModalMessage = document.getElementById('confirmModalMessage');
  const confirmModalForm = document.getElementById('confirmModalForm');
  const confirmModalSubmit = document.getElementById('confirmModalSubmit');

  document.addEventListener('click', (event) => {
    const triggerBtn = event.target.closest('[data-confirm-action]');
    if (!triggerBtn || !confirmModalEl) return;

    event.preventDefault();

    const actionUrl = triggerBtn.getAttribute('data-confirm-action') || '';
    const titleText = triggerBtn.getAttribute('data-confirm-title') || 'Konfirmasi Tindakan';
    const messageText =
      triggerBtn.getAttribute('data-confirm-message') ||
      'Apakah Anda yakin ingin melanjutkan tindakan ini?';
    const labelText = triggerBtn.getAttribute('data-confirm-label') || 'Ya';

    if (confirmModalTitle) confirmModalTitle.textContent = titleText;
    if (confirmModalMessage) confirmModalMessage.textContent = messageText;
    if (confirmModalForm) confirmModalForm.setAttribute('action', actionUrl);
    if (confirmModalSubmit) confirmModalSubmit.textContent = labelText;

    if (window.bootstrap && window.bootstrap.Modal) {
      const modalInstance = window.bootstrap.Modal.getOrCreateInstance(confirmModalEl);
      modalInstance.show();
    }
  });

  // Inisialisasi tooltip Bootstrap untuk tombol aksi ikon dan sembunyikan saat diklik
  if (typeof window.bootstrap !== 'undefined' && window.bootstrap.Tooltip) {
    const tooltipTriggers = document.querySelectorAll('[data-bs-toggle="tooltip"]');
    tooltipTriggers.forEach((el) => {
      const tooltipInstance = window.bootstrap.Tooltip.getOrCreateInstance(el, {
        trigger: 'hover focus',
      });

      el.addEventListener('click', () => {
        tooltipInstance.hide();
        el.blur();
      });
    });
  }

  // =========================================================================
  // 4. AUTO-DISMISS NOTIFIKASI FLASH SETELAH 5 DETIK
  // =========================================================================
  const autoDismissAlerts = document.querySelectorAll('[data-auto-dismiss]');
  autoDismissAlerts.forEach((alertEl) => {
    const delay = Number(alertEl.getAttribute('data-auto-dismiss')) || 5000;
    window.setTimeout(() => {
      if (window.bootstrap && window.bootstrap.Alert) {
        const alertInstance = window.bootstrap.Alert.getOrCreateInstance(alertEl);
        alertInstance.close();
      } else {
        alertEl.remove();
      }
    }, delay);
  });
});