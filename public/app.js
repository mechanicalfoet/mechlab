'use strict';

/* =====================================================================
   MechLab: Mechanical Lab Inventory (client)
   Data lives in Cloudflare D1 behind /api; every signed-in user sees
   the same records. No inline handlers: all clicks go through data-act.
   ===================================================================== */

const APP_VERSION = '7.3.1';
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
    pen: '<path d="M3 17.5c2.5-3 4.2-4.4 5.2-4s-.6 3.2.6 3.6 3-2.6 4.3-2.2.4 2.4 1.6 2.6 2.4-1 3.3-1.8"/><path d="M15.5 4.5l3 3L11 15l-3.6.6.6-3.6z"/>',
    share: '<path d="M12 3.5v11"/><path d="M8 7.5l4-4 4 4"/><path d="M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12"/>',
    open: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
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
        // Follows the "Report on Faulty Equipment" form (TAR/FOET/LAB/01). detail: true fields live in items.details.
        fields: [
            { section: 'Report' },
            { key: 'lab_name', detail: true, label: 'Name of Laboratory / Workshop / Centre', ph: 'e.g. Robot Automation Lab', max: 120 },
            { key: 'reported_date', label: 'Report Date', type: 'date', half: true },
            { key: 'ref_no', detail: true, label: 'Ref No (for lab use only)', ph: 'Optional', max: 60, half: true },
            { section: 'Faulty equipment' },
            { key: 'name', label: 'Name of Equipment', ph: 'e.g. Keyboard', required: true, max: 300 },
            { key: 'code', label: 'Equipment Serial No / Stock Code', ph: 'e.g. ST/P103/2016/E001', max: 120 },
            { key: 'incident_date', detail: true, label: 'Date of Incident', type: 'date', half: true },
            { key: 'incident_time', detail: true, label: 'Time of Incident', type: 'time', half: true },
            { key: 'problem', label: 'Description', ph: 'e.g. Visual inspection reveals that the keyboard…', type: 'textarea', max: 1000 },
            { key: 'urgency', detail: true, label: 'Urgency Level', type: 'urgency' },
            { section: 'Action' },
            { key: 'proposed_action', detail: true, label: 'Action to be taken · Proposed', ph: 'e.g. It is proposed that a new compatible keyboard be purchased…', type: 'textarea', max: 1500 },
            { key: 'actual_action', detail: true, label: 'Actual action taken by laboratory officer', ph: 'Only if different to the proposed action', type: 'textarea', max: 1500 },
            { section: 'Remarks' },
            // reported_by and the signatures are drawn by renderEdit next to the Submit button.
            { key: 'remarks', label: 'Remark (before repair)', ph: 'Optional', type: 'textarea', max: 2000 },
            { key: 'after_remarks', detail: true, label: 'Remark (after repair)', ph: 'Optional', type: 'textarea', max: 1000 },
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

const URGENCY_LEVELS = [
    { value: 'Urgent', hint: '< 2 weeks' },
    { value: 'Normal', hint: '< 1 month' },
    { value: 'Not Urgent', hint: '> 1 month' },
];

function itemDetails(item) {
    if (!item || !item.details) return {};
    if (typeof item.details === 'object') return item.details;
    try { return JSON.parse(item.details) || {}; } catch { return {}; }
}

// A new faulty report starts with the reporter's name and the lab's full name from its last report.
function newItemDetails(module, lab) {
    if (module !== 'faulty') return {};
    const last = S.items
        .filter(i => i.module === 'faulty' && i.lab === lab && itemDetails(i).lab_name)
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
    return {
        lab_name: last ? itemDetails(last).lab_name : '',
        reported_by: S.me ? S.me.name : '',
        incident_date: todayYmd(),
    };
}

const STATUS_BADGE = {
    'Pending Repair': 'orange', 'Repaired': 'green', 'Returned': 'blue',
    'Pending': 'orange', 'Approved': 'green', 'Not Approved': 'red',
};
const ACTION_COLOR = {
    ADDED: 'green', UPDATED: 'blue', DELETED: 'red', BULK_DELETE: 'red', TRANSFERRED: 'purple',
    IMPORTED: 'blue', CLEARED: 'red', SIGNED: 'green',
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
        // sigs: signatures saved on the server; sigChanges: slot -> {name, image} to add, or null to remove, on Save.
        S.edit = { module: v.module, id: v.id || null, image: undefined, dirty: false, sigs: {}, sigChanges: {}, sigsLoading: false };
        if (v.module === 'faulty' && v.id) loadSignatures(v.id);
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

function promptDialog(title, label, { placeholder = '', okLabel = 'Save', value = '', caps = true } = {}) {
    return openModal(`
        <h3>${esc(title)}</h3>
        <form data-form="prompt">
            <div class="field">
                <label for="prompt-input">${esc(label)}</label>
                <input type="text" id="prompt-input" placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off" autocapitalize="${caps ? 'characters' : 'sentences'}">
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
    const details = item ? itemDetails(item) : newItemDetails(module, lab);

    const fields = m.fields.map(f => {
        if (f.section) return `<div class="form-section">${esc(f.section)}</div>`;
        const value = f.detail
            ? (details[f.key] ?? '')
            : item ? (item[f.key] ?? '') : (f.key === 'reported_date' ? todayYmd() : '');
        const fid = `f-${f.key}`;
        const bind = f.detail ? `data-detail="${f.key}"` : `data-field="${f.key}"`;
        const label = `<label for="${fid}">${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>`;
        let input;
        if (f.type === 'textarea') {
            input = `<textarea id="${fid}" ${bind} placeholder="${esc(f.ph || '')}" maxlength="${f.max}">${esc(value)}</textarea>`;
        } else if (f.type === 'date' || f.type === 'time') {
            input = `<input type="${f.type}" id="${fid}" ${bind} value="${esc(value)}">`;
        } else if (f.type === 'status') {
            const current = value || m.statuses[0];
            input = `<select id="${fid}" ${bind}>${m.statuses.map(s => `<option value="${esc(s)}" ${s === current ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
        } else if (f.type === 'urgency') {
            const current = URGENCY_LEVELS.findIndex(u => u.value === value);
            input = `<input type="hidden" id="${fid}" ${bind} value="${esc(value)}">
                <div class="segmented urgency ${current < 0 ? 'none' : ''}" role="radiogroup" aria-label="Urgency level" style="--idx:${Math.max(0, current)}">
                    ${URGENCY_LEVELS.map((u, i) => `<button type="button" role="radio" aria-checked="${i === current}" class="${i === current ? 'active' : ''} u-${i}" data-act="urgency" data-value="${esc(u.value)}" data-idx="${i}">
                        <span>${esc(u.value)}</span><small>${esc(u.hint)}</small></button>`).join('')}
                </div>`;
        } else {
            const extra = f.key === 'code' ? 'data-input="code-check"' : '';
            input = `<input type="text" id="${fid}" ${bind} placeholder="${esc(f.ph || '')}" value="${esc(value)}" maxlength="${f.max}" ${extra}>`
                + (f.key === 'code' ? '<div class="field-warn" id="code-warn"></div>' : '');
        }
        return `<div class="field${f.half ? ' half' : ''}">${label}${input}</div>`;
    }).join('');

    const labOptions = S.labs.map(l => `<option value="${esc(l.code)}" ${l.code === lab ? 'selected' : ''}>${esc(l.code)}</option>`).join('');

    return `
        <div class="photo-card accent-${m.accent}" id="photo-card">${photoInner(item)}</div>
        ${item && module === 'faulty' ? `<div class="report-cta">
            <span class="row-icon accent-orange">${icon('print')}</span>
            <span class="grow"><strong>Report on Faulty Equipment</strong><small>TAR/FOET/LAB/01 form as PDF, filled from this record</small></span>
            <button type="button" class="pill pill-tinted pill-sm" data-act="faulty-pdf" data-id="${esc(item.id)}">${icon('download')} PDF</button>
        </div>` : ''}
        <form class="group form-group ${module === 'faulty' ? 'form-grid' : ''}" data-form="item" novalidate>
            ${fields}
            <div class="field">
                <label for="f-lab">${module === 'faulty' ? 'Venue (room)' : 'Location / Room'}${item ? ' · change to transfer' : ''}</label>
                <select id="f-lab" data-field="lab">${labOptions}</select>
            </div>
            ${module === 'faulty' ? `
            <div class="form-section">Reported by (Lab Staff)</div>
            <div class="reporter-card">
                <div class="field">
                    <label for="f-reported_by">Name of technician / lab staff</label>
                    <input type="text" id="f-reported_by" data-detail="reported_by" maxlength="120" placeholder="Full name" value="${esc(details.reported_by || '')}" autocapitalize="characters">
                </div>
                <div id="sign-reporter">${signBoxesHtml(['reporter'], { solo: true })}</div>
            </div>
            ${item ? `<div class="form-section">Verification &amp; approval</div>
            <p class="form-hint">For the lab officer / academic staff and the Associate Dean. Signing “After repair” marks the report as repaired.</p>
            <div class="sign-grid" id="sign-grid">${signBoxesHtml(['verify_before', 'verify_after', 'approve'])}</div>` : ''}` : ''}
            <div class="form-actions">
                <button type="submit" class="btn-block" id="save-btn">${icon('check')} ${item ? 'Save changes' : module === 'faulty' ? 'Submit report' : `Add ${esc(m.short.toLowerCase())}`}</button>
            </div>
        </form>
        ${item ? `<button type="button" class="btn-text-danger" data-act="delete-item">Delete this record</button>
                  <p class="meta-line">Last updated ${esc(fmtDateTime(item.updated_at))}${item.updated_by ? ' by ' + esc(item.updated_by) : ''}</p>` : ''}`;
}

/* ---------- Signatures on a faulty report ---------- */

// The four sign-off boxes of the form, in the order they appear on page 2.
const SIGN_SLOTS = [
    { slot: 'reporter', title: 'Reported by', role: 'Lab Staff', phase: 'Before repair' },
    { slot: 'verify_before', title: 'Verified by', role: 'Lab Officer / Academic Staff', phase: 'Before repair' },
    { slot: 'verify_after', title: 'Verified by', role: 'Lab Officer / Academic Staff', phase: 'After repair' },
    { slot: 'approve', title: 'Approved by', role: 'Associate Dean', phase: 'After repair' },
];

async function fetchSignatures(id) {
    const { signatures } = await api('GET', `/api/items/${encodeURIComponent(id)}/signatures`);
    return Object.fromEntries(signatures.map(s => [s.slot, s]));
}

async function loadSignatures(id) {
    const e = S.edit;
    e.sigsLoading = true;
    refreshSignGrid();
    try {
        const sigs = await fetchSignatures(id);
        if (S.edit === e) e.sigs = sigs;
    } catch (err) {
        if (S.edit === e) toast(`Could not load signatures: ${err.message}`, 'error');
    }
    if (S.edit === e) { e.sigsLoading = false; refreshSignGrid(); }
}

// What a box shows: an unsaved change if there is one, otherwise what the server holds.
function currentSignature(slot) {
    const e = S.edit;
    if (!e) return null;
    if (slot in e.sigChanges) return e.sigChanges[slot];
    return e.sigs[slot] || null;
}

// solo: the technician's own box above Submit, without the heading (the section title says it).
function signBoxesHtml(slots, { solo = false } = {}) {
    const e = S.edit;
    return SIGN_SLOTS.filter(s => slots.includes(s.slot)).map((s, i) => {
        const sig = currentSignature(s.slot);
        const pending = e && s.slot in e.sigChanges;
        const cls = `sign-box${solo ? ' solo' : ''}`;
        const head = solo ? '' : `<div class="sign-head"><span class="sign-phase">${esc(s.phase)}</span><strong>${esc(s.title)}</strong><small>${esc(s.role)}</small></div>`;
        if (e && e.sigsLoading && !pending) {
            return `<div class="${cls}" style="--i:${i}">${head}<div class="sign-empty"><span class="sk sign-sk"></span></div></div>`;
        }
        if (!sig) {
            return `<div class="${cls}" style="--i:${i}">${head}
                <button type="button" class="sign-empty" data-act="sign" data-slot="${s.slot}">${icon('pen')}<span>${solo ? 'Tap to sign' : 'Add signature'}</span>${solo ? '<small>Your signature goes on the report as “Reported by”</small>' : ''}</button>
                ${pending ? '<span class="sign-note">Removed · saved when you tap Save</span>' : ''}</div>`;
        }
        return `<div class="${cls} signed" style="--i:${i}">${head}
            <img class="sign-img" src="${esc(sig.image)}" alt="Signature of ${esc(sig.name)}">
            <div class="sign-name">${esc(sig.name)}</div>
            <div class="sign-meta">${pending ? `Signed · saved when you tap ${S.edit && S.edit.id ? 'Save' : 'Submit'}` : esc(fmtDateTime(sig.signed_at))}</div>
            <div class="sign-actions">
                <button type="button" class="pill pill-ghost pill-sm" data-act="sign" data-slot="${s.slot}">Re-sign</button>
                <button type="button" class="pill pill-danger pill-sm" data-act="unsign" data-slot="${s.slot}" aria-label="Remove signature">${icon('trash')}</button>
            </div></div>`;
    }).join('');
}

function refreshSignGrid() {
    const mine = $('#sign-reporter');
    if (mine) mine.innerHTML = signBoxesHtml(['reporter'], { solo: true });
    const grid = $('#sign-grid');
    if (grid) grid.innerHTML = signBoxesHtml(['verify_before', 'verify_after', 'approve']);
}

// A signature pad in a bottom sheet. Resolves to { name, image } or nothing.
async function openSignaturePad(slot) {
    const s = SIGN_SLOTS.find(x => x.slot === slot);
    const current = currentSignature(slot);
    const defaultName = current ? current.name
        : slot === 'reporter' ? (($('#f-reported_by') || {}).value || (S.me && S.me.name) || '') : '';
    const result = await openModal(`
        <h3>Sign: ${esc(s.title)}</h3>
        <div class="sheet-body">${esc(s.role)} · ${esc(s.phase.toLowerCase())}</div>
        <form data-form="sign" novalidate>
            <div class="field">
                <label for="sign-name">Name</label>
                <input type="text" id="sign-name" maxlength="120" autocomplete="name" value="${esc(defaultName)}" placeholder="Full name of the person signing" autocapitalize="characters">
            </div>
            <div class="sign-pad-wrap">
                <canvas id="sign-pad" aria-label="Signature pad: draw your signature"></canvas>
                <span class="sign-pad-hint" id="sign-hint">Sign here</span>
                <span class="sign-pad-line" aria-hidden="true"></span>
                <button type="button" class="pill pill-ghost pill-sm sign-clear" id="sign-clear">Clear</button>
            </div>
            <div class="sheet-actions">
                <button type="button" class="pill pill-ghost" data-act="modal-close" data-value="">Cancel</button>
                <button type="submit" class="pill pill-primary">${icon('check')} Apply signature</button>
            </div>
        </form>`, { onOpen: root => setupSignaturePad($('#sign-pad', root)) });
    return result && typeof result === 'object' ? result : null;
}

let signPad = null;

function setupSignaturePad(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const ctx = canvas.getContext('2d');
    const state = { canvas, drawn: false, drawing: false, last: null, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    signPad = state;
    const size = () => {
        const r = canvas.getBoundingClientRect();
        canvas.width = Math.round(r.width * dpr);
        canvas.height = Math.round(r.height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#10235f'; // blue-black ink
    };
    // The sheet animates in; size once it has its final width.
    requestAnimationFrame(size);
    const point = ev => {
        const r = canvas.getBoundingClientRect();
        return { x: ev.clientX - r.left, y: ev.clientY - r.top, p: ev.pressure > 0 && ev.pointerType === 'pen' ? ev.pressure : 0.5 };
    };
    const grow = pt => {
        state.minX = Math.min(state.minX, pt.x); state.minY = Math.min(state.minY, pt.y);
        state.maxX = Math.max(state.maxX, pt.x); state.maxY = Math.max(state.maxY, pt.y);
    };
    canvas.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        if (!state.drawn) size(); // the sheet may still have been animating when first sized
        canvas.setPointerCapture(ev.pointerId);
        state.drawing = true;
        state.last = point(ev);
        grow(state.last);
        ctx.beginPath();
        ctx.arc(state.last.x, state.last.y, 1.2, 0, Math.PI * 2);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
        if (!state.drawn) { state.drawn = true; $('#sign-hint').classList.add('hidden'); }
    });
    canvas.addEventListener('pointermove', ev => {
        if (!state.drawing) return;
        const events = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
        for (const e2 of events) {
            const pt = point(e2);
            const mid = { x: (state.last.x + pt.x) / 2, y: (state.last.y + pt.y) / 2 };
            ctx.lineWidth = 1.4 + pt.p * 2.2;
            ctx.beginPath();
            ctx.moveTo(state.last.mid ? state.last.mid.x : state.last.x, state.last.mid ? state.last.mid.y : state.last.y);
            ctx.quadraticCurveTo(state.last.x, state.last.y, mid.x, mid.y);
            ctx.stroke();
            pt.mid = mid;
            state.last = pt;
            grow(pt);
        }
    });
    const end = () => { state.drawing = false; state.last = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    $('#sign-clear').addEventListener('click', () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        Object.assign(state, { drawn: false, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
        $('#sign-hint').classList.remove('hidden');
    });
}

// Crops the drawing to its ink (plus a margin) and returns a transparent PNG, at most 600 px wide.
function signaturePadImage() {
    const st = signPad;
    if (!st || !st.drawn) return null;
    const dpr = st.canvas.width / st.canvas.getBoundingClientRect().width;
    const pad = 8;
    const x = Math.max(0, (st.minX - pad) * dpr), y = Math.max(0, (st.minY - pad) * dpr);
    const w = Math.min(st.canvas.width - x, (st.maxX - st.minX + pad * 2) * dpr);
    const h = Math.min(st.canvas.height - y, (st.maxY - st.minY + pad * 2) * dpr);
    const scale = Math.min(1, 600 / w, 240 / h);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(w * scale));
    out.height = Math.max(1, Math.round(h * scale));
    out.getContext('2d').drawImage(st.canvas, x, y, w, h, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
}

function submitSignature() {
    const name = $('#sign-name').value.trim();
    if (!name) { toast('Enter the name of the person signing.', 'error'); $('#sign-name').focus(); return; }
    const image = signaturePadImage();
    if (!image) { toast('Draw the signature in the box first.', 'error'); return; }
    closeModal({ name, image, signed_at: new Date().toISOString() });
}

async function signSlot(slot) {
    if (!S.edit) return;
    const sig = await openSignaturePad(slot);
    if (!sig || !S.edit) return;
    S.edit.sigChanges[slot] = sig;
    S.edit.dirty = true;
    if (slot === 'reporter' && $('#f-reported_by') && !$('#f-reported_by').value.trim()) $('#f-reported_by').value = sig.name;
    refreshSignGrid();
}

async function unsignSlot(slot) {
    if (!S.edit) return;
    const saved = !!S.edit.sigs[slot];
    if (saved && !await confirmDialog('Remove signature?', 'It is removed when you tap Save.', { okLabel: 'Remove', danger: true })) return;
    if (saved) S.edit.sigChanges[slot] = null;
    else delete S.edit.sigChanges[slot];
    S.edit.dirty = true;
    refreshSignGrid();
}

// Sends signature changes after the record itself is saved. Returns the number that failed.
async function saveSignatureChanges(itemId, changes) {
    let failed = 0;
    for (const [slot, sig] of Object.entries(changes)) {
        try {
            const path = `/api/items/${encodeURIComponent(itemId)}/signatures/${slot}`;
            if (sig) await api('PUT', path, { name: sig.name, image: sig.image });
            else await api('DELETE', path, {});
        } catch (err) {
            failed++;
            toast(`Signature not saved: ${err.message}`, 'error');
        }
    }
    return failed;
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
    const details = {};
    document.querySelectorAll('[data-detail]').forEach(el => { if (el.value.trim()) details[el.dataset.detail] = el.value.trim(); });
    if (e.module === 'faulty') data.details = details;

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

    if (e.module === 'faulty') {
        // A new report is submitted by the technician: ask for their signature if it is missing.
        if (!existing && !currentSignature('reporter')) {
            const choice = await openModal(`
                <h3>Sign the report?</h3>
                <div class="sheet-body">The report goes out as a PDF with your signature under “Reported by (Lab Staff)”.</div>
                <div class="sheet-actions wrap">
                    <button class="pill pill-ghost" data-act="modal-close" data-value="skip">Submit without signing</button>
                    <button class="pill pill-primary" data-act="modal-close" data-value="sign">${icon('pen')} Sign now</button>
                </div>`);
            if (!choice) return;
            if (choice === 'sign') {
                await signSlot('reporter');
                if (!currentSignature('reporter')) return;
                data.details.reported_by = $('#f-reported_by').value.trim() || data.details.reported_by;
            }
        }
        // The paper form has no status box: the repair status follows the after-repair sign-off.
        const repaired = ['verify_after', 'approve'].some(slot => currentSignature(slot));
        const was = existing ? existing.status : 'Pending Repair';
        data.status = repaired ? 'Repaired' : (was === 'Repaired' ? 'Pending Repair' : was);
    }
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
        if (item.module === 'faulty' && Object.keys(e.sigChanges).length) {
            btn.textContent = 'Saving signatures…';
            await saveSignatureChanges(item.id, e.sigChanges);
            e.sigChanges = {};
        }
        if (existing && existing.lab !== item.lab) toast(`Transferred to ${item.lab}.`, 'success');
        else toast(existing ? 'Changes saved.' : 'Added.', 'success');
        if (item.module === 'faulty' && S.stack.length > 1) {
            // popstate closes open sheets, so produce the PDF once the back navigation has happened.
            // A new report downloads its PDF straight away; an edited one offers it.
            window.addEventListener('popstate', () => setTimeout(() => faultyPdfReady(item.id, { download: !existing }), 350), { once: true });
        }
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
    const dark = isDark();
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
            <button class="row-item" data-act="toggle-dark" role="switch" aria-checked="${dark}">
                <span class="row-icon accent-${dark ? 'purple' : 'orange'}">${icon(dark ? 'moon' : 'sun')}</span>
                <span class="row-text"><span class="row-title">Dark mode</span><span class="row-sub">${dark ? 'On' : 'Off'}</span></span>
                <span class="switch ${dark ? 'on' : ''}" id="dark-switch"></span>
            </button>
        </div>

        <div class="section-title"><span>Data</span></div>
        <div class="group">
            ${rowHtml({ act: 'import', iconName: 'upload', accent: 'green', title: 'Import file', sub: 'Add records from .xlsx, .xls or .csv', attrs: 'data-mode="append"' })}
            ${isAdmin ? rowHtml({ act: 'import', iconName: 'replace', accent: 'orange', title: 'Replace all data', sub: 'Delete everything, then import a file', attrs: 'data-mode="overwrite"' }) : ''}
            ${rowHtml({ act: 'export', iconName: 'download', accent: 'blue', title: 'Export to Excel', sub: 'All labs and modules (.xlsx)' })}
            ${rowHtml({ act: 'asset-editor', iconName: 'sheet', accent: 'purple', title: 'Edit asset stocklist', sub: 'Edit cells, add tabs or columns, save as a new .xlsx' })}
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

function workbookDirty(editor) {
    return !!editor && editor.unsaved;
}

function workbookStatusText(editor) {
    const parts = [];
    if (editor.newSheets.length) parts.push(`${editor.newSheets.length} new tab(s)`);
    parts.push(`${editor.edits.size} cell(s) changed`);
    if (editor.unsaved) parts.push('not saved yet');
    else if (editor.savedAs) parts.push(`saved as ${editor.savedAs}`);
    return parts.join(' · ');
}

function isNewWorkbookSheet(editor, name) {
    return editor.newSheets.some(s => s.name === name);
}

function renderAssetWorkbookEditor() {
    const editor = S.assetWorkbook;
    if (!editor) {
        return `<div class="empty-state accent-purple">
            <div class="empty-icon">${icon('sheet')}</div>
            <h3>Edit an asset stocklist</h3>
            <p>Open an .xlsx workbook to edit cells, add columns, or add tabs for teaching materials and write-offs, then save it as a new file.</p>
            <p class="muted" style="margin-top:8px">The original file is never changed. Sheets, layout, formulas, styles, images and comments are kept.</p>
            <button class="pill pill-primary" style="margin-top:16px" data-act="asset-open-file">${icon('upload')} Open .xlsx workbook</button>
        </div>`;
    }

    const sheet = editor.workbook.Sheets[editor.activeSheet];
    const selectedCell = editor.selectedAddress ? sheet[editor.selectedAddress] : null;
    const sheetTabs = editor.workbook.SheetNames.map(name =>
        `<button class="chip ${name === editor.activeSheet ? 'active' : ''}" data-act="asset-select-sheet" data-sheet="${esc(name)}" role="tab" aria-selected="${name === editor.activeSheet}">${isNewWorkbookSheet(editor, name) ? '<span class="chip-new">New</span>' : ''}${esc(name)}</button>`
    ).join('');
    const activeIsNew = isNewWorkbookSheet(editor, editor.activeSheet);
    return `<div class="asset-editor">
        <div class="group asset-head">
            <div class="row-item">
                <span class="row-icon accent-green">${icon('sheet')}</span>
                <span class="row-text">
                    <span class="row-title" title="${esc(editor.fileName)}">${esc(editor.fileName)}</span>
                    <span class="row-sub" id="asset-editor-status">${esc(workbookStatusText(editor))}</span>
                </span>
            </div>
            <div class="asset-actions">
                <button class="pill pill-ghost pill-sm" data-act="asset-open-file">Open another</button>
                <button class="pill pill-ghost pill-sm" data-act="asset-add-tab">${icon('plus')} Tab</button>
                <button class="pill pill-ghost pill-sm" data-act="asset-add-column">${icon('plus')} Column</button>
                <button class="pill pill-ghost pill-sm" data-act="asset-to-mechlab">${icon('upload')} Add to MechLab</button>
                <button class="pill pill-primary pill-sm" data-act="asset-save">${icon('download')} Save as new file</button>
            </div>
        </div>
        <div class="chips asset-tabs" role="tablist">${sheetTabs}</div>
        ${activeIsNew ? `<div class="asset-new-tab-note"><span>New tab · added when you save</span><button class="pill pill-danger pill-sm" data-act="asset-remove-tab">Remove tab</button></div>` : ''}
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
    if (status && S.assetWorkbook) status.textContent = workbookStatusText(S.assetWorkbook);
}

// A cell that is not in the file yet copies the look (borders, font) of the cell to its left,
// unless that one is a date, whose number format would turn text or numbers into dates.
function workbookStyleSource(sheet, address) {
    const { r, c } = XLSX.utils.decode_cell(address);
    if (c === 0) return undefined;
    const left = XLSX.utils.encode_cell({ r, c: c - 1 });
    return sheet[left] && !workbookCellDate(sheet[left]) ? left : undefined;
}

function commitWorkbookEditorCell() {
    const editor = S.assetWorkbook;
    const input = $('#asset-cell-input');
    if (!editor || !editor.selectedAddress || !input || input.value === editor.selectedInputValue) return true;
    try {
        const sheet = editor.workbook.Sheets[editor.activeSheet];
        const address = editor.selectedAddress;
        const key = `${editor.activeSheet}!${address}`;
        const edit = workbookEditFromInput(input.value, sheet[address], editor.workbook);
        const previous = editor.edits.get(key);
        const styleFrom = previous ? previous.styleFrom : (sheet[address] ? undefined : workbookStyleSource(sheet, address));
        editor.edits.set(key, { sheetName: editor.activeSheet, address, ...edit, styleFrom });
        applyWorkbookEditToView(sheet, address, edit);
        editor.unsaved = true;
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
            newSheets: [],
            columnWidths: {},
            unsaved: false,
            savedAs: '',
        };
        if (view().screen !== 'ASSET_EDITOR') go({ screen: 'ASSET_EDITOR' });
        else transition('fade', render);
    } catch (err) {
        toast(`Could not open workbook: ${err.message}`, 'error');
    }
}

// The original file's bytes with every change applied: new tabs first, then cell edits and column widths.
async function buildEditedWorkbook(editor) {
    const grouped = {};
    for (const edit of editor.edits.values()) {
        if (!grouped[edit.sheetName]) grouped[edit.sheetName] = [];
        grouped[edit.sheetName].push(edit);
    }
    return window.MechLabWorkbook.patchWorkbook(editor.buffer, grouped, window.JSZip, {
        newSheets: editor.newSheets,
        columnWidths: editor.columnWidths,
    });
}

async function saveAssetWorkbook() {
    const editor = S.assetWorkbook;
    if (!editor || !commitWorkbookEditorCell()) return;
    if (!editor.edits.size && !editor.newSheets.length) {
        toast('Change a cell, or add a tab or column, before saving.', 'warn');
        return;
    }
    const baseName = editor.fileName.replace(/\.xlsx$/i, '').replace(/_(edited|updated)_\d{4}-\d{2}-\d{2}$/, '');
    let name = await promptDialog('Save as new file', 'File name (the original file is not changed)', {
        value: `${baseName}_updated_${todayYmd()}`, okLabel: 'Download', caps: false,
    });
    if (!name || !name.trim()) return;
    name = name.trim().replace(/[\\/:*?"<>|]+/g, '_');
    if (!/\.xlsx$/i.test(name)) name += '.xlsx';
    try {
        const buffer = await buildEditedWorkbook(editor);
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        editor.unsaved = false;
        editor.savedAs = name;
        updateWorkbookEditStatus();
        toast(`Saved as "${name}". The original file was not changed.`, 'success');
    } catch (err) {
        toast(`Could not save edited workbook: ${err.message}`, 'error');
    }
}

// The row that holds the column headings: the first one naming a known heading,
// otherwise the first row with three or more filled cells.
function workbookHeaderRow(sheet) {
    if (!sheet['!ref']) return 0;
    const range = XLSX.utils.decode_range(sheet['!ref']);
    let firstFull = null;
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 40); r++) {
        let filled = 0;
        for (let c = range.s.c; c <= range.e.c; c++) {
            const t = workbookCellText(sheet[XLSX.utils.encode_cell({ r, c })]).trim().toLowerCase();
            if (!t) continue;
            filled++;
            if (t.includes('description of stock') || t.includes('stock code') || t === 'location' || t === 'item name') return r;
        }
        if (filled >= 3 && firstFull === null) firstFull = r;
    }
    return firstFull === null ? range.s.r : firstFull;
}

async function addWorkbookColumn() {
    const editor = S.assetWorkbook;
    if (!editor || !commitWorkbookEditorCell()) return;
    const sheetName = editor.activeSheet;
    const sheet = editor.workbook.Sheets[sheetName];
    const range = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']) : { s: { r: 0, c: 0 }, e: { r: 0, c: -1 } };
    // The heading goes on the selected cell's row, or on the detected heading row.
    // The column is always after the last used one, so nothing already in the sheet is overwritten.
    const headerRow = editor.selectedAddress ? XLSX.utils.decode_cell(editor.selectedAddress).r : workbookHeaderRow(sheet);
    const col = range.e.c + 1;
    const address = XLSX.utils.encode_cell({ r: headerRow, c: col });
    const letter = address.replace(/\d+$/, '');

    const heading = await promptDialog('Add column',
        `Heading for new column ${letter}, on row ${headerRow + 1}${editor.selectedAddress ? ' (the selected row)' : ''}`,
        { placeholder: 'e.g. Condition / Remarks / Location', okLabel: 'Add column', caps: false });
    if (!heading || !heading.trim()) return;

    const edit = { kind: 'string', value: heading.trim().slice(0, 200) };
    const styleFrom = col > 0 ? XLSX.utils.encode_cell({ r: headerRow, c: col - 1 }) : undefined;
    editor.edits.set(`${sheetName}!${address}`, { sheetName, address, ...edit, styleFrom: styleFrom && sheet[styleFrom] ? styleFrom : undefined });
    applyWorkbookEditToView(sheet, address, edit);
    range.e.c = col;
    range.e.r = Math.max(range.e.r, headerRow);
    sheet['!ref'] = XLSX.utils.encode_range(range);
    (editor.columnWidths[sheetName] ||= {})[col + 1] = Math.min(40, Math.max(14, edit.value.length + 4));
    editor.unsaved = true;
    editor.selectedAddress = null;
    editor.selectedElement = null;
    editor.selectedInputValue = '';
    render();
    const grid = $('#asset-editor-grid');
    if (grid) grid.scrollTo({ left: grid.scrollWidth, behavior: REDUCED_MOTION.matches ? 'auto' : 'smooth' });
    const cell = $(`.asset-cell[data-address="${XLSX.utils.encode_cell({ r: headerRow + 1, c: col })}"]`) || $(`.asset-cell[data-address="${address}"]`);
    if (cell) selectWorkbookCell(cell);
    toast(`Column ${letter} "${edit.value}" added. Fill in its cells, then save.`, 'success');
}

// Tabs that match the website's modules. Faulty reports wait for their own format.
const WORKBOOK_TAB_TEMPLATES = {
    teaching: {
        name: 'Teaching Materials', label: 'Teaching Materials (new orders)',
        head: ['Location', 'Order ID', 'Item Name', 'Quantity / Unit', 'Remarks'],
        widths: [12, 14, 42, 18, 34],
        row: i => [i.lab, i.code || '', i.name, i.qty_unit, i.remarks],
    },
    writeoff: {
        name: 'Asset Write Off', label: 'Asset Write Off',
        head: ['Location', 'Asset Code', 'Equipment / Asset Name', 'Reason for Write Off', 'Status', 'Remarks'],
        widths: [12, 24, 42, 36, 14, 34],
        row: i => [i.lab, i.code, i.name, i.reason, i.status, i.remarks],
    },
    equipment: {
        name: 'Equipment List', label: 'Equipment List (all labs in one tab)',
        head: ['Location', 'Stock Code / Asset No', 'Description of Stock Items', 'Purchase Order No'],
        widths: [12, 26, 46, 18],
        row: i => [i.lab, i.code, i.name, i.po_no],
    },
};

function workbookLabSheets(editor) {
    return editor.workbook.SheetNames.filter(n => !isNewWorkbookSheet(editor, n) && isValidLab(n)).map(normalizeLab);
}

async function addWorkbookTab() {
    const editor = S.assetWorkbook;
    if (!editor || !commitWorkbookEditorCell()) return;
    const existing = new Set(editor.workbook.SheetNames.map(n => n.toLowerCase()));
    const fileLabs = workbookLabSheets(editor);
    const typeOptions = Object.entries(WORKBOOK_TAB_TEMPLATES).map(([key, t]) =>
        `<option value="${key}" ${existing.has(t.name.toLowerCase()) ? 'disabled' : ''}>${esc(t.label)}${existing.has(t.name.toLowerCase()) ? ' (already in file)' : ''}</option>`).join('');
    const firstFree = Object.entries(WORKBOOK_TAB_TEMPLATES).find(([, t]) => !existing.has(t.name.toLowerCase()));

    const choice = await openModal(`
        <h3>Add a tab</h3>
        <div class="sheet-body">The new tab goes after the existing ones. Nothing already in the file is moved or changed.</div>
        <form data-form="add-tab">
            <div class="field">
                <label for="tab-type">Tab</label>
                <select id="tab-type" data-change="tab-type">
                    ${typeOptions}
                    <option value="blank" ${firstFree ? '' : 'selected'}>Blank tab</option>
                    <option value="faulty" disabled>Faulty Report (format coming soon)</option>
                </select>
            </div>
            <div class="field" id="tab-fill-field">
                <label for="tab-fill">Fill with</label>
                <select id="tab-fill">
                    ${fileLabs.length ? `<option value="file">MechLab records for ${esc(fileLabs.slice(0, 4).join(', '))}${fileLabs.length > 4 ? '…' : ''}</option>` : ''}
                    <option value="all">MechLab records for all labs</option>
                    <option value="none">Headings only</option>
                </select>
            </div>
            <div class="field">
                <label for="tab-name">Tab name</label>
                <input type="text" id="tab-name" maxlength="31" autocomplete="off" value="${esc(firstFree ? firstFree[1].name : '')}" placeholder="e.g. Notes">
            </div>
            <div class="sheet-actions">
                <button type="button" class="pill pill-ghost" data-act="modal-close" data-value="">Cancel</button>
                <button type="submit" class="pill pill-primary">Add tab</button>
            </div>
        </form>`, { onOpen: root => { if (!firstFree) $('#tab-fill-field', root).classList.add('hidden'); } });
    if (!choice || typeof choice !== 'object') return;

    const template = WORKBOOK_TAB_TEMPLATES[choice.type];
    let name;
    try {
        name = window.MechLabWorkbook.validateSheetName(choice.name || (template && template.name), editor.workbook.SheetNames);
    } catch (err) {
        toast(err.message, 'error');
        return;
    }

    let rows = [['']];
    let widths = [];
    if (template) {
        const labs = choice.fill === 'file' ? new Set(fileLabs) : null;
        const records = choice.fill === 'none' ? [] : S.items
            .filter(i => i.module === choice.type && (!labs || labs.has(i.lab)))
            .sort((a, b) => a.lab.localeCompare(b.lab) || a.name.localeCompare(b.name));
        rows = [template.head, ...records.map(template.row).map(r => r.map(v => v == null ? '' : String(v)))];
        widths = template.widths;
    }

    // Borrow the heading and body look of an existing stock list so the new tab matches it.
    let headerStyleFrom, bodyStyleFrom;
    for (const sheetName of editor.workbook.SheetNames) {
        if (isNewWorkbookSheet(editor, sheetName)) continue;
        const sheet = editor.workbook.Sheets[sheetName];
        if (!sheet['!ref']) continue;
        const hr = workbookHeaderRow(sheet);
        const range = XLSX.utils.decode_range(sheet['!ref']);
        let col = -1;
        for (let c = range.s.c; c <= range.e.c && col < 0; c++) {
            if (workbookCellText(sheet[XLSX.utils.encode_cell({ r: hr, c })]).toLowerCase().includes('description')) col = c;
        }
        if (col < 0) continue;
        headerStyleFrom = { sheet: sheetName, address: XLSX.utils.encode_cell({ r: hr, c: col }) };
        bodyStyleFrom = { sheet: sheetName, address: XLSX.utils.encode_cell({ r: hr + 1, c: col }) };
        break;
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = widths.map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(editor.workbook, ws, name);
    editor.newSheets.push({ name, rows, widths, headerStyleFrom, bodyStyleFrom });
    editor.unsaved = true;
    editor.activeSheet = name;
    editor.selectedAddress = null;
    editor.selectedElement = null;
    editor.selectedInputValue = '';
    render();
    const tab = $('.asset-tabs .chip.active');
    if (tab) tab.scrollIntoView({ inline: 'center', block: 'nearest', behavior: REDUCED_MOTION.matches ? 'auto' : 'smooth' });
    toast(`Tab "${name}" added${rows.length > 1 ? ` with ${rows.length - 1} record(s)` : ''}. Save as a new file to keep it.`, 'success');
}

async function removeWorkbookTab() {
    const editor = S.assetWorkbook;
    if (!editor || !isNewWorkbookSheet(editor, editor.activeSheet)) return;
    const name = editor.activeSheet;
    if (!await confirmDialog('Remove new tab?', `"${name}" and anything typed into it will be removed.`, { okLabel: 'Remove tab', danger: true })) return;
    editor.newSheets = editor.newSheets.filter(s => s.name !== name);
    editor.workbook.SheetNames = editor.workbook.SheetNames.filter(n => n !== name);
    delete editor.workbook.Sheets[name];
    for (const key of [...editor.edits.keys()]) if (editor.edits.get(key).sheetName === name) editor.edits.delete(key);
    delete editor.columnWidths[name];
    editor.unsaved = editor.edits.size > 0 || editor.newSheets.length > 0;
    editor.activeSheet = editor.workbook.SheetNames[0];
    editor.selectedAddress = null;
    editor.selectedElement = null;
    editor.selectedInputValue = '';
    render();
}

// Sends the edited workbook (tabs included) through the normal import, which only adds what MechLab lacks.
async function workbookToMechLab() {
    const editor = S.assetWorkbook;
    if (!editor || !commitWorkbookEditorCell()) return;
    if (S.offline) { toast('You are offline. Connect to the internet to add records.', 'error'); return; }
    try {
        const buffer = (editor.edits.size || editor.newSheets.length) ? await buildEditedWorkbook(editor) : editor.buffer;
        const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
        await importRows(editor.fileName, parseWorkbook(wb, false), false, { stay: true });
    } catch (err) {
        toast(`Could not read the workbook: ${err.message}`, 'error');
    }
}

// Light by default; dark only when the user switches it on (saved per device).
function isDark() {
    return localStorage.getItem('ml.theme') === 'dark';
}

function applyTheme() {
    const dark = isDark();
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#070d14' : '#071827');
    const btn = $('#theme-btn');
    if (btn) btn.setAttribute('aria-label', dark ? 'Turn dark mode off' : 'Turn dark mode on');
}

function toggleDark(fromEl) {
    const dark = !isDark();
    localStorage.setItem('ml.theme', dark ? 'dark' : 'light');

    // Flip the Settings switch first so it animates, then change the colours.
    const sw = $('#dark-switch');
    if (sw) sw.classList.toggle('on', dark);

    const update = () => {
        applyTheme();
        if (view().screen === 'MORE' && S.me) render();
    };
    if (!document.startViewTransition || REDUCED_MOTION.matches) { update(); return; }

    const r = fromEl.getBoundingClientRect();
    const root = document.documentElement;
    root.style.setProperty('--tx', `${r.left + r.width / 2}px`);
    root.style.setProperty('--ty', `${r.top + r.height / 2}px`);
    root.dataset.nav = 'theme';
    setTimeout(() => {
        const t = document.startViewTransition(update);
        t.ready.catch(() => {});
        t.finished.catch(() => {}).then(() => { if (root.dataset.nav === 'theme') delete root.dataset.nav; });
    }, sw ? 160 : 0);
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

// Faulty report form fields in the Excel export; the import finds them by heading.
const FAULTY_DETAIL_COLUMNS = [
    { key: 'lab_name', head: 'Laboratory / Workshop / Centre' },
    { key: 'ref_no', head: 'Ref No' },
    { key: 'incident_date', head: 'Incident Date' },
    { key: 'incident_time', head: 'Incident Time' },
    { key: 'urgency', head: 'Urgency Level' },
    { key: 'proposed_action', head: 'Proposed Action' },
    { key: 'actual_action', head: 'Actual Action Taken' },
    { key: 'reported_by', head: 'Reported By' },
    { key: 'after_remarks', head: 'Remark After Repair' },
];

function exportAll() {
    if (!requireXlsx()) return;
    if (!S.items.length && !S.labs.length) { toast('No records to export.', 'warn'); return; }

    const sheets = {
        'Equipment List': [['Location', 'Stock Code / Asset No', 'Description of Stock Items', 'Purchase Order No', 'Last Updated', 'Updated By']],
        'Teaching Materials': [['Location', 'Order ID', 'Item Name', 'Quantity / Unit', 'Remarks', 'Last Updated', 'Updated By']],
        'Faulty Report': [['Location', 'Stock Code', 'Equipment Name', 'Problem Description', 'Reported Date', 'Repair Status', 'Remarks',
            ...FAULTY_DETAIL_COLUMNS.map(c => c.head), 'Last Updated', 'Updated By']],
        'Asset Write Off': [['Location', 'Asset Code', 'Equipment / Asset Name', 'Reason for Write Off', 'Status', 'Remarks', 'Last Updated', 'Updated By']],
    };
    const sorted = S.items.slice().sort((a, b) => a.lab.localeCompare(b.lab) || a.name.localeCompare(b.name));
    for (const i of sorted) {
        const upd = [fmtDateTime(i.updated_at), i.updated_by || ''];
        if (i.module === 'equipment') sheets['Equipment List'].push([i.lab, i.code, i.name, i.po_no, ...upd]);
        if (i.module === 'teaching') sheets['Teaching Materials'].push([i.lab, i.code || i.id.slice(0, 8), i.name, i.qty_unit, i.remarks, ...upd]);
        if (i.module === 'faulty') {
            const d = itemDetails(i);
            sheets['Faulty Report'].push([i.lab, i.code, i.name, i.problem, i.reported_date, i.status, i.remarks,
                ...FAULTY_DETAIL_COLUMNS.map(c => d[c.key] || ''), ...upd]);
        }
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

// Codes made up for rows that had none (by this app or the old one). Such records are matched by name.
function isGeneratedCode(module, code) {
    if (module === 'equipment') return /\/EQ-[0-9A-Z]+$/i.test(code);
    if (module === 'writeoff') return /^AST-[0-9A-Z]{8,}$/i.test(code);
    return false;
}

// Identifies "the same record" for the import duplicate check. Keep in step with dedupeKey on the server.
function dedupeKey(it) {
    const n = v => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const code = n(it.code);
    let key;
    switch (it.module) {
        case 'equipment':
        case 'writeoff':
            key = code && !isGeneratedCode(it.module, code) ? `c:${code}` : `n:${n(it.name)}`;
            break;
        case 'teaching':
            key = `n:${n(it.name)}|${n(it.qty_unit)}`;
            break;
        default: // faulty
            key = `f:${code || n(it.name)}|${n(it.problem)}|${n(it.reported_date)}`;
    }
    return `${normalizeLab(it.lab)}|${it.module}|${key}`;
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
                else if (module === 'faulty') rows.push(rowFor(module, lab, { code, name, problem: extra || 'Faulty', reported_date: '' }));
                else if (module === 'writeoff') rows.push(rowFor(module, lab, { code, name, reason: extra || 'Damaged' }));
                else rows.push(rowFor(module, lab, { code, name, po_no: extra }));
            }
            continue;
        }

        const catModule = moduleFromText(title);
        if (catModule && !isValidLab(title)) {
            // Layout A: exported by this app.
            const heads = (sheetRows[0] || []).map(h => cellStr(h).toLowerCase());
            const detailCols = FAULTY_DETAIL_COLUMNS.map(c => [c.key, heads.indexOf(c.head.toLowerCase())]).filter(([, i]) => i >= 0);
            sheetRows.forEach((r, idx) => {
                if (idx === 0 || !r || r.length < 3) return;
                const lab = normalizeLab(cellStr(r[0]));
                if (!isValidLab(lab)) return;
                const v = r.map(cellStr);
                if (catModule === 'equipment') rows.push(rowFor('equipment', lab, { code: v[1], name: v[2], po_no: v[3] }));
                if (catModule === 'teaching') rows.push(rowFor('teaching', lab, { name: v[2], qty_unit: v[3], remarks: v[4] }));
                if (catModule === 'faulty') {
                    const details = {};
                    for (const [key, i] of detailCols) {
                        const val = key === 'incident_date' ? toYmd(r[i]) : v[i];
                        if (val) details[key] = val;
                    }
                    rows.push(rowFor('faulty', lab, { code: v[1], name: v[2], problem: v[3], reported_date: toYmd(r[4]), status: v[5], remarks: v[6], details }));
                }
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
    await importRows(file.name, rows, overwrite);
}

// Shared by the Import button and the workbook editor's "Add to MechLab".
// Only records MechLab does not hold yet are added; nothing existing is changed (unless overwrite).
async function importRows(fileName, rows, overwrite, { stay = false } = {}) {
    const file = { name: fileName };
    if (!rows.length) {
        toast('No records were found in this file. Check that it is an inventory file.', 'warn');
        return;
    }

    // Number each record's occurrences across the whole file, then compare with what MechLab holds.
    const fileCounts = new Map();
    for (const r of rows) {
        const k = dedupeKey(r);
        r.occ = (fileCounts.get(k) || 0) + 1;
        fileCounts.set(k, r.occ);
    }
    const have = new Map();
    for (const it of S.items) {
        const k = dedupeKey(it);
        have.set(k, (have.get(k) || 0) + 1);
    }
    const newRows = overwrite ? rows : rows.filter(r => r.occ > (have.get(dedupeKey(r)) || 0));
    const labsInFile = [...new Set(rows.map(r => r.lab))];
    const newLabs = labsInFile.filter(l => !S.labs.some(x => x.code === l));

    if (!overwrite && !newRows.length) {
        await openModal(`<h3>Already up to date</h3>
            <div class="sheet-body">All ${rows.length} record(s) in "${esc(file.name)}" are already in MechLab. Nothing to add.</div>
            <div class="sheet-actions"><button class="pill pill-primary" data-act="modal-close">OK</button></div>`);
        return;
    }

    const summary = overwrite
        ? `Found ${rows.length} record(s) across ${labsInFile.length} lab location(s) in "${file.name}".\n\nAll existing data will be deleted first.`
        : `"${file.name}" has ${rows.length} record(s) across ${labsInFile.length} lab location(s).\n\n` +
          `• ${newRows.length} new record(s) will be added\n` +
          `• ${rows.length - newRows.length} already in MechLab, will be skipped (not changed)` +
          (newLabs.length ? `\n• New lab location(s): ${newLabs.join(', ')}` : '');
    const ok = await confirmDialog(overwrite ? 'Replace all data?' : 'Import file?', summary,
        { okLabel: overwrite ? 'Replace all data' : `Add ${newRows.length} record(s)`, danger: overwrite });
    if (!ok) return;

    openModal(`<h3>Importing…</h3><div class="sheet-body" id="import-status">Checking 0 / ${rows.length}</div>
        <div class="progress"><div id="import-bar" style="width:0%"></div></div>`);
    let imported = 0, skipped = 0, duplicates = 0;
    try {
        // All rows go to the server, which makes the final duplicate check against the live data.
        for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
            const chunk = rows.slice(i, i + CHUNK_SIZE);
            const last = i + CHUNK_SIZE >= rows.length;
            const r = await api('POST', '/api/import', {
                rows: chunk,
                clear: overwrite && i === 0,
                log: last ? { file: file.name, added: imported, existing: duplicates, overwrite } : undefined,
            });
            imported += r.imported;
            duplicates += r.duplicates || 0;
            skipped += r.skipped;
            const done = Math.min(i + CHUNK_SIZE, rows.length);
            const st = $('#import-status'), bar = $('#import-bar');
            if (st) st.textContent = `Checking ${done} / ${rows.length} · ${imported} added`;
            if (bar) bar.style.width = `${Math.round(done / rows.length * 100)}%`;
        }
        closeModal(null);
        await loadData({ silent: true });
        toast(`Added ${imported} new record(s)` +
            (duplicates ? `, ${duplicates} already existed` : '') +
            (skipped ? `, ${skipped} invalid row(s) skipped` : '') + '.', 'success');
        if (stay) return;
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

function printArea(html) {
    $('#print-area').innerHTML = html;
    document.body.classList.add('printing');
    const done = () => {
        document.body.classList.remove('printing');
        $('#print-area').innerHTML = '';
        window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
}

function fmtDmy(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

function fmtTime12(hm) {
    const m = /^(\d{2}):(\d{2})$/.exec(hm || '');
    if (!m) return '';
    const h = Number(m[1]);
    return `${h % 12 || 12}:${m[2]}${h < 12 ? 'am' : 'pm'}`;
}

/* ---------- Faulty report PDF (TAR/FOET/LAB/01 REV: 01) ----------
   Drawn with jsPDF as two landscape A4 pages that follow the paper form, filled from the record. */

let jsPdfLoading = null;

// jsPDF is 400 KB, so it loads the first time a PDF is made.
function loadJsPdf() {
    if (window.jspdf) return Promise.resolve(window.jspdf);
    if (!jsPdfLoading) {
        jsPdfLoading = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = '/vendor/jspdf.umd.min.js';
            s.onload = () => (window.jspdf ? resolve(window.jspdf) : reject(new Error('The PDF library did not start.')));
            s.onerror = () => { jsPdfLoading = null; reject(new Error('Could not load the PDF library. Check your connection.')); };
            document.head.appendChild(s);
        });
    }
    return jsPdfLoading;
}

function imageSize(src) {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

function isoToDmy(iso) {
    const d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '';
}

async function buildFaultyPdf(item, sigs = {}) {
    const { jsPDF } = await loadJsPdf();
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    const d = itemDetails(item);
    const L = 12, R = 285, W = R - L, MID = 148.5;
    const PT = 0.3528; // mm per point

    const font = (size, style = 'normal') => { doc.setFont('helvetica', style); doc.setFontSize(size); };
    const text = (str, x, y, { size = 8.5, style = 'normal', align = 'left' } = {}) => {
        font(size, style);
        doc.text(String(str), x, y, { align });
    };
    // Wrapped text from the top of a box; cut short with "..." when it does not fit.
    const para = (str, x, y, w, maxH, { size = 8.5, style = 'normal' } = {}) => {
        if (!str) return;
        font(size, style);
        const lh = size * PT * 1.25;
        let lines = [];
        for (const part of String(str).split(/\r?\n/)) lines.push(...doc.splitTextToSize(part, w));
        const max = Math.max(1, Math.floor(maxH / lh));
        if (lines.length > max) {
            lines = lines.slice(0, max);
            lines[max - 1] = lines[max - 1].replace(/\s*\S{0,3}$/, '') + '...';
        }
        doc.text(lines, x, y + size * PT * 0.85, { lineHeightFactor: 1.25 });
    };
    const box = (x, y, w, h, { fill = false, lw = 0.2 } = {}) => {
        doc.setLineWidth(lw);
        if (fill) { doc.setFillColor(236, 236, 236); doc.rect(x, y, w, h, 'FD'); } else doc.rect(x, y, w, h);
    };
    const line = (x1, y1, x2, y2, lw = 0.2) => { doc.setLineWidth(lw); doc.line(x1, y1, x2, y2); };
    const formCode = () => {
        text('TAR/FOET/LAB/01 REV: 01', R, 8.5, { size: 6.5, align: 'right' });
        text('EFFECTIVE DATE: 1 JANUARY 2023', R, 11, { size: 6.5, align: 'right' });
    };
    doc.setDrawColor(0);
    doc.setTextColor(0);

    /* ----- Page 1 ----- */
    formCode();
    text('TUNKU ABDUL RAHMAN UNIVERSITY OF MANAGEMENT AND TECHNOLOGY', MID, 16, { size: 8.5, style: 'bold', align: 'center' });
    text('FACULTY OF ENGINEERING AND TECHNOLOGY', MID, 19.8, { size: 8.5, style: 'bold', align: 'center' });
    text('Report on Faulty Equipment', MID, 23.6, { size: 8.5, style: 'bold', align: 'center' });
    font(8.5, 'bold');
    const tw = doc.getTextWidth('Report on Faulty Equipment');
    line(MID - tw / 2, 24.3, MID + tw / 2, 24.3, 0.25);

    // Laboratory / venue header
    const c1 = W * 0.29, c2 = W * 0.47, c3 = W * 0.11, c4 = W - c1 - c2 - c3;
    const x2 = L + c1, x3 = x2 + c2, x4 = x3 + c3;
    let y = 26;
    for (const [h, cells] of [[7, 1], [9, 2]]) {
        box(L, y, c1, h, { fill: true }); box(x2, y, c2, h, { fill: true });
        box(x3, y, c3, h, { fill: true }); box(x4, y, c4, h, { fill: true });
        if (cells === 1) {
            text('NAME OF LABORATORY/WORKSHOP/CENTRE:', L + 1.5, y + 4.6, { size: 8 });
            para(d.lab_name, x2 + 1.5, y + 1.6, c2 - 3, 5);
            text('DATE:', x3 + 1.5, y + 4.6, { size: 8 });
            text(fmtDmy(item.reported_date), x4 + 1.5, y + 4.6);
        } else {
            text('VENUE:', L + 1.5, y + 4.3, { size: 8 });
            para(item.lab, x2 + 1.5, y + 1.4, c2 - 3, 7);
            text('REF NO:', x3 + 1.5, y + 3.8, { size: 8 });
            text('(for Lab use only)', x3 + 1.5, y + 7.4, { size: 7, style: 'italic' });
            para(d.ref_no, x4 + 1.5, y + 1.4, c4 - 3, 7);
        }
        y += h;
    }

    // Main body: equipment / description on the left, actions on the right
    const top = 44, half = W / 2, xr = L + half;
    const r1 = 38, r2 = 8, r3 = 80, bottom = top + r1 + r2 + r3;
    box(L, top, half, r1); box(xr, top, half, r1);
    box(L, top + r1, 49, r2); box(L + 49, top + r1, half - 49, r2);
    box(L, top + r1 + r2, half, r3); box(xr, top + r1, half, r2 + r3);
    box(L, top, W, bottom - top, { lw: 0.45 });

    text('Details Description on Faulty Equipment: -', L + 1.5, top + 4, { style: 'bold' });
    text('Name of Equipment:', L + 1.5, top + 8.5);
    font(8.5); let lw = doc.getTextWidth('Name of Equipment:') + 3;
    para(item.name, L + 1.5 + lw, top + 5.6, half - lw - 4, 12);
    text('Equipment Serial No / Stock code:', L + 1.5, top + 23);
    font(8.5); lw = doc.getTextWidth('Equipment Serial No / Stock code:') + 3;
    para(item.code, L + 1.5 + lw, top + 20.1, half - lw - 4, 12);

    text('Action to be taken: -', xr + 1.5, top + 4, { style: 'bold' });
    text('Proposed:', xr + 1.5, top + 8, { style: 'bold' });
    font(8.5, 'bold'); lw = doc.getTextWidth('Proposed:') + 1.2;
    text('(by lab officer upon investigation, with assistance from academic staff if necessary)', xr + 1.5 + lw, top + 8, { size: 5.8 });
    text('(for urgent cases, lab officer to escalate to AD or FOET for immediate short-term action)', xr + 1.5, top + 11.2, { size: 5.8 });
    para(d.proposed_action, xr + 4, top + 12.6, half - 8, 18);
    text('*** attached with requisition and repair quotation for external service purpose', xr + 1.5, top + r1 - 2.5, { size: 6.2 });

    text('Date and Time of Incident:', L + 1.5, top + r1 + 5.3, { style: 'bold' });
    const incident = [fmtDmy(d.incident_date), d.incident_time ? `(${fmtTime12(d.incident_time)})` : ''].filter(Boolean).join(' ');
    text(incident, L + 51, top + r1 + 5.3);

    text('Actual action taken by laboratory officer:', xr + 1.5, top + r1 + 4, { style: 'bold' });
    text('(if different to proposed action)', xr + 1.5, top + r1 + 7, { size: 5.8 });
    para(d.actual_action, xr + 4, top + r1 + 9, half - 8, r2 + r3 - 12);

    const descTop = top + r1 + r2;
    text('Description: -', L + 1.5, descTop + 4, { style: 'bold' });
    para(item.problem, L + 4, descTop + 5.6, half - 8, 44);

    const uTop = bottom - 24;
    text('Urgency Level:', L + 3, uTop - 1.5);
    URGENCY_LEVELS.forEach((u, i) => {
        const bx = L + 3 + i * 30;
        box(bx, uTop, 30, 5.5, { lw: 0.6 });
        if (d.urgency === u.value) line(bx + 3, uTop + 5, bx + 27, uTop + 0.8, 0.3);
        text(u.value, bx + 15, uTop + 9, { align: 'center' });
        text(`(${u.hint.replace(/\s/g, '')})`, bx + 15, uTop + 12.6, { align: 'center' });
    });

    // Before / after repair strip
    const sTop = bottom + 4, sw = W / 4;
    box(L, sTop, sw * 2, 5); box(L + sw * 2, sTop, sw * 2, 5);
    text('Before Repair', L + sw, sTop + 3.6, { size: 8, style: 'bold', align: 'center' });
    text('After Repair', L + sw * 3, sTop + 3.6, { size: 8, style: 'bold', align: 'center' });
    ['Reported by', 'Verified by', 'Verified by', 'Approved by'].forEach((t, i) => {
        box(L + sw * i, sTop + 5, sw, 5); box(L + sw * i, sTop + 10, sw, 11);
        text(t, L + sw * i + sw / 2, sTop + 8.6, { size: 8, style: i ? 'bold' : 'normal', align: 'center' });
    });

    /* ----- Page 2: names, signatures, remarks ----- */
    doc.addPage('a4', 'landscape');
    formCode();
    const pTop = 13, nameH = 36, remH = 24;
    const sizes = await Promise.all(SIGN_SLOTS.map(s => (sigs[s.slot] ? imageSize(sigs[s.slot].image) : null)));
    SIGN_SLOTS.forEach((s, i) => {
        const x = L + sw * i, sig = sigs[s.slot];
        box(x, pTop, sw, nameH);
        text('Name & Signature:', x + 1.5, pTop + 4, { size: 8.5 });
        text(`(${s.role})`, x + 1.5, pTop + 7.4, { size: 6.5 });
        if (sig && sizes[i]) {
            const maxW = sw - 14, maxH = 15;
            const k = Math.min(maxW / sizes[i].w, maxH / sizes[i].h);
            const w = sizes[i].w * k, h = sizes[i].h * k;
            doc.addImage(sig.image, 'PNG', x + (sw - w) / 2, pTop + 9 + (maxH - h) / 2, w, h);
        }
        const name = sig ? sig.name : s.slot === 'reporter' ? d.reported_by : '';
        if (name) {
            font(7, 'bold');
            const lines = doc.splitTextToSize(name.toUpperCase(), sw - 6).slice(0, 2);
            doc.text(lines, x + sw / 2, pTop + 27.6 - (lines.length - 1) * 2.6, { align: 'center', lineHeightFactor: 1.2 });
        }
        const date = sig ? isoToDmy(sig.signed_at) : s.slot === 'reporter' ? fmtDmy(item.reported_date) : '';
        text(`Date: ${date}`, x + 1.5, pTop + nameH - 1.6, { size: 8.5 });
    });
    const rTop = pTop + nameH;
    box(L, rTop, sw * 2, remH); box(L + sw * 2, rTop, sw * 2, remH);
    box(L, pTop, W, nameH + remH, { lw: 0.3 });
    text('Remark:', L + 1.5, rTop + 4);
    para(item.remarks, L + 4, rTop + 5.6, sw * 2 - 8, 16);
    text('Remark:', L + sw * 2 + 1.5, rTop + 4);
    para(d.after_remarks, L + sw * 2 + 4, rTop + 5.6, sw * 2 - 8, 11);
    text('***Attached with verification report if applicable***', L + sw * 2 + 1.5, rTop + remH - 2.2);

    doc.setProperties({ title: `Report on Faulty Equipment - ${item.name}`, subject: 'TAR/FOET/LAB/01', creator: 'MechLab' });
    return doc.output('blob');
}

function faultyPdfName(item) {
    const part = v => String(v || '').trim().replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
    return ['Faulty_Report', part(item.lab), part(item.name), part(item.reported_date)].filter(Boolean).join('_') + '.pdf';
}

function downloadUrl(url, name) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

// Makes the PDF from what the server holds (record + signatures) and offers it.
async function faultyPdfReady(id, { download = false } = {}) {
    const item = S.items.find(i => i.id === id);
    if (!item) { toast('Record not found.', 'error'); return; }
    openModal(`<h3>Preparing PDF…</h3><div class="sheet-body">Filling the Report on Faulty Equipment form.</div><div class="progress indeterminate"><div></div></div>`);
    let blob, sigs = {};
    try {
        sigs = await fetchSignatures(id).catch(() => ({}));
        blob = await buildFaultyPdf(item, sigs);
    } catch (err) {
        closeModal(null);
        toast(`Could not make the PDF: ${err.message}`, 'error');
        return;
    }
    const name = faultyPdfName(item);
    const url = URL.createObjectURL(blob);
    if (download) downloadUrl(url, name);
    const file = new File([blob], name, { type: 'application/pdf' });
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
    const signed = Object.keys(sigs).length;
    const choice = await openModal(`
        <div class="pdf-ready">
            <div class="pdf-doc" aria-hidden="true"><span></span><span></span><span></span><b>PDF</b></div>
            <h3>Faulty report PDF ready</h3>
            <div class="sheet-body">${download ? `Saved to your downloads as <strong>${esc(name)}</strong>.<br>` : ''}Report on Faulty Equipment for “${esc(item.name)}” · ${signed ? `${signed} of 4 signed` : 'not signed yet'}.</div>
        </div>
        <div class="sheet-actions wrap">
            <button class="pill pill-ghost" data-act="modal-close" data-value="">Done</button>
            ${canShare ? `<button class="pill pill-tinted" data-act="modal-close" data-value="share">${icon('share')} Share</button>` : ''}
            ${download ? '' : `<button class="pill pill-tinted" data-act="modal-close" data-value="download">${icon('download')} Download</button>`}
            <button class="pill pill-primary" data-act="modal-close" data-value="open">${icon('open')} Open PDF</button>
        </div>`);
    if (choice === 'open') {
        if (!window.open(url, '_blank')) downloadUrl(url, name); // pop-up blocked: download instead
    }
    if (choice === 'download') downloadUrl(url, name);
    if (choice === 'share') navigator.share({ files: [file], title: name }).catch(() => {});
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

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
    printArea($('#print-area').innerHTML);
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
        case 'toggle-dark': toggleDark(el); break;
        case 'faulty-pdf':
            if (S.edit && S.edit.dirty) toast('The PDF shows the saved record. Tap Save first to include your changes.', 'warn');
            faultyPdfReady(el.dataset.id);
            break;
        case 'sign': signSlot(el.dataset.slot); break;
        case 'unsign': unsignSlot(el.dataset.slot); break;
        case 'urgency': {
            const seg = el.closest('.segmented');
            const hidden = seg.previousElementSibling;
            const same = hidden.value === el.dataset.value;
            hidden.value = same ? '' : el.dataset.value; // tap again to clear
            seg.classList.toggle('none', same);
            seg.style.setProperty('--idx', el.dataset.idx);
            seg.querySelectorAll('button').forEach(b => {
                const on = !same && b === el;
                b.classList.toggle('active', on);
                b.setAttribute('aria-checked', on);
            });
            if (S.edit) S.edit.dirty = true;
            break;
        }

        case 'asset-editor':
            go({ screen: 'ASSET_EDITOR' });
            if (!S.assetWorkbook) $('#file-input-workbook').click();
            break;
        case 'asset-open-file':
            if (workbookDirty(S.assetWorkbook) &&
                !await confirmDialog('Open another workbook?', 'Unsaved changes in the current workbook will be discarded unless you save them first.', { okLabel: 'Open another file', danger: true })) break;
            $('#file-input-workbook').click();
            break;
        case 'asset-select-sheet': selectWorkbookSheet(el.dataset.sheet); break;
        case 'asset-select-cell': selectWorkbookCell(el); break;
        case 'asset-apply-cell': commitWorkbookEditorCell(); break;
        case 'asset-save': await saveAssetWorkbook(); break;
        case 'asset-add-tab': await addWorkbookTab(); break;
        case 'asset-add-column': await addWorkbookColumn(); break;
        case 'asset-remove-tab': await removeWorkbookTab(); break;
        case 'asset-to-mechlab': await workbookToMechLab(); break;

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
    if (key === 'tab-type') {
        const t = WORKBOOK_TAB_TEMPLATES[e.target.value];
        $('#tab-name').value = t ? t.name : '';
        $('#tab-fill-field').classList.toggle('hidden', !t);
        if (!t) $('#tab-name').focus();
    }
    if ((e.target.dataset.field || e.target.dataset.detail) && S.edit) S.edit.dirty = true;
});

document.addEventListener('submit', e => {
    const form = e.target.dataset.form;
    if (!form) return;
    e.preventDefault();
    if (form === 'login') submitLogin();
    if (form === 'item') saveItem();
    if (form === 'prompt') closeModal($('#prompt-input').value);
    if (form === 'sign') submitSignature();
    if (form === 'add-tab') closeModal({ type: $('#tab-type').value, fill: $('#tab-fill').value, name: $('#tab-name').value.trim() });
});

$('#file-input-img').addEventListener('change', handleImagePicked);
$('#camera-input-img').addEventListener('change', handleImagePicked);
$('#file-input-import').addEventListener('change', handleImportFile);
$('#file-input-workbook').addEventListener('change', handleAssetWorkbookPicked);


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
        if ((S.edit && S.edit.dirty) || workbookDirty(S.assetWorkbook)) return; // keep unsaved work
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
