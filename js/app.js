const SUPABASE_URL = 'https://wklimgcxbwejmzqfrjal.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_NyQJPDVQ8IfqQtnAKzYcbw_yIFrKMaf';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let saveTimer = null;

let sessions = [];
let activeSessionId = null;
let isLoadingSession = false;

let sidebarExpanded = localStorage.getItem('berapanyak_sidebar_expanded') === 'true';
let sessionSearchQuery = '';
let activeCompanyFilter = 'all'; // 'all' | 'logaritma' | 'loyal'

let hsFavorites = [];
let hsPickerTargetItemId = null; // null = mode kelola, number = mode pilih untuk seri

let priceInputMode = 'total';
let items = [];
let nextId = 2;

let recommendedScaleFactor = 1;
let recommendedInvoice = 0;
let recommendedWeight = 0;

const categoryStyles = [
  { badge: 'bg-blue-100 text-blue-800 border-blue-200', pill: 'bg-blue-50 text-blue-900 border-blue-200' },
  { badge: 'bg-rose-100 text-rose-800 border-rose-200', pill: 'bg-rose-50 text-rose-900 border-rose-200' },
  { badge: 'bg-amber-100 text-amber-900 border-amber-200', pill: 'bg-amber-50 text-amber-900 border-amber-200' },
  { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', pill: 'bg-emerald-50 text-emerald-900 border-emerald-200' }
];

// =========================================================================
// SIDEBAR COLLAPSE, FILTER & MOBILE DRAWER
// =========================================================================
function isDesktopView() {
  return window.innerWidth >= 1024;
}

function applySidebarState() {
  const aside = document.getElementById('appSidebar');
  const headerRow = document.getElementById('sidebarHeaderRow');
  const icon = document.getElementById('toggleSidebarIcon');
  const expandedEls = document.querySelectorAll('.sidebar-expanded-only');
  const collapsedEls = document.querySelectorAll('.sidebar-collapsed-only');

  if (sidebarExpanded && isDesktopView()) {
    aside.classList.remove('lg:w-[76px]');
    aside.classList.add('lg:w-[232px]');
    headerRow.classList.remove('flex-col');
    headerRow.classList.add('flex-row');
    icon.classList.add('rotate-180');
    expandedEls.forEach(el => el.classList.remove('hidden'));
    collapsedEls.forEach(el => el.classList.add('hidden'));
  } else {
    aside.classList.remove('lg:w-[232px]');
    aside.classList.add('lg:w-[76px]');
    headerRow.classList.remove('flex-row');
    headerRow.classList.add('flex-col');
    icon.classList.remove('rotate-180');
    expandedEls.forEach(el => el.classList.add('hidden'));
    collapsedEls.forEach(el => el.classList.remove('hidden'));
  }
  renderSessionSidebar();
}

function toggleSidebar() {
  sidebarExpanded = !sidebarExpanded;
  localStorage.setItem('berapanyak_sidebar_expanded', sidebarExpanded ? 'true' : 'false');
  applySidebarState();
}

function openMobileDrawer() {
  document.getElementById('mobileDrawerBackdrop').classList.remove('hidden');
  document.getElementById('mobileDrawer').classList.remove('-translate-x-full');
  renderMobileDrawerList();
}

function closeMobileDrawer() {
  document.getElementById('mobileDrawerBackdrop').classList.add('hidden');
  document.getElementById('mobileDrawer').classList.add('-translate-x-full');
}

function handleSearchInput(val) {
  sessionSearchQuery = (val || '').toLowerCase();
  const dInput = document.getElementById('desktopSearchInput');
  const mInput = document.getElementById('mobileSearchInput');
  if (dInput && dInput.value.toLowerCase() !== sessionSearchQuery) dInput.value = val;
  if (mInput && mInput.value.toLowerCase() !== sessionSearchQuery) mInput.value = val;
  renderSessionSidebar();
  renderMobileDrawerList();
}

function setCompanyFilter(filterKey) {
  activeCompanyFilter = filterKey;
  document.querySelectorAll('.filter-chip').forEach(btn => {
    const isSelected = btn.getAttribute('data-filter') === filterKey;
    if (isSelected) {
      btn.className = btn.className
        .replace(/bg-white|text-slate-600|border-slate-200|hover:bg-slate-50/g, '')
        .trim() + ' bg-[#24384D] text-white border-[#24384D]';
    } else {
      btn.className = btn.className
        .replace(/bg-\[#24384D\]|text-white|border-\[#24384D\]/g, '')
        .trim() + ' bg-white text-slate-600 border-slate-200 hover:bg-slate-50';
    }
  });
  renderSessionSidebar();
  renderMobileDrawerList();
}

window.addEventListener('resize', () => {
  applySidebarState();
});

// =========================================================================
// =========================================================================
// HS CODE FAVORIT & PRESET TARIF (Supabase: hs_favorites)
// =========================================================================
async function loadHsFavoritesFromSupabase() {
  try {
    const { data, error } = await sb
      .from('hs_favorites')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      hsFavorites = data;
    }
  } catch (e) {
    console.warn('Gagal load HS favorit:', e);
  }
}

function openHsFavModal(targetItemId = null) {
  hsPickerTargetItemId = targetItemId;
  const modal = document.getElementById('hsFavModal');
  const subtitle = document.getElementById('hsFavModalSubtitle');
  subtitle.textContent = targetItemId
    ? 'Klik "Pakai" untuk langsung mengisi nama produk, satuan & tarif BM/PPN/PPh'
    : 'Simpan nama produk, HS Code, satuan, dan tarif BM/PPN/PPh';

  renderHsFavList();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeHsFavModal() {
  const modal = document.getElementById('hsFavModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  hsPickerTargetItemId = null;
}

function handleHsFavBackdropClick(event) {
  if (event.target.id === 'hsFavModal') closeHsFavModal();
}

function renderHsFavList() {
  const listEl = document.getElementById('hsFavList');
  if (hsFavorites.length === 0) {
    listEl.innerHTML = `<div class="text-center text-xs text-slate-400 py-6 font-semibold bg-slate-50 rounded-xl border border-dashed border-slate-200">Belum ada HS Code favorit. Tambah di form atas!</div>`;
    return;
  }

  listEl.innerHTML = hsFavorites.map(fav => {
    const unit = fav.unit_type || 'PCE';
    const bm = Number(fav.bm) || 0;
    const ppn = fav.ppn !== undefined && fav.ppn !== null ? Number(fav.ppn) : 11;
    const pph = fav.pph !== undefined && fav.pph !== null ? Number(fav.pph) : 2.5;

    return `
      <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(fav.product_name)}</span>
            <span class="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 text-[9px] font-extrabold shrink-0">${escapeHtml(unit)}</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-mono-num">
            <span class="font-extrabold text-[#2B4865]">${escapeHtml(fav.hs_code)}</span>
            <span class="text-slate-300">•</span>
            <span class="px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-900 font-bold">BM ${bm}%</span>
            <span class="px-1.5 py-0.5 rounded bg-blue-100/80 text-blue-900 font-bold">PPN ${ppn}%</span>
            <span class="px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-900 font-bold">PPh ${pph}%</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${hsPickerTargetItemId ? `
            <button type="button" onclick="applyHsFavToItem('${fav.id}')"
              class="px-2.5 py-1.5 rounded-lg bg-[#24384D] hover:bg-[#1a2938] text-white text-[10px] font-extrabold transition">
              Pakai
            </button>
          ` : ''}
          <button type="button" onclick="copyHsCode('${escapeHtml(fav.hs_code)}', this)" title="Copy HS Code"
            class="px-2 py-1.5 rounded-lg bg-white hover:bg-slate-200 text-slate-600 border border-slate-300 text-[10px] font-bold transition">
            Copy
          </button>
          <button type="button" onclick="deleteHsFavorite('${fav.id}')" title="Hapus"
            class="w-7 h-7 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function addHsFavorite(event) {
  event.preventDefault();
  const prodInp = document.getElementById('hsFavProductInput');
  const codeInp = document.getElementById('hsFavCodeInput');
  const unitInp = document.getElementById('hsFavUnitInput');
  const bmInp = document.getElementById('hsFavBmInput');
  const ppnInp = document.getElementById('hsFavPpnInput');
  const pphInp = document.getElementById('hsFavPphInput');

  const product_name = prodInp.value.trim();
  const hs_code = codeInp.value.trim();
  if (!product_name || !hs_code) return;

  const newFav = {
    id: 'hs_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    product_name,
    hs_code,
    unit_type: unitInp.value || 'PCE',
    bm: parseFloat(bmInp.value) || 0,
    ppn: parseFloat(ppnInp.value) || 0,
    pph: parseFloat(pphInp.value) || 0,
    created_at: new Date().toISOString()
  };

  hsFavorites.unshift(newFav);
  prodInp.value = '';
  codeInp.value = '';
  unitInp.value = 'PCE';
  bmInp.value = '0';
  ppnInp.value = '11';
  pphInp.value = '2.5';
  renderHsFavList();

  const { error } = await sb.from('hs_favorites').insert(newFav);
  if (error) {
    console.error('Gagal simpan HS favorit:', error);
    alert('Gagal menyimpan ke Supabase. Pastikan kolom baru di tabel hs_favorites sudah ditambahkan.');
  }
}

async function deleteHsFavorite(id) {
  hsFavorites = hsFavorites.filter(f => f.id !== id);
  renderHsFavList();

  const { error } = await sb.from('hs_favorites').delete().eq('id', id);
  if (error) console.error('Gagal hapus HS favorit:', error);
}

function applyHsFavToItem(favId) {
  const fav = hsFavorites.find(f => f.id === favId);
  const item = items.find(i => i.id === hsPickerTargetItemId);
  if (!fav || !item) return;

  item.name = fav.product_name;
  item.unitType = fav.unit_type || 'PCE';
  item.bm = Number(fav.bm) || 0;
  item.ppn = fav.ppn !== undefined && fav.ppn !== null ? Number(fav.ppn) : 11;
  item.pph = fav.pph !== undefined && fav.pph !== null ? Number(fav.pph) : 2.5;

  closeHsFavModal();
  renderItems();
  calculate();
}

function copyHsCode(code, btnEl) {
  navigator.clipboard.writeText(code).then(() => {
    const orig = btnEl.textContent;
    btnEl.textContent = 'Ok!';
    setTimeout(() => { btnEl.textContent = orig; }, 1200);
  });
}

// =========================================================================
// AUTO-FILL KURS TERAKHIR
// =========================================================================
function useLastExchangeRate() {
  const curr = document.getElementById('currency').value;
  if (curr === 'IDR') return;

  // Cari sesi lain (atau terakhir diedit) yang punya nilai kurs > 0 untuk mata uang yang sama
  const match = sessions.find(s => s.id !== activeSessionId && (s.currency || 'CNY') === curr && parseFloat(s.exchangeRate) > 0)
    || sessions.find(s => s.id !== activeSessionId && parseFloat(s.exchangeRate) > 0);

  if (!match) {
    alert('Belum ada riwayat kurs dari sesi sebelumnya.');
    return;
  }

  document.getElementById('exchangeRate').value = match.exchangeRate;
  calculate();
}

// =========================================================================
// SESSION MANAGEMENT (Supabase)
// =========================================================================
function getNextSessionName() {
  let maxNum = 0;
  sessions.forEach(s => {
    const m = (s.name || '').trim().match(/^sesi\s*(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  return `Sesi ${maxNum + 1}`;
}

function createEmptySessionObject(name) {
  return {
    id: 'ses_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    name: name || getNextSessionName(),
    currency: 'CNY',
    exchangeRate: '',
    grossWeight: '',
    autoInvoice: true,
    invoiceTotal: '',
    freight: '',
    autoInsurance: true,
    insurance: '',
    targetPerKg: '',
    priceInputMode: 'total',
    items: [
      { id: 1, name: '', unitType: 'PCE', qty: '', unitPrice: '', totalPrice: '', bm: '', ppn: 11, pph: 2.5 }
    ],
    nextId: 2
  };
}

function getSessionShortLabel(name) {
  const clean = (name || '').trim();
  if (!clean) return 'S1';
  const sesiMatch = clean.match(/^sesi\s*(\d+)$/i);
  if (sesiMatch) return 'S' + sesiMatch[1];
  const words = clean.split(/[\s/]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function parseSessionTitle(name) {
  const clean = (name || '').trim();
  if (clean.includes('/')) {
    const parts = clean.split('/');
    return {
      title: parts[0].trim(),
      subtitle: parts.slice(1).join('/').trim()
    };
  }
  return { title: clean, subtitle: '' };
}

function getSessionMiniBadgeText(ses) {
  const wgt = parseFloat(ses.grossWeight) || 0;
  if (wgt <= 0) return '';

  const curr = ses.currency || 'CNY';
  const kurs = curr === 'IDR' ? 1 : (parseFloat(ses.exchangeRate) || 0);
  const sesItems = Array.isArray(ses.items) ? ses.items : [];
  if (sesItems.length === 0 || kurs <= 0) return `${wgt} Kg`;

  const sumGoods = sesItems.reduce((acc, it) => acc + (Number(it.totalPrice) || 0), 0);
  const inv = ses.autoInvoice !== false ? sumGoods : (parseFloat(ses.invoiceTotal) || 0);
  const freight = parseFloat(ses.freight) || 0;
  const ins = ses.autoInsurance !== false ? (inv + freight) * 0.005 : (parseFloat(ses.insurance) || 0);
  const tax = computeCeisaTaxes(sesItems, inv, freight, ins, kurs);
  const perKg = Math.round(tax.totalPungutan / wgt);

  if (perKg <= 0) return `${wgt} Kg`;
  return `${wgt} Kg • Rp ${perKg.toLocaleString('id-ID')}/kg`;
}

async function loadSessionsFromStorage() {
  try {
    const { data, error } = await sb
      .from('ceisa_sessions')
      .select('*')
      .order('updated_at', { ascending: false });

    if (!error && data && data.length > 0) {
      sessions = data.map(row => ({
        ...row.data,
        id: row.id,
        name: row.name
      }));
      activeSessionId = sessions[0].id;
      return;
    }
  } catch (e) {
    console.warn('Gagal load dari Supabase:', e);
  }

  const first = createEmptySessionObject('Sesi 1');
  sessions = [first];
  activeSessionId = first.id;
  await upsertSessionToSupabase(first);
}

async function upsertSessionToSupabase(ses) {
  if (!ses) return;
  try {
    const { error } = await sb.from('ceisa_sessions').upsert({
      id: ses.id,
      name: ses.name,
      data: ses,
      updated_at: new Date().toISOString()
    });
    if (error) console.error('Gagal upsert ke Supabase:', error);
  } catch (e) {
    console.warn('Gagal simpan ke Supabase:', e);
  }
}

function saveSessionsToStorage() {
  const ses = sessions.find(s => s.id === activeSessionId);
  if (!ses) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    upsertSessionToSupabase(ses);
  }, 500);
}

function saveCurrentSessionState() {
  if (isLoadingSession) return;
  const idx = sessions.findIndex(s => s.id === activeSessionId);
  if (idx === -1) return;
  const ses = sessions[idx];

  const prevSnapshot = JSON.stringify({
    currency: ses.currency,
    exchangeRate: ses.exchangeRate,
    grossWeight: ses.grossWeight,
    autoInvoice: ses.autoInvoice,
    invoiceTotal: ses.invoiceTotal,
    freight: ses.freight,
    autoInsurance: ses.autoInsurance,
    insurance: ses.insurance,
    targetPerKg: ses.targetPerKg,
    priceInputMode: ses.priceInputMode,
    items: ses.items
  });

  ses.currency = document.getElementById('currency').value;
  ses.exchangeRate = document.getElementById('exchangeRate').value;
  ses.grossWeight = document.getElementById('grossWeight').value;
  ses.autoInvoice = document.getElementById('autoInvoice').checked;
  ses.invoiceTotal = document.getElementById('invoiceTotal').value;
  ses.freight = document.getElementById('freight').value;
  ses.autoInsurance = document.getElementById('autoInsurance').checked;
  ses.insurance = document.getElementById('insurance').value;
  ses.targetPerKg = document.getElementById('targetPerKg').value;
  ses.priceInputMode = priceInputMode;
  ses.items = JSON.parse(JSON.stringify(items));
  ses.nextId = nextId;

  const newSnapshot = JSON.stringify({
    currency: ses.currency,
    exchangeRate: ses.exchangeRate,
    grossWeight: ses.grossWeight,
    autoInvoice: ses.autoInvoice,
    invoiceTotal: ses.invoiceTotal,
    freight: ses.freight,
    autoInsurance: ses.autoInsurance,
    insurance: ses.insurance,
    targetPerKg: ses.targetPerKg,
    priceInputMode: ses.priceInputMode,
    items: ses.items
  });

  if (prevSnapshot !== newSnapshot) {
    if (idx > 0) {
      sessions.splice(idx, 1);
      sessions.unshift(ses);
    }
    renderSessionSidebar();
    renderMobileDrawerList();
    saveSessionsToStorage();
  }
}

function loadSessionIntoUI(id) {
  const idx = sessions.findIndex(s => s.id === id);
  if (idx === -1) return;
  const ses = sessions[idx];

  isLoadingSession = true;
  activeSessionId = ses.id;

  priceInputMode = ses.priceInputMode || 'total';
  items = Array.isArray(ses.items) && ses.items.length > 0
    ? JSON.parse(JSON.stringify(ses.items))
    : [{ id: 1, name: '', unitType: 'PCE', qty: '', unitPrice: '', totalPrice: '', bm: '', ppn: 11, pph: 2.5 }];
  nextId = ses.nextId || (Math.max(...items.map(i => i.id), 1) + 1);

  document.getElementById('currency').value = ses.currency || 'CNY';
  document.getElementById('exchangeRate').value = ses.exchangeRate ?? '';
  document.getElementById('grossWeight').value = ses.grossWeight ?? '';
  document.getElementById('autoInvoice').checked = ses.autoInvoice !== false;
  document.getElementById('invoiceTotal').value = ses.invoiceTotal ?? '';
  document.getElementById('freight').value = ses.freight ?? '';
  document.getElementById('autoInsurance').checked = ses.autoInsurance !== false;
  document.getElementById('insurance').value = ses.insurance ?? '';
  document.getElementById('targetPerKg').value = ses.targetPerKg ?? '';

  document.getElementById('activeSessionNameLabel').textContent = ses.name;

  applyCurrencyUIOnly();
  applyAutoInvoiceUIOnly();
  applyInsuranceUIOnly();
  applyPriceModeUIOnly();

  renderSessionSidebar();
  renderMobileDrawerList();
  renderItems();
  isLoadingSession = false;
  calculate(false);
}

async function createNewSession() {
  saveCurrentSessionState();
  const newSes = createEmptySessionObject();
  sessions.unshift(newSes);
  loadSessionIntoUI(newSes.id);
  await upsertSessionToSupabase(newSes);
}

function switchSession(id) {
  if (id === activeSessionId) return;
  saveCurrentSessionState();
  loadSessionIntoUI(id);
}

let renamingSessionId = null;

function renameSession(id) {
  const ses = sessions.find(s => s.id === id);
  if (!ses) return;
  renamingSessionId = id;

  const modal = document.getElementById('renameModal');
  const input = document.getElementById('renameInput');
  input.value = ses.name || '';

  modal.classList.remove('hidden');
  modal.classList.add('flex');

  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}

function closeRenameModal() {
  const modal = document.getElementById('renameModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  renamingSessionId = null;
}

function handleRenameBackdropClick(event) {
  if (event.target.id === 'renameModal') closeRenameModal();
}

function handleRenameKeydown(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeRenameModal();
  }
}

async function submitRenameSession(event) {
  event.preventDefault();
  const id = renamingSessionId;
  const input = document.getElementById('renameInput');
  const newName = input.value.trim();
  if (!id || !newName) return;

  const ses = sessions.find(s => s.id === id);
  closeRenameModal();
  if (!ses || ses.name === newName) return;

  ses.name = newName;
  if (ses.id === activeSessionId) {
    document.getElementById('activeSessionNameLabel').textContent = ses.name;
  }
  renderSessionSidebar();
  renderMobileDrawerList();
  await upsertSessionToSupabase(ses);
}

async function deleteSession(event, id) {
  event.stopPropagation();
  if (sessions.length <= 1) return;
  const idx = sessions.findIndex(s => s.id === id);
  if (idx === -1) return;

  clearTimeout(saveTimer);
  sessions.splice(idx, 1);

  if (activeSessionId === id) {
    const nextSes = sessions[Math.min(idx, sessions.length - 1)];
    loadSessionIntoUI(nextSes.id);
  } else {
    renderSessionSidebar();
    renderMobileDrawerList();
  }

  const { error } = await sb
    .from('ceisa_sessions')
    .delete()
    .eq('id', id)
    .select();

  if (error) console.error('Gagal hapus sesi di Supabase:', error);
}

function getSessionColorClasses(name, isActive) {
  const lower = (name || '').toLowerCase();

  if (lower.includes('logaritma')) {
    return `bg-[#870505] text-white border-[#870505] hover:bg-[#6e0404] ${
      isActive ? 'ring-2 ring-rose-300 ring-offset-1 shadow-md' : 'shadow-sm opacity-90 hover:opacity-100'
    }`;
  }

  if (lower.includes('loyal')) {
    return `bg-[#0283E6] text-white border-[#0283E6] hover:bg-[#0369A1] ${
      isActive ? 'ring-2 ring-sky-300 ring-offset-1 shadow-md' : 'shadow-sm opacity-90 hover:opacity-100'
    }`;
  }

  return isActive
    ? 'bg-[#24384D] text-white border-[#24384D] shadow-sm ring-2 ring-slate-300 ring-offset-1'
    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900';
}

function getFilteredSessions() {
  return sessions.filter(s => {
    const nameLower = (s.name || '').toLowerCase();
    if (activeCompanyFilter !== 'all' && !nameLower.includes(activeCompanyFilter)) {
      return false;
    }
    if (sessionSearchQuery && !nameLower.includes(sessionSearchQuery)) {
      return false;
    }
    return true;
  });
}

function renderSessionSidebar() {
  const container = document.getElementById('sessionSidebarList');
  const expanded = sidebarExpanded && isDesktopView();
  const filtered = getFilteredSessions();

  if (filtered.length === 0) {
    container.innerHTML = expanded
      ? `<div class="text-center text-xs text-slate-400 py-6 font-semibold">Sesi tidak ditemukan</div>`
      : '';
    return;
  }

  container.innerHTML = filtered.map(ses => {
    const isActive = ses.id === activeSessionId;
    const shortLabel = getSessionShortLabel(ses.name);
    const colorClasses = getSessionColorClasses(ses.name, isActive);
    const { title, subtitle } = parseSessionTitle(ses.name);
    const miniBadge = expanded ? getSessionMiniBadgeText(ses) : '';

    if (expanded) {
      return `
        <div class="relative group w-full flex items-center gap-2.5 p-2 rounded-xl border transition cursor-pointer ${
          isActive
            ? 'bg-slate-100 border-slate-300 shadow-2xs'
            : 'bg-white border-slate-100 hover:bg-slate-50 hover:border-slate-200'
        }" onclick="switchSession('${ses.id}')" ondblclick="renameSession('${ses.id}')" title="${escapeHtml(ses.name)}">
          <div class="w-9 h-9 rounded-lg flex items-center justify-center text-[11px] font-extrabold shrink-0 border ${colorClasses}">
            ${escapeHtml(shortLabel)}
          </div>
          <div class="flex-1 min-w-0 pr-5">
            <div class="text-xs font-extrabold text-slate-900 truncate leading-tight">${escapeHtml(title)}</div>
            ${subtitle ? `<div class="text-[11px] font-mono-num font-semibold text-slate-500 truncate mt-0.5">${escapeHtml(subtitle)}</div>` : ''}
            ${miniBadge ? `<div class="text-[10px] font-mono-num font-bold text-[#2B4865] truncate mt-0.5">${escapeHtml(miniBadge)}</div>` : ''}
          </div>
          ${sessions.length > 1 ? `
            <button type="button" onclick="deleteSession(event, '${ses.id}')" title="Hapus ${escapeHtml(ses.name)}"
              class="opacity-0 group-hover:opacity-100 absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg bg-white hover:bg-rose-500 text-slate-400 hover:text-white border border-slate-200 hover:border-rose-500 flex items-center justify-center transition">
              <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          ` : ''}
        </div>
      `;
    }

    return `
      <div class="relative group shrink-0 lg:w-full flex justify-center">
        <button type="button"
          onclick="switchSession('${ses.id}')"
          ondblclick="renameSession('${ses.id}')"
          title="${escapeHtml(ses.name)} (Double-click untuk ganti nama)"
          class="w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center text-xs font-extrabold transition select-none border ${colorClasses}">
          ${escapeHtml(shortLabel)}
        </button>
        ${sessions.length > 1 ? `
          <button type="button" onclick="deleteSession(event, '${ses.id}')" title="Hapus ${escapeHtml(ses.name)}"
            class="opacity-0 group-hover:opacity-100 absolute -top-1 -right-0.5 w-4 h-4 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-sm transition">
            <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        ` : ''}
      </div>
    `;
  }).join('');
}

function renderMobileDrawerList() {
  const container = document.getElementById('mobileDrawerList');
  const countEl = document.getElementById('mobileSessionCount');
  const filtered = getFilteredSessions();

  countEl.textContent = `${filtered.length} / ${sessions.length} Sesi`;

  if (filtered.length === 0) {
    container.innerHTML = `<div class="text-center text-xs text-slate-400 py-8 font-semibold">Sesi tidak ditemukan</div>`;
    return;
  }

  container.innerHTML = filtered.map(ses => {
    const isActive = ses.id === activeSessionId;
    const shortLabel = getSessionShortLabel(ses.name);
    const colorClasses = getSessionColorClasses(ses.name, isActive);
    const { title, subtitle } = parseSessionTitle(ses.name);
    const miniBadge = getSessionMiniBadgeText(ses);

    return `
      <div class="flex items-center gap-2.5 p-2.5 rounded-xl border transition cursor-pointer ${
        isActive
          ? 'bg-slate-100 border-slate-300 shadow-2xs'
          : 'bg-white border-slate-200/80 hover:bg-slate-50'
      }" onclick="switchSession('${ses.id}'); closeMobileDrawer();">
        <div class="w-10 h-10 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 border ${colorClasses}">
          ${escapeHtml(shortLabel)}
        </div>
        <div class="flex-1 min-w-0">
          <div class="text-xs font-extrabold text-slate-900 truncate leading-tight">${escapeHtml(title)}</div>
          ${subtitle ? `<div class="text-[11px] font-mono-num font-semibold text-slate-500 truncate mt-0.5">${escapeHtml(subtitle)}</div>` : ''}
          ${miniBadge ? `<div class="text-[10px] font-mono-num font-bold text-[#2B4865] truncate mt-0.5">${escapeHtml(miniBadge)}</div>` : ''}
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="event.stopPropagation(); closeMobileDrawer(); renameSession('${ses.id}');" title="Ganti Nama"
            class="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 flex items-center justify-center">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          ${sessions.length > 1 ? `
            <button type="button" onclick="deleteSession(event, '${ses.id}')" title="Hapus"
              class="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// =========================================================================
// UI HELPERS
// =========================================================================
function applyPriceModeUIOnly() {
  const btnTotal = document.getElementById('btnModeTotal');
  const btnUnit = document.getElementById('btnModeUnit');
  if (priceInputMode === 'total') {
    btnTotal.className = 'px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition bg-[#24384D] text-white shadow-2xs';
    btnUnit.className = 'px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition text-slate-600 hover:text-slate-900';
  } else {
    btnUnit.className = 'px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition bg-[#24384D] text-white shadow-2xs';
    btnTotal.className = 'px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition text-slate-600 hover:text-slate-900';
  }
}

function applyCurrencyUIOnly() {
  const curr = document.getElementById('currency').value;
  const rateInput = document.getElementById('exchangeRate');
  const kursNote = document.getElementById('kursNote');

  document.querySelectorAll('.currLabel').forEach(el => el.textContent = curr);

  if (curr === 'IDR') {
    rateInput.value = 1;
    rateInput.disabled = true;
    rateInput.className = 'field-readonly w-full rounded-xl pl-9 pr-3 py-2.5 text-xs font-mono-num font-bold';
    kursNote.textContent = 'IDR = 1';
  } else {
    rateInput.disabled = false;
    rateInput.className = 'field-input w-full rounded-xl pl-9 pr-3 py-2.5 text-xs font-mono-num font-bold';
    kursNote.textContent = 'Manual';
  }
}

function applyAutoInvoiceUIOnly() {
  const auto = document.getElementById('autoInvoice').checked;
  const invInput = document.getElementById('invoiceTotal');
  if (auto) {
    invInput.readOnly = true;
    invInput.className = 'field-readonly w-full rounded-xl px-3 py-2 text-xs font-mono-num font-bold';
  } else {
    invInput.readOnly = false;
    invInput.className = 'field-input w-full rounded-xl px-3 py-2 text-xs font-mono-num font-bold';
  }
}

function applyInsuranceUIOnly() {
  const auto = document.getElementById('autoInsurance').checked;
  const insInput = document.getElementById('insurance');
  if (auto) {
    insInput.readOnly = true;
    insInput.className = 'field-readonly w-full rounded-xl px-3 py-2 text-xs font-mono-num font-bold';
  } else {
    insInput.readOnly = false;
    insInput.className = 'field-input w-full rounded-xl px-3 py-2 text-xs font-mono-num font-bold';
  }
}

// =========================================================================
// CORE APP LOGIC
// =========================================================================
function setPriceMode(mode) {
  priceInputMode = mode;
  applyPriceModeUIOnly();
  renderItems();
  calculate();
}

function setItemUnitType(id, unitType) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  item.unitType = unitType;
  renderItems();
  calculate();
}

function formatIDR(num) {
  if (!isFinite(num)) return 'Rp 0';
  return 'Rp ' + Math.round(num).toLocaleString('id-ID');
}

function formatSignedIDR(num) {
  if (!isFinite(num) || Math.abs(num) < 1) return 'Rp 0';
  const prefix = num > 0 ? '+' : '-';
  return prefix + 'Rp ' + Math.round(Math.abs(num)).toLocaleString('id-ID');
}

function formatForeign(num, curr) {
  if (curr === 'IDR') return formatIDR(num);
  return curr + ' ' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function roundPrice(val, curr) {
  if (val === '' || !isFinite(val)) return '';
  return curr === 'IDR' ? Math.round(val) : Number(val.toFixed(2));
}

function roundUnit(val, curr) {
  if (val === '' || !isFinite(val)) return '';
  return curr === 'IDR' ? Math.round(val) : Number(val.toFixed(4));
}

function renderItems() {
  const container = document.getElementById('itemsContainer');
  const curr = document.getElementById('currency').value;
  document.getElementById('itemCountBadge').textContent = items.length;

  const isTotalMode = priceInputMode === 'total';

  container.innerHTML = items.map((item, idx) => {
    const style = categoryStyles[idx % categoryStyles.length];
    const isKgm = item.unitType === 'KGM';
    const unitLabelShort = isKgm ? 'kg' : 'pcs';

    const qtyLabel = isKgm ? 'Berat Bersih (KGM)' : 'Qty (PCE)';
    const qtyPlaceholder = isKgm ? '0.0' : '0';

    const activePriceLabel = isTotalMode ? `Total Harga (${curr})` : `Harga / ${unitLabelShort} (${curr})`;
    const activePriceValue = isTotalMode ? item.totalPrice : item.unitPrice;
    const activePriceField = isTotalMode ? 'totalPrice' : 'unitPrice';

    return `
    <div class="p-3.5 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200/90 transition" data-id="${item.id}">
      <div class="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
        <div class="flex items-center gap-2 flex-1 min-w-[180px]">
          <span class="px-2.5 py-1 text-[11px] font-extrabold rounded-lg border ${style.badge} shrink-0">
            Seri ${idx + 1}
          </span>
          <input type="text" value="${escapeHtml(item.name)}" placeholder="${isKgm ? 'Mis. Phone Strap (360 pcs)' : 'Mis. Phone Case'}"
            oninput="updateItemField(${item.id}, 'name', this.value)"
            class="flex-1 min-w-0 bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#24384D] focus:outline-none">
          <button type="button" onclick="openHsFavModal(${item.id})" title="Pilih dari HS Code Favorit"
            class="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-extrabold transition shrink-0">
            + HS
          </button>
        </div>

        <div class="flex items-center gap-1.5">
          <div class="inline-flex items-center bg-white p-0.5 rounded-xl border border-slate-300" title="Satuan Barang di CEISA 4.0">
            <button type="button" onclick="setItemUnitType(${item.id}, 'PCE')"
              class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition ${!isKgm ? 'bg-[#24384D] text-white' : 'text-slate-600 hover:text-slate-900'}">
              PCE
            </button>
            <button type="button" onclick="setItemUnitType(${item.id}, 'KGM')"
              class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition ${isKgm ? 'bg-[#24384D] text-white' : 'text-slate-600 hover:text-slate-900'}">
              KGM
            </button>
          </div>

          ${items.length > 1 ? `
            <button type="button" onclick="removeItem(${item.id})" title="Hapus seri"
              class="w-8 h-8 flex items-center justify-center bg-white text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl border border-slate-300 transition">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          ` : ''}
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div>
          <label class="block text-[11px] font-bold text-slate-700 mb-1">${qtyLabel}</label>
          <input type="number" id="inpQty_${item.id}" value="${item.qty}" placeholder="${qtyPlaceholder}" min="0.0001" step="any"
            oninput="updateItemField(${item.id}, 'qty', this.value === '' ? '' : (parseFloat(this.value) || 0))"
            class="w-full rounded-xl bg-white border border-slate-300 px-2.5 py-2 text-xs font-mono-num font-bold text-slate-900 focus:border-[#24384D] focus:outline-none">
        </div>

        <div>
          <label class="block text-[11px] font-extrabold text-[#24384D] mb-1">${activePriceLabel}</label>
          <input type="number" id="inpPrice_${item.id}" value="${activePriceValue}" placeholder="0.00" min="0" step="any"
            oninput="updateItemField(${item.id}, '${activePriceField}', this.value === '' ? '' : (parseFloat(this.value) || 0))"
            class="w-full rounded-xl bg-white border-2 border-[#24384D]/35 px-2.5 py-2 text-xs font-mono-num font-extrabold text-slate-900 focus:border-[#24384D] focus:outline-none">
        </div>

        <div>
          <label class="block text-[11px] font-bold text-slate-700 mb-1">BM (%)</label>
          <input type="number" value="${item.bm}" placeholder="0" min="0" max="200" step="any"
            oninput="updateItemField(${item.id}, 'bm', this.value === '' ? '' : (parseFloat(this.value) || 0))"
            class="w-full rounded-xl bg-white border border-slate-300 px-2.5 py-2 text-xs font-mono-num font-bold text-slate-900 focus:border-[#24384D] focus:outline-none">
        </div>

        <div>
          <label class="block text-[11px] font-bold text-slate-700 mb-1">PPN (%)</label>
          <input type="number" value="${item.ppn}" placeholder="11" min="0" max="100" step="any"
            oninput="updateItemField(${item.id}, 'ppn', this.value === '' ? '' : (parseFloat(this.value) || 0))"
            class="w-full rounded-xl bg-white border border-slate-300 px-2.5 py-2 text-xs font-mono-num font-bold text-slate-900 focus:border-[#24384D] focus:outline-none">
        </div>

        <div class="col-span-2 sm:col-span-1">
          <label class="block text-[11px] font-bold text-slate-700 mb-1">PPh (%)</label>
          <input type="number" value="${item.pph}" placeholder="2.5" min="0" max="100" step="any"
            oninput="updateItemField(${item.id}, 'pph', this.value === '' ? '' : (parseFloat(this.value) || 0))"
            class="w-full rounded-xl bg-white border border-slate-300 px-2.5 py-2 text-xs font-mono-num font-bold text-slate-900 focus:border-[#24384D] focus:outline-none">
        </div>
      </div>

      <div class="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div id="itemUnit_${item.id}" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border ${style.pill} font-mono-num font-extrabold">
          <span>${isTotalMode ? `Harga / ${unitLabelShort}: 0.00 ${curr}` : `Total Seri: 0.00 ${curr}`}</span>
        </div>
        <div class="flex flex-wrap items-center gap-2 font-mono-num bg-white px-3 py-1 rounded-lg text-slate-700 border border-slate-200" id="itemTax_${item.id}">
          <span>BM Rp 0</span> • <span>PPN Rp 0</span> • <span>PPh Rp 0</span>
        </div>
      </div>
    </div>
  `}).join('');
}

function updateItemField(id, field, val) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  const curr = document.getElementById('currency').value;
  item[field] = val;

  const qtyNum = Number(item.qty) || 0;
  const unitNum = Number(item.unitPrice) || 0;
  const totNum = Number(item.totalPrice) || 0;

  if (field === 'qty') {
    if (priceInputMode === 'unit') {
      item.totalPrice = (qtyNum > 0 && unitNum > 0) ? roundPrice(qtyNum * unitNum, curr) : '';
    } else {
      if (qtyNum > 0 && totNum > 0) {
        item.unitPrice = roundUnit(totNum / qtyNum, curr);
      } else if (qtyNum > 0 && unitNum > 0) {
        item.totalPrice = roundPrice(qtyNum * unitNum, curr);
        const priceInp = document.getElementById(`inpPrice_${id}`);
        if (priceInp) priceInp.value = item.totalPrice;
      }
    }
  } else if (field === 'unitPrice') {
    item.totalPrice = (qtyNum > 0 && val !== '') ? roundPrice(qtyNum * unitNum, curr) : '';
  } else if (field === 'totalPrice') {
    item.unitPrice = (qtyNum > 0 && val !== '') ? roundUnit(totNum / qtyNum, curr) : '';
  }

  calculate();
}

function addItem() {
  const last = items[items.length - 1];
  items.push({
    id: nextId++,
    name: '',
    unitType: 'PCE',
    qty: '',
    unitPrice: '',
    totalPrice: '',
    bm: last ? last.bm : '',
    ppn: last ? last.ppn : 11,
    pph: last ? last.pph : 2.5
  });
  renderItems();
  calculate();
}

function removeItem(id) {
  if (items.length <= 1) return;
  items = items.filter(i => i.id !== id);
  renderItems();
  calculate();
}

function handleCurrencyChange() {
  const curr = document.getElementById('currency').value;
  const rateInput = document.getElementById('exchangeRate');
  if (curr !== 'IDR' && rateInput.value === '1') {
    rateInput.value = '';
  }
  applyCurrencyUIOnly();
  renderItems();
  calculate();
}

function toggleAutoInvoice() {
  applyAutoInvoiceUIOnly();
  calculate();
}

function toggleInsuranceMode() {
  applyInsuranceUIOnly();
  calculate();
}

function computeCeisaTaxes(itemList, invoiceVal, freightVal, insuranceVal, kurs) {
  const sumGoodsPrice = itemList.reduce((acc, it) => acc + (Number(it.totalPrice) || 0), 0);
  const cifForeignTotal = invoiceVal + freightVal + insuranceVal;
  const cifIdrTotal = cifForeignTotal * kurs;

  let totalBm = 0;
  let totalPpn = 0;
  let totalPph = 0;

  const breakdown = itemList.map(it => {
    const price = Number(it.totalPrice) || 0;
    const ratio = sumGoodsPrice > 0 ? (price / sumGoodsPrice) : (1 / itemList.length);

    const itemCifForeign = Number((cifForeignTotal * ratio).toFixed(2));
    const itemCifIdr = Number((itemCifForeign * kurs).toFixed(2));

    const bm = Math.round((itemCifIdr * ((Number(it.bm) || 0) / 100)) / 1000) * 1000;
    const nilaiImpor = itemCifIdr + bm;

    const ppn = Math.floor((nilaiImpor * ((Number(it.ppn) || 0) / 100)) / 10) * 10;
    const pph = Math.floor((nilaiImpor * ((Number(it.pph) || 0) / 100)) / 10) * 10;

    totalBm += bm;
    totalPpn += ppn;
    totalPph += pph;

    return { id: it.id, itemCifForeign, itemCifIdr, bm, ppn, pph, subTotal: bm + ppn + pph };
  });

  return {
    sumGoodsPrice,
    cifForeignTotal,
    cifIdrTotal,
    totalBm,
    totalPpn,
    totalPph,
    totalPungutan: totalBm + totalPpn + totalPph,
    breakdown
  };
}

function calculate(shouldSave = true) {
  const curr = document.getElementById('currency').value;
  const kurs = curr === 'IDR' ? 1 : (parseFloat(document.getElementById('exchangeRate').value) || 0);

  const sumPce = items.filter(it => it.unitType !== 'KGM').reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  const sumKgm = items.filter(it => it.unitType === 'KGM').reduce((acc, it) => acc + (Number(it.qty) || 0), 0);

  const unitSummaryParts = [];
  if (sumPce > 0) unitSummaryParts.push(`${sumPce.toLocaleString('id-ID')} pcs`);
  if (sumKgm > 0) unitSummaryParts.push(`${sumKgm.toLocaleString('id-ID')} kg`);
  document.getElementById('totalUnitSummary').textContent = unitSummaryParts.length > 0 ? unitSummaryParts.join(' + ') : '0 pcs';

  const sumGoodsPrice = items.reduce((acc, it) => acc + (Number(it.totalPrice) || 0), 0);

  const autoInv = document.getElementById('autoInvoice').checked;
  let invoiceTotal = parseFloat(document.getElementById('invoiceTotal').value) || 0;
  if (autoInv) {
    invoiceTotal = sumGoodsPrice > 0 ? (curr === 'IDR' ? Math.round(sumGoodsPrice) : Number(sumGoodsPrice.toFixed(2))) : 0;
    document.getElementById('invoiceTotal').value = sumGoodsPrice > 0 ? invoiceTotal : '';
  }

  const warnEl = document.getElementById('invoiceMismatchWarn');
  if (!autoInv && Math.abs(invoiceTotal - sumGoodsPrice) > 0.01) {
    warnEl.classList.remove('hidden');
  } else {
    warnEl.classList.add('hidden');
  }

  const freight = parseFloat(document.getElementById('freight').value) || 0;

  const autoIns = document.getElementById('autoInsurance').checked;
  let insurance = parseFloat(document.getElementById('insurance').value) || 0;
  if (autoIns) {
    const baseIns = invoiceTotal + freight;
    insurance = baseIns > 0 ? Number((baseIns * 0.005).toFixed(curr === 'IDR' ? 0 : 2)) : 0;
    document.getElementById('insurance').value = baseIns > 0 ? insurance : '';
  }

  const grossWeight = parseFloat(document.getElementById('grossWeight').value) || 0;
  const res = computeCeisaTaxes(items, invoiceTotal, freight, insurance, kurs);

  res.breakdown.forEach(b => {
    const item = items.find(i => i.id === b.id);
    const unitEl = document.getElementById(`itemUnit_${b.id}`);
    const taxEl = document.getElementById(`itemTax_${b.id}`);
    if (unitEl && item) {
      const isKgm = item.unitType === 'KGM';
      const unitLabelShort = isKgm ? 'kg' : 'pcs';
      const qtyNum = Number(item.qty) || 0;
      const totNum = Number(item.totalPrice) || 0;
      const unitNum = qtyNum > 0 ? (totNum / qtyNum) : (Number(item.unitPrice) || 0);

      if (priceInputMode === 'total') {
        const formattedUnit = curr === 'IDR'
          ? `Rp ${Math.round(unitNum).toLocaleString('id-ID')}`
          : `${unitNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${curr}`;
        unitEl.innerHTML = `<span>Harga / ${unitLabelShort}: <strong>${formattedUnit}</strong></span>`;
      } else {
        const formattedTot = curr === 'IDR'
          ? `Rp ${Math.round(totNum).toLocaleString('id-ID')}`
          : `${totNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${curr}`;
        unitEl.innerHTML = `<span>Total Seri: <strong>${formattedTot}</strong></span>`;
      }
    }
    if (taxEl) {
      taxEl.innerHTML = `
        <span>BM <strong class="text-slate-900">${formatIDR(b.bm)}</strong></span> •
        <span>PPN <strong class="text-slate-900">${formatIDR(b.ppn)}</strong></span> •
        <span>PPh <strong class="text-slate-900">${formatIDR(b.pph)}</strong></span>
      `;
    }
  });

  const cifText = `CIF: ${res.cifForeignTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${curr}`;
  document.getElementById('cifBadge').textContent = cifText;
  document.getElementById('navCifPill').textContent = cifText;
  document.getElementById('navNdpbmPill').textContent = `NDPBM: ${formatIDR(res.cifIdrTotal)}`;

  document.getElementById('lblWeight').textContent = grossWeight;
  document.getElementById('lblTargetWeight').textContent = grossWeight;

  document.getElementById('resPpn').textContent = formatIDR(res.totalPpn);
  document.getElementById('resBm').textContent = formatIDR(res.totalBm);
  document.getElementById('resPph').textContent = formatIDR(res.totalPph);
  document.getElementById('resTotalPungutan').textContent = formatIDR(res.totalPungutan);

  const perKg = grossWeight > 0 ? res.totalPungutan / grossWeight : 0;
  document.getElementById('resPerKg').textContent = formatIDR(perKg);

  const targetPerKg = parseFloat(document.getElementById('targetPerKg').value) || 0;
  const targetTotalPungutan = targetPerKg * grossWeight;
  const diffPerKg = perKg - targetPerKg;
  const diffTotal = res.totalPungutan - targetTotalPungutan;

  document.getElementById('resTargetTotal').textContent = formatIDR(targetTotalPungutan);
  document.getElementById('resDiffPerKg').textContent = formatSignedIDR(diffPerKg) + ' / Kg';
  document.getElementById('resDiffTotal').textContent = formatSignedIDR(diffTotal);

  const targetCard = document.getElementById('targetCard');
  const statusBadge = document.getElementById('statusBadge');
  const diffPerKgEl = document.getElementById('resDiffPerKg');
  const diffTotalEl = document.getElementById('resDiffTotal');

  const isMatch = targetPerKg > 0 && grossWeight > 0 && Math.abs(diffPerKg) <= 50;

  if (targetPerKg <= 0 || grossWeight <= 0) {
    targetCard.className = 'bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 border-2 border-slate-200/90 shadow-xs transition-colors';
    statusBadge.className = 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-slate-100 text-slate-700 border border-slate-200';
    statusBadge.textContent = 'SET TARGET';
    diffPerKgEl.className = 'font-mono-num font-extrabold text-slate-800';
    diffTotalEl.className = 'font-mono-num font-extrabold text-slate-800';
  } else if (isMatch) {
    targetCard.className = 'bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 border-2 border-emerald-500 shadow-sm transition-colors';
    statusBadge.className = 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300';
    statusBadge.textContent = 'PAS / SESUAI';
    diffPerKgEl.className = 'font-mono-num font-extrabold text-emerald-700';
    diffTotalEl.className = 'font-mono-num font-extrabold text-emerald-700';
  } else if (diffPerKg < 0) {
    targetCard.className = 'bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 border-2 border-amber-500 shadow-sm transition-colors';
    statusBadge.className = 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300';
    statusBadge.textContent = 'KEKURANGAN';
    diffPerKgEl.className = 'font-mono-num font-extrabold text-amber-700';
    diffTotalEl.className = 'font-mono-num font-extrabold text-amber-700';
  } else {
    targetCard.className = 'bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 border-2 border-rose-500 shadow-sm transition-colors';
    statusBadge.className = 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300';
    statusBadge.textContent = 'KELEBIHAN';
    diffPerKgEl.className = 'font-mono-num font-extrabold text-rose-700';
    diffTotalEl.className = 'font-mono-num font-extrabold text-rose-700';
  }

  computeRecommendations(targetPerKg, targetTotalPungutan, res.totalPungutan, invoiceTotal, freight, grossWeight, kurs, autoIns, insurance, curr);
  if (shouldSave) saveCurrentSessionState();
}

function computeRecommendations(targetPerKg, targetTotal, currentTotal, currentInvoice, freight, grossWeight, kurs, autoIns, fixedIns, curr) {
  const btnInv = document.getElementById('btnApplyInvoice');
  const btnWgt = document.getElementById('btnApplyWeight');
  const recInvEl = document.getElementById('recInvoiceVal');
  const recWgtEl = document.getElementById('recWeightVal');

  if (targetPerKg > 0 && grossWeight > 0 && kurs > 0 && currentInvoice > 0) {
    let low = 0;
    let high = Math.max(currentInvoice * 5, (targetTotal / kurs) * 20);
    for (let i = 0; i < 45; i++) {
      const mid = (low + high) / 2;
      const ins = autoIns ? Number(((mid + freight) * 0.005).toFixed(curr === 'IDR' ? 0 : 2)) : fixedIns;
      const testTotal = computeCeisaTaxes(items, mid, freight, ins, kurs).totalPungutan;
      if (testTotal < targetTotal) low = mid;
      else high = mid;
    }
    const bestInv = (low + high) / 2;
    recommendedInvoice = curr === 'IDR' ? Math.round(bestInv) : Number(bestInv.toFixed(2));
    recommendedScaleFactor = currentInvoice > 0 ? (recommendedInvoice / currentInvoice) : 1;

    recInvEl.textContent = formatForeign(recommendedInvoice, curr);
    btnInv.disabled = false;
  } else {
    recommendedInvoice = 0;
    recommendedScaleFactor = 1;
    recInvEl.textContent = '-';
    btnInv.disabled = true;
  }

  if (targetPerKg > 0 && currentTotal > 0) {
    recommendedWeight = Number((currentTotal / targetPerKg).toFixed(2));
    recWgtEl.textContent = `${recommendedWeight.toLocaleString('id-ID')} Kg`;
    btnWgt.disabled = false;
  } else {
    recommendedWeight = 0;
    recWgtEl.textContent = '-';
    btnWgt.disabled = true;
  }
}

function applyRecommendedInvoice() {
  if (recommendedInvoice <= 0) return;
  const curr = document.getElementById('currency').value;
  const autoInv = document.getElementById('autoInvoice').checked;

  if (autoInv) {
    let runningSum = 0;
    items.forEach((it, index) => {
      const priceNum = Number(it.totalPrice) || 0;
      const qtyNum = Number(it.qty) || 0;
      if (index === items.length - 1) {
        const remainder = Math.max(0, recommendedInvoice - runningSum);
        it.totalPrice = roundPrice(remainder, curr);
      } else {
        const scaled = priceNum * recommendedScaleFactor;
        it.totalPrice = roundPrice(scaled, curr);
        runningSum += it.totalPrice;
      }
      it.unitPrice = qtyNum > 0 ? roundUnit(it.totalPrice / qtyNum, curr) : '';
    });
    renderItems();
  } else {
    document.getElementById('invoiceTotal').value = recommendedInvoice;
  }
  calculate();
}

function applyRecommendedWeight() {
  if (recommendedWeight <= 0) return;
  document.getElementById('grossWeight').value = recommendedWeight;
  calculate();
}

function resetForm() {
  items = [
    { id: 1, name: '', unitType: 'PCE', qty: '', unitPrice: '', totalPrice: '', bm: '', ppn: 11, pph: 2.5 }
  ];
  nextId = 2;
  document.getElementById('currency').value = 'CNY';
  document.getElementById('exchangeRate').value = '';
  applyCurrencyUIOnly();
  document.getElementById('autoInvoice').checked = true;
  applyAutoInvoiceUIOnly();
  document.getElementById('invoiceTotal').value = '';
  document.getElementById('freight').value = '';
  document.getElementById('autoInsurance').checked = true;
  applyInsuranceUIOnly();
  document.getElementById('insurance').value = '';
  document.getElementById('grossWeight').value = '';
  document.getElementById('targetPerKg').value = '';
  renderItems();
  calculate();
}

function copySummary() {
  const ses = sessions.find(s => s.id === activeSessionId);
  const sesName = ses ? ses.name : 'Sesi';
  const curr = document.getElementById('currency').value;
  const kurs = document.getElementById('exchangeRate').value || '0';
  const inv = document.getElementById('invoiceTotal').value || '0';
  const ins = document.getElementById('insurance').value || '0';
  const wgt = document.getElementById('grossWeight').value || '0';
  const unitSummary = document.getElementById('totalUnitSummary').textContent;
  const ppn = document.getElementById('resPpn').textContent;
  const bm = document.getElementById('resBm').textContent;
  const pph = document.getElementById('resPph').textContent;
  const tot = document.getElementById('resTotalPungutan').textContent;
  const perKg = document.getElementById('resPerKg').textContent;
  const target = formatIDR(parseFloat(document.getElementById('targetPerKg').value) || 0);
  const status = document.getElementById('statusBadge').textContent;

  const itemLines = items.map((it, idx) => {
    const unitShort = it.unitType === 'KGM' ? 'kg' : 'pcs';
    const qty = Number(it.qty) || 0;
    const totP = Number(it.totalPrice) || 0;
    const unitP = qty > 0 ? (totP / qty) : (Number(it.unitPrice) || 0);
    return `  Seri ${idx + 1}. ${it.name || 'Barang'} (${qty} ${unitShort} @ ${unitP.toFixed(4)} ${curr}/${unitShort}) = ${totP.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${curr} [BM ${Number(it.bm) || 0}% | PPN ${Number(it.ppn) || 0}% | PPh ${Number(it.pph) || 0}%]`;
  }).join('\n');

  const text = [
    `=== SIMULASI PUNGUTAN CEISA 4.0 (${sesName}) ===`,
    `Valuta: ${curr} | Kurs NDPBM: Rp ${kurs}`,
    `Total Invoice: ${Number(inv).toLocaleString('en-US', { minimumFractionDigits: 2 })} ${curr} | Asuransi: ${ins} ${curr}`,
    `Berat Kotor: ${wgt} Kg | Total Jumlah: ${unitSummary}`,
    `Detail Seri Barang:`,
    itemLines,
    `------------------------------------`,
    `PPN Impor: ${ppn}`,
    `Bea Masuk (BM): ${bm}`,
    `PPh Pasal 22: ${pph}`,
    `TOTAL PUNGUTAN: ${tot}`,
    `------------------------------------`,
    `Harga Per Kilo: ${perKg} / Kg`,
    `Target Patokan: ${target} / Kg (${status})`
  ].join('\n');

  navigator.clipboard.writeText(text).then(() => {
    const btn = document.getElementById('btnCopy');
    const orig = btn.innerHTML;
    btn.innerHTML = `<span>Tersalin!</span>`;
    btn.classList.replace('bg-[#24384D]', 'bg-emerald-600');
    setTimeout(() => {
      btn.innerHTML = orig;
      btn.classList.replace('bg-emerald-600', 'bg-[#24384D]');
    }, 1800);
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  applySidebarState();
  await Promise.all([
    loadSessionsFromStorage(),
    loadHsFavoritesFromSupabase()
  ]);
  loadSessionIntoUI(activeSessionId);
});
