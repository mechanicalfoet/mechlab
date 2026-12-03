// MechLab API: Cloudflare Pages Function serving every /api/* route.
//
// Bindings and secrets (set them in the Cloudflare dashboard, or .dev.vars locally):
//   DB              D1 database binding
//   APP_PASSWORD    team password every staff member signs in with
//   ADMIN_PASSWORD  optional; signs in as admin. When set, only admins may delete a lab
//                   or overwrite all data. When not set, every signed-in user is admin.
//   SESSION_SECRET  long random string used to sign session cookies

const MODULES = {
    equipment: { category: 'Equipment List', requireCode: true, statuses: null },
    teaching: { category: 'Teaching Materials', requireCode: false, statuses: null },
    faulty: { category: 'Faulty Report', requireCode: false, statuses: ['Pending Repair', 'Repaired', 'Returned'] },
    writeoff: { category: 'Asset Write Off', requireCode: true, statuses: ['Pending', 'Approved', 'Not Approved'] },
};

const TEXT_FIELDS = {
    code: 120, name: 300, po_no: 120, qty_unit: 120, problem: 1000,
    reported_date: 10, status: 40, reason: 1000, remarks: 2000,
};

// Faulty report form fields kept in items.details (JSON). Anything else sent is dropped.
const DETAIL_FIELDS = {
    faulty: {
        lab_name: 120, ref_no: 60, incident_date: 10, incident_time: 5, urgency: 12,
        proposed_action: 1500, actual_action: 1500, reported_by: 120, after_remarks: 1000,
    },
};
const URGENCY = ['Urgent', 'Normal', 'Not Urgent'];

const ITEM_COLUMNS = 'id, lab, module, code, name, po_no, qty_unit, problem, reported_date, status, reason, remarks, details, has_image, version, created_at, updated_at, updated_by';

const COOKIE = 'mlsess';
const SESSION_DAYS = 30;
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const MAX_FULL_IMAGE = 900_000;
const MAX_THUMB_IMAGE = 80_000;
const MAX_IMPORT_ROWS = 500;

const INVALID_LAB_WORDS = [
    'SYSTEM', 'EQUIPMENT LIST', 'TEACHING MATERIALS', 'FAULTY REPORT',
    'ASSET WRITE OFF', 'GENERAL', 'SHEET', 'TOTAL', 'LOCATION',
];

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function json(data, status = 200, headers = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
    });
}

export async function onRequest(ctx) {
    const { request, env } = ctx;
    try {
        if (!env.DB) throw new HttpError(500, 'Database binding "DB" is not configured.');
        if (!env.APP_PASSWORD || !env.SESSION_SECRET) {
            throw new HttpError(500, 'Server secrets APP_PASSWORD and SESSION_SECRET are not set.');
        }

        const url = new URL(request.url);
        const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
        const method = request.method;

        // Writes must be JSON: a cross-site form cannot send that without a CORS preflight.
        if (method !== 'GET' && method !== 'HEAD') {
            const ct = request.headers.get('content-type') || '';
            if (!ct.includes('application/json')) throw new HttpError(415, 'Expected a JSON request.');
        }

        if (parts[0] === 'login' && method === 'POST') return await login(request, env);
        if (parts[0] === 'logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });

        const user = await readSession(request, env);
        if (!user) throw new HttpError(401, 'Please sign in.');

        return await route(parts, method, request, env, user, url);
    } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        console.error(err);
        return json({ error: 'Server error: ' + (err && err.message ? err.message : String(err)) }, 500);
    }
}

