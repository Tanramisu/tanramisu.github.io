import { bindTabs, demoReport, formatValue, node, reportView } from './report.js';
import { geoRequest, message } from './site.js';
import { localReports, saveLocalReport } from './report-store.js';

const $ = (selector) => document.querySelector(selector);
const apiRoot = '/api';
const paths = {
  session: '/auth/session',
  account: '/account',
  social: '/auth/oauth',
  sendCode: '/auth/email/request',
  verifyCode: '/auth/email/verify',
  signOut: '/auth/logout',
  audit: '/audit/run',
  reports: '/audit/reports',
  orders: '/orders',
  checkout: '/billing/checkout',
  portal: '/billing/portal',
  tickets: '/support/tickets',
  refund: '/refunds/request',
};

class ApiError extends Error {
  constructor(message, status = 0, payload = null) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function api(path, { method = 'GET', data, signal, headers = {} } = {}) {
  const form = data instanceof FormData;
  let response;
  try {
    response = await fetch(apiRoot + path, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(data && !form ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: form ? data : data ? JSON.stringify(data) : undefined,
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25000)]) : AbortSignal.timeout(form ? 330000 : 25000),
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new ApiError('The request timed out. Check your history before submitting it again.');
    if (error.name === 'AbortError') throw error;
    throw new ApiError('The service is unavailable. You can open the sample report or try again when online.');
  }
  const result = response.headers.get('Content-Type')?.includes('json') ? await response.json() : null;
  if (!response.ok || result?.ok === false) {
    if (response.status === 404 && !result) throw new ApiError('The service is unavailable. You can open the sample report.', 503);
    const code = result?.error;
    const friendly = {
      authentication_required: 'Sign in to continue.',
      invalid_or_expired_otp: 'The code is incorrect or expired. Try again or request a new one.',
      otp_cooldown: 'Wait one minute before requesting a new code.',
      audit_entitlement_unavailable: 'Choose audit credits or a monthly plan to run another audit.',
      invalid_table: 'Check that your order and payout files contain the expected headers and at least one data row.',
      upload_too_large: 'The files exceed the upload size limit.',
      billing_customer_missing: 'Make a purchase to open the billing portal.',
      order_not_found: 'This order could not be found in your account.',
      order_not_refundable: 'This order is not eligible for a refund request.',
      service_not_configured: 'This service is temporarily unavailable.',
    }[code];
    throw new ApiError(friendly || result?.message || `Request failed (HTTP ${response.status}).`, response.status, result);
  }
  if (response.status === 204) return null;
  if (!response.headers.get('Content-Type')?.includes('json')) throw new ApiError('The service is unavailable. You can open the sample report.', 503);
  return result;
}

const post = (path, data) => api(path, { method: 'POST', data });
const dialog = $('#account-dialog');
const accountStatus = $('#account-status');
const report = reportView();
const sections = ['audit', 'report', 'billing', 'history', 'support'];
const panels = Object.fromEntries(sections.map((id) => [id, document.getElementById(id)]));
let account = null;
let accountVersion = 0;
let privacyVersion = 0;
let challengeId = '';
let activeTab = 'audit';
let hasReport = false;
let historyRequest;
const reportTab = $('#tab-report');
reportTab.hidden = true;
const temporaryReports = new Map();

function balance() {
  $('#sign-in').hidden = Boolean(account);
  $('#account-details').hidden = !account;
  if (!account) return;
  $('#account-email').textContent = account.user.email ?? account.user.name ?? 'Account';
  const ent = account.entitlements ?? account.balance ?? account;
  const free = ent.freeDiagnosesRemaining ?? ent.free_diagnoses_remaining ??
    (ent.free_diagnosis_used != null ? Number(!ent.free_diagnosis_used) : undefined);
  const sub = ent.subscription ?? account.subscription;
  const monthly = ent.monthlyActive ?? ent.monthly_active ?? sub?.active ??
    (sub?.status ? sub.status === 'active' : undefined);
  const copy = {
    en: ['Free diagnoses remaining', 'Audit credits', 'Monthly plan', 'Active', 'Inactive'],
    'zh-CN': ['免费诊断剩余', '可用次数', '包月状态', '有效', '未开通'],
    ja: ['無料診断の残り', '監査クレジット', '月額プラン', '有効', '無効'],
    de: ['Kostenlose Diagnosen übrig', 'Prüfguthaben', 'Monatsabo', 'Aktiv', 'Inaktiv'],
    es: ['Diagnósticos gratis restantes', 'Créditos', 'Plan mensual', 'Activo', 'Inactivo'],
  }[document.documentElement.lang] ?? ['Free diagnoses remaining', 'Audit credits', 'Monthly plan', 'Active', 'Inactive'];
  const values = [free, ent.credits ?? ent.creditBalance ?? ent.credit_balance, monthly == null ? null : copy[monthly ? 3 : 4]];
  $('#account-balances').replaceChildren(...values.flatMap((value, index) => [
    node('dt', copy[index]), node('dd', formatValue(value)),
  ]));
}
document.addEventListener('languagechange', balance);

