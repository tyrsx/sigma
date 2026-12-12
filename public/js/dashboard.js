/**
 * Skrip rendering grafik Dashboard Admin SIGMA menggunakan Chart.js.
 * Membaca payload JSON dari elemen #dashboard-data secara aman tanpa inline JS.
 */

document.addEventListener('DOMContentLoaded', () => {
  const dataEl = document.getElementById('dashboard-data');
  if (!dataEl || typeof window.Chart === 'undefined') {
    return;
  }

  let parsed = null;
  try {
    parsed = JSON.parse(dataEl.textContent || '{}');
  } catch (err) {
    return;
  }

  if (!parsed || typeof parsed !== 'object') {
    return;
  }

  // Mendukung struktur { status, usage } maupun { donut, bar }
  const statusData = parsed.status || parsed.donut || null;
  const usageData = parsed.usage || parsed.bar || null;

  // Pemetaan warna palet status SIGMA
  const statusColorMap = {
    Tersedia: '#2E9E6B',
    Digunakan: '#1993A8',
    Pemeliharaan: '#E0A030',
    Rusak: '#D64545',
  };

  // 1. Grafik Donat: Status Aset
  const statusCanvas = document.getElementById('chartStatus');
  if (
    statusCanvas &&
    statusData &&
    Array.isArray(statusData.labels) &&
    Array.isArray(statusData.values)
  ) {
    const backgroundColors = statusData.labels.map(
      (label) => statusColorMap[label] || '#64748B'
    );

    new window.Chart(statusCanvas, {
      type: 'doughnut',
      data: {
        labels: statusData.labels,
        datasets: [
          {
            data: statusData.values,
            backgroundColor: backgroundColors,
            borderWidth: 2,
            borderColor: '#FFFFFF',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              usePointStyle: true,
              padding: 16,
            },
          },
        },
      },
    });
  }

  // 2. Grafik Batang: Pemakaian 7 Hari Terakhir
  const usageCanvas = document.getElementById('chartUsage');
  if (
    usageCanvas &&
    usageData &&
    Array.isArray(usageData.labels) &&
    Array.isArray(usageData.values)
  ) {
    new window.Chart(usageCanvas, {
      type: 'bar',
      data: {
        labels: usageData.labels,
        datasets: [
          {
            label: 'Jumlah Check-in',
            data: usageData.values,
            backgroundColor: '#0E6373',
            hoverBackgroundColor: '#1993A8',
            borderRadius: 6,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false,
          },
        },
        scales: {
          x: {
            grid: {
              display: false,
            },
          },
          y: {
            beginAtZero: true,
            ticks: {
              precision: 0,
              stepSize: 1,
            },
          },
        },
      },
    });
  }
});