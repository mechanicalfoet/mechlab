'use strict';

/* =====================================================================
   MechLab: Mechanical Lab Inventory (client)
   Data lives in Cloudflare D1 behind /api; every signed-in user sees
   the same records. No inline handlers: all clicks go through data-act.
   ===================================================================== */

const APP_VERSION = '7.0.0';
const CHUNK_SIZE = 300;          // rows per import request
const AUTO_SYNC_MS = 60_000;     // refresh shared data this often while visible

const MODULES = {
    equipment: {
        key: 'equipment', label: 'Equipment List', short: 'Equipment', icon: '⚙️', accent: 'green',
        desc: 'Lab equipment & apparatus', addLabel: '＋ Add Equipment', requireCode: true,
        fields: [
            { key: 'code', label: '📦 Stock List Number / Equipment Code', ph: 'e.g. ST/P103/2010/E001', required: true, max: 120 },
            { key: 'name', label: '⚙ Equipment Name', ph: 'e.g. Governors Apparatus', required: true, max: 300 },
            { key: 'po_no', label: '📄 Purchase Order No', ph: 'e.g. 56868A', max: 120 },
        ],
    },
    teaching: {
        key: 'teaching', label: 'Teaching Materials', short: 'Teaching', icon: '📚', accent: 'purple',
        desc: 'Teaching materials to order', addLabel: '＋ Add Teaching Material Order',
        fields: [
            { key: 'name', label: '📚 Teaching Material Item Name', ph: 'e.g. Marker Pen / Dust Bin', required: true, max: 300 },
            { key: 'qty_unit', label: '🔢 Quantity / Unit', ph: 'e.g. 5 boxes / 2 units', required: true, max: 120 },
            { key: 'remarks', label: '📝 Additional Remarks', ph: 'Enter additional remarks', type: 'textarea', max: 2000 },
        ],
    },
    faulty: {
        key: 'faulty', label: 'Faulty / Repair', short: 'Faulty', icon: '🔧', accent: 'orange',
        desc: 'Report & track issues', addLabel: '＋ Add Faulty Report',
        statuses: ['Pending Repair', 'Repaired', 'Returned'],
        fields: [
            { key: 'code', label: '📦 Stock List Number / Equipment Code', ph: 'e.g. ST/P103/2015/E001', max: 120 },
            { key: 'name', label: '⚙ Equipment Name', ph: 'e.g. Lathe Machine', required: true, max: 300 },
            { key: 'problem', label: '🔧 Problem Description', ph: 'e.g. Abnormal motor noise', type: 'textarea', max: 1000 },
            { key: 'reported_date', label: '📅 Reported Date', type: 'date' },
            { key: 'status', label: '📌 Repair Status', type: 'status' },
            { key: 'remarks', label: '📝 Additional Remarks', ph: 'Enter repair action details', type: 'textarea', max: 2000 },
        ],
    },
    writeoff: {
        key: 'writeoff', label: 'Asset Write Off', short: 'Write Off', icon: '🗑️', accent: 'red',
        desc: 'List & disposal status', addLabel: '＋ Add Write Off Proposal', requireCode: true,
        statuses: ['Pending', 'Approved', 'Not Approved'],
        fields: [
            { key: 'code', label: '📦 Stock List Number / Asset Code', ph: 'e.g. AST-001', required: true, max: 120 },
            { key: 'name', label: '⚙ Equipment / Asset Name', ph: 'e.g. Hydraulic Pump', required: true, max: 300 },
            { key: 'reason', label: '🗑 Reason for Write Off', ph: 'e.g. Beyond economic repair', type: 'textarea', max: 1000 },
            { key: 'status', label: '📌 Write Off Status', type: 'status' },
            { key: 'remarks', label: '📝 Additional Remarks', ph: 'Enter disposal approval notes', type: 'textarea', max: 2000 },
        ],
    },
};
const MODULE_KEYS = Object.keys(MODULES);
const CATEGORY_TO_MODULE = {
    'Equipment List': 'equipment', 'Teaching Materials': 'teaching', 'Faulty Report': 'faulty', 'Asset Write Off': 'writeoff',
};