async function refreshAccount({ quiet = false } = {}) {
  const version = ++accountVersion;
  try {
    const session = await api(paths.session);
    if (version !== accountVersion) return;
    if (!session?.user) {
      account = null;
      return;
    }
    account = session;
    try {
      const details = await api(paths.account);
      if (version === accountVersion && details) account = { ...session, ...details, user: session.user };
    } catch (error) {
      if (version === accountVersion && error.status === 401) account = null;
      if (!quiet && version === accountVersion && error.status !== 401) accountStatus.textContent = error.message;
    }
  } catch (error) {
    if (version !== accountVersion) return;
    if (error.status === 401) account = null;
    else if (!quiet) accountStatus.textContent = error.message;
  } finally {
    if (version === accountVersion) balance();
  }
}

function openAccount(message = '') {
  accountStatus.textContent = message;
  if (!dialog.open) dialog.showModal();
  if (!message) void refreshAccount();
}

function showError(target, error) {
  if (error.name === 'AbortError') return;
  if (error.status === 401 && error.payload?.error !== 'invalid_or_expired_otp') {
    account = null;
    balance();
    openAccount('Sign in to continue.');
  }
  target.textContent = error.message;
}

function action(formOrButton, status, run) {
  const form = formOrButton.matches('form');
  formOrButton.addEventListener(form ? 'submit' : 'click', async (event) => {
    event.preventDefault();
    const control = form ? event.submitter ?? formOrButton.querySelector('button[type=submit]') : formOrButton;
    if (control.disabled) return;
    control.disabled = true;
    status.textContent = '';
    try { await run(event); }
    catch (error) { showError(status, error); }
    finally { control.disabled = false; }
  });
}

function redirect(value, type) {
  if (typeof value !== 'string' || !value) throw new ApiError(`The ${type} link is unavailable.`);
  const url = new URL(value, location.origin);
  if ((url.protocol !== 'https:' && url.origin !== location.origin) || url.username || url.password) {
    throw new ApiError(`The ${type} link is invalid.`);
  }
  location.assign(url);
}

let widgetRequest;
let challengeRunning = false;
function loadTurnstile() {
  widgetRequest ??= new Promise((resolve, reject) => {
    const script = node('script', undefined, { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit' });
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new ApiError('Verification is unavailable. Try again.'));
    script.onerror = () => reject(new ApiError('Verification is unavailable. Try again.'));
    document.head.append(script);
  }).catch((error) => {
    widgetRequest = null;
    throw error;
  });
  return widgetRequest;
}

async function verificationToken() {
  if (challengeRunning) throw new ApiError('A verification check is in progress.');
  challengeRunning = true;
  try {
    const config = await geoRequest;
    const sitekey = config?.turnstile_sitekey || $('meta[name=turnstile-sitekey]').content;
    if (!sitekey) {
      if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return 'test-pass';
      throw new ApiError('Sign-in verification is temporarily unavailable.');
    }
    const captcha = await loadTurnstile();
    let widget;
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        const error = () => reject(new ApiError('Verification expired or failed. Try again.'));
        timer = setTimeout(error, 120000);
        widget = captcha.render('#verification', {
          sitekey, appearance: 'interaction-only', size: 'flexible',
          callback: resolve,
          'error-callback': error, 'expired-callback': error, 'timeout-callback': error,
        });
      });
    } finally {
      clearTimeout(timer);
      if (widget != null) captcha.remove(widget);
    }
  } finally {
    challengeRunning = false;
  }
}

