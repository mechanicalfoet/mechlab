'use strict';

/* =====================================================================
   MechLab: Mechanical Lab Inventory (client)
   Data lives in Cloudflare D1 behind /api; every signed-in user sees
   the same records. No inline handlers: all clicks go through data-act.
   ===================================================================== */

const APP_VERSION = '7.1.0';
const CHUNK_SIZE = 300;          // rows per import request
const AUTO_SYNC_MS = 60_000;     // refresh shared data this often while visible
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------------- Icons (simple stroke SVGs) ---------------- */

const ICON_PATHS = {
    equipment: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    teaching: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5V5.5"/><path d="M8.5 7.5h7M8.5 11h5"/>',
    faulty: '<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.2 9.2a2.1 2.1 0 0 1-3-3z"/><path d="M14.7 6.3L17.5 3.5l3 3-2.8 2.8"/>',
    writeoff: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9"/><path d="M10 13h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>',
    camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.5-2.5h5.4L16.2 7h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.3"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 15.5l-4.5-4.5-8.5 8.5"/>',
    trash: '<path d="M4 7h16"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l.9 12.1A1.5 1.5 0 0 0 8.9 20.5h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7"/>',
    upload: '<path d="M12 15.5V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15"/>',
    replace: '<path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.7L4 15.5"/><path d="M4 20v-4.5h4.5"/>',
    download: '<path d="M12 4v11.5"/><path d="M7.5 11L12 15.5l4.5-4.5"/><path d="M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15"/>',
    print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 4v4.5H8"/><path d="M12 7.5V12l3 2"/>',
    logout: '<path d="M14.5 4H18a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18 20h-3.5"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>',
    pin: '<path d="M12 21s6.5-5.8 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.2 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><path d="M12 7.6v.1"/>',
    alert: '<path d="M12 3.5l9 16H3z"/><path d="M12 10v4.5"/><path d="M12 17.4v.1"/>',
    building: '<path d="M4 20.5V6l8-3 8 3v14.5"/><path d="M2.5 20.5h19"/><path d="M9 20.5V15h6v5.5"/><path d="M8.5 9.5h1M14.5 9.5h1"/>',
    db: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
    sheet: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9h17M3.5 14.5h17M9 9v11.5"/>',
};
const icon = (name, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;

// Builds a gear outline (evenodd, with a centre hole) for the 3D gear.
function gearPath(teeth = 10, rOuter = 47, rRoot = 38, rHole = 15) {
    const pts = [];
    const step = (Math.PI * 2) / teeth;
    for (let i = 0; i < teeth; i++) {
        const a = i * step;
        pts.push([rRoot, a], [rOuter, a + step * 0.12], [rOuter, a + step * 0.42], [rRoot, a + step * 0.54]);
    }
    const p = pts.map(([r, a], i) => `${i ? 'L' : 'M'}${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`).join(' ');
    return `${p} Z M${50 + rHole} 50 A${rHole} ${rHole} 0 1 0 ${50 - rHole} 50 A${rHole} ${rHole} 0 1 0 ${50 + rHole} 50 Z`;
}
const GEAR_D = gearPath();
function gear3d(extraClass = '') {
    const layers = Array.from({ length: 8 }, (_, i) =>
        `<svg class="gear3d-layer" style="--i:${i}" viewBox="0 0 100 100"><path fill-rule="evenodd" d="${GEAR_D}"/></svg>`).join('');
    return `<div class="gear3d ${extraClass}" aria-hidden="true"><div class="gear3d-inner">${layers}</div></div>`;
}

/* ---------------- Modules ---------------- */

const MODULES = {
    equipment: {
        key: 'equipment', label: 'Equipment List', short: 'Equipment', accent: 'green',
        desc: 'Lab equipment & apparatus', requireCode: true,
        fields: [
            { key: 'code', label: 'Stock List Number / Equipment Code', ph: 'e.g. ST/P103/2010/E001', required: true, max: 120 },
            { key: 'name', label: 'Equipment Name', ph: 'e.g. Governors Apparatus', required: true, max: 300 },
            { key: 'po_no', label: 'Purchase Order No', ph: 'e.g. 56868A', max: 120 },
        ],
    },
    teaching: {
        key: 'teaching', label: 'Teaching Materials', short: 'Teaching Material', accent: 'purple',
        desc: 'Materials to order',
        fields: [
            { key: 'name', label: 'Item Name', ph: 'e.g. Marker Pen / Dust Bin', required: true, max: 300 },
            { key: 'qty_unit', label: 'Quantity / Unit', ph: 'e.g. 5 boxes / 2 units', required: true, max: 120 },
            { key: 'remarks', label: 'Remarks', ph: 'Additional remarks', type: 'textarea', max: 2000 },
        ],
    },
    faulty: {
        key: 'faulty', label: 'Faulty / Repair', short: 'Faulty Report', accent: 'orange',
        desc: 'Report & track issues',
        statuses: ['Pending Repair', 'Repaired', 'Returned'],
        fields: [
            { key: 'code', label: 'Stock List Number / Equipment Code', ph: 'e.g. ST/P103/2015/E001', max: 120 },
            { key: 'name', label: 'Equipment Name', ph: 'e.g. Lathe Machine', required: true, max: 300 },
            { key: 'problem', label: 'Problem Description', ph: 'e.g. Abnormal motor noise', type: 'textarea', max: 1000 },
            { key: 'reported_date', label: 'Reported Date', type: 'date' },
            { key: 'status', label: 'Repair Status', type: 'status' },
            { key: 'remarks', label: 'Remarks', ph: 'Repair action details', type: 'textarea', max: 2000 },
        ],
    },
    writeoff: {
        key: 'writeoff', label: 'Asset Write Off', short: 'Write Off', accent: 'red',
        desc: 'Disposal & approval', requireCode: true,
        statuses: ['Pending', 'Approved', 'Not Approved'],
        fields: [
            { key: 'code', label: 'Stock List Number / Asset Code', ph: 'e.g. AST-001', required: true, max: 120 },
            { key: 'name', label: 'Equipment / Asset Name', ph: 'e.g. Hydraulic Pump', required: true, max: 300 },
            { key: 'reason', label: 'Reason for Write Off', ph: 'e.g. Beyond economic repair', type: 'textarea', max: 1000 },
            { key: 'status', label: 'Write Off Status', type: 'status' },
            { key: 'remarks', label: 'Remarks', ph: 'Disposal approval notes', type: 'textarea', max: 2000 },
        ],
    },
};
const MODULE_KEYS = Object.keys(MODULES);

const STATUS_BADGE = {
    'Pending Repair': 'orange', 'Repaired': 'green', 'Returned': 'blue',
    'Pending': 'orange', 'Approved': 'green', 'Not Approved': 'red',
};
const ACTION_COLOR = {
    ADDED: 'green', UPDATED: 'blue', DELETED: 'red', BULK_DELETE: 'red', TRANSFERRED: 'purple',
    IMPORTED: 'blue', CLEARED: 'red',
};

const INVALID_LAB_WORDS = [
    'SYSTEM', 'EQUIPMENT LIST', 'TEACHING MATERIALS', 'FAULTY REPORT',
    'ASSET WRITE OFF', 'GENERAL', 'SHEET', 'TOTAL', 'LOCATION',
];

/* ---------------- State ---------------- */

const S = {
    me: null,
    labs: [],
    items: [],
    logs: null,
    currentLab: localStorage.getItem('ml.currentLab') || '',
    stack: [{ screen: 'HOME' }],
    list: { q: '', status: 'all', sort: 'name', selected: new Set(), selecting: false },
    search: { q: '' },
    logFilter: { lab: 'all', category: 'all', q: '' },
    edit: null,
    assetWorkbook: null,
    offline: false,
    lastSync: 0,
    syncing: false,
    shownCounts: {},
};

const $ = (sel, root = document) => root.querySelector(sel);
const view = () => S.stack[S.stack.length - 1];

function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function normalizeLab(code) {
    return String(code || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function isValidLab(code) {
    const t = normalizeLab(code);
    if (!t) return false;
    if (/^\d+(\s*\([ivx\d]+\))?$/i.test(t)) return false;
    if (t.length > 15 || t.includes('(') || t.includes('SUMMARY')) return false;
    if (INVALID_LAB_WORDS.includes(t)) return false;
    return /^[A-Z0-9][A-Z0-9 _\-\/.]*$/.test(t);
}

function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function fmtDate(ymd) {
    if (!ymd) return '';
    const d = new Date(ymd + 'T00:00:00');
    return isNaN(d) ? ymd : d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

function todayYmd() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function timeAgo(ts) {
    if (!ts) return 'never';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 10) return 'just now';
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/* ---------------- API ---------------- */

async function api(method, path, body) {
    let res;
    try {
        res = await fetch(path, {
            method,
            credentials: 'same-origin',
            headers: method === 'GET' ? {} : { 'content-type': 'application/json' },
            body: method === 'GET' ? undefined : JSON.stringify(body || {}),
        });
    } catch {
        const err = new Error('No internet connection. Please check your network and try again.');
        err.network = true;
        throw err;
    }
    let data = null;
    try { data = await res.json(); } catch { /* not JSON */ }
    if (!res.ok) {
        const err = new Error((data && data.error) || `Request failed (${res.status}).`);
        err.status = res.status;
        if (res.status === 401 && path !== '/api/login' && path !== '/api/me') {
            S.me = null;
            renderLogin('Your session has ended. Please sign in again.');
        }
        throw err;
    }
    return data;
}

function saveSnapshot() {
    try {
        localStorage.setItem('ml.snapshot', JSON.stringify({ labs: S.labs, items: S.items, at: S.lastSync }));
    } catch { /* storage full: the snapshot is only an offline convenience */ }
}

function loadSnapshot() {
    try {
        const snap = JSON.parse(localStorage.getItem('ml.snapshot') || 'null');
        if (snap) {
            S.labs = snap.labs || [];
            S.items = snap.items || [];
            S.lastSync = snap.at || 0;
            return true;
        }
    } catch { /* ignore */ }
    return false;
}

async function loadData({ silent = false } = {}) {
    if (S.syncing) return;
    S.syncing = true;
    const btn = $('#sync-btn');
    if (btn) btn.classList.add('spinning');
    try {
        const d = await api('GET', '/api/data');
        S.labs = d.labs;
        S.items = d.items;
        S.offline = false;
        S.lastSync = Date.now();
        saveSnapshot();
        fixCurrentLab();
    } catch (e) {
        if (e.network) {
            S.offline = true;
            if (!S.items.length) loadSnapshot();
            fixCurrentLab();
            if (!silent) toast('Offline: showing last synced data.', 'warn');
        } else if (e.status !== 401) {
            if (!silent) toast(e.message, 'error');
        } else {
            throw e;
        }
    } finally {
        S.syncing = false;
        if (btn) btn.classList.remove('spinning');
        $('#offline-banner').classList.toggle('hidden', !S.offline);
    }
}

function fixCurrentLab() {
    const codes = S.labs.map(l => l.code);
    if (!codes.includes(S.currentLab)) setCurrentLab(codes[0] || '');
}

function setCurrentLab(code) {
    S.currentLab = code;
    localStorage.setItem('ml.currentLab', code);
}

/* ---------------- Page transitions ---------------- */

// Runs a DOM update as an animated page change: native-style push / pop.
function transition(dir, update) {
    document.documentElement.dataset.nav = dir;
    if (document.startViewTransition && !REDUCED_MOTION.matches) {
        const t = document.startViewTransition(update);
        // A newer navigation can cut this one short; the DOM update still runs, so ignore that.
        t.ready.catch(() => {});
        t.finished.catch(() => {});
        return;
    }
    update();
    const main = $('#app-content');
    main.classList.remove('enter-forward', 'enter-back', 'enter-fade');
    void main.offsetWidth;
    main.classList.add(dir === 'back' ? 'enter-back' : dir === 'fade' ? 'enter-fade' : 'enter-forward');
}

/* ---------------- Navigation (Android back button works) ---------------- */

function go(next, dir = 'forward') {
    transition(dir, () => {
        S.stack.push(next);
        history.pushState({ d: S.stack.length }, '');
        onEnterView();
        render();
        window.scrollTo(0, 0);
    });
}

function back() {
    if (S.stack.length > 1) history.back();
}

window.addEventListener('popstate', e => {
    const depth = (e.state && e.state.d) || 1;
    if (depth < S.stack.length) {
        closeModal(null, false);
        transition(S.pendingTab ? 'fade' : 'back', () => {
            S.stack.length = Math.max(depth, 1);
            onEnterView();
            render();
            window.scrollTo(0, 0);
        });
    } else if (depth > S.stack.length) {
        // Forward navigation has no view to show: return to where we were.
        history.go(S.stack.length - depth);
    }
});

function goTab(tab) {
    const extra = S.stack.length - 1;
    if (tab === 'HOME') {
        if (extra > 0) {
            S.pendingTab = true;
            history.go(-extra);
            setTimeout(() => { S.pendingTab = false; }, 400);
        } else {
            render();
        }
        return;
    }
    if (view().screen === tab) return;
    // Tabs sit directly on top of the dashboard.
    if (extra > 0) {
        S.pendingTab = true;
        const onPop = () => {
            window.removeEventListener('popstate', onPop);
            setTimeout(() => { S.pendingTab = false; go({ screen: tab }, 'fade'); }, 0);
        };
        window.addEventListener('popstate', onPop);
        history.go(-extra);
    } else {
        go({ screen: tab }, 'fade');
    }
}

// Reset per-screen state whenever a screen becomes visible.
function onEnterView() {
    const v = view();
    if (v.screen === 'LIST') {
        if (S.list.module !== v.module || S.list.lab !== S.currentLab) {
            S.list = { module: v.module, lab: S.currentLab, q: '', status: 'all', sort: S.list.sort || 'name' };
        }
        S.list.selected = new Set();
        S.list.selecting = false;
        S.list.animate = true;
    }
    if (v.screen === 'EDIT') {
        // Fresh state on every visit, so an image picked for one item never leaks into another.
        S.edit = { module: v.module, id: v.id || null, image: undefined, dirty: false };
    } else {
        S.edit = null;
    }
    if (v.screen === 'LOGS') loadLogs();
}

/* ---------------- Toast & sheet ---------------- */

function toast(msg, type = '') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const ic = type === 'success' ? 'check' : (type === 'error' || type === 'warn') ? 'alert' : 'info';
    el.innerHTML = `${icon(ic)}<span></span>`;
    el.querySelector('span').textContent = msg;
    const root = $('#toast-root');
    root.appendChild(el);
    while (root.children.length > 3) root.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, type === 'error' ? 5000 : 2600);
}

let modalResolve = null;

function openModal(html, { onOpen } = {}) {
    closeModal(null, false);
    const root = $('#modal-root');
    root.innerHTML = `<div class="sheet-backdrop" data-act="modal-backdrop"><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grabber"></div>${html}</div></div>`;
    if (onOpen) onOpen(root);
    return new Promise(resolve => { modalResolve = resolve; });
}

function closeModal(value, animate = true) {
    const root = $('#modal-root');
    const backdrop = root && root.firstElementChild;
    if (backdrop) {
        if (animate && !REDUCED_MOTION.matches) {
            backdrop.classList.add('closing');
            backdrop.removeAttribute('data-act');
            setTimeout(() => { if (backdrop.parentNode) backdrop.remove(); }, 220);
        } else {
            root.innerHTML = '';
        }
    }
    if (modalResolve) {
        const r = modalResolve;
        modalResolve = null;
        r(value);
    }
}

function confirmDialog(title, message, { okLabel = 'Confirm', danger = false } = {}) {
    return openModal(`
        <h3>${esc(title)}</h3>
        <div class="sheet-body">${esc(message)}</div>
        <div class="sheet-actions">
            <button class="pill pill-ghost" data-act="modal-close" data-value="0">Cancel</button>
            <button class="pill ${danger ? 'pill-danger' : 'pill-primary'}" data-act="modal-close" data-value="1">${esc(okLabel)}</button>
        </div>`).then(v => v === '1');
}

function promptDialog(title, label, { placeholder = '', okLabel = 'Save', value = '' } = {}) {
    return openModal(`
        <h3>${esc(title)}</h3>
        <form data-form="prompt">
            <div class="field">
                <label for="prompt-input">${esc(label)}</label>
                <input type="text" id="prompt-input" placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off" autocapitalize="characters">
            </div>
            <div class="sheet-actions">
                <button type="button" class="pill pill-ghost" data-act="modal-close" data-value="">Cancel</button>
                <button type="submit" class="pill pill-primary">${esc(okLabel)}</button>
            </div>
        </form>`, { onOpen: root => setTimeout(() => $('#prompt-input', root).focus(), 80) });
}

/* ---------------- Rendering ---------------- */

const TABS = { HOME: 0, SEARCH: 1, MORE: 2 };
const MORE_SCREENS = ['MORE', 'LOGS', 'ASSET_EDITOR'];

function render() {
    if (!S.me) return renderLogin();
    const v = view();
    const content = $('#app-content');
    $('#tab-bar').classList.remove('hidden');
    $('#sync-btn').classList.remove('hidden');
    $('#back-btn').classList.toggle('hidden', S.stack.length <= 1);
    setTitle(screenTitle(v));

    const tab = v.screen === 'SEARCH' ? 'SEARCH' : MORE_SCREENS.includes(v.screen) ? 'MORE' : 'HOME';
    $('#tab-bar').style.setProperty('--tab', TABS[tab]);
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));

    let fab = '';
    switch (v.screen) {
        case 'HOME': content.innerHTML = renderHome(); runCountUps(); break;
        case 'LIST': content.innerHTML = renderList(v.module); renderListItems(); fab = listFab(); break;
        case 'EDIT': content.innerHTML = renderEdit(v.module, v.id); break;
        case 'SEARCH': content.innerHTML = renderSearch(); renderSearchResults(); break;
        case 'MORE': content.innerHTML = renderMore(); break;
        case 'LOGS': content.innerHTML = renderLogs(); renderLogItems(); break;
        case 'ASSET_EDITOR': content.innerHTML = renderAssetWorkbookEditor(); break;
        default: content.innerHTML = renderHome();
    }
    $('#fab-root').innerHTML = fab;
}