const STATUS_BADGE = {
    'Pending Repair': 'orange', 'Repaired': 'green', 'Returned': 'blue',
    'Pending': 'orange', 'Approved': 'green', 'Not Approved': 'red',
};
const ACTION_BADGE = {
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
    list: { q: '', status: 'all', sort: 'name', selected: new Set() },
    search: { q: '' },
    logFilter: { lab: 'all', category: 'all', q: '' },
    edit: null,
    offline: false,
    lastSync: 0,
    syncing: false,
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
        if (res.status === 401 && path !== '/api/login') {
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

/* ---------------- Navigation (Android back button works) ---------------- */

function go(next) {
    S.stack.push(next);
    history.pushState({ d: S.stack.length }, '');
    onEnterView();
    render();
    window.scrollTo(0, 0);
}

function back() {
    if (S.stack.length > 1) history.back();
}

window.addEventListener('popstate', e => {
    const depth = (e.state && e.state.d) || 1;
    if (depth < S.stack.length) {
        S.stack.length = Math.max(depth, 1);
        closeModal(null);
        onEnterView();
        render();
        window.scrollTo(0, 0);
    } else if (depth > S.stack.length) {
        // Forward navigation has no view to show: return to where we were.
        history.go(S.stack.length - depth);
    }
});

function goTab(tab) {
    const extra = S.stack.length - 1;
    if (tab === 'HOME') {
        if (extra > 0) history.go(-extra);
        else render();
        return;
    }
    if (view().screen === tab) return;
    // Tabs sit directly on top of the dashboard.
    if (extra > 0) {
        const onPop = () => {
            window.removeEventListener('popstate', onPop);
            setTimeout(() => go({ screen: tab }), 0);
        };
        window.addEventListener('popstate', onPop);
        history.go(-extra);
    } else {
        go({ screen: tab });
    }
}

// Reset per-screen state whenever a screen becomes visible.
function onEnterView() {
    const v = view();
    if (v.screen === 'LIST') {
        if (S.list.module !== v.module || S.list.lab !== S.currentLab) {
            S.list = { module: v.module, lab: S.currentLab, q: '', status: 'all', sort: S.list.sort || 'name', selected: new Set() };
        }
        S.list.selected = new Set();
    }
    if (v.screen === 'EDIT') {
        // Fresh state on every visit, so an image picked for one item never leaks into another.
        S.edit = { module: v.module, id: v.id || null, image: undefined, dirty: false };
    } else {
        S.edit = null;
    }
    if (v.screen === 'LOGS') loadLogs();
}

/* ---------------- Toast & modal ---------------- */

function toast(msg, type = '') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('#toast-root').appendChild(el);
    setTimeout(() => el.remove(), type === 'error' ? 5000 : 2800);
}

let modalResolve = null;

function openModal(html, { onOpen } = {}) {
    closeModal(null);
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop" data-act="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
    if (onOpen) onOpen(root);
    return new Promise(resolve => { modalResolve = resolve; });
}

function closeModal(value) {
    const root = $('#modal-root');
    if (root) root.innerHTML = '';
    if (modalResolve) {
        const r = modalResolve;
        modalResolve = null;
        r(value);
    }
}

function confirmDialog(title, message, { okLabel = 'Confirm', danger = false } = {}) {
    return openModal(`
        <h3>${esc(title)}</h3>
        <div class="modal-body">${esc(message)}</div>
        <div class="modal-actions">
            <button class="btn btn-outline" data-act="modal-close" data-value="0">Cancel</button>
            <button class="btn ${danger ? 'btn-red' : 'btn-blue'}" data-act="modal-close" data-value="1">${esc(okLabel)}</button>
        </div>`).then(v => v === '1');
}

function promptDialog(title, label, { placeholder = '', okLabel = 'Save', value = '' } = {}) {
    return openModal(`
        <h3>${esc(title)}</h3>
        <form data-form="prompt">
            <label class="field-label" for="prompt-input">${esc(label)}</label>
            <input type="text" id="prompt-input" placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off">
            <div class="modal-actions">
                <button type="button" class="btn btn-outline" data-act="modal-close" data-value="">Cancel</button>
                <button type="submit" class="btn btn-green">${esc(okLabel)}</button>
            </div>
        </form>`, { onOpen: root => setTimeout(() => $('#prompt-input', root).focus(), 50) });
}

/* ---------------- Rendering ---------------- */

function render() {
    if (!S.me) return renderLogin();
    const v = view();
    const content = $('#app-content');
    $('#tab-bar').classList.remove('hidden');
    $('#sync-btn').classList.remove('hidden');
    $('#back-btn').classList.toggle('hidden', S.stack.length <= 1);
    $('#header-title').textContent = screenTitle(v);

    const tab = ['SEARCH', 'MORE', 'LOGS'].includes(v.screen) ? (v.screen === 'LOGS' ? 'MORE' : v.screen) : 'HOME';
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));

    switch (v.screen) {
        case 'HOME': content.innerHTML = renderHome(); break;
        case 'LIST': content.innerHTML = renderList(v.module); renderListItems(); break;
        case 'EDIT': content.innerHTML = renderEdit(v.module, v.id); break;
        case 'SEARCH': content.innerHTML = renderSearch(); renderSearchResults(); break;
        case 'MORE': content.innerHTML = renderMore(); break;
        case 'LOGS': content.innerHTML = renderLogs(); renderLogItems(); break;
        default: content.innerHTML = renderHome();
    }
}