$('#providers').querySelectorAll('button').forEach((button) => action(button, accountStatus, async () => {
  const out = await post(`${paths.social}/${button.dataset.provider}/start`, { turnstile_token: await verificationToken() });
  redirect(out?.authorization_url, 'sign-in');
}));
action($('#otp-request'), accountStatus, async (event) => {
  const email = new FormData(event.currentTarget).get('email').trim();
  const result = await post(paths.sendCode, { email, turnstile_token: await verificationToken() });
  challengeId = result?.challenge_id;
  if (!challengeId) throw new ApiError('The sign-in service did not return a challenge. Request a new code.');
  $('#otp-verify').hidden = false;
  $('#otp-verify input').value = '';
  $('#otp-verify input').focus();
  accountStatus.textContent = `Code sent to ${email}.`;
});
action($('#otp-verify'), accountStatus, async (event) => {
  const form = event.currentTarget;
  const code = new FormData(form).get('code');
  const signedIn = await post(paths.verifyCode, { challenge_id: challengeId, code });
  if (signedIn?.user) account = signedIn;
  form.reset();
  form.hidden = true;
  challengeId = '';
  await refreshAccount();
  if (account) {
    accountStatus.textContent = 'Signed in.';
    if (activeTab === 'history') void loadHistory();
  }
});

action($('#sign-out'), accountStatus, async () => {
  await post(paths.signOut, {});
  ++accountVersion;
  ++privacyVersion;
  account = null;
  historyRequest?.abort();
  temporaryReports.clear();
  balance();
  report.clear();
  hasReport = false;
  reportTab.hidden = true;
  $('#audit-form').reset();
  $('#otp-request').reset();
  for (const selector of ['#history-status', '#workspace-status', '#audit-status', '#billing-status', '#order-list', '#report-list', '#refund-orders']) $(selector).replaceChildren();
  selectWorkspace('audit');
  accountStatus.textContent = 'Signed out.';
});

const selectWorkspace = bindTabs($('#workspace-tabs'), panels, (id) => {
  activeTab = id;
  if (id === 'history') void loadHistory();
});
for (const [id, panel] of Object.entries(panels)) {
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', `tab-${id}`);
}

function route() {
  const id = location.hash.slice(1);
  if (id === 'account') openAccount();
  else if (sections.includes(id) && (id !== 'report' || hasReport)) selectWorkspace(id);
  else if (location.pathname.replace(/\/$/, '') === '/account/orders') selectWorkspace('history');
}
window.addEventListener('hashchange', route);
document.querySelector('.nav-actions a').addEventListener('click', (event) => {
  event.preventDefault();
  openAccount();
});

function openReport(data, sample = false) {
  report.show(data, sample);
  reportTab.hidden = false;
  hasReport = true;
  selectWorkspace('report', true);
}

$('#open-demo').addEventListener('click', () => openReport(demoReport, true));

const fileFormat = /\.(xlsx|csv|tsv)$/i;
for (const drop of document.querySelectorAll('[data-drop]')) {
  const input = document.getElementById(drop.dataset.drop);
  input.addEventListener('change', () => {
    const file = input.files[0];
    input.setCustomValidity(!file || fileFormat.test(file.name) ? '' : 'Choose an XLSX, CSV, or TSV file.');
    if (file) input.reportValidity();
  });
  drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop.classList.add('dragover');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('dragover');
    const files = event.dataTransfer.files;
    if (files.length !== 1 || !fileFormat.test(files[0].name)) {
      $('#audit-status').textContent = 'Drop one XLSX, CSV, or TSV file in this box.';
      return;
    }
    input.files = files;
    input.dispatchEvent(new Event('change'));
    $('#audit-status').textContent = '';
  });
}

function uploadPrivacyError(error) {
  const violations = error.payload?.violations;
  const rows = Array.isArray(violations) ? violations.slice(0, 8).map((item) => {
    const row = typeof item === 'object' && item ? item.row ?? item.row_number ?? item.line : null;
    return Number.isInteger(row) ? row : null;
  }).filter(Number.isInteger) : [];
  return 'Strict privacy found personal data. Clean both files and retry.' +
    (rows.length ? ` Check rows ${[...new Set(rows)].join(', ')}.` : '');
}

function auditPayload(response) {
  const data = response?.report ?? response?.data?.report ?? response;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const sections = ['anomalies', 'anomaly_rows', 'discrepancies', 'cost_waterfall', 'waterfall', 'sku_pnl', 'sku_profit', 'cash_flow', 'cashflow', 'return_clusters', 'refund_clusters', 'tax_summary', 'tax_ready'];
  if (!sections.some((key) => data[key] != null)) return null;
  const receipt = data.destruction_receipt ?? data.receipt ?? response.destruction_receipt ?? response.receipt;
  return receipt ? { ...data, destruction_receipt: receipt } : data;
}