function setTitle(text) {
    const h = $('#header-title');
    if (h.textContent === text) return;
    h.textContent = text;
    // Restart the small title animation.
    h.style.animation = 'none';
    void h.offsetWidth;
    h.style.animation = '';
}

function screenTitle(v) {
    const m = MODULES[v.module];
    switch (v.screen) {
        case 'HOME': return 'MechLab';
        case 'LIST': return `${m.label} · ${S.currentLab}`;
        case 'EDIT': {
            const item = v.id && S.items.find(i => i.id === v.id);
            return item ? `${m.short} · ${item.lab}` : `New ${m.short}`;
        }
        case 'SEARCH': return 'Search';
        case 'MORE': return 'Settings';
        case 'LOGS': return 'Activity';
        case 'ASSET_EDITOR': return 'Stocklist Editor';
        default: return 'MechLab';
    }
}

/* ---------- Login ---------- */

function renderLogin(message = '') {
    $('#tab-bar').classList.add('hidden');
    $('#sync-btn').classList.add('hidden');
    $('#back-btn').classList.add('hidden');
    $('#fab-root').innerHTML = '';
    setTitle('MechLab');
    const savedName = localStorage.getItem('ml.name') || '';
    $('#app-content').innerHTML = `
        <div class="login-wrap">
            ${gear3d('small')}
            <h2>MechLab Inventory</h2>
            <p class="lead">Equipment, teaching materials, repairs and write-offs for every lab, in one place.</p>
            <form class="group login-card" data-form="login">
                <div class="field">
                    <label for="login-name">Your name</label>
                    <input type="text" id="login-name" autocomplete="name" placeholder="e.g. Aminah" value="${esc(savedName)}" maxlength="40" required>
                </div>
                <div class="field">
                    <label for="login-password">Team password</label>
                    <input type="password" id="login-password" autocomplete="current-password" required>
                </div>
                <div class="form-error" id="login-error">${esc(message)}</div>
                <button type="submit" class="btn-block" id="login-submit">Sign in</button>
            </form>
            <p class="muted" style="margin-top:14px">Your name is recorded in the activity log for every change you make.</p>
        </div>`;
    setTimeout(() => $(savedName ? '#login-password' : '#login-name')?.focus(), 60);
}

function showLoginError(text) {
    const errEl = $('#login-error');
    errEl.textContent = '';
    void errEl.offsetWidth; // restart the shake animation
    errEl.textContent = text;
}

async function submitLogin() {
    const name = $('#login-name').value.trim();
    const password = $('#login-password').value;
    const btn = $('#login-submit');
    if (!name) { showLoginError('Please enter your name.'); return; }
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
        S.me = await api('POST', '/api/login', { name, password });
        localStorage.setItem('ml.name', name);
        await startApp();
    } catch (e) {
        showLoginError(e.message);
        btn.disabled = false;
        btn.textContent = 'Sign in';
    }
}

async function logout() {
    if (!await confirmDialog('Sign out?', 'You will need the team password to sign in again.', { okLabel: 'Sign out', danger: true })) return;
    try { await api('POST', '/api/logout', {}); } catch { /* signing out locally anyway */ }
    S.me = null;
    S.items = [];
    S.labs = [];
    localStorage.removeItem('ml.snapshot');
    S.stack = [{ screen: 'HOME' }];
    history.replaceState({ d: 1 }, '');
    transition('fade', () => renderLogin());
}

/* ---------- Dashboard ---------- */

function itemsFor(lab, module) {
    return S.items.filter(i => i.lab === lab && (!module || i.module === module));
}