function screenTitle(v) {
    const m = MODULES[v.module];
    switch (v.screen) {
        case 'HOME': return 'Mechanical Lab';
        case 'LIST': return `${m.label} · ${S.currentLab}`;
        case 'EDIT': {
            const item = v.id && S.items.find(i => i.id === v.id);
            return item ? `Edit ${m.short} · ${item.lab}` : `Add ${m.short} · ${S.currentLab}`;
        }
        case 'SEARCH': return 'Search All Labs';
        case 'MORE': return 'More Options';
        case 'LOGS': return 'Activity Logs';
        default: return 'Mechanical Lab';
    }
}

/* ---------- Login ---------- */

function renderLogin(message = '') {
    $('#tab-bar').classList.add('hidden');
    $('#sync-btn').classList.add('hidden');
    $('#back-btn').classList.add('hidden');
    $('#header-title').textContent = 'Mechanical Lab';
    const savedName = localStorage.getItem('ml.name') || '';
    $('#app-content').innerHTML = `
        <div class="login-wrap">
            <div class="card">
                <img src="/icons/icon-192.png" alt="" class="login-logo">
                <h2>MechLab Inventory</h2>
                <p class="muted">Sign in to manage lab equipment, teaching materials, repairs and write-offs.</p>
                <form data-form="login">
                    <label class="field-label" for="login-name">Your name</label>
                    <input type="text" id="login-name" autocomplete="name" placeholder="e.g. Aminah" value="${esc(savedName)}" maxlength="40" required>
                    <label class="field-label" for="login-password">Team password</label>
                    <input type="password" id="login-password" autocomplete="current-password" required>
                    <div class="form-error" id="login-error">${esc(message)}</div>
                    <button type="submit" class="btn btn-blue" id="login-submit">Sign in</button>
                </form>
            </div>
            <p class="muted text-center">Your name is recorded in the activity log for every change you make.</p>
        </div>`;
    setTimeout(() => $(savedName ? '#login-password' : '#login-name')?.focus(), 50);
}

async function submitLogin() {
    const name = $('#login-name').value.trim();
    const password = $('#login-password').value;
    const errEl = $('#login-error');
    const btn = $('#login-submit');
    if (!name) { errEl.textContent = 'Please enter your name.'; return; }
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
        S.me = await api('POST', '/api/login', { name, password });
        localStorage.setItem('ml.name', name);
        await startApp();
    } catch (e) {
        errEl.textContent = e.message;
        btn.disabled = false;
        btn.textContent = 'Sign in';
    }
}

async function logout() {
    if (!await confirmDialog('Sign out?', 'You will need the team password to sign in again.', { okLabel: 'Sign out' })) return;
    try { await api('POST', '/api/logout', {}); } catch { /* signing out locally anyway */ }
    S.me = null;
    S.items = [];
    S.labs = [];
    localStorage.removeItem('ml.snapshot');
    S.stack = [{ screen: 'HOME' }];
    history.replaceState({ d: 1 }, '');
    renderLogin();
}

/* ---------- Dashboard ---------- */

function itemsFor(lab, module) {
    return S.items.filter(i => i.lab === lab && (!module || i.module === module));
}

