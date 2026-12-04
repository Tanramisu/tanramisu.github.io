export const demoReport = {
  currency: 'USD',
  summary: { total_orders: 64, gross_gmv: 3200, true_net_contribution: 380 },
  anomalies: {
    missing_payouts: [{ order_id: 'ORD-1042', order_row: 42, paid_amount: 50 }],
    amount_or_fee_mismatches: [{ order_id: 'ORD-1037', order_row: 37, settlement_rows: [41, 42], expected_fee: 4, actual_fee: 8 }],
  },
  cost_waterfall: [
    { stage: 'Gross sales', amount: 3200 }, { stage: 'Refunds', amount: -300 },
    { stage: 'Cost of goods', amount: -1040 }, { stage: 'Platform & payment fees', amount: -290 },
    { stage: 'Fulfilment', amount: -310 }, { stage: 'Advertising', amount: -880 },
    { stage: 'Net profit', amount: 380 },
  ],
  sku_pnl: [
    { sku: 'LINEN-NAT', product_name: 'Natural linen tote', gross_gmv: 2000, net_contribution: 460 },
    { sku: 'LINEN-INK', product_name: 'Black linen tote', gross_gmv: 1200, net_contribution: -80 },
  ],
  cash_flow: [{ period: '2026-11', average_payout_days: 5.2, paid_out: 2560, in_transit: 50 }],
  return_clusters: [{ buyer_token: 'TOK-000014', return_count: 3, refund_total: 150 }, { buyer_token: 'TOK-000022', return_count: 2, refund_total: 100 }],
  tax_summary: [
    { country: 'US', currency: 'USD', taxable_sales: 1800, platform_tax_collected: 124, estimated_seller_tax: 14, threshold_pct: 1.8 },
    { country: 'CA', currency: 'USD', taxable_sales: 1100, platform_tax_collected: 55, estimated_seller_tax: 0 },
  ],
  destruction_receipt: {
    example: true,
    inputs: [
      { file: 'orders.csv', sha256: '18d170544dbc08f7d207c74d5789d7280b53d98afbd3e2cfd0c6ab323a29c397e', bytes_zeroed: 4862, destroyed_at_utc: '2026-12-01T10:42:31Z' },
      { file: 'settlements.csv', sha256: 'cb724b3c46b123d364c45895ce09ba6a3cd4dff7393b21b6e8deab24e9e13bcb8', bytes_zeroed: 3912, destroyed_at_utc: '2026-12-01T10:42:31Z' },
    ],
  },
};

const labels = {
  en: ['Anomaly rows', 'Cost waterfall', 'SKU net profit', 'Cash flow & timing', 'Return clusters', 'Tax-ready totals', 'Sample report', 'No rows for this section.', 'Receipt unavailable'],
  'zh-CN': ['异常行号清单', '全成本瀑布', 'SKU 真实净利', '现金流与账期', '退货代号聚类', '全球税务就绪表', '示例报告', '此部分暂无数据。', '暂无销毁回执'],
  ja: ['例外の行番号', 'コスト内訳', 'SKU 純利益', '資金繰りと入金', '返品グループ', '税務集計', 'サンプルレポート', '該当する行がありません。', '削除記録なし'],
  de: ['Auffällige Zeilen', 'Kostenübersicht', 'Nettogewinn je SKU', 'Cashflow & Fristen', 'Retourengruppen', 'Steuersummen', 'Beispielbericht', 'Keine Zeilen vorhanden.', 'Kein Löschbeleg verfügbar'],
  es: ['Filas con anomalías', 'Cascada de costes', 'Beneficio neto por SKU', 'Flujo de caja y plazos', 'Grupos de devoluciones', 'Totales fiscales', 'Informe de ejemplo', 'No hay filas para esta sección.', 'Comprobante no disponible'],
};
const modules = [
  ['anomalies', 'anomaly_rows', 'discrepancies'], ['cost_waterfall', 'waterfall'], ['sku_pnl', 'sku_profit'],
  ['cash_flow', 'cashflow'], ['return_clusters', 'refund_clusters'], ['tax_summary', 'tax_ready'],
];

export function node(tag, content, attributes = {}) {
  const item = document.createElement(tag);
  if (content !== undefined) item.textContent = content;
  for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value);
  return item;
}