function clockText() {
    return new Date().toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function renderHome() {
    const lab = S.currentLab;
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

    const tiles = MODULE_KEYS.map((k, idx) => {
        const m = MODULES[k];
        const list = itemsFor(lab, k);
        let sub = esc(m.desc);
        if (k === 'faulty') {
            const n = list.filter(i => i.status === 'Pending Repair').length;
            sub = n ? `<b>${n}</b> pending repair` : 'All repaired';
        } else if (k === 'writeoff') {
            const n = list.filter(i => i.status === 'Pending').length;
            sub = n ? `<b>${n}</b> awaiting approval` : 'Nothing pending';
        }
        return `
            <button class="tile tilt accent-${m.accent}" style="--d:${idx}" data-act="open-list" data-module="${k}">
                <div class="tile-top"><span class="tile-icon">${icon(k)}</span>${icon('chevron', 'chev')}</div>
                <div class="tile-count" data-count="${list.length}" data-count-key="${esc(lab)}:${k}">${list.length}</div>
                <div class="tile-label">${esc(m.label)}</div>
                <div class="tile-sub">${sub}</div>
            </button>`;
    }).join('');

    const totalEq = S.items.filter(i => i.module === 'equipment').length;
    const pending = S.items.filter(i => (i.module === 'faulty' && i.status === 'Pending Repair') || (i.module === 'writeoff' && i.status === 'Pending')).length;

    return `
        <section class="hero tilt-hero">
            ${gear3d()}
            <div class="hero-greet">${greet}</div>
            <div class="hero-name">${esc(S.me.name)}</div>
            <div class="hero-clock" id="clock-display">${esc(clockText())}</div>
            <button class="lab-switch" data-act="lab-sheet">
                ${icon('pin')}
                <span>${lab ? esc(lab) : 'Choose a lab'}</span>
                ${lab ? `<span class="count">${itemsFor(lab).length} records</span>` : ''}
                ${icon('down')}
            </button>
        </section>

        ${lab ? `
            <div class="section-title"><span>${esc(lab)} overview</span></div>
            <div class="tile-grid">${tiles}</div>`
        : `<div class="empty-state accent-blue">
                <div class="empty-icon">${icon('building')}</div>
                <h3>No lab locations yet</h3>
                <p>Add a lab such as N101A, or import an Excel file from Settings.</p>
                <button class="pill pill-primary" style="margin-top:14px" data-act="add-lab">${icon('plus')} Add lab location</button>
           </div>`}

        <div class="section-title"><span>All labs</span></div>
        <div class="stat-strip">
            <div class="stat" style="--d:0"><div class="num" data-count="${S.labs.length}" data-count-key="labs">${S.labs.length}</div><div class="lbl">Lab locations</div></div>
            <div class="stat" style="--d:1"><div class="num" data-count="${totalEq}" data-count-key="eq">${totalEq}</div><div class="lbl">Equipment</div></div>
            <div class="stat ${pending ? 'warn' : ''}" style="--d:2"><div class="num" data-count="${pending}" data-count-key="pending">${pending}</div><div class="lbl">Pending actions</div></div>
        </div>
        <p class="sync-note" id="sync-status">Synced ${esc(timeAgo(S.lastSync))}${S.offline ? ' · offline' : ''}</p>`;
}

// Numbers count up when they first appear or change.
function runCountUps() {
    if (REDUCED_MOTION.matches) return;
    document.querySelectorAll('[data-count]').forEach(el => {
        const target = Number(el.dataset.count);
        const key = el.dataset.countKey;
        const from = S.shownCounts[key] ?? 0;
        S.shownCounts[key] = target;
        if (from === target) return;
        const start = performance.now();
        const dur = 700;
        const tick = now => {
            const t = Math.min(1, (now - start) / dur);
            const eased = 1 - Math.pow(1 - t, 3);
            el.textContent = Math.round(from + (target - from) * eased);
            if (t < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
}

function openLabSheet() {
    const isAdmin = S.me.role === 'admin';
    const rows = S.labs.map(l => `
        <button class="row-item" data-act="pick-lab" data-lab="${esc(l.code)}">
            <span class="row-icon accent-${l.code === S.currentLab ? 'blue' : 'grey'}">${icon('pin')}</span>
            <span class="row-text"><span class="row-title">${esc(l.code)}</span><span class="row-sub">${itemsFor(l.code).length} records</span></span>
            ${l.code === S.currentLab ? icon('check', 'chev') : ''}
        </button>`).join('');
    openModal(`
        <h3>Lab location</h3>
        <div class="sheet-body">Choose which lab you are working in.</div>
        ${rows ? `<div class="group">${rows}</div>` : ''}
        <div class="group">
            <button class="row-item" data-act="sheet-add-lab"><span class="row-icon accent-green">${icon('plus')}</span><span class="row-text"><span class="row-title">Add lab location</span></span></button>
            ${S.currentLab && isAdmin ? `<button class="row-item danger" data-act="sheet-delete-lab"><span class="row-icon accent-red">${icon('trash')}</span><span class="row-text"><span class="row-title">Delete ${esc(S.currentLab)}</span><span class="row-sub">Removes the lab and all its records</span></span></button>` : ''}
        </div>`);
}

async function addLab() {
    const name = await promptDialog('New lab location', 'Room code', { placeholder: 'e.g. N101A, SE009', okLabel: 'Add location' });
    if (!name) return;
    const code = normalizeLab(name);
    if (!isValidLab(code)) {
        toast('Invalid lab location name. Use a room code like N101A, P103 or SE009.', 'error');
        return;
    }
    if (S.labs.some(l => l.code === code)) {
        toast(`${code} already exists.`, 'warn');
        setCurrentLab(code);
        render();
        return;
    }
    try {
        const lab = await api('POST', '/api/labs', { code });
        S.labs.push(lab);
        S.labs.sort((a, b) => a.code.localeCompare(b.code));
        setCurrentLab(code);
        saveSnapshot();
        toast(`Lab ${code} added.`, 'success');
        transition('fade', render);
    } catch (e) {
        toast(e.message, 'error');
    }
}

async function deleteLab() {
    const lab = S.currentLab;
    if (!lab) return;
    const count = itemsFor(lab).length;
    const ok = await confirmDialog(`Delete ${lab}?`,
        `This permanently removes the lab location and all ${count} record(s) inside it, for every user.`,
        { okLabel: 'Delete lab', danger: true });
    if (!ok) return;
    try {
        await api('DELETE', `/api/labs/${encodeURIComponent(lab)}`, {});
        S.labs = S.labs.filter(l => l.code !== lab);
        S.items = S.items.filter(i => i.lab !== lab);
        fixCurrentLab();
        saveSnapshot();
        toast(`Lab ${lab} deleted.`, 'success');
        transition('fade', render);
    } catch (e) {
        toast(e.message, 'error');
    }
}

/* ---------- List ---------- */

function matches(item, q) {
    if (!q) return true;
    const hay = [item.name, item.code, item.po_no, item.qty_unit, item.problem, item.reason, item.remarks, item.status]
        .join(' ').toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(word => hay.includes(word));
}

function sortItems(list, sort) {
    const by = {
        name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
        code: (a, b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true }),
        updated: (a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''),
        date: (a, b) => (b.reported_date || '').localeCompare(a.reported_date || ''),
    }[sort] || (() => 0);
    return list.slice().sort(by);
}

function filteredListItems() {
    const { module, q, status, sort } = S.list;
    let list = itemsFor(S.currentLab, module).filter(i => matches(i, q));
    if (status !== 'all') list = list.filter(i => i.status === status);
    return sortItems(list, sort);
}

function renderList(module) {
    const m = MODULES[module];
    const all = itemsFor(S.currentLab, module);
    const chips = m.statuses ? `
        <div class="chips">
            <button class="chip ${S.list.status === 'all' ? 'active' : ''}" data-act="status-filter" data-status="all">All<span class="n">${all.length}</span></button>
            ${m.statuses.map(s => `<button class="chip ${S.list.status === s ? 'active' : ''}" data-act="status-filter" data-status="${esc(s)}">${esc(s)}<span class="n">${all.filter(i => i.status === s).length}</span></button>`).join('')}
        </div>` : '';

    const sorts = [['name', 'Name'], ['code', 'Code'], ['updated', 'Recent']];
    if (module === 'faulty') sorts.push(['date', 'Reported']);

    return `
        <div class="toolbar">
            <div class="search-field">
                ${icon('search')}
                <input type="search" id="list-search" data-input="list-search" placeholder="Search ${esc(m.short.toLowerCase())}…" value="${esc(S.list.q)}" autocomplete="off">
            </div>
            ${chips}
            <div class="toolbar-row">
                <span class="count" id="list-count"></span>
                <select class="mini-select" data-change="list-sort" aria-label="Sort">
                    ${sorts.map(([v, l]) => `<option value="${v}" ${S.list.sort === v ? 'selected' : ''}>Sort: ${l}</option>`).join('')}
                </select>
                ${all.length ? `<button class="pill pill-sm ${S.list.selecting ? 'pill-primary' : 'pill-tinted'}" data-act="toggle-selecting">${S.list.selecting ? 'Done' : 'Select'}</button>` : ''}
            </div>
        </div>
        <div id="items-list"></div>`;
}

function listFab() {
    const m = MODULES[S.list.module];
    if (S.list.selecting) {
        const n = S.list.selected.size;
        const items = filteredListItems();
        const all = items.length > 0 && items.every(i => S.list.selected.has(i.id));
        return `
            <div class="action-bar">
                <button class="pill pill-ghost" data-act="select-all">${all ? 'Deselect all' : 'Select all'}</button>
                <button class="pill pill-danger" data-act="bulk-delete" ${n ? '' : 'disabled'}>${icon('trash')} Delete${n ? ' ' + n : ''}</button>
            </div>`;
    }
    return `<button class="fab accent-${m.accent}" data-act="new-item" data-module="${m.key}" aria-label="Add ${esc(m.short)}" title="Add ${esc(m.short)}">${icon('plus')}</button>`;
}

function itemRowHtml(item, idx, { showLab = false } = {}) {
    const m = MODULES[item.module];
    const meta = [];
    if (showLab) meta.push(`${esc(item.lab)} · ${esc(m.short)}`);
    if (item.code) meta.push(esc(item.code));
    if (item.module === 'equipment' && item.po_no) meta.push(`PO ${esc(item.po_no)}`);
    if (item.module === 'teaching' && item.qty_unit) meta.push(esc(item.qty_unit));
    if (item.module === 'faulty' && item.reported_date) meta.push(esc(fmtDate(item.reported_date)));
    const detail = item.module === 'faulty' ? item.problem : item.module === 'writeoff' ? item.reason : item.module === 'teaching' ? item.remarks : '';

    const thumb = item.has_image
        ? `<img class="thumb" loading="lazy" alt="" src="/api/images/${encodeURIComponent(item.id)}/thumb?v=${item.version}">`
        : `<div class="thumb-empty">${icon(item.module)}</div>`;
    const selecting = S.list.selecting && !showLab;
    const selected = selecting && S.list.selected.has(item.id);

    return `
        <div class="item-row accent-${m.accent} ${selected ? 'selected' : ''}" style="--d:${Math.min(idx, 14)}" data-act="${selecting ? 'toggle-select' : 'open-item'}" data-id="${esc(item.id)}" role="button" tabindex="0">
            ${selecting ? `<span class="check">${icon('check')}</span>` : ''}
            ${thumb}
            <div class="item-text">
                <div class="item-name">${esc(item.name)}</div>
                ${meta.length ? `<div class="item-meta">${meta.join(' · ')}</div>` : ''}
                ${detail ? `<div class="item-detail">${esc(detail)}</div>` : ''}
                ${item.status ? `<div class="item-tags"><span class="badge badge-${STATUS_BADGE[item.status] || 'grey'}">${esc(item.status)}</span></div>` : ''}
            </div>
            ${selecting ? '' : icon('chevron', 'chev')}
        </div>`;
}

function renderListItems() {
    const wrap = $('#items-list');
    if (!wrap) return;
    const items = filteredListItems();
    const sel = S.list.selected;
    // Drop selections that are no longer visible, so Delete only touches what the user can see.
    const visible = new Set(items.map(i => i.id));
    for (const id of sel) if (!visible.has(id)) sel.delete(id);

    const all = itemsFor(S.currentLab, S.list.module).length;
    const countEl = $('#list-count');
    if (countEl) countEl.textContent = S.list.selecting ? `${sel.size} selected` : (items.length === all ? `${all} record${all === 1 ? '' : 's'}` : `${items.length} of ${all}`);

    const m = MODULES[S.list.module];
    if (!items.length) {
        const filtered = S.list.q || S.list.status !== 'all';
        wrap.innerHTML = `
            <div class="empty-state accent-${m.accent}">
                <div class="empty-icon">${icon(filtered ? 'search' : m.key)}</div>
                <h3>${filtered ? 'No matches' : 'Nothing here yet'}</h3>
                <p>${filtered ? 'Try a different search or filter.' : `Tap + to add the first ${esc(m.short.toLowerCase())} record in ${esc(S.currentLab)}.`}</p>
            </div>`;
        return;
    }
    wrap.innerHTML = `<div class="group ${S.list.selecting ? 'selecting' : ''} ${S.list.animate ? '' : 'no-anim'}">${items.map((i, idx) => itemRowHtml(i, idx)).join('')}</div>`;
    S.list.animate = false;
}

function refreshListChrome() {
    const fabRoot = $('#fab-root');
    if (fabRoot && view().screen === 'LIST') fabRoot.innerHTML = listFab();
}

async function bulkDelete() {
    const ids = [...S.list.selected];
    if (!ids.length) return;
    const ok = await confirmDialog(`Delete ${ids.length} item(s)?`,
        `These ${MODULES[S.list.module].label.toLowerCase()} records will be permanently removed from ${S.currentLab} for every user.`,
        { okLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
        const r = await api('POST', '/api/items/bulk-delete', { ids });
        const set = new Set(ids);
        S.items = S.items.filter(i => !set.has(i.id));
        S.list.selected.clear();
        S.list.selecting = false;
        saveSnapshot();
        toast(`Deleted ${r.deleted} item(s).`, 'success');
        render();
    } catch (e) {
        toast(e.message, 'error');
    }
}

/* ---------- Global search ---------- */

function renderSearch() {
    return `
        <div class="toolbar">
            <div class="search-field">
                ${icon('search')}
                <input type="search" id="global-search" data-input="global-search" placeholder="Search every lab and module" value="${esc(S.search.q)}" autocomplete="off">
            </div>
        </div>
        <div id="search-results"></div>`;
}

function renderSearchResults(animate = true) {
    const wrap = $('#search-results');
    if (!wrap) return;
    const q = S.search.q.trim();
    if (!q) {
        wrap.innerHTML = `<div class="empty-state accent-blue"><div class="empty-icon">${icon('search')}</div><h3>Search everything</h3><p>Find any of the ${S.items.length} records by name, stock code, PO number or remark.</p></div>`;
        return;
    }
    const results = sortItems(S.items.filter(i => matches(i, q)), 'name');
    if (!results.length) {
        wrap.innerHTML = `<div class="empty-state accent-grey"><div class="empty-icon">${icon('search')}</div><h3>No results</h3><p>Nothing matches “${esc(q)}”.</p></div>`;
        return;
    }
    const shown = results.slice(0, 200);
    wrap.innerHTML = `<div class="section-title" style="margin-top:4px"><span>${results.length} result${results.length === 1 ? '' : 's'}${results.length > shown.length ? ' · first 200' : ''}</span></div>` +
        `<div class="group ${animate ? '' : 'no-anim'}">${shown.map((i, idx) => itemRowHtml(i, idx, { showLab: true })).join('')}</div>`;
}

/* ---------- Edit ---------- */

function renderEdit(module, id) {
    const m = MODULES[module];
    const item = id ? S.items.find(i => i.id === id) : null;
    if (id && !item) {
        return `<div class="empty-state accent-grey"><div class="empty-icon">${icon('alert')}</div><h3>Record not found</h3><p>It may have been deleted by someone else.</p></div>`;
    }
    const lab = item ? item.lab : S.currentLab;

    const fields = m.fields.map(f => {
        const value = item ? (item[f.key] ?? '') : (f.key === 'reported_date' ? todayYmd() : '');
        const fid = `f-${f.key}`;
        const label = `<label for="${fid}">${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>`;
        let input;
        if (f.type === 'textarea') {
            input = `<textarea id="${fid}" data-field="${f.key}" placeholder="${esc(f.ph || '')}" maxlength="${f.max}">${esc(value)}</textarea>`;
        } else if (f.type === 'date') {
            input = `<input type="date" id="${fid}" data-field="${f.key}" value="${esc(value)}">`;
        } else if (f.type === 'status') {
            const current = value || m.statuses[0];
            input = `<select id="${fid}" data-field="${f.key}">${m.statuses.map(s => `<option value="${esc(s)}" ${s === current ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
        } else {
            const extra = f.key === 'code' ? 'data-input="code-check"' : '';
            input = `<input type="text" id="${fid}" data-field="${f.key}" placeholder="${esc(f.ph || '')}" value="${esc(value)}" maxlength="${f.max}" ${extra}>`
                + (f.key === 'code' ? '<div class="field-warn" id="code-warn"></div>' : '');
        }
        return `<div class="field">${label}${input}</div>`;
    }).join('');

    const labOptions = S.labs.map(l => `<option value="${esc(l.code)}" ${l.code === lab ? 'selected' : ''}>${esc(l.code)}</option>`).join('');

    return `
        <div class="photo-card accent-${m.accent}" id="photo-card">${photoInner(item)}</div>
        <form class="group form-group" data-form="item" novalidate>
            ${fields}
            <div class="field">
                <label for="f-lab">Location / Room${item ? ' · change to transfer' : ''}</label>
                <select id="f-lab" data-field="lab">${labOptions}</select>
            </div>
            <div class="form-actions">
                <button type="submit" class="btn-block" id="save-btn">${icon('check')} ${item ? 'Save changes' : `Add ${esc(m.short.toLowerCase())}`}</button>
            </div>
        </form>
        ${item ? `<button type="button" class="btn-text-danger" data-act="delete-item">Delete this record</button>
                  <p class="meta-line">Last updated ${esc(fmtDateTime(item.updated_at))}${item.updated_by ? ' by ' + esc(item.updated_by) : ''}</p>` : ''}`;
}

function currentImageUrl(item) {
    const e = S.edit;
    if (e && e.image) return e.image.full;
    if (e && e.image === null) return null;
    if (item && item.has_image) return `/api/images/${encodeURIComponent(item.id)}/full?v=${item.version}`;
    return null;
}

function photoInner(item) {
    const url = currentImageUrl(item);
    const buttons = `
        <div class="photo-actions">
            <button type="button" class="glass-btn" data-act="pick-camera" aria-label="Take photo" title="Take photo">${icon('camera')}</button>
            <button type="button" class="glass-btn" data-act="pick-gallery" aria-label="Choose from gallery" title="Choose from gallery">${icon('image')}</button>
            ${url ? `<button type="button" class="glass-btn" data-act="remove-image" aria-label="Remove photo" title="Remove photo">${icon('trash')}</button>` : ''}
        </div>`;
    return url
        ? `<img src="${esc(url)}" alt="Item photo" data-act="view-image">${buttons}`
        : `<div class="photo-empty" data-act="pick-gallery">${icon('camera')}<span>Add a photo</span></div>${buttons}`;
}

function refreshPhoto() {
    const item = S.edit && S.edit.id ? S.items.find(i => i.id === S.edit.id) : null;
    const card = $('#photo-card');
    if (card) card.innerHTML = photoInner(item);
}

function loadImageElement(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not an image the browser can read.')); };
        img.src = url;
    });
}

function drawToJpeg(img, maxSide, quality, square = false) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (square) {
        const side = Math.min(w, h);
        canvas.width = canvas.height = maxSide;
        ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, maxSide, maxSide);
    } else {
        const scale = Math.min(1, maxSide / Math.max(w, h));
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    return canvas.toDataURL('image/jpeg', quality);
}

// Phone photos are several MB. Shrink them to well under the server's limits.
async function compressImage(file) {
    const img = await loadImageElement(file);
    let full = drawToJpeg(img, 1280, 0.8);
    if (full.length > 850_000) full = drawToJpeg(img, 1024, 0.65);
    if (full.length > 850_000) full = drawToJpeg(img, 800, 0.55);
    const thumb = drawToJpeg(img, 160, 0.7, true);
    return { full, thumb };
}

async function handleImagePicked(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !S.edit) return;
    try {
        S.edit.image = await compressImage(file);
        S.edit.dirty = true;
        refreshPhoto();
    } catch (err) {
        toast(err.message, 'error');
    }
}

function findDuplicateCode(module, code, exceptId) {
    if (!code) return null;
    const c = code.trim().toLowerCase();
    return S.items.find(i => i.module === module && i.id !== exceptId && (i.code || '').trim().toLowerCase() === c) || null;
}

function updateCodeWarning() {
    const input = $('#f-code');
    const warn = $('#code-warn');
    if (!input || !warn || !S.edit) return;
    const dup = findDuplicateCode(S.edit.module, input.value, S.edit.id);
    warn.textContent = dup ? `Already used by “${dup.name}” in ${dup.lab}` : '';
}

async function saveItem() {
    const e = S.edit;
    if (!e) return;
    const m = MODULES[e.module];
    const data = { module: e.module };
    document.querySelectorAll('[data-field]').forEach(el => { data[el.dataset.field] = el.value.trim(); });

    const missing = m.fields.filter(f => f.required && !data[f.key]);
    if (missing.length) {
        toast(`Please fill in: ${missing.map(f => f.label).join(', ')}`, 'error');
        $(`#f-${missing[0].key}`)?.focus();
        return;
    }

    const dup = findDuplicateCode(e.module, data.code, e.id);
    if (dup && !await confirmDialog('Duplicate code',
        `The code "${data.code}" is already used by "${dup.name}" in ${dup.lab}.\n\nSave anyway?`, { okLabel: 'Save anyway' })) {
        return;
    }

    const existing = e.id ? S.items.find(i => i.id === e.id) : null;
    if (existing) data.version = existing.version;
    if (e.image !== undefined) data.image = e.image;

    const btn = $('#save-btn');
    const btnHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
        const { item } = existing
            ? await api('PUT', `/api/items/${encodeURIComponent(e.id)}`, data)
            : await api('POST', '/api/items', data);
        const idx = S.items.findIndex(i => i.id === item.id);
        if (idx >= 0) S.items[idx] = item; else S.items.push(item);
        saveSnapshot();
        if (existing && existing.lab !== item.lab) toast(`Transferred to ${item.lab}.`, 'success');
        else toast(existing ? 'Changes saved.' : 'Added.', 'success');
        back();
    } catch (err) {
        btn.disabled = false;
        btn.innerHTML = btnHtml;
        if (err.status === 409 || err.status === 404) {
            await openModal(`<h3>Could not save</h3><div class="sheet-body">${esc(err.message)}</div>
                <div class="sheet-actions"><button class="pill pill-primary" data-act="modal-close" data-value="1">Reload latest data</button></div>`);
            await loadData({ silent: true });
            onEnterView();
            render();
        } else {
            toast(err.message, 'error');
        }
    }
}

async function deleteItem() {
    const e = S.edit;
    const item = e && S.items.find(i => i.id === e.id);
    if (!item) return;
    if (!await confirmDialog('Delete this record?', `“${item.name}” will be permanently removed for every user.`, { okLabel: 'Delete', danger: true })) return;
    try {
        await api('DELETE', `/api/items/${encodeURIComponent(item.id)}`, {});
        S.items = S.items.filter(i => i.id !== item.id);
        saveSnapshot();
        toast('Deleted.', 'success');
        back();
    } catch (err) {
        toast(err.message, 'error');
    }
}

/* ---------- Settings (More) ---------- */

function rowHtml({ act, iconName, accent, title, sub = '', value = '', danger = false, attrs = '', chevron = true }) {
    const tag = act ? 'button' : 'div';
    return `<${tag} class="row-item ${danger ? 'danger' : ''}" ${act ? `data-act="${act}"` : ''} ${attrs}>
        <span class="row-icon accent-${accent}">${icon(iconName)}</span>
        <span class="row-text"><span class="row-title">${title}</span>${sub ? `<span class="row-sub">${sub}</span>` : ''}</span>
        ${value ? `<span class="row-value">${value}</span>` : ''}
        ${act && chevron ? icon('chevron', 'chev') : ''}
    </${tag}>`;
}

function renderMore() {
    const isAdmin = S.me.role === 'admin';
    const theme = localStorage.getItem('ml.theme') || 'system';
    const themeIdx = { system: 0, light: 1, dark: 2 }[theme] ?? 0;
    const initial = esc((S.me.name || '?').trim().charAt(0).toUpperCase());
    return `
        <div class="group" style="margin-top:4px">
            <div class="row-item">
                <span class="avatar">${initial}</span>
                <span class="row-text"><span class="row-title">${esc(S.me.name)}</span><span class="row-sub">${isAdmin ? 'Admin · can delete labs and replace data' : 'Staff'}</span></span>
                <span class="badge ${isAdmin ? 'badge-purple' : 'badge-grey'} plain">${isAdmin ? 'Admin' : 'Staff'}</span>
            </div>
        </div>

        <div class="section-title"><span>Appearance</span></div>
        <div class="group">
            <div class="segmented" style="--idx:${themeIdx}">
                <button data-act="theme" data-theme="system" class="${theme === 'system' ? 'active' : ''}">${icon('auto')} Auto</button>
                <button data-act="theme" data-theme="light" class="${theme === 'light' ? 'active' : ''}">${icon('sun')} Light</button>
                <button data-act="theme" data-theme="dark" class="${theme === 'dark' ? 'active' : ''}">${icon('moon')} Dark</button>
            </div>
        </div>

        <div class="section-title"><span>Data</span></div>
        <div class="group">
            ${rowHtml({ act: 'import', iconName: 'upload', accent: 'green', title: 'Import file', sub: 'Add records from .xlsx, .xls or .csv', attrs: 'data-mode="append"' })}
            ${isAdmin ? rowHtml({ act: 'import', iconName: 'replace', accent: 'orange', title: 'Replace all data', sub: 'Delete everything, then import a file', attrs: 'data-mode="overwrite"' }) : ''}
            ${rowHtml({ act: 'export', iconName: 'download', accent: 'blue', title: 'Export to Excel', sub: 'All labs and modules (.xlsx)' })}
            ${rowHtml({ act: 'asset-editor', iconName: 'sheet', accent: 'purple', title: 'Edit asset stocklist', sub: 'Edit cells in an .xlsx and download a copy' })}
            ${rowHtml({ act: 'print', iconName: 'print', accent: 'teal', title: 'Print / PDF report', sub: S.currentLab ? `Full report for ${esc(S.currentLab)}` : 'Choose a lab first', attrs: S.currentLab ? '' : 'disabled' })}
        </div>

        <div class="section-title"><span>History</span></div>
        <div class="group">
            ${rowHtml({ act: 'open-logs', iconName: 'history', accent: 'purple', title: 'Activity log', sub: 'Who added, changed or deleted what' })}
        </div>

        <div class="section-title"><span>About</span></div>
        <div class="group">
            ${rowHtml({ iconName: 'info', accent: 'grey', title: 'Version', value: APP_VERSION })}
            ${rowHtml({ iconName: 'db', accent: 'grey', title: 'Records', value: `${S.items.length} in ${S.labs.length} lab${S.labs.length === 1 ? '' : 's'}` })}
            ${rowHtml({ iconName: 'replace', accent: 'grey', title: 'Last synced', value: esc(timeAgo(S.lastSync)) })}
        </div>

        <div class="group" style="margin-top:22px">
            ${rowHtml({ act: 'logout', iconName: 'logout', accent: 'red', title: 'Sign out', danger: true, chevron: false })}
        </div>`;
}

/* ---------- Asset stocklist workbook editor ----------
   Edits cells of an existing .xlsx in the browser and downloads a patched copy
   (see workbook-editor-core.js). Nothing is uploaded to the shared database. */

function workbookCellAddress(row, col) {
    let name = '';
    for (let value = col + 1; value > 0; value = Math.floor((value - 1) / 26)) {
        name = String.fromCharCode((value - 1) % 26 + 65) + name;
    }
    return `${name}${row + 1}`;
}

function workbookCellDate(cell) {
    return !!(cell && (cell.t === 'd' || cell.v instanceof Date ||
        (cell.z && window.XLSX.SSF && typeof window.XLSX.SSF.is_date === 'function' && window.XLSX.SSF.is_date(cell.z))));
}

function workbookDateInputValue(value) {
    if (value instanceof Date && !isNaN(value)) return value.toISOString().slice(0, 10);
    return '';
}

function workbookDateSerial(date, workbook) {
    const base = workbook.Workbook && workbook.Workbook.WBProps && workbook.Workbook.WBProps.date1904
        ? Date.UTC(1904, 0, 1)
        : Date.UTC(1899, 11, 30);
    return (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - base) / 86400000;
}

function parseWorkbookDate(value) {
    let year, month, day;
    let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (match) [, year, month, day] = match.map(Number);
    else {
        match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (!match) throw new Error('Enter dates as YYYY-MM-DD or DD/MM/YYYY.');
        [, day, month, year] = match.map(Number);
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        throw new Error('Enter a valid calendar date.');
    }
    return date;
}

function workbookEditFromInput(value, cell, workbook) {
    if (value === '') return { kind: 'blank', value: '' };
    if (value.startsWith('=')) return { kind: 'formula', value: value.slice(1) };
    if (workbookCellDate(cell)) return { kind: 'date', value: workbookDateSerial(parseWorkbookDate(value), workbook) };
    if (cell && cell.t === 'b' && /^(true|false)$/i.test(value)) {
        return { kind: 'boolean', value: value.toLowerCase() === 'true' };
    }
    if ((!cell || cell.t === 'n' || cell.t === 'z') &&
        /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(value)) {
        return { kind: 'number', value };
    }
    return { kind: 'string', value };
}

function applyWorkbookEditToView(sheet, address, edit) {
    const cell = sheet[address] || {};
    if (edit.kind === 'blank') {
        delete cell.v;
        delete cell.f;
        delete cell.t;
        delete cell.w;
    } else if (edit.kind === 'formula') {
        cell.f = edit.value;
        delete cell.v;
        delete cell.t;
        delete cell.w;
    } else if (edit.kind === 'number') {
        cell.v = Number(edit.value);
        cell.t = 'n';
        delete cell.f;
        delete cell.w;
    } else if (edit.kind === 'date') {
        const base = S.assetWorkbook.workbook.Workbook && S.assetWorkbook.workbook.Workbook.WBProps &&
            S.assetWorkbook.workbook.Workbook.WBProps.date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
        cell.v = new Date(base + Number(edit.value) * 86400000);
        cell.t = 'd';
        cell.w = cell.v.toLocaleDateString('en-GB');
        delete cell.f;
    } else if (edit.kind === 'boolean') {
        cell.v = edit.value;
        cell.t = 'b';
        cell.w = String(edit.value);
        delete cell.f;
    } else {
        cell.v = edit.value;
        cell.t = 's';
        cell.w = edit.value;
        delete cell.f;
    }
    sheet[address] = cell;
}

function workbookCellText(cell) {
    if (!cell) return '';
    if (cell.w !== undefined) return String(cell.w);
    if (cell.v instanceof Date) return cell.v.toLocaleDateString('en-GB');
    return cell.v === undefined || cell.v === null ? '' : String(cell.v);
}

function workbookCellInputValue(cell) {
    if (!cell) return '';
    if (cell.f) return `=${cell.f}`;
    if (cell.v instanceof Date) return workbookDateInputValue(cell.v);
    return cell.v === undefined || cell.v === null ? '' : String(cell.v);
}

function workbookMergedCells(sheet) {
    const covered = new Set();
    const anchors = new Map();
    for (const merge of sheet['!merges'] || []) {
        const address = workbookCellAddress(merge.s.r, merge.s.c);
        anchors.set(address, { rows: merge.e.r - merge.s.r + 1, cols: merge.e.c - merge.s.c + 1 });
        for (let row = merge.s.r; row <= merge.e.r; row++) {
            for (let col = merge.s.c; col <= merge.e.c; col++) {
                if (row !== merge.s.r || col !== merge.s.c) covered.add(`${row}:${col}`);
            }
        }
    }
    return { covered, anchors };
}

function renderWorkbookGrid(editor, sheetName) {
    const sheet = editor.workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) return '<p class="muted" style="padding:16px">This sheet has no cell range to display.</p>';
    const range = window.XLSX.utils.decode_range(sheet['!ref']);
    const merges = workbookMergedCells(sheet);
    const headers = [];
    for (let col = range.s.c; col <= range.e.c; col++) {
        const address = workbookCellAddress(0, col).replace(/\d+$/, '');
        headers.push(`<th class="asset-col-head">${esc(address)}</th>`);
    }
    const rows = [];
    for (let row = range.s.r; row <= range.e.r; row++) {
        const cells = [];
        for (let col = range.s.c; col <= range.e.c; col++) {
            if (merges.covered.has(`${row}:${col}`)) continue;
            const address = workbookCellAddress(row, col);
            const cell = sheet[address];
            const span = merges.anchors.get(address);
            const selected = editor.activeSheet === sheetName && editor.selectedAddress === address ? ' selected' : '';
            const text = workbookCellText(cell);
            const attrs = span ? ` colspan="${span.cols}" rowspan="${span.rows}"` : '';
            cells.push(`<td class="asset-cell${selected}" data-act="asset-select-cell" data-address="${address}"${attrs} tabindex="0" title="${esc(text)}" aria-label="${esc(address)} ${esc(text)}">${esc(text)}</td>`);
        }
        rows.push(`<tr><th class="asset-row-head">${row + 1}</th>${cells.join('')}</tr>`);
    }
    return `<table class="asset-grid" aria-label="${esc(sheetName)} spreadsheet">
        <thead><tr><th class="asset-corner"></th>${headers.join('')}</tr></thead>
        <tbody>${rows.join('')}</tbody>
    </table>`;
}