action($('#audit-form'), $('#audit-status'), async (event) => {
  const version = privacyVersion;
  const input = new FormData(event.currentTarget);
  const isStrict = input.get('strict') === 'on';
  const keepLocal = input.get('remember_report') === 'on';
  const platform = input.get('platform');
  const mode = isStrict ? 'zero_egress' : 'managed_ephemeral';
  if (!account) await refreshAccount();
  const owner = account?.user.id;
  if (!owner) throw new ApiError('Sign in to continue.', 401);
  input.set('privacy_mode', mode);
  input.delete('strict');
  input.delete('remember_report');
  input.delete('platform');
  if (!input.get('buyer_token_column')) input.delete('buyer_token_column');
  $('#audit-status').textContent = message('upload.uploading', 'Uploading files…');
  try {
    const response = await api(paths.audit, { method: 'POST', data: input, headers: {
      'X-Privacy-Mode': mode, 'Idempotency-Key': crypto.randomUUID(),
      ...(platform !== 'auto' ? { 'X-Audit-Platform': platform } : {}),
    } });
    if (version !== privacyVersion) return;
    const data = auditPayload(response);
    if (data) {
      $('#audit-status').textContent = message('upload.complete', 'Audit complete.');
      const item = { id: response.job_id ?? data.id ?? data.destruction_receipt?.job_id ?? crypto.randomUUID(), createdAt: Date.now(), report: data };
      temporaryReports.set(item.id, item);
      if (keepLocal) {
        try { await saveLocalReport(owner, item); }
        catch { $('#workspace-status').textContent = 'Download JSON to keep a copy of this report.'; }
      }
      if (version === privacyVersion) openReport(data);
    } else if (response?.id || response?.job_id || response?.jobId) {
      const readyAt = response?.available_at
        ? new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(response.available_at * 1000))
        : null;
      $('#audit-status').textContent = readyAt
        ? `Audit submitted. Raw files were shredded immediately. Your full report will be ready in History on ${readyAt} (24-hour standard turnaround).`
        : 'Audit submitted. Your full report will be ready in History within 24 hours.';
      if (activeTab === 'history') void loadHistory();
    } else {
      throw new ApiError('The audit response is incomplete. Check History before running it again.');
    }
    void refreshAccount({ quiet: true });
  } catch (error) {
    if (version !== privacyVersion) return;
    if (error.status === 422 && isStrict && (error.payload?.error === 'PII_GATE_REJECTED' || error.payload?.violations)) {
      $('#audit-status').textContent = uploadPrivacyError(error);
    } else throw error;
  }
});

for (const id of ['checkout', 'subscription']) action(document.getElementById(id), $('#billing-status'), async (event) => {
  const kind = id === 'checkout' ? 'credits' : 'monthly';
  const quantity = kind === 'credits' ? Number($('#quantity').value) : 1;
  const out = await post(paths.checkout, { kind, quantity });
  redirect(out?.checkoutUrl ?? out?.checkout_url ?? out?.url, 'checkout');
});
action($('#portal'), $('#billing-status'), async () => {
  const out = await api(paths.portal);
  redirect(out?.portalUrl ?? out?.portal_url ?? out?.url ?? out?.link, 'billing portal');
});

function collection(result, key) {
  if (Array.isArray(result)) return result;
  const rows = result?.[key] ?? result?.data;
  if (!Array.isArray(rows)) throw new ApiError('The history response is incomplete.');
  return rows;
}