export function bindTabs(tablist, panels, onSelect) {
  const buttons = [...tablist.querySelectorAll('[role=tab]')];
  function select(id, focus = false) {
    const button = buttons.find((item) => item.getAttribute('aria-controls') === id);
    if (!button) return;
    buttons.forEach((item) => {
      const active = item === button;
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
      panels[item.getAttribute('aria-controls')].hidden = !active;
    });
    if (focus) button.focus();
    onSelect?.(id);
  }
  tablist.addEventListener('click', (event) => {
    const tab = event.target.closest('[role=tab]');
    if (tab) select(tab.getAttribute('aria-controls'), true);
  });
  tablist.addEventListener('keydown', (event) => {
    const visible = buttons.filter((item) => !item.hidden);
    const index = visible.indexOf(event.target);
    if (index < 0) return;
    const next = { ArrowLeft: (index + visible.length - 1) % visible.length, ArrowRight: (index + 1) % visible.length, Home: 0, End: visible.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(visible[next].getAttribute('aria-controls'), true);
  });
  return select;
}

export function download(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = node('a', '', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function getRows(value) {
  if (Array.isArray(value)) return value.map((row) => row && typeof row === 'object' && !Array.isArray(row) ? row : { value: row });
  if (!value || typeof value !== 'object') return [];
  const context = Object.fromEntries(Object.entries(value).filter(([, field]) => !Array.isArray(field)));
  const groups = Object.entries(value).filter(([, group]) => Array.isArray(group));
  const rows = groups.flatMap(([label, list]) => getRows(list).map((row) => ({ group: label, ...row })));
  return [...(Object.keys(context).length ? [context] : []), ...rows];
}

function heading(key) {
  if (key === 'sku') return 'SKU';
  if (key === 'order_id') return 'Order ID';
  return key.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
}

const waterfallStages = [
  ['gmv', 'Gross sales', 1], ['refunds', 'Refunds', -1], ['cogs', 'Cost of goods', -1],
  ['commission', 'Platform commission', -1], ['payment_fee', 'Payment fees', -1],
  ['shipping', 'Fulfilment', -1], ['insurance_cost', 'Shipping insurance', -1],
  ['ads', 'Advertising', -1], ['insurance_actual', 'Insurance recovery', 1], ['net_profit', 'Net profit', 1],
];

function reportRows(value, index) {
  if (index === 1 && value && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([currency, totals]) => waterfallStages
      .filter(([field]) => totals?.[field] != null)
      .map(([field, stage, sign]) => ({ stage, amount: sign * Number(totals[field]), currency })));
  }
  if (index === 3 && value && !Array.isArray(value)) {
    const entries = Object.entries(value);
    if (entries.every(([key, totals]) => /^[A-Z]{3}$|^UNKNOWN$/.test(key) && totals && typeof totals === 'object')) {
      return entries.map(([currency, totals]) => ({ currency, ...totals }));
    }
  }
  if (index === 5 && Array.isArray(value?.jurisdictions)) return value.jurisdictions;
  return getRows(value);
}

function sourceRows(value) {
  return value.map((source) => {
    if (source == null || typeof source !== 'object') return String(source);
    return [source.file, source.sheet, source.row != null ? `#${source.row}` : null].filter(Boolean).join(' / ');
  }).join(', ');
}

export function formatValue(value, key = '', currency) {
  if (value == null) return '—';
  if (key === 'sources' && Array.isArray(value)) return sourceRows(value);
  if (typeof value === 'object') return Array.isArray(value) && value.every((item) => typeof item !== 'object') ? value.join(', ') : JSON.stringify(value);
  const locale = document.documentElement.dataset.formatLocale || document.documentElement.lang;
  const money = /amount|profit|revenue|gmv|refund|recoverable|contribution|cost|cogs|fee|commission|shipping|ads|settled|paid_out|in_transit|taxable_sales|tax_collected|seller_tax|withheld/.test(key) && !/pct|percent|rate|count|cnt|row/.test(key);
  const percent = /_pct$|_percent$/.test(key);
  if (typeof value === 'string' && (money || percent || key.endsWith('_days')) && /^-?\d+(\.\d+)?$/.test(value)) value = Number(value);
  if (typeof value !== 'number') return String(value);
  if (money && /^[A-Z]{3}$/.test(currency ?? '')) {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(value) + (percent ? '%' : '');
}

function chart(rows, defaultCurrency) {
  const wrap = node('div', undefined, { class: 'stack' });
  const groups = new Map();
  for (const row of rows) {
    const currency = row.currency ?? defaultCurrency ?? '';
    if (!groups.has(currency)) groups.set(currency, []);
    groups.get(currency).push(row);
  }
  for (const [currency, values] of groups) {
    let balance = 0;
    const steps = values.map((row, index) => {
      const start = index === values.length - 1 ? 0 : balance;
      balance = start + row.amount;
      return { row, start, end: balance };
    });
    const min = Math.min(0, ...steps.flatMap(({ start, end }) => [start, end]));
    const max = Math.max(min + 1, ...steps.flatMap(({ start, end }) => [start, end]));
    const group = node('div', undefined, { class: 'panel stack' });
    if (currency) group.append(node('strong', currency, { class: 'eyebrow' }));
    for (const { row, start, end } of steps) {
      const item = node('div', undefined, { class: 'waterfall-line' });
      const track = node('div', undefined, { class: 'waterfall-track', 'aria-hidden': 'true' });
      const bar = node('span', undefined, { class: row.amount < 0 ? 'deduction' : 'gain' });
      bar.style.marginLeft = `${((Math.min(start, end) - min) / (max - min)) * 100}%`;
      bar.style.width = `${(Math.abs(end - start) / (max - min)) * 100}%`;
      track.append(bar);
      item.append(node('span', row.stage ?? row.label ?? ''), track, node('span', formatValue(row.amount, 'amount', currency), { class: 'numeric' }));
      group.append(item);
    }
    wrap.append(group);
  }
  return wrap;
}

export function tableFor(rows, currency, keys = [...new Set(rows.flatMap(Object.keys))]) {
  const wrap = node('div', undefined, { class: 'table-wrap', tabindex: '0' });
  const table = node('table');
  const headingRow = table.createTHead().insertRow();
  keys.forEach((key) => headingRow.append(node('th', heading(key), { scope: 'col' })));
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const key of keys) {
      const cell = tr.insertCell();
      cell.textContent = formatValue(row[key], key, row.currency || currency);
      if (typeof row[key] === 'number') cell.className = 'numeric';
    }
  }
  wrap.append(table);
  return wrap;
}

function appendRows(panel, rows, currency, empty) {
  if (!rows.length) {
    panel.append(node('p', empty, { class: 'muted' }));
    return;
  }
  const keys = [...new Set(rows.flatMap(Object.keys))];
  let page = 0;
  const size = 50;
  const target = node('div');
  panel.append(target);
  const previous = node('button', '←', { class: 'btn ghost', 'aria-label': 'Previous rows', type: 'button' });
  const next = node('button', '→', { class: 'btn ghost', 'aria-label': 'Next rows', type: 'button' });
  const position = node('span', '', { role: 'status', class: 'numeric' });
  function update() {
    const start = page * size;
    target.replaceChildren(tableFor(rows.slice(start, start + size), currency, keys));
    position.textContent = `${start + 1}–${Math.min(start + size, rows.length)} / ${rows.length}`;
    previous.disabled = page === 0;
    next.disabled = start + size >= rows.length;
  }
  if (rows.length > size) {
    const actions = node('div', undefined, { class: 'actions pagination' });
    actions.append(previous, position, next);
    panel.append(actions);
    previous.addEventListener('click', () => { page--; update(); });
    next.addEventListener('click', () => { page++; update(); });
  }
  update();
}

export function reportView() {
  const section = document.querySelector('#report');
  let current;
  let sample;
  let pane = 0;
  let receiptWasOpen = false;
  const receipt = section.querySelector('#receipt');
  const toolbar = section.querySelector('#report-tabs');
  const panels = section.querySelector('#report-panels');
  const print = section.querySelector('#print-report');
  const downloadJson = section.querySelector('#download-report');
  print.addEventListener('click', () => {
    document.body.classList.add('print-report');
    receiptWasOpen = receipt.open;
    receipt.open = true;
    window.print();
  });
  window.addEventListener('afterprint', () => {
    if (document.body.classList.contains('print-report')) receipt.open = receiptWasOpen;
    document.body.classList.remove('print-report');
  });
  downloadJson.addEventListener('click', () => current && download(JSON.stringify(current, null, 2), 'application/json', sample ? 'tanramisu-sample-report.json' : 'tanramisu-audit.json'));

  let select;
  function render() {
    if (!current) return;
    const copy = labels[document.documentElement.lang] || labels.en;
    const fields = modules.map((keys) => keys.map((key) => current[key]).find((value) => value != null));
    section.querySelector('#report-source').textContent = sample ? copy[6] : current.generated_at || current.id || '';
    const proof = current.destruction_receipt ?? current.receipt;
    receipt.querySelector('pre').textContent = proof ? JSON.stringify(proof, null, 2) : copy[8];
    const buttonNodes = [];
    const panelNodes = {};
    fields.forEach((value, index) => {
      const id = `report-section-${index}`;
      const button = node('button', copy[index], { type: 'button', role: 'tab', id: `report-button-${index}`, 'aria-controls': id });
      const panel = node('div', undefined, { role: 'tabpanel', id, 'aria-labelledby': button.id, 'data-report-panel': '', tabindex: '0' });
      panel.append(node('h3', copy[index]));
      const rows = reportRows(value, index);
      if (index === 1 && rows.length && rows.every((row) => typeof row.amount === 'number')) {
        panel.append(chart(rows, current.currency));
      }
      if (index === 5 && value?.rule_version) panel.append(node('p', `Tax rules · ${value.rule_version}`, { class: 'eyebrow' }));
      appendRows(panel, rows, current.currency, copy[7]);
      panelNodes[id] = panel;
      buttonNodes.push(button);
    });
    const newToolbar = toolbar.cloneNode(false);
    newToolbar.append(...buttonNodes);
    section.querySelector('#report-tabs').replaceWith(newToolbar);
    panels.replaceChildren(...Object.values(panelNodes));
    select = bindTabs(newToolbar, panelNodes, (id) => { pane = Number(id.replace('report-section-', '')); });
    select(`report-section-${pane}`);
  }
  document.addEventListener('languagechange', render);
  return {
    show(report, isSample = false) {
      current = report;
      sample = isSample;
      pane = 0;
      receipt.open = false;
      render();
      section.hidden = false;
    },
    clear() {
      current = null;
      panels.replaceChildren();
      section.querySelector('#report-tabs').replaceChildren();
      receipt.querySelector('pre').textContent = '';
      section.hidden = true;
    },
  };
}
