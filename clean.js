const engine = window.TanramisuSanitizer;
const $ = (selector) => document.querySelector(selector);
const copy = {
  en: ['Keep', 'Remove', 'Replace with code', 'Hidden worksheets', 'Private key loaded', 'Choose a valid private key JSON.', 'Choose a supported spreadsheet.', 'This sheet has no data.', 'Review the detected private fields before exporting.', 'Choose a report and private key.', 'Restored codes', 'Rows', 'Fields removed', 'Values masked', 'Private codes', 'Sheet parsed'],
  'zh-CN': ['保留', '删除', '换成代号', '隐藏工作表', '已加载私钥', '请选择有效的私钥 JSON。', '请选择可读取的表格。', '这张表没有数据。', '导出前请处理检测到的隐私字段。', '请选择报告和私钥。', '已还原代号', '行数', '已删除字段', '已遮盖值', '私钥代号', '已读取工作表'],
  ja: ['保持', '削除', 'コードに置換', '非表示シート', '秘密鍵を読み込みました', '有効な秘密鍵 JSON を選んでください。', '対応する表を選んでください。', 'このシートにはデータがありません。', '出力前に検出された個人情報を確認してください。', 'レポートと秘密鍵を選んでください。', '復元したコード数', '行数', '削除したフィールド', 'マスクした値', '秘密鍵のコード数', 'シートを読み込みました'],
  de: ['Behalten', 'Entfernen', 'Durch Code ersetzen', 'Ausgeblendete Blätter', 'Schlüssel geladen', 'Wähle eine gültige private JSON-Schlüsseldatei.', 'Wähle eine unterstützte Tabelle.', 'Dieses Blatt enthält keine Daten.', 'Prüfe erkannte private Felder vor dem Export.', 'Wähle einen Bericht und einen privaten Schlüssel.', 'Wiederhergestellte Codes', 'Zeilen', 'Entfernte Felder', 'Maskierte Werte', 'Private Codes', 'Blatt gelesen'],
  es: ['Conservar', 'Quitar', 'Sustituir por código', 'Hojas ocultas', 'Clave privada cargada', 'Elige un JSON válido de clave privada.', 'Elige una hoja compatible.', 'La hoja no tiene datos.', 'Revisa los campos privados detectados antes de exportar.', 'Elige un informe y una clave privada.', 'Códigos restaurados', 'Filas', 'Campos eliminados', 'Valores ocultos', 'Códigos privados', 'Hoja leída'],
};

