// =========================================================================
// EXPORT EXCEL (LOYAL & LOGARITMA) MENGGUNAKAN EXCELJS
// =========================================================================

const TEMPLATE_CONFIG = {
  loyal: {
    label: 'PT Loyal Global Pacific',
    file: 'template_loyal.xlsx',
    invPlaceholder: 'LGP2026-XII-008',
    poPlaceholder: 'LGP-PO021',
    maxPoRows: 7
  },
  logaritma: {
    label: 'PT Logaritma Importa Pratama',
    file: 'template_logaritma.xlsx',
    invPlaceholder: 'LIP26-12002',
    poPlaceholder: 'CMS-12002ID',
    maxPoRows: 8
  }
};

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseInputDateToUTC(dateStr) {
  const [y, m, d] = (dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateUpperEnglish(dateStr) {
  const dt = parseInputDateToUTC(dateStr);
  const months = [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'
  ];
  return `${months[dt.getUTCMonth()]} ${dt.getUTCDate()}, ${dt.getUTCFullYear()}`;
}

function detectTemplateFromActiveSession() {
  const ses = sessions.find(s => s.id === activeSessionId);
  const nameLower = (ses?.name || '').toLowerCase();
  if (nameLower.includes('logaritma')) return 'logaritma';
  return 'loyal';
}

function handleExportTemplateChange() {
  const tplKey = document.getElementById('expTemplate').value;
  const cfg = TEMPLATE_CONFIG[tplKey] || TEMPLATE_CONFIG.loyal;

  document.getElementById('expInvNo').placeholder = cfg.invPlaceholder;
  document.getElementById('expPoNo').placeholder = cfg.poPlaceholder;

  const poWarn = document.getElementById('exportPoWarn');
  if (items.length > cfg.maxPoRows) {
    poWarn.textContent = `Catatan: Jumlah seri lebih dari ${cfg.maxPoRows}. Sheet PO di template ini hanya memiliki ${cfg.maxPoRows} baris.`;
    poWarn.classList.remove('hidden');
  } else {
    poWarn.classList.add('hidden');
  }
}

function openExportExcelModal() {
  const modal = document.getElementById('exportExcelModal');
  const errEl = document.getElementById('exportErrorMsg');

  errEl.classList.add('hidden');
  errEl.textContent = '';

  // Auto-detect template dari nama sesi aktif
  document.getElementById('expTemplate').value = detectTemplateFromActiveSession();
  handleExportTemplateChange();

  const today = getTodayDateString();
  const invDateEl = document.getElementById('expInvDate');
  const poDateEl = document.getElementById('expPoDate');
  if (!invDateEl.value) invDateEl.value = today;
  if (!poDateEl.value) poDateEl.value = today;

  const currentWeight = document.getElementById('grossWeight').value;
  if (currentWeight) {
    document.getElementById('expWeight').value = currentWeight;
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeExportExcelModal() {
  const modal = document.getElementById('exportExcelModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function handleExportBackdropClick(event) {
  if (event.target.id === 'exportExcelModal') {
    closeExportExcelModal();
  }
}

function getNormalizedItemsForExport() {
  return items.map(it => {
    const qty = Number(it.qty) || 0;
    const tot = Number(it.totalPrice) || 0;
    const unitPrice = qty > 0 ? Number((tot / qty).toFixed(4)) : (Number(it.unitPrice) || 0);
    const amount = Number((qty * unitPrice).toFixed(2));
    return {
      qty,
      unit: it.unitType === 'KGM' ? 'KGS' : 'PCS',
      name: (it.name || 'BARANG').trim().toUpperCase(),
      unitPrice,
      amount
    };
  });
}

// =========================================================================
// FILLER 1: LOYAL (template_loyal.xlsx)
// =========================================================================
function fillLoyalWorkbook(workbook, payload, validItems) {
  const wsIN = workbook.getWorksheet('IN');
  const wsPL = workbook.getWorksheet('PL');
  const wsPO = workbook.getWorksheet('PO');

  if (!wsIN || !wsPL || !wsPO) {
    throw new Error('Template Loyal harus memiliki 3 sheet bernama "IN", "PL", dan "PO".');
  }

  // SHEET 1: IN
  wsIN.getCell('I10').value = payload.invNo;
  wsIN.getCell('I11').value = payload.invDateUTC;

  for (let r = 18; r <= 38; r++) {
    ['B', 'C', 'D', 'H', 'I'].forEach(col => { wsIN.getCell(`${col}${r}`).value = null; });
  }

  const unitPriceFmt = wsIN.getCell('H18').numFmt;
  const amountFmt = wsIN.getCell('I18').numFmt;
  let grandTotal = 0;
  const maxInItems = Math.min(validItems.length, 21);

  for (let i = 0; i < maxInItems; i++) {
    const r = 18 + i;
    const it = validItems[i];
    grandTotal += it.amount;

    wsIN.getCell(`B${r}`).value = it.qty;
    wsIN.getCell(`C${r}`).value = it.unit;
    wsIN.getCell(`D${r}`).value = it.name;

    const cellH = wsIN.getCell(`H${r}`);
    cellH.value = it.unitPrice;
    cellH.numFmt = unitPriceFmt;

    const cellI = wsIN.getCell(`I${r}`);
    cellI.value = { formula: `H${r}*B${r}`, result: it.amount };
    cellI.numFmt = amountFmt;
  }

  const lastInRow = Math.max(24, 18 + maxInItems - 1);
  wsIN.getCell('I39').value = { formula: `SUM(I18:I${lastInRow})`, result: Number(grandTotal.toFixed(2)) };
  wsIN.getCell('K39').value = { formula: 'I39*0.5%', result: Number((grandTotal * 0.005).toFixed(2)) };

  // SHEET 2: PL
  for (let r = 18; r <= 38; r++) {
    ['B', 'C', 'D', 'H', 'I'].forEach(col => { wsPL.getCell(`${col}${r}`).value = null; });
  }

  for (let i = 0; i < maxInItems; i++) {
    const r = 18 + i;
    const it = validItems[i];
    wsPL.getCell(`B${r}`).value = { formula: `IN!B${r}`, result: it.qty };
    wsPL.getCell(`C${r}`).value = { formula: `IN!C${r}`, result: it.unit };
    wsPL.getCell(`D${r}`).value = { formula: `IN!D${r}`, result: it.name };
  }

  wsPL.getCell('H18').value = payload.pkgsText;
  wsPL.getCell('I18').value = payload.weightText;
  wsPL.getCell('I39').value = { formula: 'H18', result: payload.pkgsText };
  wsPL.getCell('I40').value = { formula: 'I18', result: payload.weightText };

  // SHEET 3: PO
  wsPO.getCell('H13').value = payload.poNo;
  wsPO.getCell('H14').value = payload.poDateUTC;

  for (let r = 21; r <= 27; r++) {
    ['B', 'C', 'D', 'G', 'H'].forEach(col => { wsPO.getCell(`${col}${r}`).value = null; });
  }

  const poUnitFmt = wsPO.getCell('G21').numFmt;
  const poAmtFmt = wsPO.getCell('H21').numFmt;
  const maxPoItems = Math.min(validItems.length, 7);
  let poTotal = 0;

  for (let i = 0; i < maxPoItems; i++) {
    const inRow = 18 + i;
    const poRow = 21 + i;
    const it = validItems[i];
    poTotal += it.amount;

    wsPO.getCell(`B${poRow}`).value = { formula: `IN!B${inRow}`, result: it.qty };
    wsPO.getCell(`C${poRow}`).value = { formula: `IN!C${inRow}`, result: it.unit };
    wsPO.getCell(`D${poRow}`).value = { formula: `IN!D${inRow}`, result: it.name };

    const cellG = wsPO.getCell(`G${poRow}`);
    cellG.value = { formula: `IN!H${inRow}`, result: it.unitPrice };
    cellG.numFmt = poUnitFmt;

    const cellH = wsPO.getCell(`H${poRow}`);
    cellH.value = { formula: `G${poRow}*B${poRow}`, result: it.amount };
    cellH.numFmt = poAmtFmt;
  }

  wsPO.getCell('H31').value = { formula: 'SUM(H21:H27)', result: Number(poTotal.toFixed(2)) };
}

// =========================================================================
// FILLER 2: LOGARITMA (template_logaritma.xlsx)
// =========================================================================
function fillLogaritmaWorkbook(workbook, payload, validItems) {
  const wsIN = workbook.getWorksheet('IN');
  const wsPL = workbook.getWorksheet('PL');
  const wsPO = workbook.getWorksheet('PO');

  if (!wsIN || !wsPL || !wsPO) {
    throw new Error('Template Logaritma harus memiliki 3 sheet bernama "IN", "PL", dan "PO".');
  }

  // SHEET 1: IN
  wsIN.getCell('G8').value = payload.invNo;
  wsIN.getCell('G10').value = payload.invDateUpper;

  for (let r = 21; r <= 41; r++) {
    ['C', 'D', 'G', 'H', 'I', 'J'].forEach(col => { wsIN.getCell(`${col}${r}`).value = null; });
  }

  const unitPriceFmt = wsIN.getCell('I21').numFmt;
  const amountFmt = wsIN.getCell('J21').numFmt;
  let grandTotal = 0;
  const maxInItems = Math.min(validItems.length, 21); // baris 21..41

  wsIN.getCell('C21').value = payload.pkgsText;

  for (let i = 0; i < maxInItems; i++) {
    const r = 21 + i;
    const it = validItems[i];
    grandTotal += it.amount;

    wsIN.getCell(`D${r}`).value = it.name;
    wsIN.getCell(`G${r}`).value = it.qty;
    wsIN.getCell(`H${r}`).value = it.unit;

    const cellI = wsIN.getCell(`I${r}`);
    cellI.value = it.unitPrice;
    if (unitPriceFmt) cellI.numFmt = unitPriceFmt;

    const cellJ = wsIN.getCell(`J${r}`);
    cellJ.value = { formula: `I${r}*G${r}`, result: it.amount };
    if (amountFmt) cellJ.numFmt = amountFmt;
  }

  wsIN.getCell('J42').value = { formula: 'SUM(J21:J41)', result: Number(grandTotal.toFixed(2)) };
  wsIN.getCell('L43').value = { formula: 'J42*0.5%', result: Number((grandTotal * 0.005).toFixed(2)) };

  // SHEET 2: PL
  wsPL.getCell('G8').value = { formula: 'IN!G8', result: payload.invNo };
  wsPL.getCell('G10').value = { formula: 'IN!G10', result: payload.invDateUpper };

  for (let r = 21; r <= 41; r++) {
    ['C', 'D', 'G', 'H', 'I'].forEach(col => { wsPL.getCell(`${col}${r}`).value = null; });
  }

  wsPL.getCell('C21').value = { formula: 'IN!C21', result: payload.pkgsText };
  wsPL.getCell('I21').value = payload.weightText;

  for (let i = 0; i < maxInItems; i++) {
    const r = 21 + i;
    const it = validItems[i];
    wsPL.getCell(`D${r}`).value = { formula: `IN!D${r}`, result: it.name };
    wsPL.getCell(`G${r}`).value = { formula: `IN!G${r}`, result: it.qty };
    wsPL.getCell(`H${r}`).value = { formula: `IN!H${r}`, result: it.unit };
  }

  wsPL.getCell('B46').value = { formula: 'IN!C21', result: payload.pkgsText };
  wsPL.getCell('B47').value = { formula: 'I21', result: payload.weightText };

  // SHEET 3: PO
  wsPO.getCell('J14').value = payload.poNo;
  wsPO.getCell('J16').value = payload.poDateUpper;

  for (let r = 25; r <= 32; r++) {
    ['A', 'B', 'E', 'F', 'H', 'J'].forEach(col => { wsPO.getCell(`${col}${r}`).value = null; });
  }

  const poUnitFmt = wsPO.getCell('H25').numFmt;
  const poAmtFmt = wsPO.getCell('J25').numFmt;
  const maxPoItems = Math.min(validItems.length, 8); // baris 25..32
  let poTotal = 0;

  for (let i = 0; i < maxPoItems; i++) {
    const inRow = 21 + i;
    const poRow = 25 + i;
    const it = validItems[i];
    poTotal += it.amount;

    wsPO.getCell(`A${poRow}`).value = i + 1;
    wsPO.getCell(`B${poRow}`).value = { formula: `IN!D${inRow}`, result: it.name };
    wsPO.getCell(`E${poRow}`).value = { formula: `IN!G${inRow}`, result: it.qty };
    wsPO.getCell(`F${poRow}`).value = { formula: `IN!H${inRow}`, result: it.unit };

    const cellH = wsPO.getCell(`H${poRow}`);
    cellH.value = { formula: `IN!I${inRow}`, result: it.unitPrice };
    if (poUnitFmt) cellH.numFmt = poUnitFmt;

    const cellJ = wsPO.getCell(`J${poRow}`);
    cellJ.value = { formula: `IN!J${inRow}`, result: it.amount };
    if (poAmtFmt) cellJ.numFmt = poAmtFmt;
  }

  wsPO.getCell('J33').value = { formula: 'SUM(J25:J32)', result: Number(poTotal.toFixed(2)) };
}

// =========================================================================
// MAIN EXPORT HANDLER
// =========================================================================
async function generateExcelDocument(event) {
  event.preventDefault();

  const btn = document.getElementById('btnDownloadExcel');
  const errEl = document.getElementById('exportErrorMsg');
  const origBtnHtml = btn.innerHTML;

  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.innerHTML = '<span>Memproses...</span>';

  try {
    const tplKey = document.getElementById('expTemplate').value;
    const cfg = TEMPLATE_CONFIG[tplKey] || TEMPLATE_CONFIG.loyal;

    const invNo = document.getElementById('expInvNo').value.trim();
    const invDateRaw = document.getElementById('expInvDate').value;
    const poNo = document.getElementById('expPoNo').value.trim();
    const poDateRaw = document.getElementById('expPoDate').value;
    const pkgs = document.getElementById('expPackages').value.trim();
    const weight = document.getElementById('expWeight').value.trim();

    const payload = {
      invNo,
      invDateUTC: parseInputDateToUTC(invDateRaw),
      invDateUpper: formatDateUpperEnglish(invDateRaw),
      poNo,
      poDateUTC: parseInputDateToUTC(poDateRaw),
      poDateUpper: formatDateUpperEnglish(poDateRaw),
      pkgsText: `${pkgs} PKGS`,
      weightText: `${weight} KGS`
    };

    const response = await fetch(cfg.file);
    if (!response.ok) {
      throw new Error(`File "${cfg.file}" tidak ditemukan di folder root project.`);
    }
    const arrayBuffer = await response.arrayBuffer();

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(arrayBuffer);

    const validItems = getNormalizedItemsForExport();

    if (tplKey === 'logaritma') {
      fillLogaritmaWorkbook(workbook, payload, validItems);
    } else {
      fillLoyalWorkbook(workbook, payload, validItems);
    }

    const outBuffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([outBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeFilename = invNo.replace(/[^a-zA-Z0-9_-]/g, '_') || `Dokumen_${tplKey}`;
    a.download = `${safeFilename}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    closeExportExcelModal();
  } catch (err) {
    console.error('Export Excel error:', err);
    errEl.textContent = err.message || 'Gagal membuat file Excel.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.innerHTML = origBtnHtml;
  }
}