function renderHistory(container, rows, kind) {
  const list = node('ul', undefined, { class: 'tools' });
  for (const row of rows) {
    const id = row.id ?? row.order_id ?? row.job_id;
    if (id == null) continue;
    const item = node('li');
    const info = node('div');
    info.append(node('strong', row.title ?? row.plan ?? row.kind ?? String(id)));
    if (String(id) !== info.textContent) info.append(node('div', String(id), { class: 'muted' }));
    const amount = row.paid_amount ?? row.gross_minor ?? row.amount_minor;
    let date = row.createdAt ?? row.created_at;
    if (typeof date === 'number' && date < 1e12) date *= 1000;
    const parsedDate = date && new Date(date);
    const displayDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? new Intl.DateTimeFormat(document.documentElement.lang).format(parsedDate) : date;
    const readyDate = row.available_at && (row.status === 'processing' || row.state === 'processing')
      ? `Ready ${new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.available_at * 1000))}`
      : '';
    info.append(node('div', [row.status ?? row.state, readyDate, displayDate, amount != null ? formatValue(amount / 100, 'amount', row.currency) : ''].filter(Boolean).join(' · '), { class: 'muted' }));
    item.append(info);
    if (kind === 'orders') {
      const button = node('button', 'Request refund', { type: 'button', class: 'btn ghost' });
      button.addEventListener('click', () => {
        $('#refund-request input').value = String(id);
        selectWorkspace('support');
        $('#refund-request textarea').focus();
      });
      item.append(button);
    } else if (!['pending', 'queued', 'running', 'processing', 'failed'].includes(row.status ?? row.state)) {
      const button = node('button', 'Open report', { type: 'button', class: 'btn ghost' });
      action(button, $('#history-status'), async () => {
        const version = privacyVersion;
        const data = auditPayload(row.report ?? await api(`${paths.reports}/${encodeURIComponent(id)}`));
        if (version !== privacyVersion) return;
        if (!data) throw new ApiError('This report is still being prepared. Refresh history to check its status.');
        openReport(data);
      });
      item.append(button);
    }
    list.append(item);
  }
  container.replaceChildren(list.children.length ? list : node('p', `No ${kind} yet.`, { class: 'muted' }));
}

async function loadHistory() {
  historyRequest?.abort();
  historyRequest = new AbortController();
  const { signal } = historyRequest;
  const status = $('#history-status');
  status.textContent = 'Loading history…';
  if (!account) await refreshAccount({ quiet: true });
  if (signal.aborted) return;
  const owner = account?.user.id;
  if (!owner) {
    status.textContent = 'Sign in to see your history.';
    return;
  }
  const results = await Promise.allSettled([
    api(paths.orders, { signal }), api(paths.reports, { signal }), localReports(owner),
  ]);
  if (signal.aborted) return;
  const messages = [];
  status.textContent = '';
  for (const [index, result] of results.slice(0, 2).entries()) {
    const key = index === 0 ? 'orders' : 'reports';
    try {
      if (result.status === 'rejected' && index === 0) throw result.reason;
      let rows = result.status === 'fulfilled' ? collection(result.value, key) : [];
      if (index === 1) {
        const local = results[2].status === 'fulfilled' ? results[2].value : [];
        const unique = new Map(rows.map((row) => [row.id ?? row.job_id, row]));
        [...local, ...temporaryReports.values()].forEach((row) => unique.set(row.id, row));
        rows = [...unique.values()].reverse();
      }
      renderHistory(index === 0 ? $('#order-list') : $('#report-list'), rows, key);
      if (index === 0) $('#refund-orders').replaceChildren(...rows.map((row) => row.id ?? row.order_id).filter((id) => id != null).map((id) => node('option', undefined, { value: id })));
    } catch (error) {
      if (error.status === 401) messages.push('Sign in to see your history.');
      else messages.push(error.message);
    }
  }
  status.textContent = [...new Set(messages)].join(' ');
}

$('#history-refresh').addEventListener('click', () => void loadHistory());
for (const [id, path] of [['ticket', paths.tickets], ['refund-request', paths.refund]]) {
  const form = document.getElementById(id);
  const status = form.querySelector('[role=status]');
  action(form, status, async () => {
    const fields = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
    if (Object.entries(fields).some(([key, value]) => (key !== 'order_id' || id === 'refund-request') && !value)) {
      throw new ApiError('Fill in the required fields.');
    }
    if (!fields.order_id) delete fields.order_id;
    if (fields.subject) {
      fields.message = `${fields.subject}\n\n${fields.message}`;
      if (fields.message.length > 4000) throw new ApiError('Keep the subject and message within 4,000 characters.');
      delete fields.subject;
    }
    const response = await post(path, fields);
    const reference = response?.id ?? response?.ticketId ?? response?.refundId;
    form.reset();
    status.textContent = (id === 'ticket' ? 'Support ticket submitted.' : 'Refund request submitted.') + (reference ? ` Reference: ${reference}` : '');
  });
}

route();
const oauthChallenge = new URLSearchParams(location.search).get('challenge_id');
if (/^[a-f0-9]{64}$/.test(oauthChallenge ?? '')) {
  challengeId = oauthChallenge;
  openAccount('Enter the code sent to your email to finish signing in.');
  $('#otp-verify').hidden = false;
}
if (!dialog.open && activeTab !== 'history') void refreshAccount({ quiet: true });
if (new URLSearchParams(location.search).has('order_id')) {
  $('#workspace-status').textContent = 'Checkout returned. Refresh History to see the payment status and open Account to check your balance.';
}