function renderAssetWorkbookEditor() {
    const editor = S.assetWorkbook;
    if (!editor) {
        return `<div class="empty-state accent-purple">
            <div class="empty-icon">${icon('sheet')}</div>
            <h3>Edit an asset stocklist</h3>
            <p>Open an .xlsx workbook, change existing cells, then download an edited copy. Rows and columns are never added or removed.</p>
            <p class="muted" style="margin-top:8px">The file stays in this browser. It is not uploaded to MechLab. Sheets, layout, formulas, styles, images and comments are kept.</p>
            <button class="pill pill-primary" style="margin-top:16px" data-act="asset-open-file">${icon('upload')} Open .xlsx workbook</button>
        </div>`;
    }

    const sheet = editor.workbook.Sheets[editor.activeSheet];
    const selectedCell = editor.selectedAddress ? sheet[editor.selectedAddress] : null;
    const sheetTabs = editor.workbook.SheetNames.map(name =>
        `<button class="chip ${name === editor.activeSheet ? 'active' : ''}" data-act="asset-select-sheet" data-sheet="${esc(name)}" role="tab" aria-selected="${name === editor.activeSheet}">${esc(name)}</button>`
    ).join('');
    return `<div class="asset-editor">
        <div class="group asset-head">
            <div class="row-item">
                <span class="row-icon accent-green">${icon('sheet')}</span>
                <span class="row-text">
                    <span class="row-title" title="${esc(editor.fileName)}">${esc(editor.fileName)}</span>
                    <span class="row-sub" id="asset-editor-status">${editor.edits.size} cell(s) changed · not saved yet</span>
                </span>
            </div>
            <div class="asset-actions">
                <button class="pill pill-ghost pill-sm" data-act="asset-open-file">Open another</button>
                <button class="pill pill-primary pill-sm" data-act="asset-save">${icon('download')} Download edited .xlsx</button>
            </div>
        </div>
        <div class="chips asset-tabs" role="tablist">${sheetTabs}</div>
        <div class="asset-formula-bar">
            <span class="asset-address" id="asset-cell-address">${esc(editor.selectedAddress || '—')}</span>
            <input id="asset-cell-input" type="text" data-input="asset-cell" value="${esc(workbookCellInputValue(selectedCell))}" placeholder="Tap a cell. Formulas start with =" maxlength="10000" ${editor.selectedAddress ? '' : 'disabled'}>
            <button class="pill pill-primary pill-sm" data-act="asset-apply-cell" ${editor.selectedAddress ? '' : 'disabled'}>Apply</button>
        </div>
        <div class="asset-grid-wrap" id="asset-editor-grid">${renderWorkbookGrid(editor, editor.activeSheet)}</div>
        <p class="muted" style="margin:10px 4px 0">Changes stay in this browser until you download them. Edited formulas recalculate when the file is opened in Excel.</p>
    </div>`;
}