async function route(parts, method, request, env, user, url) {
    const [res, id, sub] = parts;

    if (res === 'me' && method === 'GET') return json({ name: user.n, role: user.r });

    if (res === 'data' && method === 'GET') {
        const [labs, items] = await env.DB.batch([
            env.DB.prepare('SELECT code, created_at FROM labs ORDER BY code'),
            env.DB.prepare(`SELECT ${ITEM_COLUMNS} FROM items`),
        ]);
        return json({ labs: labs.results, items: items.results, serverTime: nowIso() });
    }

    if (res === 'labs') {
        if (!id && method === 'POST') return createLab(await readJson(request), env, user);
        if (id && method === 'DELETE') return deleteLab(id, env, user);
    }

    if (res === 'items') {
        if (id === 'bulk-delete' && method === 'POST') return bulkDelete(await readJson(request), env, user);
        if (!id && method === 'POST') return createItem(await readJson(request), env, user);
        if (id && !sub && method === 'PUT') return updateItem(id, await readJson(request), env, user);
        if (id && sub === 'signatures') {
            const slot = parts[3];
            if (!slot && method === 'GET') return getSignatures(id, env);
            if (slot && method === 'PUT') return putSignature(id, slot, await readJson(request), env, user);
            if (slot && method === 'DELETE') return deleteSignature(id, slot, env, user);
        }
        if (id && !sub && method === 'DELETE') return deleteItem(id, env, user);
    }

    if (res === 'images' && id && (sub === 'thumb' || sub === 'full') && method === 'GET') {
        return getImage(id, sub, env);
    }

    if (res === 'import' && method === 'POST') return importRows(await readJson(request), env, user);

    if (res === 'logs' && method === 'GET') {
        const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '500', 10) || 500, 1), 5000);
        const { results } = await env.DB.prepare(
            'SELECT id, ts, lab, category, action, details, user FROM logs ORDER BY id DESC LIMIT ?'
        ).bind(limit).all();
        return json({ logs: results });
    }

    throw new HttpError(404, 'Not found.');
}

/* ---------------- Auth ---------------- */

const enc = new TextEncoder();

function b64url(bytes) {
    let s = '';
    for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    const bin = atob(str);
    return Uint8Array.from(bin, c => c.charCodeAt(0));
}

async function hmac(secret, data) {
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    let r = 0;
    for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
    return r === 0;
}

async function passwordMatches(env, given, expected) {
    if (!expected) return false;
    const [x, y] = await Promise.all([hmac(env.SESSION_SECRET, 'pw:' + given), hmac(env.SESSION_SECRET, 'pw:' + expected)]);
    return sameBytes(x, y);
}

// A short fingerprint of the password a session was made with:
// changing APP_PASSWORD or ADMIN_PASSWORD signs out everyone who used the old one.
async function passwordVersion(env, role) {
    const pw = role === 'admin' && env.ADMIN_PASSWORD ? env.ADMIN_PASSWORD : env.APP_PASSWORD;
    return b64url((await hmac(env.SESSION_SECRET, 'pwv:' + role + ':' + pw)).slice(0, 9));
}

function sessionCookie(value, maxAge) {
    return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

async function login(request, env) {
    const body = await readJson(request);
    const name = String(body.name || '').trim().replace(/\s+/g, ' ');
    const password = String(body.password || '');
    if (!name || name.length > 40) throw new HttpError(400, 'Please enter your name (max 40 characters).');

    let role = null;
    if (env.ADMIN_PASSWORD && await passwordMatches(env, password, env.ADMIN_PASSWORD)) role = 'admin';
    else if (await passwordMatches(env, password, env.APP_PASSWORD)) role = env.ADMIN_PASSWORD ? 'staff' : 'admin';

    if (!role) {
        await new Promise(r => setTimeout(r, 800)); // slow down password guessing
        throw new HttpError(401, 'Wrong password.');
    }

    const payload = { n: name, r: role, e: Date.now() + SESSION_DAYS * 86400_000, v: await passwordVersion(env, role) };
    const body64 = b64url(enc.encode(JSON.stringify(payload)));
    const sig = b64url(await hmac(env.SESSION_SECRET, body64));
    return json({ name, role }, 200, { 'set-cookie': sessionCookie(`${body64}.${sig}`, SESSION_DAYS * 86400) });
}

async function readSession(request, env) {
    const cookie = request.headers.get('cookie') || '';
    const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
    if (!m) return null;
    const [body64, sig] = m[1].split('.');
    if (!body64 || !sig) return null;
    try {
        const expected = await hmac(env.SESSION_SECRET, body64);
        if (!sameBytes(expected, b64urlDecode(sig))) return null;
        const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body64)));
        if (!payload.e || payload.e < Date.now()) return null;
        if (payload.v !== await passwordVersion(env, payload.r)) return null;
        return payload;
    } catch {
        return null;
    }
}