function renderHome() {
    const labs = S.labs.map(l => l.code);
    const lab = S.currentLab;
    const isAdmin = S.me.role === 'admin';

    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

    const tiles = MODULE_KEYS.map(k => {
        const m = MODULES[k];
        const list = itemsFor(lab, k);
        let sub = esc(m.desc);
        if (k === 'faulty') {
            const pending = list.filter(i => i.status === 'Pending Repair').length;
            sub = pending ? `<strong>${pending}</strong> pending repair` : 'No pending repairs';
        } else if (k === 'writeoff') {
            const pending = list.filter(i => i.status === 'Pending').length;
            sub = pending ? `<strong>${pending}</strong> awaiting approval` : 'Nothing awaiting approval';
        }
        return `
            <button class="tile accent-${m.accent}" data-act="open-list" data-module="${k}">
                <div class="tile-icon">${m.icon}</div>
                <div class="tile-count">${list.length}</div>
                <div class="tile-label">${esc(m.label)}</div>
                <div class="tile-sub">${sub}</div>
            </button>`;
    }).join('');

    const totalEq = S.items.filter(i => i.module === 'equipment').length;
    const totalRepair = S.items.filter(i => i.module === 'faulty' && i.status === 'Pending Repair').length;
    const totalWo = S.items.filter(i => i.module === 'writeoff' && i.status === 'Pending').length;

    return `
        <div class="hello">
            <h2>${greet}, ${esc(S.me.name)} 👋</h2>
            <p id="clock-display">${esc(new Date().toLocaleString())}</p>
        </div>

        <div class="card lab-picker">
            <label class="field-label" for="lab-select" style="margin-top:0">📍 Active Lab Location</label>
            <div class="row">
                <select id="lab-select" class="grow" data-change="lab-switch" ${labs.length ? '' : 'disabled'}>
                    ${labs.length ? labs.map(l => `<option value="${esc(l)}" ${l === lab ? 'selected' : ''}>${esc(l)} (${itemsFor(l).length})</option>`).join('')
                                  : '<option value="">No lab location yet</option>'}
                </select>
                <button class="btn btn-sm btn-green" data-act="add-lab">＋ Add</button>
                ${lab && isAdmin ? `<button class="btn btn-sm btn-red" data-act="delete-lab" aria-label="Delete lab">🗑</button>` : ''}
            </div>
            ${labs.length ? '' : '<p class="field-hint">Add a lab location (e.g. N101A), or import an Excel file from More → Import.</p>'}
        </div>

        ${lab ? `<div class="section-title">${esc(lab)} at a glance</div><div class="tile-grid">${tiles}</div>` : ''}

        <div class="section-title">All labs</div>
        <div class="card">
            <div class="summary-row">
                <div><div class="num">${labs.length}</div><div class="lbl">Lab locations</div></div>
                <div><div class="num">${totalEq}</div><div class="lbl">Equipment</div></div>
                <div><div class="num" style="color:var(--orange)">${totalRepair + totalWo}</div><div class="lbl">Pending actions</div></div>
            </div>
            <button class="btn btn-outline" data-act="tab" data-tab="SEARCH">🔍 Search every lab</button>
        </div>
        <p class="muted text-center" id="sync-status">Synced ${esc(timeAgo(S.lastSync))}${S.offline ? ' · offline' : ''}</p>`;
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
        render();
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
        render();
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
        <div class="toolbar-row"><div class="chips">
            <button class="chip ${S.list.status === 'all' ? 'active' : ''}" data-act="status-filter" data-status="all">All (${all.length})</button>
            ${m.statuses.map(s => `<button class="chip ${S.list.status === s ? 'active' : ''}" data-act="status-filter" data-status="${esc(s)}">${esc(s)} (${all.filter(i => i.status === s).length})</button>`).join('')}
        </div></div>` : '';

    const sorts = [['name', 'Name A–Z'], ['code', 'Code'], ['updated', 'Recently updated']];
    if (module === 'faulty') sorts.push(['date', 'Reported date']);

    return `
        <div class="toolbar">
            <div class="search-box">
                <input type="search" id="list-search" data-input="list-search" placeholder="Search ${esc(m.short.toLowerCase())} by name, code, remarks…" value="${esc(S.list.q)}" autocomplete="off">
            </div>
            ${chips}
            <div class="toolbar-row">
                <span class="muted grow">${all.length} record(s) in ${esc(S.currentLab)}</span>
                <select data-change="list-sort" aria-label="Sort">
                    ${sorts.map(([v, l]) => `<option value="${v}" ${S.list.sort === v ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
            </div>
        </div>
        <div id="select-bar-wrap"></div>
        <div id="items-list"></div>
        <div class="fab-wrap"><button class="btn btn-${m.accent}" data-act="new-item" data-module="${module}">${esc(m.addLabel)}</button></div>`;
}

function itemCardHtml(item, { showLab = false, selectable = true } = {}) {
    const m = MODULES[item.module];
    const meta = [];
    if (showLab) meta.push(`📍 ${esc(item.lab)} · ${esc(m.short)}`);
    if (item.code) meta.push(esc(item.code));
    if (item.module === 'equipment' && item.po_no) meta.push(`PO ${esc(item.po_no)}`);
    if (item.module === 'teaching' && item.qty_unit) meta.push(`Qty: ${esc(item.qty_unit)}`);
    if (item.module === 'faulty' && item.reported_date) meta.push(`Reported ${esc(fmtDate(item.reported_date))}`);
    const detail = item.module === 'faulty' ? item.problem : item.module === 'writeoff' ? item.reason : '';

    const thumb = item.has_image
        ? `<img class="item-thumb" loading="lazy" alt="" src="/api/images/${encodeURIComponent(item.id)}/thumb?v=${item.version}">`
        : `<div class="item-thumb-empty">${m.icon}</div>`;
    const selected = S.list.selected.has(item.id);

    return `
        <div class="item-card accent-${m.accent} ${selected ? 'selected' : ''}" data-act="open-item" data-id="${esc(item.id)}">
            ${selectable ? `<input type="checkbox" data-act="toggle-select" data-id="${esc(item.id)}" ${selected ? 'checked' : ''} aria-label="Select">` : ''}
            ${thumb}
            <div class="item-info">
                <div class="item-name">${esc(item.name)}</div>
                ${meta.length ? `<div class="item-meta">${meta.join(' · ')}</div>` : ''}
                ${detail ? `<div class="item-meta">${esc(detail.length > 90 ? detail.slice(0, 90) + '…' : detail)}</div>` : ''}
                ${item.status ? `<div class="item-tags"><span class="badge badge-${STATUS_BADGE[item.status] || 'grey'}">${esc(item.status)}</span></div>` : ''}
            </div>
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

    const allSelected = items.length > 0 && items.every(i => sel.has(i.id));
    $('#select-bar-wrap').innerHTML = items.length ? `
        <div class="select-bar">
            <label><input type="checkbox" data-act="select-all" ${allSelected ? 'checked' : ''}> Select all (${sel.size}/${items.length})</label>
            ${sel.size ? `<button class="btn btn-sm btn-red" data-act="bulk-delete">🗑 Delete ${sel.size}</button>` : ''}
        </div>` : '';

    const m = MODULES[S.list.module];
    if (!items.length) {
        const filtered = S.list.q || S.list.status !== 'all';
        wrap.innerHTML = `
            <div class="empty-state">
                <div class="big">${filtered ? '🔍' : m.icon}</div>
                <p>${filtered ? 'No records match your search.' : `No ${esc(m.label.toLowerCase())} records in ${esc(S.currentLab)} yet.`}</p>
            </div>`;
        return;
    }
    wrap.innerHTML = items.map(i => itemCardHtml(i)).join('');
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
        saveSnapshot();
        toast(`Deleted ${r.deleted} item(s).`, 'success');
        renderListItems();
    } catch (e) {
        toast(e.message, 'error');
    }
}

/* ---------- Global search ---------- */

function renderSearch() {
    return `
        <div class="toolbar">
            <div class="search-box">
                <input type="search" id="global-search" data-input="global-search" placeholder="Search every lab and module…" value="${esc(S.search.q)}" autocomplete="off">
            </div>
        </div>
        <div id="search-results"></div>`;
}

function renderSearchResults() {
    const wrap = $('#search-results');
    if (!wrap) return;
    const q = S.search.q.trim();
    if (!q) {
        wrap.innerHTML = `<div class="empty-state"><div class="big">🔍</div><p>Type a name, stock code, PO number or remark to search all ${S.items.length} records.</p></div>`;
        return;
    }
    const results = sortItems(S.items.filter(i => matches(i, q)), 'name');
    if (!results.length) {
        wrap.innerHTML = `<div class="empty-state"><div class="big">🤷</div><p>No records match “${esc(q)}”.</p></div>`;
        return;
    }
    const shown = results.slice(0, 200);
    wrap.innerHTML = `<p class="result-count">${results.length} result(s)${results.length > shown.length ? ', showing the first 200' : ''}</p>` +
        shown.map(i => itemCardHtml(i, { showLab: true, selectable: false })).join('');
}

/* ---------- Edit ---------- */

function renderEdit(module, id) {
    const m = MODULES[module];
    const item = id ? S.items.find(i => i.id === id) : null;
    if (id && !item) {
        return `<div class="empty-state"><div class="big">❓</div><p>This record no longer exists. It may have been deleted by someone else.</p></div>`;
    }
    const lab = item ? item.lab : S.currentLab;

    const fields = m.fields.map(f => {
        const value = item ? (item[f.key] ?? '') : (f.key === 'reported_date' ? todayYmd() : '');
        const id = `f-${f.key}`;
        const label = `<label class="field-label" for="${id}">${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>`;
        if (f.type === 'textarea') {
            return `${label}<textarea id="${id}" data-field="${f.key}" placeholder="${esc(f.ph || '')}" maxlength="${f.max}">${esc(value)}</textarea>`;
        }
        if (f.type === 'date') {
            return `${label}<input type="date" id="${id}" data-field="${f.key}" value="${esc(value)}">`;
        }
        if (f.type === 'status') {
            const current = value || m.statuses[0];
            return `${label}<select id="${id}" data-field="${f.key}">${m.statuses.map(s => `<option value="${esc(s)}" ${s === current ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
        }
        const extra = f.key === 'code' ? 'data-input="code-check"' : '';
        return `${label}<input type="text" id="${id}" data-field="${f.key}" placeholder="${esc(f.ph || '')}" value="${esc(value)}" maxlength="${f.max}" ${extra}>
                ${f.key === 'code' ? '<div class="field-warn" id="code-warn"></div>' : ''}`;
    }).join('');

    const labOptions = S.labs.map(l => `<option value="${esc(l.code)}" ${l.code === lab ? 'selected' : ''}>${esc(l.code)}</option>`).join('');

    return `
        <div class="card">
            <div class="image-box" id="image-box" data-act="view-image">${imageBoxInner(item)}</div>
            <div class="image-actions">
                <button class="btn btn-blue" data-act="pick-camera">📸 Camera</button>
                <button class="btn btn-purple" data-act="pick-gallery">🖼 Gallery</button>
                <button class="btn btn-outline" data-act="remove-image">🗑 Remove</button>
            </div>
        </div>
        <form class="card" data-form="item" novalidate>
            ${fields}
            <label class="field-label" for="f-lab">📍 Location / Room${item ? ' (change to transfer)' : ''}</label>
            <select id="f-lab" data-field="lab">${labOptions}</select>
            <button type="submit" class="btn btn-green" id="save-btn">💾 ${item ? 'Save Changes' : 'Save'}</button>
            ${item ? `<button type="button" class="btn btn-outline" data-act="delete-item" style="color:var(--red)">🗑 Delete this record</button>` : ''}
            ${item ? `<p class="meta-line">Last updated ${esc(fmtDateTime(item.updated_at))}${item.updated_by ? ' by ' + esc(item.updated_by) : ''}</p>` : ''}
        </form>`;
}

function currentImageUrl(item) {
    const e = S.edit;
    if (e && e.image) return e.image.full;
    if (e && e.image === null) return null;
    if (item && item.has_image) return `/api/images/${encodeURIComponent(item.id)}/full?v=${item.version}`;
    return null;
}

function imageBoxInner(item) {
    const url = currentImageUrl(item);
    return url
        ? `<img src="${esc(url)}" alt="Item photo">`
        : `<div class="placeholder"><span class="big">📷</span>No photo yet. Tap Camera or Gallery to add one.</div>`;
}

function refreshImageBox() {
    const item = S.edit && S.edit.id ? S.items.find(i => i.id === S.edit.id) : null;
    const box = $('#image-box');
    if (box) box.innerHTML = imageBoxInner(item);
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
        toast('Processing photo…');
        S.edit.image = await compressImage(file);
        S.edit.dirty = true;
        refreshImageBox();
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
    warn.textContent = dup ? `⚠ This code is already used by “${dup.name}” in ${dup.lab}.` : '';
}

async function saveItem() {
    const e = S.edit;
    if (!e) return;
    const m = MODULES[e.module];
    const data = { module: e.module };
    document.querySelectorAll('[data-field]').forEach(el => { data[el.dataset.field] = el.value.trim(); });

    const missing = m.fields.filter(f => f.required && !data[f.key]);
    if (missing.length) {
        toast(`Please fill in: ${missing.map(f => f.label.replace(/^\S+\s/, '')).join(', ')}`, 'error');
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
        else toast('Saved.', 'success');
        back();
    } catch (err) {
        btn.disabled = false;
        btn.textContent = existing ? '💾 Save Changes' : '💾 Save';
        if (err.status === 409 || err.status === 404) {
            await openModal(`<h3>Could not save</h3><div class="modal-body">${esc(err.message)}</div>
                <div class="modal-actions"><button class="btn btn-blue" data-act="modal-close" data-value="1">Reload latest data</button></div>`);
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

/* ---------- More ---------- */

function renderMore() {
    const isAdmin = S.me.role === 'admin';
    const theme = localStorage.getItem('ml.theme') || 'system';
    return `
        <div class="card">
            <h2>👤 Account</h2>
            <div class="kv"><span>Signed in as</span><strong>${esc(S.me.name)}</strong></div>
            <div class="kv"><span>Role</span><span class="badge ${isAdmin ? 'badge-purple' : 'badge-grey'}">${isAdmin ? 'Admin' : 'Staff'}</span></div>
            <button class="btn btn-outline" data-act="logout">Sign out</button>
        </div>

        <div class="card">
            <h2>🎨 Appearance</h2>
            <div class="segmented">
                ${['system', 'light', 'dark'].map(t => `<button data-act="theme" data-theme="${t}" class="${theme === t ? 'active' : ''}">${t === 'system' ? 'Auto' : t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
            </div>
        </div>

        <div class="card">
            <h2>📁 Data Management</h2>
            <p>Import inventory files (.xlsx, .xls, .csv): TAR UMT asset stock lists, or files exported from this app.</p>
            <button class="btn btn-green" data-act="import" data-mode="append">📂 Import File (Add to Existing Data)</button>
            ${isAdmin ? `<button class="btn btn-orange" data-act="import" data-mode="overwrite">🆕 Import File (Replace All Data)</button>` : ''}
            <button class="btn btn-blue" data-act="export">💾 Export All Records (.xlsx)</button>
            <button class="btn btn-navy" data-act="print" ${S.currentLab ? '' : 'disabled'}>🖨 Print / PDF Report${S.currentLab ? ' · ' + esc(S.currentLab) : ''}</button>
        </div>

        <div class="card">
            <h2>📜 History</h2>
            <p>See who added, changed, transferred or deleted records.</p>
            <button class="btn btn-purple" data-act="open-logs">View Activity Logs</button>
        </div>

        <div class="card">
            <h2>ℹ️ About</h2>
            <div class="kv"><span>Version</span><span>${APP_VERSION}</span></div>
            <div class="kv"><span>Records</span><span>${S.items.length} in ${S.labs.length} lab(s)</span></div>
            <div class="kv"><span>Last synced</span><span>${esc(timeAgo(S.lastSync))}</span></div>
        </div>`;
}

function applyTheme() {
    const t = localStorage.getItem('ml.theme') || 'system';
    const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/* ---------- Logs ---------- */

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
    if (S.logs === null) return `<div class="loading-screen"><div class="spinner"></div><p>Loading activity logs…</p></div>`;
    const labs = [...new Set(S.logs.map(l => l.lab).filter(Boolean))].sort();
    const cats = [...new Set(S.logs.map(l => l.category).filter(Boolean))].sort();
    const f = S.logFilter;
    return `
        <div class="toolbar">
            <div class="search-box"><input type="search" data-input="log-search" placeholder="Search logs by text or name…" value="${esc(f.q)}"></div>
            <div class="toolbar-row">
                <select data-change="log-lab" aria-label="Lab"><option value="all">All labs</option>${labs.map(l => `<option ${f.lab === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
                <select data-change="log-cat" aria-label="Category"><option value="all">All categories</option>${cats.map(c => `<option ${f.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
                <button class="btn btn-sm btn-blue" data-act="export-logs">Export</button>
            </div>
        </div>
        <div id="log-list"></div>`;
}

function renderLogItems() {
    const wrap = $('#log-list');
    if (!wrap) return;
    const logs = filteredLogs();
    if (!logs.length) {
        wrap.innerHTML = `<div class="empty-state"><div class="big">📜</div><p>No activity logs found.</p></div>`;
        return;
    }
    const shown = logs.slice(0, 300);
    wrap.innerHTML = `<p class="result-count">${logs.length} entr${logs.length === 1 ? 'y' : 'ies'}${logs.length > 300 ? ', showing the latest 300 (export for all)' : ''}</p>` +
        shown.map(l => `
            <div class="card log-card">
                <div class="log-head"><span>${esc(fmtDateTime(l.ts))}</span><span>👤 ${esc(l.user || '-')}</span></div>
                <div class="log-details">${esc(l.details)}</div>
                <div class="log-tags">
                    <span class="badge badge-${ACTION_BADGE[l.action] || 'grey'}">${esc(l.action)}</span>
                    ${l.lab ? `<span class="badge badge-grey">📍 ${esc(l.lab)}</span>` : ''}
                    ${l.category ? `<span class="badge badge-grey">${esc(l.category)}</span>` : ''}
                </div>
            </div>`).join('');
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
            { okLabel: 'Choose file & replace', danger: true });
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

    openModal(`<h3>Importing…</h3><div class="modal-body" id="import-status">Uploading 0 / ${rows.length}</div>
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
        render();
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
    const n = (list) => list.map((x, i) => [i + 1, ...x]);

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

/* ---------------- Events ---------------- */

document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;

    // Let checkbox clicks inside a card toggle selection without opening the card.
    if (act === 'toggle-select') {
        e.stopPropagation();
        const id = el.dataset.id;
        if (el.checked) S.list.selected.add(id); else S.list.selected.delete(id);
        renderListItems();
        return;
    }

    switch (act) {
        case 'back': back(); break;
        case 'tab': goTab(el.dataset.tab); break;
        case 'refresh': await loadData(); if (!S.edit) render(); else toast('Data refreshed.'); break;
        case 'install': installPWA(); break;
        case 'hide-install': $('#pwa-install-banner').classList.add('hidden'); sessionStorage.setItem('ml.hideInstall', '1'); break;

        case 'modal-backdrop': if (e.target === el) closeModal(null); break;
        case 'modal-close': closeModal(el.dataset.value); break;

        case 'add-lab': addLab(); break;
        case 'delete-lab': deleteLab(); break;
        case 'open-list':
            if (!S.currentLab) { toast('Please add or select a lab location first.', 'warn'); break; }
            go({ screen: 'LIST', module: el.dataset.module });
            break;

        case 'status-filter': S.list.status = el.dataset.status; S.list.selected.clear(); render(); break;
        case 'select-all': {
            const items = filteredListItems();
            S.list.selected = el.checked ? new Set(items.map(i => i.id)) : new Set();
            renderListItems();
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
            if (S.edit) { S.edit.image = null; S.edit.dirty = true; refreshImageBox(); }
            break;
        case 'view-image': {
            const item = S.edit && S.edit.id ? S.items.find(i => i.id === S.edit.id) : null;
            const url = currentImageUrl(item);
            if (url) openModal(`<img class="full-image" src="${esc(url)}" alt=""><div class="modal-actions"><button class="btn btn-outline" data-act="modal-close">Close</button></div>`);
            else $('#file-input-img').click();
            break;
        }
        case 'delete-item': deleteItem(); break;

        case 'logout': logout(); break;
        case 'theme':
            localStorage.setItem('ml.theme', el.dataset.theme);
            applyTheme();
            render();
            break;
        case 'import': startImport(el.dataset.mode); break;
        case 'export': exportAll(); break;
        case 'print': printReport(); break;
        case 'open-logs': go({ screen: 'LOGS' }); break;
        case 'export-logs': exportLogs(); break;
    }
});

document.addEventListener('input', e => {
    const key = e.target.dataset.input;
    if (!key) return;
    if (key === 'list-search') { S.list.q = e.target.value; renderListItems(); }
    if (key === 'global-search') { S.search.q = e.target.value; renderSearchResults(); }
    if (key === 'log-search') { S.logFilter.q = e.target.value; renderLogItems(); }
    if (key === 'code-check') updateCodeWarning();
});

document.addEventListener('change', e => {
    const key = e.target.dataset.change;
    if (key === 'lab-switch') { setCurrentLab(e.target.value); render(); }
    if (key === 'list-sort') { S.list.sort = e.target.value; renderListItems(); }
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

document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal(null);
});

$('#file-input-img').addEventListener('change', handleImagePicked);
$('#camera-input-img').addEventListener('change', handleImagePicked);
$('#file-input-import').addEventListener('change', handleImportFile);

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Keep the dashboard clock ticking and pick up other staff's changes.
setInterval(() => {
    const clock = $('#clock-display');
    if (clock) clock.textContent = new Date().toLocaleString();
    const sync = $('#sync-status');
    if (sync) sync.textContent = `Synced ${timeAgo(S.lastSync)}${S.offline ? ' · offline' : ''}`;
}, 1000);

async function backgroundSync() {
    if (!S.me || document.hidden || S.syncing) return;
    if (Date.now() - S.lastSync < AUTO_SYNC_MS) return;
    await loadData({ silent: true });
    // Never redraw a form the user is typing in, or a list they are selecting from.
    const v = view();
    if (v.screen === 'HOME' || v.screen === 'MORE' || (v.screen === 'LIST' && !S.list.selected.size)) {
        if (v.screen === 'LIST') renderListItems(); else render();
    }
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
        if (S.edit && S.edit.dirty) return; // do not lose a form being filled in
        reloaded = true;
        location.reload();
    });
}

/* ---------------- Start ---------------- */

async function startApp() {
    S.stack = [{ screen: 'HOME' }];
    history.replaceState({ d: 1 }, '');
    $('#app-content').innerHTML = '<div class="loading-screen"><div class="spinner"></div><p>Loading inventory…</p></div>';
    await loadData();
    render();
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
        if (e.status !== 401) renderLogin(e.network ? 'No internet connection.' : e.message);
        else renderLogin();
        return;
    }
    await startApp();
})();