function updateWorkbookEditStatus() {
    const status = $('#asset-editor-status');
    if (status && S.assetWorkbook) status.textContent = `${S.assetWorkbook.edits.size} cell(s) changed · not saved yet`;
}

function commitWorkbookEditorCell() {
    const editor = S.assetWorkbook;
    const input = $('#asset-cell-input');
    if (!editor || !editor.selectedAddress || !input || input.value === editor.selectedInputValue) return true;
    try {
        const sheet = editor.workbook.Sheets[editor.activeSheet];
        const edit = workbookEditFromInput(input.value, sheet[editor.selectedAddress], editor.workbook);
        const stored = { address: editor.selectedAddress, ...edit };
        editor.edits.set(`${editor.activeSheet}!${editor.selectedAddress}`, { sheetName: editor.activeSheet, ...stored });
        applyWorkbookEditToView(sheet, editor.selectedAddress, edit);
        editor.selectedInputValue = input.value;
        if (editor.selectedElement) {
            const text = workbookCellText(sheet[editor.selectedAddress]);
            editor.selectedElement.textContent = text;
            editor.selectedElement.title = text;
            editor.selectedElement.setAttribute('aria-label', `${editor.selectedAddress} ${text}`);
            editor.selectedElement.classList.remove('edited');
            void editor.selectedElement.offsetWidth;
            editor.selectedElement.classList.add('edited');
        }
        updateWorkbookEditStatus();
        return true;
    } catch (err) {
        toast(err.message, 'error');
        input.focus();
        return false;
    }
}