function requireAdmin(user) {
    if (user.r !== 'admin') throw new HttpError(403, 'Only an admin can do this. Sign in with the admin password.');
}

/* ---------------- Validation ---------------- */

async function readJson(request) {
    try {
        return await request.json();
    } catch {
        throw new HttpError(400, 'Invalid JSON body.');
    }
}

function nowIso() {
    return new Date().toISOString();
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

function cleanItem(input) {
    const module = String(input.module || '');
    const cfg = MODULES[module];
    if (!cfg) throw new HttpError(400, 'Invalid module.');

    const lab = normalizeLab(input.lab);
    if (!isValidLab(lab)) throw new HttpError(400, `Invalid lab location "${lab}".`);

    const out = { module, lab };
    for (const [field, max] of Object.entries(TEXT_FIELDS)) {
        const v = input[field] == null ? '' : String(input[field]).trim();
        if (v.length > max) throw new HttpError(400, `"${field}" is too long (max ${max} characters).`);
        out[field] = v;
    }
    if (!out.name) throw new HttpError(400, 'Name is required.');
    if (cfg.requireCode && !out.code) throw new HttpError(400, 'Stock / asset code is required.');

    if (cfg.statuses) {
        if (!cfg.statuses.includes(out.status)) out.status = cfg.statuses[0];
    } else {
        out.status = '';
    }
    if (module !== 'faulty' || !/^\d{4}-\d{2}-\d{2}$/.test(out.reported_date)) out.reported_date = '';
    out.details = cleanDetails(module, input.details);
    return out;
}

function cleanDetails(module, input) {
    const spec = DETAIL_FIELDS[module];
    if (!spec) return '{}';
    let src = input;
    if (typeof src === 'string') { try { src = JSON.parse(src); } catch { src = {}; } }
    if (!src || typeof src !== 'object' || Array.isArray(src)) src = {};
    const out = {};
    for (const [field, max] of Object.entries(spec)) {
        const v = src[field] == null ? '' : String(src[field]).trim();
        if (v.length > max) throw new HttpError(400, `"${field}" is too long (max ${max} characters).`);
        if (v) out[field] = v;
    }
    if (out.incident_date && !/^\d{4}-\d{2}-\d{2}$/.test(out.incident_date)) delete out.incident_date;
    if (out.incident_time && !/^\d{2}:\d{2}$/.test(out.incident_time)) delete out.incident_time;
    if (out.urgency && !URGENCY.includes(out.urgency)) delete out.urgency;
    return JSON.stringify(out);
}

// undefined = keep the current image, null = remove it, object = replace it.
function cleanImage(img) {
    if (img === undefined) return undefined;
    if (img === null) return null;
    if (typeof img !== 'object' || typeof img.full !== 'string' || typeof img.thumb !== 'string') {
        throw new HttpError(400, 'Invalid image.');
    }
    if (img.full.length > MAX_FULL_IMAGE || img.thumb.length > MAX_THUMB_IMAGE) {
        throw new HttpError(413, 'Image is too large.');
    }
    if (!IMAGE_RE.test(img.full) || !IMAGE_RE.test(img.thumb)) throw new HttpError(400, 'Invalid image format.');
    return { full: img.full, thumb: img.thumb };
}

/* ---------------- Signatures (faulty report sign-off boxes) ---------------- */

const SIGN_SLOTS = {
    reporter: 'Reported by (Lab Staff)',
    verify_before: 'Verified by before repair (Lab Officer / Academic Staff)',
    verify_after: 'Verified by after repair (Lab Officer / Academic Staff)',
    approve: 'Approved by (Associate Dean)',
};
const SIGNATURE_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
const MAX_SIGNATURE = 150_000;

async function getSignatures(id, env) {
    const { results } = await env.DB.prepare(
        'SELECT slot, name, image, signed_at, signed_by FROM signatures WHERE item_id = ?').bind(id).all();
    return json({ signatures: results });
}

async function signableItem(id, slot, env) {
    if (!SIGN_SLOTS[slot]) throw new HttpError(400, 'Unknown signature box.');
    const item = await getItem(env, id);
    if (!item) throw new HttpError(404, 'This record no longer exists. It may have been deleted by someone else.');
    if (item.module !== 'faulty') throw new HttpError(400, 'Only faulty reports can be signed.');
    return item;
}

async function putSignature(id, slot, body, env, user) {
    const item = await signableItem(id, slot, env);
    const image = String(body.image || '');
    if (image.length > MAX_SIGNATURE) throw new HttpError(413, 'Signature is too large.');
    if (!SIGNATURE_RE.test(image)) throw new HttpError(400, 'Invalid signature image.');
    const name = String(body.name || '').trim().slice(0, 120);
    if (!name) throw new HttpError(400, 'Enter the name of the person signing.');
    const ts = nowIso();
    await env.DB.batch([
        env.DB.prepare(`INSERT OR REPLACE INTO signatures (item_id, slot, name, image, signed_at, signed_by)
                        VALUES (?, ?, ?, ?, ?, ?)`).bind(id, slot, name, image, ts, user.n),
        logStmt(env, user, item.lab, MODULES.faulty.category, 'SIGNED', `${name} signed "${SIGN_SLOTS[slot]}" on ${describe(item)}`),
    ]);
    return json({ signature: { slot, name, image, signed_at: ts, signed_by: user.n } });
}

async function deleteSignature(id, slot, env, user) {
    const item = await signableItem(id, slot, env);
    const res = await env.DB.prepare('DELETE FROM signatures WHERE item_id = ? AND slot = ?').bind(id, slot).run();
    if (res.meta.changes) {
        await logStmt(env, user, item.lab, MODULES.faulty.category, 'UPDATED', `Removed signature "${SIGN_SLOTS[slot]}" on ${describe(item)}`).run();
    }
    return json({ ok: true });
}

/* ---------------- Logs ---------------- */

function logStmt(env, user, lab, category, action, details) {
    return env.DB.prepare('INSERT INTO logs (ts, lab, category, action, details, user) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(nowIso(), lab, category, action, details, user.n);
}

/* ---------------- Labs ---------------- */

async function labExists(env, code) {
    return !!(await env.DB.prepare('SELECT 1 FROM labs WHERE code = ?').bind(code).first());
}

async function createLab(body, env, user) {
    const code = normalizeLab(body.code);
    if (!isValidLab(code)) throw new HttpError(400, 'Invalid lab location name. Use a room code like N101A, P103 or SE009.');
    if (await labExists(env, code)) throw new HttpError(409, `Lab location ${code} already exists.`);
    const ts = nowIso();
    await env.DB.batch([
        env.DB.prepare('INSERT INTO labs (code, created_at, created_by) VALUES (?, ?, ?)').bind(code, ts, user.n),
        logStmt(env, user, code, 'Location', 'ADDED', `Created new Lab Location: ${code}`),
    ]);
    return json({ code, created_at: ts });
}

async function deleteLab(code, env, user) {
    requireAdmin(user);
    code = normalizeLab(code);
    if (!await labExists(env, code)) throw new HttpError(404, 'Lab location not found.');
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM items WHERE lab = ?').bind(code).first('n');
    await env.DB.batch([
        env.DB.prepare('DELETE FROM images WHERE item_id IN (SELECT id FROM items WHERE lab = ?)').bind(code),
        env.DB.prepare('DELETE FROM signatures WHERE item_id IN (SELECT id FROM items WHERE lab = ?)').bind(code),
        env.DB.prepare('DELETE FROM items WHERE lab = ?').bind(code),
        env.DB.prepare('DELETE FROM labs WHERE code = ?').bind(code),
        logStmt(env, user, code, 'Location', 'DELETED', `Deleted lab profile: ${code} (${count} record(s) removed)`),
    ]);
    return json({ ok: true });
}

/* ---------------- Items ---------------- */

function imageStmts(env, id, image) {
    if (image === undefined) return [];
    if (image === null) {
        return [
            env.DB.prepare('DELETE FROM images WHERE item_id = ?').bind(id),
            env.DB.prepare('UPDATE items SET has_image = 0 WHERE id = ?').bind(id),
        ];
    }
    return [
        env.DB.prepare('INSERT OR REPLACE INTO images (item_id, thumb, full) VALUES (?, ?, ?)').bind(id, image.thumb, image.full),
        env.DB.prepare('UPDATE items SET has_image = 1 WHERE id = ?').bind(id),
    ];
}

function describe(item) {
    const label = item.code ? `"${item.name}" (${item.code})` : `"${item.name}"`;
    switch (item.module) {
        case 'teaching': return `"${item.name}" (${item.qty_unit || '-'})`;
        case 'faulty': return `${label}${item.status ? ' [' + item.status + ']' : ''}`;
        case 'writeoff': return `${label}${item.status ? ' [' + item.status + ']' : ''}`;
        default: return label;
    }
}

async function getItem(env, id) {
    return env.DB.prepare(`SELECT ${ITEM_COLUMNS} FROM items WHERE id = ?`).bind(id).first();
}

async function createItem(body, env, user) {
    const item = cleanItem(body);
    const image = cleanImage(body.image);
    if (!await labExists(env, item.lab)) throw new HttpError(400, `Lab location ${item.lab} does not exist.`);

    const id = crypto.randomUUID();
    const ts = nowIso();
    await env.DB.batch([
        env.DB.prepare(`INSERT INTO items (${ITEM_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`)
            .bind(id, item.lab, item.module, item.code, item.name, item.po_no, item.qty_unit, item.problem,
                item.reported_date, item.status, item.reason, item.remarks, item.details, ts, ts, user.n),
        ...imageStmts(env, id, image || undefined),
        logStmt(env, user, item.lab, MODULES[item.module].category, 'ADDED', `Added ${describe(item)}`),
    ]);
    return json({ item: await getItem(env, id) });
}

async function updateItem(id, body, env, user) {
    const existing = await getItem(env, id);
    if (!existing) throw new HttpError(404, 'This record no longer exists. It may have been deleted by someone else.');
    if (body.version !== undefined && Number(body.version) !== existing.version) {
        throw new HttpError(409, `This record was changed by ${existing.updated_by || 'someone else'} while you were editing. Reload it and try again.`);
    }

    const item = cleanItem({ ...body, module: existing.module });
    const image = cleanImage(body.image);
    if (item.lab !== existing.lab && !await labExists(env, item.lab)) {
        throw new HttpError(400, `Lab location ${item.lab} does not exist.`);
    }

    const ts = nowIso();
    const category = MODULES[item.module].category;
    const log = item.lab !== existing.lab
        ? logStmt(env, user, existing.lab, category, 'TRANSFERRED', `Transferred ${describe(item)} from ${existing.lab} to ${item.lab}`)
        : logStmt(env, user, item.lab, category, 'UPDATED', `Updated ${describe(item)}`);

    const results = await env.DB.batch([
        env.DB.prepare(`UPDATE items SET lab = ?, code = ?, name = ?, po_no = ?, qty_unit = ?, problem = ?, reported_date = ?,
                        status = ?, reason = ?, remarks = ?, details = ?, version = version + 1, updated_at = ?, updated_by = ?
                        WHERE id = ? AND version = ?`)
            .bind(item.lab, item.code, item.name, item.po_no, item.qty_unit, item.problem, item.reported_date,
                item.status, item.reason, item.remarks, item.details, ts, user.n, id, existing.version),
        ...imageStmts(env, id, image),
        log,
    ]);
    if (!results[0].meta.changes) {
        throw new HttpError(409, 'This record was changed by someone else at the same moment. Reload it and try again.');
    }
    return json({ item: await getItem(env, id) });
}

async function deleteItem(id, env, user) {
    const existing = await getItem(env, id);
    if (!existing) throw new HttpError(404, 'This record no longer exists.');
    await env.DB.batch([
        env.DB.prepare('DELETE FROM images WHERE item_id = ?').bind(id),
        env.DB.prepare('DELETE FROM signatures WHERE item_id = ?').bind(id),
        env.DB.prepare('DELETE FROM items WHERE id = ?').bind(id),
        logStmt(env, user, existing.lab, MODULES[existing.module].category, 'DELETED', `Deleted ${describe(existing)}`),
    ]);
    return json({ ok: true });
}

async function bulkDelete(body, env, user) {
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (!ids.length) throw new HttpError(400, 'No items selected.');
    if (ids.length > 2000) throw new HttpError(400, 'Too many items selected (max 2000).');
    const idsJson = JSON.stringify(ids);

    const { results } = await env.DB.prepare(
        'SELECT lab, module, COUNT(*) AS n FROM items WHERE id IN (SELECT value FROM json_each(?)) GROUP BY lab, module'
    ).bind(idsJson).all();

    await env.DB.batch([
        env.DB.prepare('DELETE FROM images WHERE item_id IN (SELECT value FROM json_each(?))').bind(idsJson),
        env.DB.prepare('DELETE FROM signatures WHERE item_id IN (SELECT value FROM json_each(?))').bind(idsJson),
        env.DB.prepare('DELETE FROM items WHERE id IN (SELECT value FROM json_each(?))').bind(idsJson),
        ...results.map(r => logStmt(env, user, r.lab, MODULES[r.module].category, 'BULK_DELETE', `Deleted ${r.n} selected item(s)`)),
    ]);
    return json({ deleted: results.reduce((s, r) => s + r.n, 0) });
}

/* ---------------- Images ---------------- */

async function getImage(id, size, env) {
    const row = await env.DB.prepare(`SELECT ${size === 'full' ? 'full' : 'thumb'} AS data FROM images WHERE item_id = ?`).bind(id).first();
    if (!row) return new Response('Not found', { status: 404 });
    const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(row.data);
    if (!m) return new Response('Bad image', { status: 500 });
    // The client adds ?v=<version> to the URL, so a changed image gets a new URL.
    return new Response(b64urlDecode(m[2]), {
        headers: { 'content-type': m[1], 'cache-control': 'private, max-age=31536000, immutable' },
    });
}

/* ---------------- Import ---------------- */

async function importRows(body, env, user) {
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length > MAX_IMPORT_ROWS) throw new HttpError(400, `Send at most ${MAX_IMPORT_ROWS} rows per request.`);

    const stmts = [];
    if (body.clear) {
        requireAdmin(user);
        stmts.push(
            env.DB.prepare('DELETE FROM images'),
            env.DB.prepare('DELETE FROM signatures'),
            env.DB.prepare('DELETE FROM items'),
            env.DB.prepare('DELETE FROM labs'),
            logStmt(env, user, 'SYSTEM', 'Import File', 'CLEARED', 'Cleared all lab data before importing a new file'),
        );
    }

    const valid = [];
    const errors = [];
    rows.forEach((row, i) => {
        try {
            const item = cleanItem(row);
            const occ = Math.max(1, parseInt(row.occ, 10) || 0);
            valid.push({ id: crypto.randomUUID(), occ, ...item });
        } catch (e) {
            errors.push(`Row ${i + 1}: ${e.message}`);
        }
    });

    // Duplicate check: count what each lab already holds per record key. A row is new only when
    // its occurrence number in the file (occ, counted by the client over the whole file) is above
    // that count. Re-importing the same or an updated file therefore adds only the missing records,
    // and several identical records (e.g. three uncoded "Chair" rows) are still kept.
    const existing = new Map();
    if (valid.length && !body.clear) {
        const labs = JSON.stringify([...new Set(valid.map(r => r.lab))]);
        const { results } = await env.DB.prepare(
            `SELECT lab, module, code, name, qty_unit, problem, reported_date FROM items
             WHERE lab IN (SELECT value FROM json_each(?))`
        ).bind(labs).all();
        for (const it of results) {
            const k = dedupeKey(it);
            existing.set(k, (existing.get(k) || 0) + 1);
        }
    }
    const seenInRequest = new Map();
    const clean = [];
    let duplicates = 0;
    // Rows from an older client carry no occ: fall back to counting within this request.
    const hasOcc = rows.some(x => x && x.occ);
    for (const r of valid) {
        const k = dedupeKey(r);
        const occ = hasOcc ? r.occ : (seenInRequest.get(k) || 0) + 1;
        seenInRequest.set(k, (seenInRequest.get(k) || 0) + 1);
        if (occ <= (existing.get(k) || 0)) { duplicates++; continue; }
        delete r.occ;
        clean.push(r);
    }

    const ts = nowIso();
    if (clean.length) {
        const data = JSON.stringify(clean);
        stmts.push(
            env.DB.prepare(`INSERT OR IGNORE INTO labs (code, created_at, created_by)
                            SELECT DISTINCT json_extract(value, '$.lab'), ?2, ?3 FROM json_each(?1)`).bind(data, ts, user.n),
            env.DB.prepare(`INSERT INTO items (${ITEM_COLUMNS})
                            SELECT json_extract(value, '$.id'), json_extract(value, '$.lab'), json_extract(value, '$.module'),
                                   json_extract(value, '$.code'), json_extract(value, '$.name'), json_extract(value, '$.po_no'),
                                   json_extract(value, '$.qty_unit'), json_extract(value, '$.problem'), json_extract(value, '$.reported_date'),
                                   json_extract(value, '$.status'), json_extract(value, '$.reason'), json_extract(value, '$.remarks'),
                                   json_extract(value, '$.details'), 0, 1, ?2, ?2, ?3
                            FROM json_each(?1)`).bind(data, ts, user.n),
        );
    }

    if (body.log && typeof body.log === 'object') {
        // The client sends the totals of earlier chunks; this request adds its own.
        const file = String(body.log.file || 'file').slice(0, 200);
        const added = (Number(body.log.added) || 0) + clean.length;
        const dup = (Number(body.log.existing) || 0) + duplicates;
        stmts.push(logStmt(env, user, 'SYSTEM', 'Import File', 'IMPORTED',
            `${body.log.overwrite ? 'Replaced all data with' : 'Imported'} ${added} new item(s) from "${file}"` +
            (dup ? ` (${dup} already in MechLab, skipped)` : '')));
    }

    if (stmts.length) await env.DB.batch(stmts);
    return json({ imported: clean.length, duplicates, skipped: errors.length, errors: errors.slice(0, 20) });
}

// Codes this app (or the old app) made up for rows that had none. Such records are matched by name.
function isGeneratedCode(module, code) {
    if (module === 'equipment') return /\/EQ-[0-9A-Z]+$/i.test(code);
    if (module === 'writeoff') return /^AST-[0-9A-Z]{8,}$/i.test(code);
    return false;
}

// Identifies "the same record" for the import duplicate check. Keep in step with dedupeKey in public/app.js.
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