const language = () => document.documentElement.lang === 'zh-TW' ? 'zh-CN' : document.documentElement.lang;
const labels = () => copy[language()] ?? copy.en;
const buyerCodeLabels = {
  en: 'Replace with buyer code for audits', 'zh-CN': '换成核账用的买家代号',
  ja: '監査用の購入者コードに置換', de: 'Durch Käufercode für Prüfungen ersetzen',
  es: 'Sustituir por código de comprador',
};
const optionLabel = (position) => labels()[position === 3 ? -1 : position] ?? buyerCodeLabels[language()] ?? buyerCodeLabels.en;
const actions = ['keep', 'drop', 'token', 'buyer'];
const privateKey = /_PRIVATE_KEY_DO_NOT_UPLOAD\.json$/i;
const editor = $('#clean-editor');
const sheet = $('#sheet');
const status = $('#clean-status');
const keyStatus = $('#key-status');
const preview = $('#clean-preview');
const columns = $('#columns');
let workbook;
let name;
let vault = {};
let fileLoad = 0;
let keyLoad = 0;
let keyBlocked = false;

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function save(content, type, filename) {
  const link = element('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function loadKey(file) {
  return engine.readVault(JSON.parse(await file.text()));
}

function updateKeyStatus() {
  keyStatus.textContent = Object.keys(vault).length ? `${labels()[4]} · ${Object.keys(vault).length}` : '';
}

$('#prior-key').addEventListener('change', async (event) => {
  const file = event.currentTarget.files[0];
  const request = ++keyLoad;
  preview.hidden = true;
  keyBlocked = Boolean(file);
  keyStatus.textContent = '';
  try {
    const next = file ? await loadKey(file) : {};
    if (request !== keyLoad) return;
    vault = next;
    keyBlocked = false;
    updateKeyStatus();
  } catch {
    if (request === keyLoad) keyStatus.textContent = labels()[5];
  }
});

$('#clean-input').addEventListener('change', async (event) => {
  const file = event.currentTarget.files[0];
  const request = ++fileLoad;
  editor.hidden = true;
  preview.hidden = true;
  status.textContent = '';
  workbook = undefined;
  if (!file) return;
  try {
    if (!/\.(xlsx|xls|ods|csv|tsv)$/i.test(file.name) || privateKey.test(file.name)) throw new Error();
    const parsed = engine.parseFileBuffer(await file.arrayBuffer(), file.name);
    if (request !== fileLoad) return;
    workbook = parsed;
    name = file.name.replace(/\.[^.]+$/, '');
    sheet.replaceChildren(...workbook.sheetNames.map((label) => element('option', label)));
    editor.hidden = false;
    selectSheet();
  } catch {
    if (request === fileLoad) status.textContent = labels()[6];
  }
});

function selectSheet() {
  if (!workbook) return;
  preview.hidden = true;
  const rows = workbook.sheets[sheet.value];
  const signals = engine.getColumnSampleSignals(rows);
  $('#hidden-sheets').textContent = workbook.hiddenSheets.length ? `${labels()[3]} · ${workbook.hiddenSheets.join(', ')}` : '';
  status.textContent = rows?.length ? `${labels()[15]} · ${workbook.format} · ${workbook.encoding}` : labels()[7];
  columns.replaceChildren(...signals.map(({ header, headerPii, cellPiiTypes, suggestedAction }, index) => {
    const row = element('tr');
    const select = element('select');
    select.setAttribute('aria-label', header || String(index + 1));
    actions.forEach((value, position) => {
      const option = element('option', optionLabel(position));
      option.value = value;
      select.append(option);
    });
    select.value = suggestedAction;
    const cell = element('td');
    cell.append(select);
    row.append(element('td', header || String(index + 1)), element('td', [...new Set([...(headerPii ? ['PII'] : []), ...cellPiiTypes])].join(', ') || '—'), cell);
    return row;
  }));
}
sheet.addEventListener('change', selectSheet);
editor.addEventListener('change', (event) => {
  preview.hidden = true;
  if (event.target.value !== 'buyer' || !columns.contains(event.target)) return;
  columns.querySelectorAll('select').forEach((select) => {
    if (select !== event.target && select.value === 'buyer') select.value = 'token';
  });
});
document.addEventListener('languagechange', () => {
  columns.querySelectorAll('select').forEach((select) => [...select.options].forEach((option, index) => { option.textContent = optionLabel(index); }));
  if (!keyBlocked) updateKeyStatus();
});

function currentResult() {
  if (keyBlocked) throw new Error(labels()[5]);
  const rows = workbook?.sheets[sheet.value];
  if (!rows?.length) throw new Error(labels()[7]);
  const selections = [...columns.querySelectorAll('select')].map((select) => select.value);
  if (selections.every((value) => value === 'drop')) throw new Error(labels()[7]);
  const kept = selections.filter((value) => value !== 'drop');
  const result = engine.sanitizeRows(rows, selections.map((value) => value === 'buyer' ? 'token' : value), {
    maskCells: $('#mask').checked, vault,
  });
  const buyer = kept.indexOf('buyer');
  if (buyer >= 0) {
    if (result.cleanRows[0].includes('buyer_token')) throw new Error('Keep one buyer code column for the audit.');
    result.cleanRows[0][buyer] = 'buyer_token';
  }
  return result;
}

function showPreview(rows) {
  const table = element('table');
  const heading = table.createTHead().insertRow();
  rows[0].forEach((field) => {
    const col = element('th', field);
    col.scope = 'col';
    heading.append(col);
  });
  const body = table.createTBody();
  rows.slice(1, 9).forEach((values) => {
    const row = body.insertRow();
    values.forEach((value) => { row.insertCell().textContent = value; });
  });
  preview.replaceChildren(table);
  preview.hidden = false;
}

function run(mode) {
  try {
    const result = currentResult();
    const findings = engine.verifyCleanRows(result.cleanRows);
    const count = new Intl.NumberFormat(document.documentElement.lang);
    if (findings.length) {
      preview.hidden = true;
      status.textContent = `${labels()[8]} ${findings.join(' · ')}`;
      return;
    }
    const stem = workbook.sheetNames.length > 1 ? `${name}_${sheet.value.replace(/[<>:"/\\|?*]/g, '_')}` : name;
    if (mode === 'key') {
      save(JSON.stringify(result.vault, null, 2), 'application/json;charset=utf-8', `${name}_PRIVATE_KEY_DO_NOT_UPLOAD.json`);
      vault = result.vault;
    } else if (mode === 'csv') {
      save(engine.rowsToUtf8BomCsv(result.cleanRows), 'text/csv;charset=utf-8', `${stem}_clean.csv`);
      vault = result.vault;
    } else showPreview(result.cleanRows);
    status.textContent = [
      `${labels()[11]} ${count.format(result.cleanRows.length - 1)}`,
      `${labels()[12]} ${count.format(result.droppedCols)}`,
      `${labels()[13]} ${count.format(result.redactedCells)}`,
      `${labels()[14]} ${count.format(Object.keys(result.vault).length)}`,
    ].join(' · ');
  } catch (error) {
    status.textContent = error.message;
  }
}

$('#run-clean').addEventListener('click', () => run('preview'));
$('#save-clean').addEventListener('click', () => run('csv'));
$('#save-key').addEventListener('click', () => run('key'));

$('#restore').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const result = $('#restore-status');
  const file = $('#restore-input').files[0];
  const key = $('#restore-key').files[0];
  button.disabled = true;
  result.textContent = '';
  try {
    if (!file || !key || privateKey.test(file.name)) throw new Error(labels()[9]);
    const mapping = await loadKey(key);
    const { text } = engine.decodeBytesAuto(new Uint8Array(await file.arrayBuffer()));
    const ext = file.name.split('.').at(-1).toLowerCase();
    let replacements = 0;
    const replace = (value, encode) => {
      const restored = engine.restoreTextWithVault(value, mapping, encode);
      replacements += restored.replacements;
      return restored.restored;
    };
    let output;
    let type;
    if (ext === 'json') {
      JSON.parse(text);
      output = replace(text, (value) => JSON.stringify(value).slice(1, -1));
      type = 'application/json';
    } else if (ext === 'csv' || ext === 'tsv') {
      const rows = engine.parseCSV(text, ext === 'tsv' ? '\t' : engine.detectDelimiter(text));
      output = engine.rowsToUtf8BomCsv(rows.map((row) => row.map((cell) => {
        const value = replace(cell);
        return value !== cell && /^[\s\uFEFF]*[=+\-@]/.test(value) ? "'" + value : value;
      })));
      type = 'text/csv';
    } else if (ext === 'txt') {
      output = replace(text);
      type = 'text/plain';
    } else throw new Error(labels()[9]);
    const suffix = ext === 'tsv' ? 'csv' : ext;
    save(output, type + ';charset=utf-8', `${file.name.replace(/\.[^.]+$/, '')}_restored.${suffix}`);
    result.textContent = `${labels()[10]} · ${replacements}`;
  } catch (error) {
    result.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