function selectWorkbookCell(element) {
    if (!commitWorkbookEditorCell()) return;
    const editor = S.assetWorkbook;
    if (!editor) return;
    const address = element.dataset.address;
    const sheet = editor.workbook.Sheets[editor.activeSheet];
    const input = $('#asset-cell-input');
    document.querySelectorAll('.asset-cell.selected').forEach(cell => cell.classList.remove('selected'));
    element.classList.add('selected');
    editor.selectedAddress = address;
    editor.selectedElement = element;
    editor.selectedInputValue = workbookCellInputValue(sheet[address]);
    $('#asset-cell-address').textContent = address;
    input.disabled = false;
    input.value = editor.selectedInputValue;
    $('[data-act="asset-apply-cell"]').disabled = false;
}

function selectWorkbookSheet(sheetName) {
    if (!commitWorkbookEditorCell()) return;
    const editor = S.assetWorkbook;
    if (!editor || !editor.workbook.Sheets[sheetName]) return;
    editor.activeSheet = sheetName;
    editor.selectedAddress = null;
    editor.selectedElement = null;
    editor.selectedInputValue = '';
    render();
}

async function handleAssetWorkbookPicked(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
        toast('Please choose an .xlsx workbook.', 'error');
        return;
    }
    if (!window.JSZip || !window.MechLabWorkbook || !requireXlsx()) {
        toast('The workbook editor could not load its required libraries. Refresh the page and try again.', 'error');
        return;
    }

    try {
        const buffer = await readFile(file, false);
        const workbook = window.XLSX.read(buffer, {
            type: 'array', cellDates: true, cellStyles: true, cellNF: true, sheetStubs: true,
        });
        if (!workbook.SheetNames.length) throw new Error('No worksheets were found.');
        for (const name of workbook.SheetNames) {
            const ref = workbook.Sheets[name]['!ref'];
            if (!ref) continue;
            const range = window.XLSX.utils.decode_range(ref);
            const cellCount = (range.e.r - range.s.r + 1) * (range.e.c - range.s.c + 1);
            if (cellCount > 50000) throw new Error(`Sheet "${name}" is too large to edit in this browser.`);
        }
        S.assetWorkbook = {
            fileName: file.name,
            buffer,
            workbook,
            activeSheet: workbook.SheetNames[0],
            selectedAddress: null,
            selectedInputValue: '',
            selectedElement: null,
            edits: new Map(),
        };
        if (view().screen !== 'ASSET_EDITOR') go({ screen: 'ASSET_EDITOR' });
        else transition('fade', render);
    } catch (err) {
        toast(`Could not open workbook: ${err.message}`, 'error');
    }
}

async function saveAssetWorkbook() {
    const editor = S.assetWorkbook;
    if (!editor || !commitWorkbookEditorCell()) return;
    if (!editor.edits.size) {
        toast('Make at least one cell change before downloading.', 'warn');
        return;
    }
    const grouped = {};
    for (const edit of editor.edits.values()) {
        if (!grouped[edit.sheetName]) grouped[edit.sheetName] = [];
        grouped[edit.sheetName].push(edit);
    }
    try {
        const buffer = await window.MechLabWorkbook.patchWorkbook(editor.buffer, grouped, window.JSZip);
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const baseName = editor.fileName.replace(/\.xlsx$/i, '');
        link.href = url;
        link.download = `${baseName}_edited_${todayYmd()}.xlsx`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast('Edited workbook downloaded as a new file.', 'success');
    } catch (err) {
        toast(`Could not save edited workbook: ${err.message}`, 'error');
    }
}

function applyTheme() {
    const t = localStorage.getItem('ml.theme') || 'system';
    const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#070d14' : '#071827');
}

/* ---------- Activity log ---------- */

async function loadLogs() {
    S.logs = null;
    try {
        const r = await api('GET', '/api/logs?limit=2000');
        S.logs = r.logs;
    } catch (e) {
        S.logs = [];
        if (e.status !== 401) toast(e.message, 'error');
    }
    if (view().screen === 'LOGS') render();
}

function filteredLogs() {
    const f = S.logFilter;
    const q = f.q.trim().toLowerCase();
    return (S.logs || []).filter(l =>
        (f.lab === 'all' || l.lab === f.lab) &&
        (f.category === 'all' || l.category === f.category) &&
        (!q || `${l.details} ${l.user} ${l.action}`.toLowerCase().includes(q)));
}

