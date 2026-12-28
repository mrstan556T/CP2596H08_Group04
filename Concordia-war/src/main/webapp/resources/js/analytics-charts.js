// analytics-charts.js | Chart.js 4 enterprise chart helpers (zero CDN, local bundle)
export const PALETTE = [
  '#1e40af',
  '#2563eb',
  '#0f766e',
  '#d97706',
  '#be123c',
  '#475569',
  '#64748b',
  '#0369a1',
];

const FONT = "'Be Vietnam Pro', system-ui, -apple-system, sans-serif";

function lib() {
  return window.Chart || null;
}

export function destroyChart(canvas) {
  const Chart = lib();
  if (!Chart || !canvas) return;
  const existing = Chart.getChart(canvas);
  if (existing) existing.destroy();
}

const fmtVal = (v, unit = '') => {
  const n = Number(v) || 0;
  if (unit === '$') return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (unit === '%') return n.toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%';
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 }) + (unit ? ' ' + unit : '');
};

const baseTooltip = (unit = '') => ({
  backgroundColor: '#0f172a',
  titleColor: '#f8fafc',
  bodyColor: '#e2e8f0',
  borderColor: 'rgba(255,255,255,0.08)',
  borderWidth: 1,
  padding: 11,
  cornerRadius: 10,
  titleFont: { family: FONT, size: 12, weight: '600' },
  bodyFont: { family: FONT, size: 12.5, weight: '500' },
  displayColors: true,
  boxPadding: 5,
  callbacks: {
    label: (ctx) => {
      const val = ctx.parsed?.y ?? ctx.parsed?.x ?? ctx.parsed ?? ctx.raw;
      const prefix = ctx.dataset?.label ? ctx.dataset.label + ': ' : '';
      return ' ' + prefix + fmtVal(val, ctx.dataset?.unit ?? unit);
    },
  },
});

export function renderAreaChart(canvas, labels, values, { label = 'Total', unit = '', color = '#234ec6' } = {}) {
  const Chart = lib();
  if (!Chart || !canvas) return null;
  if (labels.length <= 1) {
    return renderBarChart(canvas, labels, [{ label, data: values, color, unit }], { unit, showLegend: false });
  }
  destroyChart(canvas);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height || 220);
  grad.addColorStop(0, color + '38');
  grad.addColorStop(1, color + '02');
  return new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label,
          data: values,
          unit,
          borderColor: color,
          backgroundColor: grad,
          borderWidth: 2.5,
          fill: true,
          tension: 0.36,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: color,
          pointBorderWidth: 2.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: baseTooltip(unit),
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { font: { family: FONT, size: 11.5 }, color: '#64748b' },
        },
        y: {
          beginAtZero: true,
          grid: { color: '#edf1f8' },
          border: { display: false },
          ticks: {
            font: { family: FONT, size: 11.5 },
            color: '#64748b',
            precision: 0,
            callback: (v) => fmtVal(v, unit),
          },
        },
      },
    },
  });
}

export function renderBarChart(
  canvas,
  labels,
  datasets,
  { unit = '', horizontal = false, stacked = false, showLegend = datasets.length > 1, onClick } = {},
) {
  const Chart = lib();
  if (!Chart || !canvas) return null;
  destroyChart(canvas);
  const singleCat = labels.length <= 1;
  const styled = datasets.map((ds, idx) => ({
    borderRadius: 7,
    ...(horizontal
      ? { barThickness: 20, maxBarThickness: 26 }
      : { barPercentage: singleCat ? 0.45 : 0.72, categoryPercentage: singleCat ? 0.34 : 0.72, maxBarThickness: 52 }),
    backgroundColor: ds.colors || ds.color || PALETTE[idx % PALETTE.length],
    hoverBackgroundColor: ds.colors || ds.color || PALETTE[idx % PALETTE.length],
    ...ds,
  }));
  return new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: { labels, datasets: styled },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      indexAxis: horizontal ? 'y' : 'x',
      onClick: onClick
        ? (_, els) => {
            if (els.length) onClick(els[0].index, labels[els[0].index]);
          }
        : undefined,
      plugins: {
        legend: {
          display: showLegend,
          position: 'top',
          align: 'end',
          labels: {
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 14,
            font: { family: FONT, size: 12, weight: '500' },
            color: '#334155',
          },
        },
        tooltip: baseTooltip(unit),
      },
      scales: {
        x: {
          stacked,
          beginAtZero: horizontal,
          grid: { display: horizontal, color: '#edf1f8' },
          border: { display: false },
          ticks: horizontal
            ? {
                font: { family: FONT, size: 11.5 },
                color: '#64748b',
                ...(unit === '' ? { precision: 0 } : {}),
                callback: (v) => fmtVal(v, unit),
              }
            : { font: { family: FONT, size: 12, weight: '500' }, color: '#334155' },
        },
        y: {
          stacked,
          beginAtZero: !horizontal,
          grid: { display: !horizontal, color: '#edf1f8' },
          border: { display: false },
          ticks: horizontal
            ? { font: { family: FONT, size: 12, weight: '500' }, color: '#1e293b' }
            : {
                font: { family: FONT, size: 11.5 },
                color: '#64748b',
                ...(unit === '' ? { precision: 0 } : {}),
                callback: (v) => fmtVal(v, unit),
              },
        },
      },
    },
  });
}

export function renderDoughnutChart(canvas, labels, values, { colors = PALETTE, unit = '', onClick } = {}) {
  const Chart = lib();
  if (!Chart || !canvas) return null;
  destroyChart(canvas);
  return new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: labels.map((_, i) => colors[i % colors.length]),
          borderColor: '#ffffff',
          borderWidth: 2.5,
          hoverOffset: 7,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      onClick: onClick
        ? (_, els) => {
            if (els.length) onClick(els[0].index, labels[els[0].index]);
          }
        : undefined,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(unit),
          callbacks: {
            label: (ctx) => {
              const sum = ctx.dataset.data.reduce((a, b) => a + Number(b || 0), 0) || 1;
              const v = Number(ctx.raw) || 0;
              const pct = Math.round((v / sum) * 100);
              return ` ${ctx.label}: ${fmtVal(v, unit)} (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

export function renderGaugeChart(canvas, pct, { accent = '#234ec6', label = 'Rate' } = {}) {
  const Chart = lib();
  if (!Chart || !canvas) return null;
  destroyChart(canvas);
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  return new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: [label, 'Remaining'],
      datasets: [
        {
          data: [clamped, Math.max(0, 100 - clamped)],
          backgroundColor: [accent, '#e9eef7'],
          borderWidth: 0,
          hoverOffset: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '76%',
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip('%'),
          callbacks: {
            label: (ctx) => ` ${ctx.label}: ${fmtVal(ctx.raw, '%')}`,
          },
        },
      },
    },
  });
}