function renderLogs() {
    if (S.logs === null) {
        return `<div class="skeleton-page"><div class="sk" style="height:60px"></div><div class="sk" style="height:360px;margin-top:14px"></div></div>`;
    }
    const labs = [...new Set(S.logs.map(l => l.lab).filter(Boolean))].sort();
    const cats = [...new Set(S.logs.map(l => l.category).filter(Boolean))].sort();
    const f = S.logFilter;
    return `
        <div class="toolbar">
            <div class="search-field">${icon('search')}<input type="search" data-input="log-search" placeholder="Search by text or name" value="${esc(f.q)}"></div>
            <div class="toolbar-row">
                <select class="mini-select" data-change="log-lab" aria-label="Lab"><option value="all">All labs</option>${labs.map(l => `<option ${f.lab === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
                <select class="mini-select" data-change="log-cat" aria-label="Category"><option value="all">All categories</option>${cats.map(c => `<option ${f.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
                <span class="grow"></span>
                <button class="pill pill-sm pill-tinted" data-act="export-logs">${icon('download')} Export</button>
            </div>
        </div>
        <div id="log-list"></div>`;
}

function renderLogItems(animate = true) {
    const wrap = $('#log-list');
    if (!wrap) return;
    const logs = filteredLogs();
    if (!logs.length) {
        wrap.innerHTML = `<div class="empty-state accent-purple"><div class="empty-icon">${icon('history')}</div><h3>No activity</h3><p>Nothing matches these filters.</p></div>`;
        return;
    }
    const shown = logs.slice(0, 300);
    wrap.innerHTML = `<div class="section-title" style="margin-top:4px"><span>${logs.length} entr${logs.length === 1 ? 'y' : 'ies'}${logs.length > 300 ? ' · latest 300' : ''}</span></div>
        <div class="group ${animate ? '' : 'no-anim'}">` +
        shown.map((l, idx) => `
            <div class="row-item item-row log-row" style="--d:${Math.min(idx, 14)}">
                <span class="log-dot" style="--c:var(--${ACTION_COLOR[l.action] || 'blue'})"></span>
                <span class="row-text">
                    <span class="row-title">${esc(l.details)}</span>
                    <span class="row-sub"><span>${esc(fmtDateTime(l.ts))}</span><span>${esc(l.user || '-')}</span>${l.lab ? `<span>${esc(l.lab)}</span>` : ''}</span>
                </span>
            </div>`).join('') + '</div>';
}

/* ---------- Excel export ---------- */

function requireXlsx() {
    if (window.XLSX) return true;
    toast('The Excel library has not loaded yet. Check your internet connection and try again.', 'error');
    return false;
}

function exportAll() {
    if (!requireXlsx()) return;
    if (!S.items.length && !S.labs.length) { toast('No records to export.', 'warn'); return; }

    const sheets = {
        'Equipment List': [['Location', 'Stock Code / Asset No', 'Description of Stock Items', 'Purchase Order No', 'Last Updated', 'Updated By']],
        'Teaching Materials': [['Location', 'Order ID', 'Item Name', 'Quantity / Unit', 'Remarks', 'Last Updated', 'Updated By']],
        'Faulty Report': [['Location', 'Stock Code', 'Equipment Name', 'Problem Description', 'Reported Date', 'Repair Status', 'Remarks', 'Last Updated', 'Updated By']],
        'Asset Write Off': [['Location', 'Asset Code', 'Equipment / Asset Name', 'Reason for Write Off', 'Status', 'Remarks', 'Last Updated', 'Updated By']],
    };
    const sorted = S.items.slice().sort((a, b) => a.lab.localeCompare(b.lab) || a.name.localeCompare(b.name));
    for (const i of sorted) {
        const upd = [fmtDateTime(i.updated_at), i.updated_by || ''];
        if (i.module === 'equipment') sheets['Equipment List'].push([i.lab, i.code, i.name, i.po_no, ...upd]);
        if (i.module === 'teaching') sheets['Teaching Materials'].push([i.lab, i.code || i.id.slice(0, 8), i.name, i.qty_unit, i.remarks, ...upd]);
        if (i.module === 'faulty') sheets['Faulty Report'].push([i.lab, i.code, i.name, i.problem, i.reported_date, i.status, i.remarks, ...upd]);
        if (i.module === 'writeoff') sheets['Asset Write Off'].push([i.lab, i.code, i.name, i.reason, i.status, i.remarks, ...upd]);
    }

    const wb = XLSX.utils.book_new();
    for (const [name, rows] of Object.entries(sheets)) {
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = rows[0].map((_, c) => ({ wch: Math.min(50, Math.max(12, ...rows.map(r => String(r[c] ?? '').length + 2))) }));
        XLSX.utils.book_append_sheet(wb, ws, name);
    }
    XLSX.writeFile(wb, `MechLab_Inventory_Records_${todayYmd()}.xlsx`);
    toast('Export downloaded.', 'success');
}

function exportLogs() {
    if (!requireXlsx()) return;
    const logs = filteredLogs();
    if (!logs.length) { toast('No logs to export.', 'warn'); return; }
    const rows = [['Time', 'User', 'Location', 'Category', 'Action', 'Details'],
        ...logs.map(l => [fmtDateTime(l.ts), l.user, l.lab, l.category, l.action, l.details])];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 22 }, { wch: 18 }, { wch: 12 }, { wch: 20 }, { wch: 14 }, { wch: 80 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Activity Logs');
    XLSX.writeFile(wb, `MechLab_Activity_Logs_${todayYmd()}.xlsx`);
}

/* ---------- Excel / CSV import ---------- */

let importMode = 'append';

async function startImport(mode) {
    if (!requireXlsx()) return;
    if (S.offline) { toast('You are offline. Connect to the internet to import.', 'error'); return; }
    if (mode === 'overwrite') {
        const ok = await confirmDialog('Replace all data?',
            'This deletes EVERY lab location and record for every user, then loads the new file.\n\nExport a backup first if you are not sure.',
            { okLabel: 'Choose file', danger: true });
        if (!ok) return;
    }
    importMode = mode;
    $('#file-input-import').click();
}

function cellStr(v) {
    if (v == null) return '';
    if (v instanceof Date) return isNaN(v) ? '' : `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
    return String(v).trim();
}

function toYmd(v) {
    const s = cellStr(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    return '';
}

function pickStatus(module, value) {
    const list = MODULES[module].statuses;
    const v = cellStr(value).toLowerCase();
    return list.find(s => s.toLowerCase() === v) || list[0];
}

let genCounter = 0;
const genCode = prefix => `${prefix}-${Date.now().toString(36).toUpperCase()}${(++genCounter).toString(36).toUpperCase()}`;

function moduleFromText(text) {
    const t = text.toLowerCase();
    if (t.includes('teaching')) return 'teaching';
    if (t.includes('faulty')) return 'faulty';
    if (t.includes('write off') || t.includes('writeoff') || t.includes('write-off')) return 'writeoff';
    if (t.includes('equipment')) return 'equipment';
    return null;
}

function rowFor(module, lab, f) {
    const r = { module, lab, code: '', name: '', po_no: '', qty_unit: '', problem: '', reported_date: '', status: '', reason: '', remarks: '', ...f };
    if (!r.name) r.name = r.code;
    if (module === 'equipment' && !r.code) r.code = genCode(`ST/${lab}/EQ`);
    if (module === 'writeoff' && !r.code) r.code = genCode('AST');
    if (module === 'teaching' && !r.qty_unit) r.qty_unit = '1 unit';
    if (MODULES[module].statuses) r.status = pickStatus(module, r.status);
    return r;
}

// Turns a workbook into rows for /api/import. Three layouts are understood:
//  A. a file exported by this app (one sheet per category, first column = location)
//  B. a TAR UMT asset stock list (one sheet per room code)
//  C. a CSV: location, category, code, name, extra
function parseWorkbook(wb, isCSV) {
    const rows = [];
    for (const sheetName of wb.SheetNames) {
        const title = sheetName.trim();
        const sheetRows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '', raw: true });

        if (isCSV) {
            for (const c of sheetRows) {
                if (!c || c.length < 3) continue;
                const lab = normalizeLab(cellStr(c[0]));
                if (!isValidLab(lab)) continue;
                const module = moduleFromText(cellStr(c[1])) || 'equipment';
                const code = cellStr(c[2]), name = cellStr(c[3]) || code, extra = cellStr(c[4]);
                if (!name) continue;
                if (module === 'teaching') rows.push(rowFor(module, lab, { code, name, qty_unit: extra }));
                else if (module === 'faulty') rows.push(rowFor(module, lab, { code, name, problem: extra || 'Faulty', reported_date: todayYmd() }));
                else if (module === 'writeoff') rows.push(rowFor(module, lab, { code, name, reason: extra || 'Damaged' }));
                else rows.push(rowFor(module, lab, { code, name, po_no: extra }));
            }
            continue;
        }

        const catModule = moduleFromText(title);
        if (catModule && !isValidLab(title)) {
            // Layout A: exported by this app.
            sheetRows.forEach((r, idx) => {
                if (idx === 0 || !r || r.length < 3) return;
                const lab = normalizeLab(cellStr(r[0]));
                if (!isValidLab(lab)) return;
                const v = r.map(cellStr);
                if (catModule === 'equipment') rows.push(rowFor('equipment', lab, { code: v[1], name: v[2], po_no: v[3] }));
                if (catModule === 'teaching') rows.push(rowFor('teaching', lab, { name: v[2], qty_unit: v[3], remarks: v[4] }));
                if (catModule === 'faulty') rows.push(rowFor('faulty', lab, { code: v[1], name: v[2], problem: v[3], reported_date: toYmd(r[4]), status: v[5], remarks: v[6] }));
                if (catModule === 'writeoff') rows.push(rowFor('writeoff', lab, { code: v[1], name: v[2], reason: v[3], status: v[4], remarks: v[5] }));
            });
        } else if (isValidLab(title)) {
            // Layout B: TAR UMT stock list, one room per sheet.
            const lab = normalizeLab(title);
            let descCol = -1, codeCol = -1, poCol = -1, headerFound = false;
            for (const r of sheetRows) {
                if (!r || !r.length) continue;
                if (!headerFound) {
                    r.forEach((cell, ci) => {
                        const t = cellStr(cell).toLowerCase();
                        if (t.includes('description of stock')) { descCol = ci; headerFound = true; }
                        if (t.includes('stock code') || t.includes('stock list number') || t.includes('asset no')) codeCol = ci;
                        if (t.includes('po no') || t.includes('purchase order')) poCol = ci;
                    });
                    continue;
                }
                const name = cellStr(r[descCol >= 0 ? descCol : 2]);
                const code = cellStr(r[codeCol >= 0 ? codeCol : 1]);
                const po = cellStr(r[poCol >= 0 ? poCol : 3]);
                const lower = name.toLowerCase();
                if (name.length > 2 && !['description', 'division', 'faculty', 'department', 'asset stocklist', 'tunku abdul rahman']
                    .some(p => lower.startsWith(p))) {
                    rows.push(rowFor('equipment', lab, { code, name, po_no: po }));
                }
            }
        }
    }
    // Clip to the server's field limits instead of failing the whole row.
    const limits = { code: 120, name: 300, po_no: 120, qty_unit: 120, problem: 1000, reason: 1000, remarks: 2000 };
    for (const r of rows) for (const [k, max] of Object.entries(limits)) if (r[k].length > max) r[k] = r[k].slice(0, max);
    return rows.filter(r => r.name);
}

function readFile(file, asText) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the file.'));
        if (asText) reader.readAsText(file); else reader.readAsArrayBuffer(file);
    });
}

async function handleImportFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const overwrite = importMode === 'overwrite';
    const isCSV = file.name.toLowerCase().endsWith('.csv');

    let rows;
    try {
        const data = await readFile(file, isCSV);
        // raw: true keeps CSV codes like "0012" as text instead of turning them into numbers.
        const wb = isCSV ? XLSX.read(data, { type: 'string', raw: true }) : XLSX.read(data, { type: 'array', cellDates: true });
        rows = parseWorkbook(wb, isCSV);
    } catch (err) {
        toast('Failed to read file: ' + err.message, 'error');
        return;
    }
    if (!rows.length) {
        toast('No records were found in this file. Check that it is an inventory file.', 'warn');
        return;
    }

    const labCount = new Set(rows.map(r => r.lab)).size;
    const ok = await confirmDialog(overwrite ? 'Replace all data?' : 'Import file?',
        `Found ${rows.length} record(s) across ${labCount} lab location(s) in "${file.name}".\n\n` +
        (overwrite ? 'All existing data will be deleted first.' : 'They will be added to the existing data.'),
        { okLabel: overwrite ? 'Replace all data' : 'Import', danger: overwrite });
    if (!ok) return;

    openModal(`<h3>Importing…</h3><div class="sheet-body" id="import-status">Uploading 0 / ${rows.length}</div>
        <div class="progress"><div id="import-bar" style="width:0%"></div></div>`);
    let imported = 0, skipped = 0;
    try {
        for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
            const chunk = rows.slice(i, i + CHUNK_SIZE);
            const last = i + CHUNK_SIZE >= rows.length;
            const r = await api('POST', '/api/import', {
                rows: chunk,
                clear: overwrite && i === 0,
                log: last ? { file: file.name, total: imported + chunk.length, overwrite } : undefined,
            });
            imported += r.imported;
            skipped += r.skipped;
            const done = Math.min(i + CHUNK_SIZE, rows.length);
            const st = $('#import-status'), bar = $('#import-bar');
            if (st) st.textContent = `Uploading ${done} / ${rows.length}`;
            if (bar) bar.style.width = `${Math.round(done / rows.length * 100)}%`;
        }
        closeModal(null);
        await loadData({ silent: true });
        toast(`Imported ${imported} record(s)${skipped ? `, skipped ${skipped} invalid row(s)` : ''}.`, 'success');
        S.stack = [{ screen: 'HOME' }];
        history.replaceState({ d: 1 }, '');
        transition('fade', render);
    } catch (err) {
        closeModal(null);
        await loadData({ silent: true });
        toast(`Import stopped after ${imported} record(s): ${err.message}`, 'error');
        render();
    }
}

/* ---------- Print report ---------- */

function printReport() {
    const lab = S.currentLab;
    if (!lab) return;
    const table = (head, rows) => rows.length
        ? `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
        : '<p>No records.</p>';
    const by = mod => sortItems(itemsFor(lab, mod), 'name');
    const n = list => list.map((x, i) => [i + 1, ...x]);

    $('#print-area').innerHTML = `
        <h1>Mechanical Lab Inventory Report: ${esc(lab)}</h1>
        <p class="print-meta">Printed ${esc(new Date().toLocaleString())} by ${esc(S.me.name)}</p>
        <h2>Equipment List (${by('equipment').length})</h2>
        ${table(['#', 'Stock Code', 'Description', 'PO No'], n(by('equipment').map(i => [i.code, i.name, i.po_no])))}
        <h2>Teaching Materials (${by('teaching').length})</h2>
        ${table(['#', 'Item', 'Quantity / Unit', 'Remarks'], n(by('teaching').map(i => [i.name, i.qty_unit, i.remarks])))}
        <h2>Faulty / Repair (${by('faulty').length})</h2>
        ${table(['#', 'Stock Code', 'Equipment', 'Problem', 'Reported', 'Status', 'Remarks'], n(by('faulty').map(i => [i.code, i.name, i.problem, fmtDate(i.reported_date), i.status, i.remarks])))}
        <h2>Asset Write Off (${by('writeoff').length})</h2>
        ${table(['#', 'Asset Code', 'Asset', 'Reason', 'Status', 'Remarks'], n(by('writeoff').map(i => [i.code, i.name, i.reason, i.status, i.remarks])))}`;
    document.body.classList.add('printing');
    const done = () => {
        document.body.classList.remove('printing');
        $('#print-area').innerHTML = '';
        window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
}

/* ---------------- 3D tilt ---------------- */

let tiltEl = null;
function resetTilt(el) {
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
    el.classList.remove('tilting');
}
document.addEventListener('pointermove', e => {
    if (REDUCED_MOTION.matches) return;
    const t = e.target.closest('.tilt, .tilt-hero');
    if (tiltEl && tiltEl !== t) resetTilt(tiltEl);
    tiltEl = t;
    if (!t) return;
    const r = t.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    const max = t.classList.contains('tilt-hero') ? 6 : 12;
    t.style.setProperty('--ry', `${(x * max).toFixed(2)}deg`);
    t.style.setProperty('--rx', `${(-y * max).toFixed(2)}deg`);
    t.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`);
    t.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(1)}%`);
    t.classList.add('tilting');
}, { passive: true });
document.addEventListener('pointerout', e => {
    const t = e.target.closest && e.target.closest('.tilt, .tilt-hero');
    if (t && !t.contains(e.relatedTarget)) { resetTilt(t); if (tiltEl === t) tiltEl = null; }
});
document.addEventListener('pointerup', () => {
    if (tiltEl && matchMedia('(pointer: coarse)').matches) { resetTilt(tiltEl); tiltEl = null; }
});

/* ---------------- Events ---------------- */

document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;

    switch (act) {
        case 'back': back(); break;
        case 'tab': goTab(el.dataset.tab); break;
        case 'refresh':
            await loadData();
            if (!S.edit && view().screen !== 'ASSET_EDITOR') render(); else toast('Data refreshed.');
            break;
        case 'install': installPWA(); break;
        case 'hide-install': $('#pwa-install-banner').classList.add('hidden'); sessionStorage.setItem('ml.hideInstall', '1'); break;

        case 'modal-backdrop': if (e.target === el) closeModal(null); break;
        case 'modal-close': closeModal(el.dataset.value); break;

        case 'lab-sheet': openLabSheet(); break;
        case 'pick-lab':
            closeModal(null);
            if (el.dataset.lab !== S.currentLab) { setCurrentLab(el.dataset.lab); transition('fade', render); }
            break;
        case 'sheet-add-lab': closeModal(null); setTimeout(addLab, 230); break;
        case 'sheet-delete-lab': closeModal(null); setTimeout(deleteLab, 230); break;
        case 'add-lab': addLab(); break;
        case 'open-list':
            if (!S.currentLab) { toast('Please add or select a lab location first.', 'warn'); break; }
            go({ screen: 'LIST', module: el.dataset.module });
            break;

        case 'status-filter':
            S.list.status = el.dataset.status;
            S.list.selected.clear();
            S.list.animate = true;
            document.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === el));
            renderListItems();
            refreshListChrome();
            break;
        case 'toggle-selecting':
            S.list.selecting = !S.list.selecting;
            S.list.selected.clear();
            render();
            break;
        case 'toggle-select': {
            const id = el.dataset.id;
            if (S.list.selected.has(id)) S.list.selected.delete(id); else S.list.selected.add(id);
            el.classList.toggle('selected', S.list.selected.has(id));
            const countEl = $('#list-count');
            if (countEl) countEl.textContent = `${S.list.selected.size} selected`;
            refreshListChrome();
            break;
        }
        case 'select-all': {
            const items = filteredListItems();
            const all = items.every(i => S.list.selected.has(i.id));
            S.list.selected = all ? new Set() : new Set(items.map(i => i.id));
            renderListItems();
            refreshListChrome();
            break;
        }
        case 'bulk-delete': bulkDelete(); break;
        case 'new-item': go({ screen: 'EDIT', module: el.dataset.module, id: null }); break;
        case 'open-item': {
            const item = S.items.find(i => i.id === el.dataset.id);
            if (!item) break;
            if (item.lab !== S.currentLab) setCurrentLab(item.lab);
            go({ screen: 'EDIT', module: item.module, id: item.id });
            break;
        }

        case 'pick-camera': $('#camera-input-img').click(); break;
        case 'pick-gallery': $('#file-input-img').click(); break;
        case 'remove-image':
            if (S.edit) { S.edit.image = null; S.edit.dirty = true; refreshPhoto(); }
            break;
        case 'view-image': {
            const item = S.edit && S.edit.id ? S.items.find(i => i.id === S.edit.id) : null;
            const url = currentImageUrl(item);
            if (url) openModal(`<img class="full-image" src="${esc(url)}" alt=""><div class="sheet-actions"><button class="pill pill-ghost" data-act="modal-close">Close</button></div>`);
            break;
        }
        case 'delete-item': deleteItem(); break;

        case 'logout': logout(); break;
        case 'theme': {
            localStorage.setItem('ml.theme', el.dataset.theme);
            const seg = el.closest('.segmented');
            seg.style.setProperty('--idx', { system: 0, light: 1, dark: 2 }[el.dataset.theme]);
            seg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === el));
            // Let the thumb slide, then switch colours.
            setTimeout(() => {
                if (document.startViewTransition && !REDUCED_MOTION.matches) {
                    document.documentElement.dataset.nav = 'theme';
                    const t = document.startViewTransition(applyTheme);
                    t.ready.catch(() => {});
                    t.finished.catch(() => {});
                } else applyTheme();
            }, 180);
            break;
        }

        case 'asset-editor':
            go({ screen: 'ASSET_EDITOR' });
            if (!S.assetWorkbook) $('#file-input-workbook').click();
            break;
        case 'asset-open-file':
            if (S.assetWorkbook && S.assetWorkbook.edits.size &&
                !await confirmDialog('Open another workbook?', 'Unsaved edits in the current workbook will be discarded unless you download them first.', { okLabel: 'Open another file', danger: true })) break;
            $('#file-input-workbook').click();
            break;
        case 'asset-select-sheet': selectWorkbookSheet(el.dataset.sheet); break;
        case 'asset-select-cell': selectWorkbookCell(el); break;
        case 'asset-apply-cell': commitWorkbookEditorCell(); break;
        case 'asset-save': await saveAssetWorkbook(); break;

        case 'import': startImport(el.dataset.mode); break;
        case 'export': exportAll(); break;
        case 'print': printReport(); break;
        case 'open-logs': go({ screen: 'LOGS' }); break;
        case 'export-logs': exportLogs(); break;
    }
});

document.addEventListener('keydown', e => {
    if (e.target && e.target.dataset && e.target.dataset.input === 'asset-cell') {
        if (e.key === 'Enter') {
            e.preventDefault();
            commitWorkbookEditorCell();
        } else if (e.key === 'Escape' && S.assetWorkbook) {
            e.target.value = S.assetWorkbook.selectedInputValue;
        }
    }
    if (e.key === 'Escape' && $('#modal-root').innerHTML) { closeModal(null); return; }
    // Rows and grid cells are not buttons: make Enter / Space work like a click.
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.item-row[role="button"], .asset-cell')) {
        e.preventDefault();
        e.target.click();
    }
});

document.addEventListener('input', e => {
    const key = e.target.dataset.input;
    if (!key) return;
    if (key === 'list-search') { S.list.q = e.target.value; S.list.animate = false; renderListItems(); refreshListChrome(); }
    if (key === 'global-search') { S.search.q = e.target.value; renderSearchResults(false); }
    if (key === 'log-search') { S.logFilter.q = e.target.value; renderLogItems(false); }
    if (key === 'code-check') updateCodeWarning();
});

document.addEventListener('change', e => {
    const key = e.target.dataset.change;
    if (key === 'list-sort') { S.list.sort = e.target.value; S.list.animate = true; renderListItems(); }
    if (key === 'log-lab') { S.logFilter.lab = e.target.value; renderLogItems(); }
    if (key === 'log-cat') { S.logFilter.category = e.target.value; renderLogItems(); }
    if (e.target.dataset.field && S.edit) S.edit.dirty = true;
});

document.addEventListener('submit', e => {
    const form = e.target.dataset.form;
    if (!form) return;
    e.preventDefault();
    if (form === 'login') submitLogin();
    if (form === 'item') saveItem();
    if (form === 'prompt') closeModal($('#prompt-input').value);
});

$('#file-input-img').addEventListener('change', handleImagePicked);
$('#camera-input-img').addEventListener('change', handleImagePicked);
$('#file-input-import').addEventListener('change', handleImportFile);
$('#file-input-workbook').addEventListener('change', handleAssetWorkbookPicked);

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Keep the dashboard clock ticking and pick up other staff's changes.
setInterval(() => {
    const clock = $('#clock-display');
    if (clock) clock.textContent = clockText();
    const sync = $('#sync-status');
    if (sync) sync.textContent = `Synced ${timeAgo(S.lastSync)}${S.offline ? ' · offline' : ''}`;
}, 1000);

async function backgroundSync() {
    if (!S.me || document.hidden || S.syncing) return;
    if (Date.now() - S.lastSync < AUTO_SYNC_MS) return;
    await loadData({ silent: true });
    // Never redraw a form the user is typing in, an open sheet, or a list they are selecting from.
    if (modalResolve) return;
    const v = view();
    if (v.screen === 'HOME' || v.screen === 'MORE') render();
    else if (v.screen === 'LIST' && !S.list.selecting) renderListItems();
}
setInterval(backgroundSync, 15_000);
document.addEventListener('visibilitychange', backgroundSync);
window.addEventListener('online', () => { S.lastSync = 0; backgroundSync(); });

/* ---------------- PWA ---------------- */

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    if (!sessionStorage.getItem('ml.hideInstall')) $('#pwa-install-banner').classList.remove('hidden');
});

async function installPWA() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    $('#pwa-install-banner').classList.add('hidden');
}

if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/sw.js').catch(err => console.warn('Service worker registration failed:', err));
    // A new version took over: reload once so the user runs the new code.
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloaded) return;
        if ((S.edit && S.edit.dirty) || (S.assetWorkbook && S.assetWorkbook.edits.size)) return; // keep unsaved work
        reloaded = true;
        location.reload();
    });
}

/* ---------------- Start ---------------- */

async function startApp() {
    S.stack = [{ screen: 'HOME' }];
    history.replaceState({ d: 1 }, '');
    await loadData();
    transition('fade', render);
}

(async function boot() {
    applyTheme();
    try {
        S.me = await api('GET', '/api/me');
    } catch (e) {
        if (e.network && loadSnapshot()) {
            // Offline but signed in before: show the last synced data read-only.
            S.me = { name: localStorage.getItem('ml.name') || 'Offline', role: 'staff' };
            S.offline = true;
            fixCurrentLab();
            $('#offline-banner').classList.remove('hidden');
            history.replaceState({ d: 1 }, '');
            render();
            return;
        }
        renderLogin(e.status === 401 ? '' : e.network ? 'No internet connection.' : e.message);
        return;
    }
    await startApp();
})();
