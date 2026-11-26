// ---------- browser backend (replaces the Electron bridge) ----------
const LS_KEY = 'unihub-data';
// Attachments live in IndexedDB so they survive browser restarts
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('unihub-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbDo = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('files', mode), rq = fn(t.objectStore('files')); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); }); };
const api = {
  loadData: async () => { try { return JSON.parse(localStorage.getItem(LS_KEY)); } catch { return null; } },
  saveData: async (d) => { try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch { toast('Could not save: browser storage is full.'); } return true; },
  pickFiles: () => new Promise((resolve) => {
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.pdf,.doc,.docx,.pptx,.zip,.png,.jpg,.jpeg,.txt';
    i.onchange = async () => { const out = []; for (const f of i.files) { const id = uid() + uid(); await idbDo('readwrite', (st) => st.put(f, id)); out.push({ name: f.name, path: id, size: f.size, type: f.type }); } resolve(out); };
    i.oncancel = () => resolve([]); i.click();
  }),
  openFile: async (id) => {
    const blob = await idbDo('readonly', (st) => st.get(id));
    if (!blob) return toast('File not found in this browser.');
    const url = URL.createObjectURL(blob);
    if (/^(application\/pdf|image\/|text\/)/.test(blob.type)) window.open(url, '_blank');
    else { const a = document.createElement('a'); a.href = url; a.download = blob.name || 'file'; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  deleteFile: (id) => idbDo('readwrite', (st) => st.delete(id)).catch(() => true),
  downloadFile: async (id, name) => { // saves the attached file straight to the computer
    const blob = await idbDo('readonly', (st) => st.get(id)).catch(() => null);
    if (!blob) return toast('File not found in this browser.');
    const k = fileKind(name || ''), url = URL.createObjectURL(k.mime ? new Blob([blob], { type: k.mime }) : blob), a = document.createElement('a');
    a.href = url; a.download = name || blob.name || 'file'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); toast('Downloading ' + (name || 'file') + '…');
  }
};
// ---------- license: Device ID system (matches license-generator.html) ----------
const LIC = { SECRET: '3c2723e64abae8668e0cd21abfc92f6c', PREFIX: { partial: 'POSLIC7|', full: 'POSLIC|' }, DAYS: 7 };
const LS_DEV = 'unihub-device-id', LS_LIC = 'unihub-license', LS_TRIAL = 'unihub-trial', DAY = 864e5;
const SHA_K = [], SHA_H = [];
(function () { let n = 2, c = 0; while (c < 64) { let pr = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { pr = false; break; } if (pr) { if (c < 8) SHA_H[c] = Math.floor((Math.sqrt(n) % 1) * 4294967296) | 0; SHA_K[c] = Math.floor((Math.cbrt(n) % 1) * 4294967296) | 0; c++; } n++; } })();
function sha256(msg) {
  const bytes = new TextEncoder().encode(msg), l = bytes.length, total = (((l + 8) >> 6) + 1) << 6, buf = new Uint8Array(total);
  buf.set(bytes); buf[l] = 0x80; const dv = new DataView(buf.buffer); dv.setUint32(total - 4, (l * 8) >>> 0); dv.setUint32(total - 8, Math.floor(l * 8 / 4294967296));
  const H = SHA_H.slice(), W = new Int32Array(64);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + W[i - 7] + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10))) | 0; }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + SHA_K[i] + W[i]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
const normKey = (k) => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function keyFor(dev, type) { // identical to the generator's keyFor()
  let h = sha256(LIC.PREFIX[type] + LIC.SECRET + '|' + normKey(dev)); for (let i = 0; i < 1000; i++) h = sha256(h + LIC.SECRET);
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let k = ''; for (let i = 0; i < 16; i++) k += A[parseInt(h.substr(i * 2, 2), 16) % 32];
  return k.match(/.{4}/g).join('-');
}
const fmtDev = (d) => d.match(/.{1,4}/g).join('-');
const LICSTATE = { rec: null, dev: '' };
const isLicensed = () => !!LICSTATE.rec;

// Device ID: random, created once, kept in localStorage and mirrored in IndexedDB so clearing one store does not change it
async function getDeviceId() {
  const ok = (d) => /^[A-Z2-9]{12}$/.test(d || '');
  let d = localStorage.getItem(LS_DEV);
  if (!ok(d)) { try { d = await idbDo('readonly', (st) => st.get('device-id')); } catch { d = null; } }
  if (!ok(d)) { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; d = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => A[b % 32]).join(''); }
  localStorage.setItem(LS_DEV, d); try { await idbDo('readwrite', (st) => st.put(d, 'device-id')); } catch {}
  return d;
}
// Tamper-evident storage: every record is signed, so edits in DevTools invalidate it
const recSig = (r) => sha256(LIC.SECRET + '|rec|' + [r.type, r.key, r.deviceId, r.activatedAt, r.expiresAt, r.lastSeen].join('|'));
function saveLic(r) { localStorage.setItem(LS_LIC, JSON.stringify({ ...r, sig: recSig(r) })); }
function loadLic() { try { const r = JSON.parse(localStorage.getItem(LS_LIC)); return r && r.sig === recSig(r) ? r : null; } catch { return null; } }
const trialSig = (t) => sha256(LIC.SECRET + '|trial|' + t.deviceId + '|' + t.startedAt);
function loadTrial() { try { const t = JSON.parse(localStorage.getItem(LS_TRIAL)); return t && t.sig === trialSig(t) ? t : null; } catch { return null; } }

function unlock(rec) {
  LICSTATE.rec = rec;
  const l = $('#license'); l.classList.add('hidden'); l.innerHTML = '';
  licTick();
}
async function checkLicense() {
  const dev = LICSTATE.dev = await getDeviceId(), rec = loadLic(), now = Date.now();
  let msg = '';
  if (rec && rec.deviceId === dev && rec.key === keyFor(dev, rec.type)) {
    if (now < rec.lastSeen - 10 * 60 * 1000) msg = 'Your computer clock was set back. Correct the date and time, then reopen UniHub.';
    else if (rec.type === 'full') return unlock(rec);
    else if (now < rec.expiresAt) { rec.lastSeen = Math.max(rec.lastSeen, now); saveLic(rec); return unlock(rec); }
    else msg = 'Your 7-day trial has ended. Enter your Lifetime Full Key to continue.';
  } else if (localStorage.getItem(LS_LIC)) msg = 'Your saved license could not be verified. Please enter your key again.';
  LICSTATE.rec = null; showLicense(msg);
}
async function activateKey(type, raw) {
  const dev = await getDeviceId(), k = normKey(raw), now = Date.now();
  if (k.length !== 16 || normKey(keyFor(dev, type)) !== k) return { ok: false, error: 'That key is not valid.' };
  const key = keyFor(dev, type);
  if (type === 'full') { const r = { type, key, deviceId: dev, activatedAt: now, expiresAt: null, lastSeen: now }; saveLic(r); return { ok: true, rec: r }; }
  let t = loadTrial(); if (t && t.deviceId !== dev) t = null;
  if (!t) { t = { deviceId: dev, startedAt: now }; t.sig = trialSig(t); localStorage.setItem(LS_TRIAL, JSON.stringify(t)); }
  if (now >= t.startedAt + LIC.DAYS * DAY) return { ok: false, error: 'This 7-day key has already been used and has expired. Enter your Lifetime Full Key.' };
  const r = { type, key, deviceId: dev, activatedAt: t.startedAt, expiresAt: t.startedAt + LIC.DAYS * DAY, lastSeen: now };
  saveLic(r); return { ok: true, rec: r };
}
function licSummary() {
  const r = LICSTATE.rec; if (!r) return 'Not activated';
  return (r.type === 'full' ? 'Lifetime Full license' : `7-day trial, ends ${fmt(r.expiresAt)}`) + ` · Device ID ${fmtDev(r.deviceId)}`;
}
function licTick() {
  const r = LICSTATE.rec, b = $('#licBadge'); if (!r) { if (b) b.textContent = ''; return; }
  const now = Date.now();
  if (r.type === 'partial' && now >= r.expiresAt) { checkLicense(); return; }
  if (now - r.lastSeen > 60000) { r.lastSeen = now; saveLic(r); }
  if (!b) return;
  if (r.type === 'full') { b.textContent = 'Lifetime license'; b.style.color = '#6ee7b7'; return; }
  const ms = r.expiresAt - now, d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / 36e5), m = Math.floor(ms % 36e5 / 6e4), s = Math.floor(ms % 6e4 / 1e3);
  b.textContent = `Trial: ${d}d ${h}h ${m}m ${s}s left`; b.style.color = ms < 2 * DAY ? '#fcd34d' : '#a5b4fc';
}
function showLicense(msg) {
  const l = $('#license'), dev = fmtDev(LICSTATE.dev); l.classList.remove('hidden');
  l.innerHTML = `<div class="glass w-full max-w-md p-8 text-center bg-slate-900"><div class="text-3xl font-bold">UniHub</div><p class="text-sm text-slate-400 mt-1 mb-5">Activate this computer</p>
  ${msg ? `<p class="text-sm text-amber-300 mb-4" style="color:#fcd34d">${esc(msg)}</p>` : ''}
  <div class="text-xs text-slate-400 mb-1">1. Send this Device ID to your seller</div>
  <div class="flex gap-2 mb-5"><input id="ld" class="inp text-center tracking-widest" style="margin-top:0;font-family:ui-monospace,Consolas,monospace;font-size:1.1rem" readonly value="${dev}"><button class="btn-ghost" id="lcp">Copy</button></div>
  <div class="text-xs text-slate-400 mb-1">2. Enter the key you receive</div>
  <input id="lk" class="inp text-center tracking-widest" style="font-family:ui-monospace,Consolas,monospace" placeholder="XXXX-XXXX-XXXX-XXXX" maxlength="19" autocomplete="off" spellcheck="false">
  <p id="le" class="text-sm text-red-300 mt-2" style="min-height:1.25rem"></p>
  <div class="grid grid-cols-2 gap-2 mt-2"><button class="btn-em" id="l7">Activate 7-Day Trial Key<br><small>1st installment</small></button><button class="btn" id="lf">Activate Lifetime Full Key<br><small>2nd / final installment</small></button></div></div>`;
  const key = $('#lk'), err = $('#le'); key.focus();
  key.oninput = () => { const n = normKey(key.value).slice(0, 16); key.value = (n.match(/.{1,4}/g) || []).join('-'); setText(err, ''); };
  $('#lcp').onclick = async () => { try { await navigator.clipboard.writeText(LICSTATE.dev); } catch { $('#ld').select(); document.execCommand('copy'); } toast('Device ID copied.'); };
  const go = async (type) => {
    const r = await activateKey(type, key.value);
    if (!r.ok) { setText(err, r.error); return; }
    unlock(r.rec); toast(type === 'full' ? 'Lifetime license activated. Thank you!' : 'Trial activated: 7 days of access.'); render();
  };
  $('#l7').onclick = () => go('partial'); $('#lf').onclick = () => go('full');
}

document.addEventListener('click', () => { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); }, { once: true });

function showFatal(msg) {
  const v = document.getElementById('view'); if (!v) return;
  v.innerHTML = '<div style="padding:16px;border:1px solid #ef4444;border-radius:12px;background:rgba(239,68,68,.12);color:#fecaca"><b>UniHub hit an error</b><pre style="white-space:pre-wrap;margin-top:8px;font-size:12px">' + String(msg).replace(/</g, '&lt;') + '</pre></div>';
}
window.addEventListener('error', (e) => showFatal(e.message + '\n' + (e.filename || '') + ':' + (e.lineno || '')));
window.addEventListener('unhandledrejection', (e) => showFatal((e.reason && e.reason.stack) || e.reason));

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
// Null-safe UI helpers: they do nothing when the element is not in the DOM, instead of throwing a TypeError.
const _el = (t, r) => (typeof t === 'string' ? $(t, r) : t);
const setText = (t, v, r) => { const e = _el(t, r); if (e) e.textContent = v; return e; };
const setHTML = (t, v, r) => { const e = _el(t, r); if (e) e.innerHTML = v; return e; };
const setVal = (t, v, r) => { const e = _el(t, r); if (e) e.value = v; return e; };
const val = (t, r) => { const e = _el(t, r); return e && e.value != null ? e.value : ''; };
let _uidLast = 0; // unique, monotonic, timestamp-based ids (Date.now(), bumped if two are created in the same millisecond)
const uid = () => String(_uidLast = Math.max(Date.now(), _uidLast + 1));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayKey = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const toLocal = (t) => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const fmt = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const inH = (h) => Date.now() + h * 36e5;
let S, tab = 'dashboard', saveT, sel = {}, emailStatus = 'Not synced yet';
const save = () => { clearTimeout(saveT); saveState('saving'); saveT = setTimeout(async () => { try { await api.saveData(S); } finally { saveState('saved'); } }, 250); };
const P = { mode: 'focus', left: 1500, total: 1500, run: false };

function demo() {
  const sem = { id: uid(), name: 'Semester 3', subjects: [
    { id: uid(), name: 'Data Structures', notes: [{ id: uid(), title: 'Binary trees recap', html: '<h3>Binary trees</h3><ul><li>Inorder: left, node, right</li><li>BST search is O(h)</li></ul>', files: [] }] },
    { id: uid(), name: 'Database Systems', notes: [] }] };
  return {
    assignments: [
      { id: uid(), subject: 'Data Structures', title: 'Linked list lab report', due: inH(20), priority: 'High', done: false, files: [] },
      { id: uid(), subject: 'Database Systems', title: 'ER diagram for library system', due: inH(52), priority: 'Medium', done: false, files: [] },
      { id: uid(), subject: 'Mathematics', title: 'Problem set 6', due: inH(24 * 8), priority: 'Low', done: false, files: [] }],
    exams: [
      { id: uid(), name: 'Data Structures Mid-term', code: 'CS201', hall: 'Hall B-12', at: inH(24 * 6) },
      { id: uid(), name: 'Database Systems Quiz', code: 'CS230', hall: 'Lab 3', at: inH(30) }],
    notes: { semesters: [sem] },
    results: { semesters: [] },
    lectures: [{ id: uid(), subject: 'Data Structures', code: 'CS201', day: 1, start: '09:00', end: '11:00', venue: 'Hall B-12', lecturer: 'Dr. Perera', type: 'Lecture' }, { id: uid(), subject: 'Database Systems Lab', code: 'CS230', day: 3, start: '13:00', end: '15:00', venue: 'Lab 3', lecturer: '', type: 'Lab' }],
    presentations: [{ id: uid(), title: 'Database design review', subject: 'Database Systems', at: inH(24 * 5), venue: 'Seminar Room 2', status: 'Preparing', notes: '10 min talk + 5 min Q&A' }],
    projects: [{ id: uid(), title: 'Smart Campus Navigator', subject: 'Software Engineering', team: ['Nimal', 'Sara', 'Kasun'], stack: ['React', 'Node.js', 'PostgreSQL'], github: 'github.com/example/smart-campus', progress: 0,
      deliverables: [{ id: uid(), text: 'Project proposal', done: true }, { id: uid(), text: 'Prototype demo', done: false }, { id: uid(), text: 'Final report', done: false }] }],
    tasks: [{ id: uid(), text: 'Review tree traversal notes', done: true, date: dayKey() }, { id: uid(), text: 'Start ER diagram draft', done: false, date: dayKey() }, { id: uid(), text: 'Practice 3 SQL joins', done: false, date: dayKey() }],
    emails: [
      { id: uid(), sender: 'Dr. Perera', subject: 'Assignment 3 deadline extended', snippet: 'The submission deadline has been moved to Friday 5 PM.', keywords: ['assignment', 'deadline'], at: Date.now() - 36e5 },
      { id: uid(), sender: 'Exam Branch', subject: 'Final exam timetable released', snippet: 'Check the portal for your hall allocation and exam schedule.', keywords: ['exam'], at: Date.now() - 5 * 36e5 }],
    settings: { studentEmail: '', simulate: true, connected: false, focus: 25, brk: 5 }, notified: {}
  };
}

// ---------- helpers ----------
function urgency(ms) {
  if (ms < 0) return ['Overdue', 'b-red'];
  if (ms < 864e5) return ['Due in <24h', 'b-red'];
  if (ms < 3 * 864e5) return ['Due in <3 days', 'b-amb'];
  return [`Due in ${Math.ceil(ms / 864e5)} days`, 'b-em'];
}
const chips = (files) => (files || []).map((f) => { const k = fileKind(f.name); return `<span class="fchipwrap"><span class="filechip" data-act="openF" data-p="${esc(f.path)}" title="Open">📎 ${esc(f.name)}</span><button class="dlmini" data-act="dlF" data-p="${esc(f.path)}" data-n="${esc(f.name)}" title="Download ${esc(f.name)}">⬇ ${k.cls === 'pdf' ? 'Download PDF' : 'Download'}</button></span>`; }).join('');
const NICON = { deadline: '⏰', exam: '⚑', email: '✉', lecture: '🎓', info: 'ℹ' };
function notify(title, body) { if (window.Notification && Notification.permission === 'granted') { try { new Notification(title, { body }); } catch {} } }
function showToast({ title, body, kind = 'info' }) {
  const c = $('#toast'); if (!c) return;
  const t = document.createElement('div'); t.className = 'toast-pop ' + kind;
  t.innerHTML = `<div class="tic">${NICON[kind] || 'ℹ'}</div><div class="tbody">${title ? `<b>${esc(title)}</b>` : ''}<span>${esc(body)}</span></div>`;
  const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 300); };
  t.onclick = kill; c.append(t); setTimeout(kill, 6000);
}
function toast(msg) { showToast({ body: msg }); }
function ping(title, body, kind = 'info') { notify(title, body); showToast({ title, body, kind }); }
function alertUser(kind, title, body) {
  S.notifs = S.notifs || [];
  S.notifs.unshift({ id: uid(), kind, title, body, at: Date.now(), read: false }); S.notifs = S.notifs.slice(0, 80); save();
  ping(title, body, kind); renderBell();
}
function beep() {
  const c = new (window.AudioContext || window.webkitAudioContext)();
  [0, .25, .5].forEach((t) => { const o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = .15; o.start(c.currentTime + t); o.stop(c.currentTime + t + .15); });
}
function modal(title, fields, onOk, okText = 'Save') {
  const m = $('#modal'); let files = [];
  m.classList.remove('hidden');
  m.innerHTML = `<div class="glass w-full max-w-md p-6 space-y-3 bg-slate-900"><h3 class="text-lg font-semibold">${title}</h3>
  ${fields.map((f) => f.type === 'files' ? `<div><button class="btn-ghost" id="mf">Attach files</button><div id="mfl" class="text-xs text-slate-400 mt-1 flex flex-wrap gap-1"></div></div>`
    : `<label class="block text-sm text-slate-300">${f.label}${f.type === 'textarea' ? `<textarea name="${f.name}" rows="5" class="inp">${esc(f.value || '')}</textarea>` : f.type === 'select' ? `<select name="${f.name}" class="inp">${f.options.map((o) => `<option ${o === f.value ? 'selected' : ''}>${o}</option>`).join('')}</select>` : `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value || '')}" class="inp">`}</label>`).join('')}
  <div class="flex justify-end gap-2 pt-2"><button class="btn-ghost" id="mc">Cancel</button><button class="btn" id="mo">${okText}</button></div></div>`;
  const close = () => { m.classList.add('hidden'); m.innerHTML = ''; };
  const mf = $('#mf', m);
  if (mf) mf.onclick = async () => { files = files.concat(await api.pickFiles()); setHTML('#mfl', files.map((f) => `<span class="filechip">${esc(f.name)}</span>`).join(''), m); };
  $('#mc', m).onclick = () => { files.forEach((f) => api.deleteFile(f.path)); close(); };
  $('#mo', m).onclick = () => {
    const v = {}; $$('[name]', m).forEach((i) => (v[i.name] = i.value));
    if (fields.some((f) => f.req && !String(v[f.name] || '').trim())) return toast('Fill in the required fields.');
    onOk(v, files); save(); render();
    const b = $('#mo', m); if (!b) return close();
    b.disabled = true; b.classList.add('busy'); b.innerHTML = '<span class="spin"></span>';
    setTimeout(() => { b.classList.replace('busy', 'done'); b.innerHTML = CHECK_SVG + ' Done'; }, 220);
    setTimeout(() => { if ($('#mo', m) === b) close(); }, 640);
  };
  const first = $('[name]', m); if (first) first.focus();
}

// ---------- views ----------
const card = (inner, cls = '') => `<div class="glass lift p-5 ${cls}">${inner}</div>`;
const head = (t, sub, btn = '') => `<div class="flex items-end justify-between mb-6"><div><h1 class="text-2xl font-bold tracking-tight">${t}</h1><p class="text-sm text-slate-400">${sub}</p></div><div class="flex gap-2">${btn}</div></div>`;
const todayTasks = () => S.tasks.filter((t) => t.date === dayKey());
const progress = () => { const t = todayTasks(); return t.length ? Math.round(t.filter((x) => x.done).length / t.length * 100) : 0; };
const pomoText = () => `${String(Math.floor(P.left / 60)).padStart(2, '0')}:${String(P.left % 60).padStart(2, '0')}`;

// ---------- notes helpers ----------
const PAL = ['#6366f1', '#34d399', '#f59e0b', '#ec4899', '#38bdf8', '#a78bfa', '#f87171'];
const ui = { sem: {}, sub: {} }; let noteQ = '', viewerUrl = null, saveFlash;
const subColor = (u) => PAL[[...u.id].reduce((a, c) => a + c.charCodeAt(0), 0) % PAL.length];
const textOf = (html) => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent || ''; };
const wcText = (text) => `${(text.trim().match(/\S+/g) || []).length} words · ${text.length} characters`;
const fmtSize = (b) => (!b ? '—' : b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB');
function fileKind(name) {
  const e = (String(name).split('.').pop() || '').toLowerCase();
  if (e === 'pdf') return { cls: 'pdf', label: 'PDF', name: 'PDF document', mime: 'application/pdf' };
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(e)) return { cls: 'img', label: 'IMG', name: 'Image', mime: e === 'jpg' ? 'image/jpeg' : 'image/' + e };
  if (['doc', 'docx'].includes(e)) return { cls: 'doc', label: 'DOC', name: 'Word document' };
  if (e === 'pptx') return { cls: 'ppt', label: 'PPT', name: 'Slides' };
  if (e === 'zip') return { cls: 'zip', label: 'ZIP', name: 'Archive' };
  return { cls: '', label: e.slice(0, 4).toUpperCase() || 'FILE', name: 'File' };
}
function treeHTML() {
  const q = noteQ.trim().toLowerCase(), hit = (n) => !q || n.title.toLowerCase().includes(q) || textOf(n.html).toLowerCase().includes(q);
  const out = curSems().map((s) => {
    const subs = s.subjects.map((u) => {
      const ns = u.notes.filter(hit); if (q && !ns.length) return '';
      const open = q ? true : ui.sub[u.id] !== false;
      return `<div class="mb-1"><div class="subrow"><button class="subhead" data-act="toggleSub" data-id="${u.id}"><span class="caret ${open ? 'open' : ''}">▸</span><span class="cdot" style="background:${subColor(u)}"></span><span class="grow">${esc(u.name)}</span><span class="count">${u.notes.length}</span></button><button class="mini" data-act="addNote" data-id="${u.id}" title="New note">+</button><button class="mini rowact" data-act="editSub" data-id="${u.id}" title="Rename subject" aria-label="Rename subject ${esc(u.name)}">✎</button><button class="mini danger rowact" data-act="delSub" data-id="${u.id}" title="Delete subject" aria-label="Delete subject ${esc(u.name)}">${TRASH}</button></div>
      ${open ? ns.map((n) => `<button class="noteitem ${sel.note === n.id ? 'on' : ''}" data-act="selNote" data-sub="${u.id}" data-id="${n.id}">${esc(n.title)}</button>`).join('') || '<div class="text-xs text-slate-500" style="padding:.2rem 1.9rem">No notes yet</div>' : ''}</div>`;
    }).join('');
    if (q && !subs) return '';
    const open = q ? true : ui.sem[s.id] !== false, total = s.subjects.reduce((a, u) => a + u.notes.length, 0);
    return `<div class="glass p-3 mb-3"><div class="subrow"><button class="subhead" data-act="toggleSem" data-id="${s.id}"><span class="caret ${open ? 'open' : ''}">▸</span><b class="grow">${esc(s.name)}</b><span class="count">${total}</span></button><button class="mini" data-act="addSub" data-id="${s.id}" title="New subject">+</button><button class="mini rowact" data-act="editSem" data-id="${s.id}" title="Rename semester" aria-label="Rename semester ${esc(s.name)}">✎</button><button class="mini danger" data-act="delSem" data-id="${s.id}" title="Delete semester" aria-label="Delete semester ${esc(s.name)}">${TRASH}</button></div>${open ? subs || '<p class="text-xs text-slate-400" style="padding:.3rem .5rem">No subjects yet. Press + to add one.</p>' : ''}</div>`;
  }).join('');
  return out || '<p class="text-sm text-slate-400 p-2">No matching notes.</p>';
}
const fileCard = (f) => { const k = fileKind(f.name); return `<div class="fcard"><div class="fhead"><div class="ficon ${k.cls}">${k.label}</div><div class="fmeta"><div class="fname" title="${esc(f.name)}">${esc(f.name)}</div><div class="fsize">${k.name} · ${fmtSize(f.size)}</div></div></div><div class="fact"><button class="btn-em dlbtn" data-act="dlF" data-p="${esc(f.path)}" data-n="${esc(f.name)}" title="Download ${esc(f.name)}">⬇ ${k.cls === 'pdf' ? 'Download PDF' : 'Download'}</button><button class="btn-ghost" data-act="preview" data-p="${esc(f.path)}">Preview</button><button class="btn-ghost danger" data-act="rmFile" data-p="${esc(f.path)}">Remove</button></div></div>`; };
function editorHTML(n) {
  const files = n.files || [], tb = (c, label, title, v) => `<button class="tb" data-act="fmt" data-c="${c}" ${v ? `data-v="${v}"` : ''} title="${title}">${label}</button>`;
  return `<div class="glass p-5"><div class="flex items-center gap-3 mb-3"><input id="nt" class="inp ntitle" value="${esc(n.title)}" aria-label="Note title"><span id="noteSaved" class="notesave ok">Auto-saved ✓</span></div>
  <div class="toolbar">${tb('bold', '<b>B</b>', 'Bold')}${tb('italic', '<i>I</i>', 'Italic')}${tb('underline', '<u>U</u>', 'Underline')}${tb('insertUnorderedList', '• List', 'Bullet list')}${tb('insertOrderedList', '1. List', 'Numbered list')}${tb('formatBlock', 'Heading', 'Heading', 'h3')}${tb('hiliteColor', 'Highlight', 'Highlight', '#fde68a')}${tb('removeFormat', 'Clear', 'Clear formatting')}
  <span class="grow"></span><button class="btn-ghost" data-act="aiFromNote" title="Summarize, quiz yourself or ask questions about this note">AI assistant</button><button class="btn-ghost" data-act="exportNote">Export as PDF / Print</button><button class="btn-ghost" data-act="editNote">✎ Edit details</button><button class="btn-ghost danger" data-act="delNote">Delete</button></div>
  <div id="ne" contenteditable="true" class="inp" spellcheck="true" aria-label="Note body">${n.html}</div>
  <div class="flex items-center justify-between mt-2 text-xs text-slate-400"><span id="wc">${wcText(textOf(n.html))}</span><span>Updated ${fmt(n.updated || Date.now())}</span></div>
  <div class="flex items-center justify-between mt-5 mb-3"><h4 class="font-semibold text-sm">Attachments · ${files.length}</h4><button class="btn-ghost" data-act="noteFile">Attach PDF / images</button></div>
  <div class="gallery">${files.map(fileCard).join('') || '<p class="text-sm text-slate-400">No attachments yet. Attach lecture slides (PDF) or images to read them beside your note.</p>'}</div></div>`;
}
const viewerHTML = (f) => `<div class="glass viewer p-3"><div class="flex items-center justify-between mb-2 gap-2"><div class="fname">${esc(f.name)}</div><div class="flex gap-2"><button class="btn-em" data-act="dlF" data-p="${esc(f.path)}" data-n="${esc(f.name)}">⬇ ${fileKind(f.name).cls === 'pdf' ? 'Download PDF' : 'Download'}</button><button class="btn-ghost" data-act="popOut">Open in tab</button><button class="btn-ghost" data-act="closeView">Close</button></div></div><div id="vbody" class="vbody"><p class="text-sm text-slate-400">Loading…</p></div></div>`;
async function loadViewer() {
  const body = $('#vbody'); if (!body) return;
  const id = sel.view, f = ((subj(sel.sub) || { notes: [] }).notes.find((x) => x.id === sel.note) || { files: [] }).files.find((x) => x.path === id);
  const blob = f && await idbDo('readonly', (st) => st.get(id)).catch(() => null);
  if (sel.view !== id || !$('#vbody')) return;
  if (!blob) { body.innerHTML = '<p class="text-sm text-slate-400 p-4">This file is not stored in this browser.</p>'; return; }
  const k = fileKind(f.name); if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = URL.createObjectURL(k.mime ? new Blob([blob], { type: k.mime }) : blob);
  body.innerHTML = k.cls === 'pdf' ? `<iframe class="vframe" src="${viewerUrl}" title="${esc(f.name)}"></iframe>` : k.cls === 'img' ? `<img class="vimg" src="${viewerUrl}" alt="${esc(f.name)}">`
    : `<div class="p-4 text-center"><p class="text-sm text-slate-400 mb-3">Preview is only available for PDFs and images.</p><button class="btn" data-act="popOut">Download file</button></div>`;
}

const views = {
  dashboard() {
    const pend = S.assignments.filter((a) => !a.done && a.due), ex = S.exams.filter((e) => e.at > Date.now()).sort((a, b) => a.at - b.at);
    const nx = ex[0];
    return head('Welcome back', new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })) + `
    <div class="grid grid-cols-4 gap-4 mb-6">
      ${card(`<div class="text-sm text-slate-400">Pending assignments</div><div class="text-4xl font-bold mt-1">${pend.length}</div><div class="text-xs text-slate-400 mt-1">${pend.filter((a) => a.due - Date.now() < 864e5).length} due within 24h</div>`)}
      ${card(`<div class="text-sm text-slate-400">Upcoming exams</div><div class="text-4xl font-bold mt-1">${ex.length}</div><div class="text-xs text-slate-400 mt-1">${nx ? 'Next in <span class="cd text-emerald-300" data-cd="' + nx.at + '"></span>' : 'None scheduled'}</div>`)}
      ${card(`<div class="text-sm text-slate-400">Today's study progress</div><div class="text-4xl font-bold mt-1">${progress()}%</div><div class="h-2 rounded bg-slate-800 mt-2"><div class="h-2 rounded bg-emerald-400" style="width:${progress()}%"></div></div>`)}
      ${card(`<div class="text-sm text-slate-400">Focus timer</div><div class="text-4xl font-bold mt-1 cd ${P.run ? 'pulse' : ''}" data-pomo>${pomoText()}</div><div class="text-xs text-slate-400 mt-1">${P.mode === 'focus' ? 'Focus session' : 'Break'}${P.run ? ' running' : ''}</div>`)}
    </div>
    <div class="grid grid-cols-2 gap-4">
      ${card(`<h3 class="font-semibold mb-3">Next deadlines</h3>${pend.sort((a, b) => a.due - b.due).slice(0, 4).map((a) => { const [l, c] = urgency(a.due - Date.now()); return `<div class="flex justify-between py-2 border-b border-slate-700/40 text-sm"><span>${esc(a.title)}<span class="text-slate-400"> · ${esc(a.subject)}</span></span><span class="badge ${c}">${l}</span></div>`; }).join('') || '<p class="text-sm text-slate-400">Nothing pending. Add an assignment to start tracking.</p>'}`)}
      ${card(`<h3 class="font-semibold mb-3">Recent campus email alerts</h3>${S.emails.slice(0, 4).map((m) => `<div class="py-2 border-b border-slate-700/40 text-sm"><div class="font-medium">${esc(m.subject)}</div><div class="text-xs text-slate-400">${esc(m.sender)}</div></div>`).join('') || '<p class="text-sm text-slate-400">No alerts yet. Connect your campus email to sync them.</p>'}`)}
    </div>`;
  },
  assignList() {
    const list = [...S.assignments].sort((a, b) => a.done - b.done || a.due - b.due);
    return `<div class="space-y-3">${list.map((a) => { const [l, c] = a.done ? ['Done', 'b-gray'] : urgency(a.due - Date.now()); return card(`
      <div class="flex justify-between gap-4"><div class="${a.done ? 'opacity-50' : ''}"><div class="font-semibold">${esc(a.title)}</div><div class="text-sm text-slate-400">${esc(a.subject)} · ${fmt(a.due)} · ${esc(a.priority)} priority</div><div class="mt-2 flex flex-wrap gap-1">${chips(a.files)}</div></div>
      <div class="flex flex-col items-end gap-2"><span class="badge ${c}">${l}</span><div class="flex gap-2"><button class="btn-ghost" data-act="attachA" data-id="${a.id}">Attach</button><button class="btn-ghost" data-act="doneA" data-id="${a.id}">${a.done ? 'Reopen' : 'Mark done'}</button><button class="btn-ghost" data-act="delA" data-id="${a.id}">Delete</button></div></div></div>`); }).join('') || card('<p class="text-sm text-slate-400">No assignments yet. Add one to see it here.</p>')}</div>`;
  },
  notes(bare) {
    const sub = sel.sub && subj(sel.sub), note = sub && sub.notes.find((n) => n.id === sel.note);
    const view = note && sel.view && (note.files || []).find((f) => f.path === sel.view);
    return (bare ? '' : head('Notes', 'Semesters, subjects, lecture slides and a built-in viewer', `<button class="btn-ghost" data-act="addSem">New semester</button>`)) +
      `<div style="display:grid;gap:1rem;grid-template-columns:250px minmax(0,1fr)${view ? ' minmax(0,1fr)' : ''}">
      <div><div class="glass p-3 mb-3"><input id="nsearch" class="inp" style="margin:0" placeholder="Search notes…" value="${esc(noteQ)}" aria-label="Search notes"></div><div id="ntree">${treeHTML()}</div></div>
      <div style="min-width:0">${note ? editorHTML(note) : card('<p class="text-sm text-slate-400">Pick a note on the left, or add a semester, a subject and a note.</p>')}</div>
      ${view ? viewerHTML(view) : ''}</div>`;
  },
  planner() {
    const t = todayTasks();
    return head('Planner & Focus', 'Plan today, then work in focused blocks') + `
    <div class="grid grid-cols-2 gap-4">
      ${card(`<div class="flex justify-between mb-2"><h3 class="font-semibold">Today's tasks</h3><span class="text-sm text-emerald-300">${progress()}%</span></div>
        <div class="h-2 rounded bg-slate-800 mb-4"><div class="h-2 rounded bg-emerald-400" style="width:${progress()}%"></div></div>
        ${t.map((x) => `<div class="flex items-center gap-3 py-2 border-b border-slate-700/40" data-task="${x.id}"><input type="checkbox" data-act="togT" data-id="${x.id}" ${x.done ? 'checked' : ''}><span class="flex-1 text-sm ${x.done ? 'line-through text-slate-500' : ''}">${esc(x.text)}</span><button class="ibtn edit" data-act="editT" data-id="${x.id}" title="Edit task" aria-label="Edit task">${PENCIL}</button><button class="ibtn danger" data-act="delT" data-id="${x.id}" title="Delete task" aria-label="Delete task">${TRASH}</button></div>`).join('') || '<p class="text-sm text-slate-400">No tasks today. Add your first one below.</p>'}
        <div class="flex gap-2 mt-4"><input id="newT" class="inp mt-0" placeholder="What will you study?"><button class="btn" data-act="addT">Add</button></div>`)}
      ${card(`<h3 class="font-semibold mb-2">Pomodoro</h3><div class="text-6xl font-bold text-center my-4 cd ${P.run ? 'pulse' : ''}" data-pomo>${pomoText()}</div><div class="bar mb-3"><i data-pomo-bar style="width:${Math.round(P.left / P.total * 100)}%"></i></div>
        <div class="text-center text-sm text-slate-400 mb-4">${P.mode === 'focus' ? 'Focus' : 'Break'} · ${P.mode === 'focus' ? S.settings.focus : S.settings.brk} min</div>
        <div class="flex justify-center gap-2 mb-5"><button class="btn-em" data-act="pomo" data-m="toggle">${P.run ? 'Pause' : 'Start'}</button><button class="btn-ghost" data-act="pomo" data-m="reset">Reset</button><button class="btn-ghost" data-act="pomo" data-m="skip">Skip</button></div>
        ${[['focus', 'Focus length', [15, 25, 45, 60], 'cF'], ['brk', 'Break length', [5, 10, 15], 'cB']].map(([k, label, list, id]) => `<div class="text-xs text-slate-400 mb-1">${label}</div><div class="flex flex-wrap items-center gap-2 mb-3">${list.map((m) => `<button class="chip ${S.settings[k] === m ? 'on' : ''}" data-act="setDur" data-k="${k}" data-m="${m}">${m}m</button>`).join('')}<input id="${id}" type="number" min="1" max="180" class="inp" style="width:5rem;margin:0" placeholder="min" aria-label="Custom ${label}"><button class="btn-ghost" data-act="setDur" data-k="${k}" data-custom="${id}">Set</button></div>`).join('')}`)}
      ${soundCard()}
    </div>`;
  },
  exams() {
    const ex = [...S.exams].sort((a, b) => a.at - b.at);
    return head('Exams', 'Live countdowns and reminders 3 days and 1 day ahead', `<button class="btn" data-act="addEx">Add exam</button>`) +
      `${examTools(ex)}<h3 class="font-semibold mb-3 mt-6">Countdowns</h3><div class="grid grid-cols-2 gap-4">${ex.map((e) => card(`<div class="flex justify-between"><div><div class="font-semibold">${esc(e.name)}</div><div class="text-sm text-slate-400">${esc(e.code)} · ${esc(e.hall)} · ${fmt(e.at)}</div></div><button class="text-xs text-slate-400" data-act="delEx" data-id="${e.id}">Delete</button></div>
      <div class="grid grid-cols-3 gap-2 mt-4 text-center">${[['d', 'Days'], ['h', 'Hours'], ['m', 'Minutes']].map(([p, l]) => `<div class="rounded-lg bg-slate-900/60 py-3"><div class="text-3xl font-bold cd text-emerald-300" data-cd="${e.at}" data-p="${p}"></div><div class="text-xs text-slate-400">${l}</div></div>`).join('')}</div>`)).join('') || card('<p class="text-sm text-slate-400">No exams yet. Add one to start the countdown.</p>')}</div>`;
  },
  email() {
    const st = S.settings;
    return head('Campus email', 'Real inbox (IMAP / Office 365), manual import, or the demo inbox', st.connected ? `<button class="btn-ghost" data-act="sync">Sync now</button><button class="btn-ghost" data-act="disconnect">Disconnect / Log out</button>` : `<button class="btn" data-act="connect">Connect campus email</button>`) +
      `<div class="glass p-5 mb-6"><h3 class="font-semibold mb-1">Manual email &amp; deadline importer</h3><p class="text-xs text-slate-400 mb-3">Paste any campus email and press Auto-fill, or type the details yourself. Nothing leaves this computer.</p>
      <textarea id="imText" class="inp" rows="4" placeholder="Paste the email text here…" style="margin-bottom:.6rem"></textarea>
      <div class="flex gap-2 mb-3"><button class="btn-ghost" data-act="autofill">Auto-fill from text</button><button class="btn-ghost" data-act="clearImp">Clear form</button></div>
      <div class="imp-grid"><label class="text-sm">Type<select id="imType" class="inp"><option>Assignment</option><option>Exam</option></select></label><label class="text-sm">Title<input id="imTitle" class="inp"></label>
      <label class="text-sm">Subject / module<input id="imSub" class="inp"></label><label class="text-sm">Due / exam date &amp; time<input id="imWhen" type="datetime-local" class="inp"></label>
      <label class="text-sm">Module code (exams)<input id="imCode" class="inp"></label><label class="text-sm">Hall (exams)<input id="imHall" class="inp"></label></div>
      <div class="flex justify-end mt-4"><button class="btn-em" data-act="addImport">Add to my list</button></div></div>
      <div class="flex items-end justify-between mb-3"><div><h3 class="font-semibold">Campus email alerts</h3><p id="mailStatus" class="text-xs text-slate-400">${esc(emailStatus)}</p></div>
      <div class="flex gap-2"><button class="btn-ghost" data-act="paste">Add custom email</button><button class="btn-ghost" data-act="testMail">Send test email</button><button class="btn-ghost" data-act="clearMail">Clear feed</button></div></div>
      <div class="space-y-3">${S.emails.map((m) => card(`<div class="flex justify-between gap-4"><div><div class="font-semibold">${esc(m.subject)}</div><div class="text-xs text-slate-400">${esc(m.sender)} · ${fmt(m.at)}</div><p class="text-sm mt-2 text-slate-300">${esc(m.snippet)}</p><div class="mt-2 flex gap-1">${(m.keywords || []).map((k) => `<span class="badge b-gray">${esc(k)}</span>`).join('')}</div></div>
      <div class="flex flex-col gap-2"><button class="btn-em" data-act="convert" data-id="${m.id}" data-k="a">Convert to assignment</button><button class="btn-ghost" data-act="convert" data-id="${m.id}" data-k="e">Convert to exam</button><button class="text-xs text-slate-400" data-act="dismiss" data-id="${m.id}">Dismiss</button></div></div>`)).join('') || card('<p class="text-sm text-slate-400">The feed is empty. Add a custom email, send a test email, or connect the demo inbox.</p>')}</div>`;
  },
  settings() {
    const s = S.settings;
    return head('Settings', 'Email, timer and license') + `<div class="grid grid-cols-2 gap-4">
      ${card(`<h3 class="font-semibold mb-3">Campus email</h3><p class="text-sm text-slate-300">${s.connected ? esc(s.studentEmail) + ' · ' + mailModeLabel() : 'Not connected'}</p><p class="text-xs text-slate-400 mt-2">${isRealMode() ? 'Your password is stored encrypted by your operating system, never in plain text.' : mailBridge ? 'Choose IMAP or Office 365 to sync your real inbox, or use the demo inbox.' : 'Real inbox sync needs the UniHub desktop app. In the browser you can use the demo inbox or paste emails in.'}</p><button class="btn mt-3" data-act="${s.connected ? 'disconnect' : 'connect'}">${s.connected ? 'Disconnect / Log out' : 'Connect'}</button>`)}
      ${card(`<h3 class="font-semibold mb-3">Pomodoro lengths (minutes)</h3><div class="grid grid-cols-2 gap-3"><label class="text-sm">Focus<input id="sF" type="number" min="1" class="inp" value="${s.focus}"></label><label class="text-sm">Break<input id="sB" type="number" min="1" class="inp" value="${s.brk}"></label></div><div class="flex gap-2 mt-3"><button class="btn" data-act="saveSet">Save</button><button class="btn-ghost" data-act="testN">Test notification</button></div>`)}
      ${card(`<h3 class="font-semibold mb-2">License</h3><p class="text-sm text-emerald-300">${esc(licSummary())}</p>
      <div class="text-xs text-slate-400 mt-3 mb-1">Customer Device ID</div>
      <div class="flex gap-2 items-center"><input class="inp" readonly style="margin:0;font-family:ui-monospace,Consolas,monospace;letter-spacing:.08em" value="${fmtDev(LICSTATE.dev || '')}" aria-label="Device ID"><button class="btn-ghost" data-act="copyDev">Copy ID<span class="tip hidden" id="devTip">Copied to clipboard</span></button></div>
      ${LICSTATE.rec && LICSTATE.rec.type === 'full' ? '<p class="text-sm mt-4 text-emerald-300">Lifetime access is active. There is no countdown and no expiry.</p>' : `<div class="mt-4"><div class="font-semibold text-sm mb-1">Upgrade to Lifetime</div><p class="text-xs text-slate-400 mb-2">Enter the lifetime key issued for this Device ID.</p><input id="upKey" class="inp" placeholder="XXXX-XXXX-XXXX-XXXX" maxlength="19" autocomplete="off" spellcheck="false" style="font-family:ui-monospace,Consolas,monospace;letter-spacing:.08em"><p id="upErr" class="text-sm text-red-300 mt-1" style="min-height:1.1rem"></p><button class="btn-em mt-2" data-act="upgrade">Activate Key / Upgrade to Lifetime</button></div>`}`, 'col-span-2')}</div>`;
  }
};

let lastTab = null;
function render() {
  $$('.nav').forEach((n) => n.classList.toggle('on', n.dataset.t === tab));
  const v = $('#view'); if (!v) return; v.innerHTML = views[tab](); renderCourseBar();
  const pt = $('#pageTitle'); if (pt) pt.textContent = TITLES[tab];
  if (lastTab !== tab) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); lastTab = tab; }
  if (tab === 'notes' && sel.view) loadViewer();
  if (tab === 'ai') aiAfter();
  tick();
}

// ---------- actions ----------
const acts = {
  theme: () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'),
  bell: () => { bellOpen = !bellOpen; renderBell(); },
  readN: (d) => { const n = S.notifs.find((x) => x.id === d.id); if (n) n.read = true; save(); renderBell(); },
  readAll: () => { S.notifs.forEach((n) => (n.read = true)); save(); renderBell(); },
  clearN: () => { S.notifs = []; save(); renderBell(); },
  openN: (d) => { const n = S.notifs.find((x) => x.id === d.id); if (n) { n.read = true; tab = { deadline: 'assignments', exam: 'exams', email: 'email', lecture: 'lectures' }[n.kind] || tab; } bellOpen = false; save(); renderBell(); render(); },
  toggleSem: (d) => { ui.sem[d.id] = ui.sem[d.id] === false; setHTML('#ntree', treeHTML()); },
  toggleSub: (d) => { ui.sub[d.id] = ui.sub[d.id] === false; setHTML('#ntree', treeHTML()); },
  preview: (d) => { sel.view = d.p; render(); },
  closeView: () => { sel.view = null; if (viewerUrl) URL.revokeObjectURL(viewerUrl); viewerUrl = null; render(); },
  popOut: () => { const f = curNote().files.find((x) => x.path === sel.view); if (viewerUrl && f && fileKind(f.name).mime) window.open(viewerUrl, '_blank'); else api.openFile(sel.view); },
  rmFile: (d) => { const n = curNote(), f = n.files.find((x) => x.path === d.p); if (!f) return; api.deleteFile(f.path); n.files = n.files.filter((x) => x !== f); if (sel.view === d.p) sel.view = null; save(); render(); toast(`Removed ${f.name}`); },
  exportNote: () => {
    const n = curNote(), f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.append(f);
    const d = f.contentWindow.document; d.open();
    d.write(`<!doctype html><title>${esc(n.title)}</title><style>body{font-family:"Segoe UI",Arial,sans-serif;max-width:720px;margin:2rem auto;line-height:1.6;color:#111}h1{font-size:1.7rem;margin-bottom:.2rem}.m{color:#666;font-size:.85rem;margin-bottom:1.5rem}</style><h1>${esc(n.title)}</h1><div class="m">${esc(subj(sel.sub).name)} · ${fmt(n.updated || Date.now())}</div>${$('#ne').innerHTML}`);
    d.close(); setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 3000); }, 250);
  },
  copyDev: async () => { try { await navigator.clipboard.writeText(LICSTATE.dev); } catch { const i = document.createElement('input'); i.value = LICSTATE.dev; document.body.append(i); i.select(); document.execCommand('copy'); i.remove(); } const t = $('#devTip'); if (!t) return; t.classList.remove('hidden'); setTimeout(() => t.classList.add('hidden'), 1600); },
  upgrade: async () => {
    const r = await activateKey('full', val('#upKey')); if (!r.ok) { setText('#upErr', r.error); return; }
    LICSTATE.rec = r.rec; licTick(); render(); ping('License upgraded', 'Lifetime access unlocked. The trial countdown is gone.', 'info');
  },
  setDur: (d) => { const m = d.custom ? Math.round(+val('#' + d.custom)) : +d.m; if (!(m >= 1 && m <= 180)) return toast('Enter a length between 1 and 180 minutes.'); setDur(d.k, m); render(); },
  autofill: () => {
    const t = val('#imText'); if (!t.trim()) return toast('Paste some email text first.');
    const r = parseEmail(t); setVal('#imType', r.type); setVal('#imTitle', r.title); setVal('#imSub', r.sub); setVal('#imCode', r.code); setVal('#imHall', r.hall);
    if (r.when) { setVal('#imWhen', toLocal(r.when)); toast(`Found a ${r.type.toLowerCase()} on ${fmt(r.when)}. Check it, then add.`); } else toast('No date found in the text. Please pick one.');
  },
  clearImp: () => render(),
  addImport: () => {
    if (val('#imText').trim() && !val('#imTitle').trim()) acts.autofill();
    const type = val('#imType'), title = val('#imTitle').trim(), when = val('#imWhen');
    if (!title || !when) return toast('Add a title and a date and time first.');
    const ts = new Date(when).getTime();
    if (type === 'Exam') S.exams.push({ id: uid(), name: title, code: val('#imCode').trim() || '-', hall: val('#imHall').trim() || 'TBA', at: ts });
    else S.assignments.push({ id: uid(), subject: val('#imSub').trim() || 'General', title, due: ts, priority: 'Medium', done: false, files: [] });
    save(); toast(`${type} added: ${title}. See the ${type === 'Exam' ? 'Exams' : 'Assignments'} tab.`); checkAlerts(); render();
  },
  testMail: () => { const m = MAIL_POOL[Math.floor(Math.random() * MAIL_POOL.length)]; addMails([{ ...m, sender: m.sender + ' (test ' + (++testN) + ')' }]); },
  clearMail: () => { S.emails = []; save(); render(); },
  nav: (d) => { tab = d.t; if (tab === 'email') { const md = $('#mailDot'); if (md) md.classList.add('hidden'); } render(); },
  addA: () => modal('Add assignment', [
    { name: 'subject', label: 'Subject', req: 1 }, { name: 'title', label: 'Title', req: 1 }, { name: 'due', label: 'Due date & time', type: 'datetime-local', value: toLocal(inH(48)), req: 1 },
    { name: 'priority', label: 'Priority', type: 'select', options: ['High', 'Medium', 'Low'], value: 'Medium' }, { type: 'files' }],
    (v, files) => S.assignments.push({ id: uid(), subject: v.subject, title: v.title, due: new Date(v.due).getTime(), priority: v.priority, done: false, files })),
  attachP: async (d) => { const p = S.presentations.find((x) => x.id === d.id); if (p) { p.files = (p.files || []).concat(await api.pickFiles()); save(); render(); } },
  attachA: async (d) => { const a = S.assignments.find((x) => x.id === d.id); a.files = (a.files || []).concat(await api.pickFiles()); save(); render(); },
  doneA: (d) => { const a = S.assignments.find((x) => x.id === d.id); a.done = !a.done; save(); render(); },
  delA: (d) => { const a = S.assignments.find((x) => x.id === d.id); (a.files || []).forEach((f) => api.deleteFile(f.path)); S.assignments = S.assignments.filter((x) => x !== a); save(); render(); },
  openF: (d) => api.openFile(d.p),
  addEx: () => modal('Add exam', [{ name: 'name', label: 'Exam name', req: 1 }, { name: 'code', label: 'Module code', req: 1 }, { name: 'hall', label: 'Hall number', req: 1 }, { name: 'at', label: 'Date & time', type: 'datetime-local', value: toLocal(inH(24 * 7)), req: 1 }],
    (v) => S.exams.push({ id: uid(), name: v.name, code: v.code, hall: v.hall, at: new Date(v.at).getTime() })),
  delEx: (d) => { S.exams = S.exams.filter((e) => e.id !== d.id); save(); render(); },
  addT: () => { const i = $('#newT'); if (!i.value.trim()) return; S.tasks.push({ id: uid(), text: i.value.trim(), done: false, date: dayKey() }); save(); render(); },
  togT: (d) => { const t = S.tasks.find((x) => x.id === d.id); t.done = !t.done; save(); render(); },
  delT: (d) => { S.tasks = S.tasks.filter((x) => x.id !== d.id); save(); render(); },
  pomo: (d) => {
    if (d.m === 'toggle') P.run = !P.run;
    else if (d.m === 'reset') { P.run = false; P.total = (P.mode === 'focus' ? S.settings.focus : S.settings.brk) * 60; P.left = P.total; }
    else switchPomo(false);
    render();
  },
  addSem: () => modal('New semester', [{ name: 'name', label: 'Name', value: 'Semester ' + (S.notes.semesters.length + 1), req: 1 }], (v) => S.notes.semesters.push({ id: uid(), name: v.name, subjects: [] })),
  addSub: (d) => modal('New subject', [{ name: 'name', label: 'Subject name', req: 1 }], (v) => S.notes.semesters.find((s) => s.id === d.id).subjects.push({ id: uid(), name: v.name, notes: [] })),
  addNote: (d) => modal('New note', [{ name: 'title', label: 'Title', req: 1 }], (v) => { const n = { id: uid(), title: v.title, html: '', files: [] }; subj(d.id).notes.push(n); sel = { sub: d.id, note: n.id }; }),
  selNote: (d) => { sel = { sub: d.sub, note: d.id }; render(); },
  delNote: () => { const s = subj(sel.sub), n = s.notes.find((x) => x.id === sel.note); n.files.forEach((f) => api.deleteFile(f.path)); s.notes = s.notes.filter((x) => x !== n); sel = {}; save(); render(); },
  noteFile: async () => { curNote().files = curNote().files.concat(await api.pickFiles()); save(); render(); },
  fmt: (d) => { const ne = $('#ne'); if (!ne) return; ne.focus(); document.execCommand(d.c, false, d.v || null); noteChanged(); },
  connect: () => mailModal(),
  disconnect: () => confirmBox('Disconnect campus email?', 'UniHub will log out of your inbox and erase the saved connection and its encrypted password from this computer. Assignments and exams already imported are kept.', 'Disconnect', mailLogout),
  paste: () => modal('Add an email manually', [{ name: 'from', label: 'From' }, { name: 'subject', label: 'Subject', req: 1 }, { name: 'body', label: 'Message text', type: 'textarea' }], (v) => scanPasted(v), 'Scan & add'),
  sync: () => { if (isRealMode()) { if (!mailBridge) toast('Real inbox sync needs the UniHub desktop app.'); else realSync(true); } else if (S.settings.simulate) simSync(); else toast('Manual mode: use "Paste email" to add messages.'); },
  dismiss: (d) => { S.emails = S.emails.filter((m) => m.id !== d.id); save(); render(); },
  convert: (d) => {
    const m = S.emails.find((x) => x.id === d.id);
    if (d.k === 'a') modal('Convert to assignment', [{ name: 'subject', label: 'Subject', value: m.sender, req: 1 }, { name: 'title', label: 'Title', value: m.subject, req: 1 }, { name: 'due', label: 'Due date & time', type: 'datetime-local', value: toLocal(inH(72)), req: 1 }, { name: 'priority', label: 'Priority', type: 'select', options: ['High', 'Medium', 'Low'], value: 'Medium' }],
      (v) => { S.assignments.push({ id: uid(), subject: v.subject, title: v.title, due: new Date(v.due).getTime(), priority: v.priority, done: false, files: [] }); tab = 'assignments'; });
    else modal('Convert to exam', [{ name: 'name', label: 'Exam name', value: m.subject, req: 1 }, { name: 'code', label: 'Module code', req: 1 }, { name: 'hall', label: 'Hall number', req: 1 }, { name: 'at', label: 'Date & time', type: 'datetime-local', value: toLocal(inH(24 * 7)), req: 1 }],
      (v) => { S.exams.push({ id: uid(), name: v.name, code: v.code, hall: v.hall, at: new Date(v.at).getTime() }); tab = 'exams'; });
  },
  saveSet: () => {
    const c = (v, f) => Math.min(180, Math.max(1, Math.round(+v) || f));
    if ($('#sF')) { setDur('focus', c($('#sF').value, 25)); setDur('brk', c($('#sB').value, 5)); }
    toast('Settings saved.'); render();
  },
  testN: async () => { if (window.Notification && Notification.permission === 'default') await Notification.requestPermission(); ping('UniHub', 'Notifications are working.'); }
};
const subj = (id) => S.notes.semesters.flatMap((s) => s.subjects).find((u) => u.id === id);
const curNote = () => subj(sel.sub).notes.find((n) => n.id === sel.note);

document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && acts[el.dataset.act]) acts[el.dataset.act](el.dataset, el); });
document.addEventListener('change', (e) => { if (e.target.matches('input[type=checkbox][data-act]')) acts[e.target.dataset.act](e.target.dataset); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'newT') acts.addT(); });

// ---------- timers & alerts ----------
function switchPomo(auto) {
  if (auto) { beep(); ping('UniHub', P.mode === 'focus' ? 'Focus session done. Take a break.' : 'Break over. Back to focus.'); }
  P.mode = P.mode === 'focus' ? 'brk' : 'focus'; P.total = (P.mode === 'focus' ? S.settings.focus : S.settings.brk) * 60; P.left = P.total; P.run = !!auto;
  if (tab === 'planner' || tab === 'dashboard') render();
}
function tick() {
  const ck = $('#clockChip'); if (ck) ck.textContent = new Date().toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  licTick();
  $$('[data-cd]').forEach((e) => {
    const ms = Math.max(0, +e.dataset.cd - Date.now()), d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4), s = Math.floor(ms % 6e4 / 1e3);
    e.textContent = e.dataset.p ? { d, h, m }[e.dataset.p] : `${d}d ${h}h ${m}m ${s}s`;
  });
  $$('[data-pomo]').forEach((e) => (e.textContent = pomoText()));
  $$('[data-pomo-bar]').forEach((e) => (e.style.width = Math.round(P.left / P.total * 100) + '%'));
}
setInterval(() => { if (P.run && --P.left <= 0) switchPomo(true); if (S) tick(); }, 1000);

function checkAlerts() {
  if (!isLicensed()) return;
  const n = Date.now(), once = (k, kind, t, b) => { if (!S.notified[k]) { S.notified[k] = 1; alertUser(kind, t, b); } };
  S.assignments.forEach((a) => { const ms = a.due - n; if (!a.done && ms > 0 && ms < 864e5) once(a.id + 'a24', 'deadline', 'Assignment due within 24 hours', `${a.title} (${a.subject}) is due ${fmt(a.due)}.`); });
  S.presentations.forEach((p) => { const ms = p.at - n; if (p.status !== 'Delivered' && ms > 0 && ms < 864e5) once(p.id + 'p24', 'deadline', 'Presentation within 24 hours', `${p.title} · ${p.venue || 'venue to be announced'} · ${fmt(p.at)}`); });
  const dk = dayKey(); Object.keys(S.notified).forEach((k) => { if (k.startsWith('lec:') && !k.includes(':' + dk + ':')) delete S.notified[k]; });
  if (S.settings.lecRemind !== false) S.lectures.forEach((l) => {
    const d = new Date(); if (!occursOn(l, d)) return; const ms = lecTs(l, d) - n, lead = (S.settings.lecLead || 15) * 6e4, where = `${hhmm(l.start)}${l.venue ? ' · ' + l.venue : ''}`;
    if (ms > 0 && ms <= lead) once(`lec:${l.id}:${dk}:l`, 'lecture', `${l.subject} starts in ${Math.ceil(ms / 6e4)} min`, where);
    else if (ms <= 0 && ms > -5 * 6e4) once(`lec:${l.id}:${dk}:n`, 'lecture', `${l.subject} is starting now`, where);
  });
  checkExamReminders();
  S.exams.forEach((e) => { const ms = e.at - n; if (ms <= 0) return;
    if (ms < 864e5) once(e.id + 'e1', 'exam', 'Exam within 24 hours', `${e.name} · ${e.hall} · ${fmt(e.at)}`);
    else if (ms < 3 * 864e5) once(e.id + 'e3', 'exam', 'Exam in 3 days', `${e.name} · ${e.hall} · ${fmt(e.at)}`); });
  save();
}


// ---------- theme, notification bell, interactions ----------
const SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
const TITLES = { dashboard: 'Dashboard', assignments: 'Assignments', notes: 'Notes', ai: 'AI Study Assistant', planner: 'Planner & Focus', exams: 'Exams', results: 'Results & GPA', budget: 'Expense Tracker', lectures: 'Lecture timetable', email: 'Campus email', settings: 'Settings' };
let bellOpen = false, testN = 0;
function applyTheme(t) {
  document.documentElement.dataset.theme = t; try { localStorage.setItem('unihub-theme', t); } catch {}
  const b = $('#themeBtn'); if (b) { b.innerHTML = t === 'dark' ? SUN : MOON; b.title = t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'; }
}
const ago = (t) => { const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago'; };
function renderBell() {
  const list = (S && S.notifs) || [], unread = list.filter((n) => !n.read).length, b = $('#bellBadge');
  if (b) { b.textContent = unread > 9 ? '9+' : unread; b.classList.toggle('hidden', !unread); }
  const p = $('#bellPanel'); if (!p) return; p.classList.toggle('hidden', !bellOpen); if (!bellOpen) return;
  p.innerHTML = `<div class="pheader"><b>Notifications</b><div><button class="link" data-act="readAll">Mark all read</button><button class="link" data-act="clearN">Clear all</button></div></div>
  <div class="plist">${list.map((n) => `<div class="nitem ${n.read ? '' : 'unread'}"><button class="nbody" data-act="openN" data-id="${n.id}"><span class="nic ${n.kind}">${NICON[n.kind] || '•'}</span><span class="ntxt"><b>${esc(n.title)}</b><small>${esc(n.body)}</small><em>${ago(n.at)}</em></span></button>${n.read ? '' : `<button class="link" data-act="readN" data-id="${n.id}">Mark as read</button>`}</div>`).join('') || '<p class="empty">You are all caught up.</p>'}</div>`;
}
function setDur(k, min) { // change a Pomodoro length without breaking the running timer: keep elapsed time
  S.settings[k] = min;
  if ((P.mode === 'focus') === (k === 'focus')) { const el = P.total - P.left; P.total = min * 60; P.left = Math.max(1, P.total - el); }
  save(); try { localStorage.setItem('unihub-pomo', JSON.stringify({ focus: S.settings.focus, brk: S.settings.brk })); } catch {}
  tick();
}
function noteChanged() {
  const n = curNote(), ne = $('#ne'); if (!n || !ne) return;
  n.html = ne.innerHTML; n.updated = Date.now(); save();
  setText('#wc', wcText(ne.innerText || ''));
  const el = $('#noteSaved'); if (!el) return; el.textContent = 'Saving…'; el.classList.remove('ok'); clearTimeout(saveFlash);
  saveFlash = setTimeout(() => { const e2 = $('#noteSaved'); if (!e2) return; e2.textContent = 'Auto-saved ✓ ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); e2.classList.add('ok'); }, 450);
}
document.addEventListener('click', (e) => { if (bellOpen && !e.target.closest('#bellWrap')) { bellOpen = false; renderBell(); } });
document.addEventListener('mousedown', (e) => { if (e.target.closest('[data-act="fmt"]')) e.preventDefault(); }); // keep the text selection while formatting
document.addEventListener('paste', (e) => { if (e.target.id === 'ne') { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); } });
document.addEventListener('input', (e) => {
  const id = e.target.id;
  if (id === 'ne') noteChanged();
  else if (id === 'nt') { curNote().title = e.target.value; noteChanged(); setHTML('#ntree', treeHTML()); }
  else if (id === 'nsearch') { noteQ = e.target.value; setHTML('#ntree', treeHTML()); }
  else if (id === 'upKey') { const n = normKey(e.target.value).slice(0, 16); e.target.value = (n.match(/.{1,4}/g) || []).join('-'); setText('#upErr', ''); }
});

// ---------- email text parser (manual importer) ----------
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), DAYS = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ');
function parseWhen(text, defH, defM) {
  const x = text.toLowerCase(), now = new Date(), M = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'; let d = null, m, yr = true;
  if ((m = x.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) d = new Date(+m[1], m[2] - 1, +m[3]);
  else if ((m = x.match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\b/))) d = new Date(+m[3], m[2] - 1, +m[1]);
  else if ((m = x.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + M + '(?:,?\\s+(\\d{4}))?')))) { yr = !!m[3]; d = new Date(+(m[3] || now.getFullYear()), MON.indexOf(m[2]), +m[1]); }
  else if ((m = x.match(new RegExp('\\b' + M + '\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?')))) { yr = !!m[3]; d = new Date(+(m[3] || now.getFullYear()), MON.indexOf(m[1]), +m[2]); }
  else if (/\btomorrow\b/.test(x)) d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  else if (/\b(today|tonight)\b/.test(x)) d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  else if ((m = x.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/))) d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((DAYS.indexOf(m[1]) - now.getDay() + 7) % 7 || 7));
  if (!d || isNaN(d)) return null;
  let h = defH, mi = defM, t;
  if ((t = x.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/))) { h = (+t[1] % 12) + (t[3] === 'pm' ? 12 : 0); mi = +(t[2] || 0); }
  else if ((t = x.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/))) { h = +t[1]; mi = +t[2]; }
  d.setHours(h, mi, 0, 0);
  if (!yr && d.getTime() < Date.now() - DAY) d.setFullYear(d.getFullYear() + 1);
  return d.getTime();
}
function parseEmail(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean), x = text.toLowerCase();
  const subjL = (lines.find((l) => /^subject:/i.test(l)) || lines[0] || '').replace(/^subject:\s*/i, '');
  const fromL = (lines.find((l) => /^from:/i.test(l)) || '').replace(/^from:\s*/i, '').replace(/<.*>/, '').trim(), sl = subjL.toLowerCase();
  const type = /exam|quiz|test|mid-?term/.test(sl) ? 'Exam' : /assignment|deadline|submission|submit|due/.test(sl) ? 'Assignment' : /exam|quiz|midterm|mid-term/.test(x) && !/assignment|submission|submit/.test(x) ? 'Exam' : 'Assignment';
  const code = (text.match(/\b[A-Z]{2,4}\s?-?\d{3,4}\b/) || [''])[0], hall = ((text.match(/\b(?:hall|room|lab)\s*[:#-]?\s*[A-Za-z0-9-]+/i) || [''])[0]).trim();
  return { type, title: subjL.slice(0, 90), sub: code || fromL, code, hall, when: parseWhen(text, type === 'Exam' ? 9 : 23, type === 'Exam' ? 0 : 59) };
}

// =====================================================================
// v4 additions: presentations, projects, PDF download, semester delete, exam timetable parser
// =====================================================================
const TRASH = '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>';
let aSub = 'assign';
let tt = { src: '', name: '', msg: '', rows: [] };
const dateStr = (t) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeStr = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const linkOf = (u) => {
  u = String(u || '').trim();
  if (/^https?:\/\/\S+$/i.test(u)) return u;
  if (/^[\w-]+(\.[\w-]+)*\.(com|org|net|edu|io|dev|lk|us|ac\.[a-z]{2})(\/\S*)?$/i.test(u)) return 'https://' + u;
  return '';
};
const githubOf = (u) => { u = String(u || '').trim(); if (!u) return ''; if (/^[\w.-]+\/[\w.-]+$/.test(u)) u = 'github.com/' + u; return linkOf(u); };
const csv = (s) => String(s || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

// ---------- confirmation dialog (reuses the #modal overlay) ----------
function confirmBox(title, msgHtml, okText, onOk) {
  const m = $('#modal'); m.classList.remove('hidden');
  m.innerHTML = `<div class="glass w-full max-w-md p-6 space-y-3 bg-slate-900" role="alertdialog" aria-modal="true" aria-label="${esc(title)}"><h3 class="text-lg font-semibold">${esc(title)}</h3><p class="text-sm text-slate-300">${msgHtml}</p><div class="flex justify-end gap-2 pt-2"><button class="btn-ghost" id="cc">Cancel</button><button class="btn-danger" id="co">${esc(okText)}</button></div></div>`;
  const close = () => { m.classList.add('hidden'); m.innerHTML = ''; };
  $('#cc', m).onclick = close; $('#co', m).onclick = () => { close(); onOk(); }; $('#co', m).focus();
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#modal') && !$('#modal').classList.contains('hidden')) { const b = $('#mc') || $('#cc'); if (b) b.click(); } });

// ---------- Assignments page: Assignments | Presentations | Projects ----------
const PSTAT = ['Planned', 'Preparing', 'Rehearsed', 'Delivered', 'Postponed'], PCLS = { Planned: 'b-gray', Preparing: 'b-amb', Rehearsed: 'b-em', Delivered: 'b-em', Postponed: 'b-red' };
views.assignments = function () {
  const m = {
    assign: ['Assignments', 'Deadlines and files in one vault', 'addA', 'Add assignment', 'assignList'],
    pres: ['Presentations', 'Dates, venues and status for every talk', 'addP', 'Add presentation', 'presList'],
    proj: ['Projects', 'Team, tech stack, progress and deliverables', 'addPr', 'Add project', 'projList']
  }[aSub];
  const tabs = [['assign', 'Assignments', S.assignments.length], ['pres', 'Presentations', S.presentations.length], ['proj', 'Projects', S.projects.length]]
    .map(([k, l, n]) => `<button class="chip ${aSub === k ? 'on' : ''}" data-act="aTab" data-v="${k}">${l} <span class="count">${n}</span></button>`).join('');
  return head(m[0], m[1], `<button class="btn" data-act="${m[2]}">${m[3]}</button>`) + `<div class="flex gap-2 mb-5 subtabs" role="tablist">${tabs}</div>` + views[m[4]]();
};
views.presList = function () {
  const now = Date.now(), list = S.presentations.filter(inCourse).sort((a, b) => a.at - b.at);
  return `<div class="space-y-3">${list.map((p) => {
    const link = linkOf(p.venue), up = p.at > now && p.status !== 'Delivered';
    return card(`<div class="flex justify-between gap-4"><div style="min-width:0"><div class="font-semibold">${esc(p.title)} ${cbadge(p)}</div>
      <div class="text-sm text-slate-400">${p.subject ? esc(p.subject) + ' · ' : ''}${fmt(p.at)}</div>
      <div class="text-sm mt-2">${link ? `<a class="alink" href="${esc(link)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(p.venue)}</a>` : '📍 ' + esc(p.venue || 'Venue to be announced')}</div>
      ${p.notes ? `<p class="text-xs text-slate-400 mt-2">${esc(p.notes)}</p>` : ''}${p.outline ? `<div class="rfield mt-3"><div class="plabel">Outline / talking points</div><div class="rtext">${esc(p.outline)}</div></div>` : ''}<div class="mt-3 flex flex-wrap gap-1 items-center">${chips(p.files)}<button class="mini" data-act="attachP" data-id="${p.id}" title="Attach slide deck or pitch file" aria-label="Attach file">+</button></div></div>
      <div class="flex flex-col items-end gap-2"><span class="badge ${PCLS[p.status] || 'b-gray'}">${esc(p.status)}</span>${up ? `<span class="text-xs text-emerald-300 cd" data-cd="${p.at}"></span>` : ''}
      <div class="flex gap-2"><select class="inp statsel" data-chg="presStatus" data-id="${p.id}" aria-label="Presentation status">${PSTAT.map((o) => `<option ${o === p.status ? 'selected' : ''}>${o}</option>`).join('')}</select>
      <button class="btn-ghost" data-act="editP" data-id="${p.id}">Edit</button><button class="btn-ghost danger" data-act="delP" data-id="${p.id}">Delete</button></div></div></div>${vault(p)}`, 'wkcard');
  }).join('') || card('<p class="text-sm text-slate-400">No presentations yet. Add one to track its date, venue and status.</p>')}</div>`;
};
const projPct = (p) => (p.deliverables || []).length ? Math.round(p.deliverables.filter((d) => d.done).length / p.deliverables.length * 100) : Math.min(100, Math.max(0, +p.progress || 0));
views.projList = function () {
  return `<div class="space-y-3">${S.projects.filter(inCourse).map((p) => {
    const pct = projPct(p), gh = githubOf(p.github), ds = p.deliverables || [];
    const [lab, cls] = pct >= 100 ? ['Complete', 'b-em'] : pct > 0 ? ['In progress', 'b-amb'] : ['Not started', 'b-gray'];
    return card(`<div class="flex justify-between gap-4"><div style="min-width:0"><div class="font-semibold text-lg">${esc(p.title)} ${cbadge(p)}</div>${p.subject ? `<div class="text-xs text-slate-400">${esc(p.subject)}</div>` : ''}</div>
      <div class="flex items-start gap-2"><span class="badge ${cls}">${lab}</span><button class="btn-ghost" data-act="editPr" data-id="${p.id}">Edit</button><button class="btn-ghost danger" data-act="delPr" data-id="${p.id}">Delete</button></div></div>
      <div class="projgrid mt-3"><div><div class="plabel">Team</div><div class="flex flex-wrap gap-1">${(p.team || []).map((t) => `<span class="badge b-gray">👤 ${esc(t)}</span>`).join('') || '<span class="text-xs text-slate-400">No members listed</span>'}</div></div>
      <div><div class="plabel">Tech stack</div><div class="flex flex-wrap gap-1">${(p.stack || []).map((t) => `<span class="badge b-em">${esc(t)}</span>`).join('') || '<span class="text-xs text-slate-400">Not set</span>'}</div></div>
      <div><div class="plabel">GitHub</div>${gh ? `<a class="alink" href="${esc(gh)}" target="_blank" rel="noopener noreferrer">${esc(gh.replace(/^https?:\/\//, ''))}</a>` : '<span class="text-xs text-slate-400">No repository linked</span>'}</div></div>
      <div class="mt-4"><div class="flex justify-between text-xs mb-1"><span class="plabel" style="margin:0">Progress</span><b>${pct}%</b></div><div class="bar"><i style="width:${pct}%"></i></div>
      ${ds.length ? '' : `<input type="range" min="0" max="100" step="5" value="${pct}" class="prange" data-chg="projProg" data-id="${p.id}" aria-label="Project progress">`}</div>
      <div class="mt-4"><div class="plabel">Deliverables · ${ds.filter((d) => d.done).length}/${ds.length}</div>
      ${ds.map((d) => `<div class="dlrow"><label class="dlitem ${d.done ? 'done' : ''}"><input type="checkbox" data-chg="togD" data-id="${p.id}" data-d="${d.id}" ${d.done ? 'checked' : ''}><span>${esc(d.text)}</span></label><button class="mini" data-act="delD" data-id="${p.id}" data-d="${d.id}" title="Remove deliverable" aria-label="Remove deliverable">×</button></div>`).join('')}
      <div class="flex gap-2 mt-2"><input class="inp" style="margin:0" data-dl="${p.id}" placeholder="Add a deliverable (report, demo, slides…)"><button class="btn-ghost" data-act="addD" data-id="${p.id}">Add</button></div></div>${vault(p)}`);
  }).join('') || card('<p class="text-sm text-slate-400">No projects yet. Add one to track its team, stack, progress and deliverables.</p>')}</div>`;
};
const presModal = (p) => modal(p ? 'Edit presentation' : 'Add presentation', [
  { name: 'title', label: 'Title', value: p && p.title, req: 1 }, { name: 'subject', label: 'Subject / module', value: p && p.subject },
  { name: 'at', label: 'Date & time', type: 'datetime-local', value: toLocal(p ? p.at : inH(24 * 7)), req: 1 },
  { name: 'venue', label: 'Venue or meeting link', value: p && p.venue }, { name: 'status', label: 'Status', type: 'select', options: PSTAT, value: p ? p.status : 'Planned' },
  { name: 'notes', label: 'Notes', type: 'textarea', value: p && p.notes }, { name: 'outline', label: 'Presentation outline / talking points', type: 'textarea', value: p && p.outline },
  ...courseField(p && p.courseId), { type: 'files' }],
  (v, files) => { const o = { title: v.title.trim(), subject: v.subject.trim(), at: new Date(v.at).getTime(), venue: v.venue.trim(), status: v.status, notes: v.notes.trim(), outline: clip(v.outline, 6000), courseId: courseIdFrom(v, p) }; if (p) { Object.assign(p, o); p.files = (p.files || []).concat(files); } else S.presentations.push({ id: uid(), files, sources: [], ...o }); }, p ? 'Save' : 'Add');
const projModal = (p) => modal(p ? 'Edit project' : 'Add project', [
  { name: 'title', label: 'Project title', value: p && p.title, req: 1 }, { name: 'subject', label: 'Subject / module', value: p && p.subject },
  { name: 'team', label: 'Team members (comma separated)', value: p ? (p.team || []).join(', ') : '' }, { name: 'stack', label: 'Tech stack (comma separated)', value: p ? (p.stack || []).join(', ') : '' },
  { name: 'github', label: 'GitHub link', value: p && p.github }, { name: 'progress', label: 'Progress % (used when there are no deliverables)', type: 'number', value: p ? p.progress || 0 : 0 }, ...courseField(p && p.courseId)],
  (v) => { const o = { title: v.title.trim(), subject: v.subject.trim(), team: csv(v.team), stack: csv(v.stack), github: v.github.trim(), progress: Math.min(100, Math.max(0, Math.round(+v.progress) || 0)), courseId: courseIdFrom(v, p) }; if (p) Object.assign(p, o); else S.projects.push({ id: uid(), deliverables: [], sources: [], ...o }); }, p ? 'Save' : 'Add');

// ---------- exam timetable parser ----------
const WD_RE = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thur?s?|fri|sat|sun)\b\.?,?/gi;
function findDate(line) {
  const now = new Date(), MN = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  const mk = (y, mo, d) => { const t = new Date(y, mo, d); return t.getFullYear() === y && t.getMonth() === mo && t.getDate() === d ? t : null; };
  const tries = [
    [/\b(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/, (m) => [mk(+m[1], m[2] - 1, +m[3]), true]],
    [/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})\b/, (m) => [mk(m[3].length === 2 ? 2000 + +m[3] : +m[3], m[2] - 1, +m[1]), true]],
    [new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-]+(?:of\\s+)?' + MN + '(?:[,\\s\\-]+(\\d{4}))?', 'i'), (m) => [mk(+(m[3] || now.getFullYear()), MON.indexOf(m[2].toLowerCase()), +m[1]), !!m[3]]],
    [new RegExp('\\b' + MN + '\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?', 'i'), (m) => [mk(+(m[3] || now.getFullYear()), MON.indexOf(m[1].toLowerCase()), +m[2]), !!m[3]]]
  ];
  for (const [re, fn] of tries) {
    const m = line.match(re); if (!m) continue;
    let [d, yr] = fn(m); if (!d) continue;
    if (!yr && d.getTime() < Date.now() - DAY) d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate());
    return { date: d, text: m[0] };
  }
  return null;
}
function findTimes(s) {
  const T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?', to24 = (h, ap) => (ap ? (+h % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0) : +h);
  let m = s.match(new RegExp('\\b' + T + '\\s*(?:-|–|—|to|until)\\s*' + T + '(?!\\d)', 'i'));
  if (m && (m[2] || m[3] || m[5] || m[6])) {
    let sh = to24(m[1], m[3] || m[6]), eh = to24(m[4], m[6]); if (!m[3] && m[6] && sh > eh) sh -= 12;
    const sm = +(m[2] || 0), em = +(m[5] || 0);
    if (sh < 24 && eh <= 24 && sm < 60 && em < 60) return { text: m[0], sh, sm, eh, em };
  }
  m = s.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?(?!\d)/i) || s.match(/\b(\d{1,2})\.(\d{2})\s*(am|pm)?(?!\d)(?!\s*(?:hrs?|hours?|mins?|minutes?)\b)/i) || s.match(/\b(\d{1,2})()\s*(am|pm)\b/i);
  if (m) { const sh = to24(m[1], m[3]), sm = +(m[2] || 0); if (sh < 24 && sm < 60) return { text: m[0], sh, sm, eh: null, em: null }; }
  return null;
}
function parseTimetable(text, relaxed) {
  const rows = [], seen = new Set(); let cur = null;
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\b([ap])\.m\.?/gi, '$1m').replace(/[ \t\u00a0]+/g, ' ').trim()).filter(Boolean);
  const TYPE = /\b(?:mid[- ]?(?:term|semester|sem)|final|quiz|test|practical|viva|resit|supplementary|assessment|examination|exam)\b/i;
  for (const raw of lines) {
    let s = raw; const d = findDate(s);
    if (d) { s = s.replace(d.text, ' '); cur = d.date; }
    const tm = findTimes(s); if (tm) s = s.replace(tm.text, ' ');
    let hall = '', hm = s.match(/\b(?:venue|location|hall|room)\s*:\s*([A-Za-z0-9][\w-]*(?:\s[A-Za-z0-9][\w-]*)?)/i);
    if (hm) { const p = hm[1].split(' '); hall = /\d/.test(p[0]) ? p[0] : hm[1]; s = s.replace(hm[0], ' '); }
    else if ((hm = s.match(/\b(?:hall|room|lab|auditorium|theatre|theater)\s*[#-]?\s*(?=[\w-]*\d)[\w-]+/i))) { hall = hm[0].replace(/\s+/g, ' ').trim(); s = s.replace(hm[0], ' '); }
    const cm = s.match(/\b[A-Z]{2,4}\s?-?\d{3,4}[A-Z]?\b/); let code = '';
    if (cm) { code = cm[0].replace(/[\s-]+/g, ''); s = s.replace(cm[0], ' '); }
    let rest = s.replace(WD_RE, ' ').replace(/\b(?:date|time|venue|hall|room|subject|course|module|code|exam|session|day)\s*:/gi, ' ').replace(/\b(?:hrs?|hours)\b/gi, ' ')
      .replace(/^\s*\d{1,2}[.)]\s+/, ' ').replace(/[|;•·\t]+/g, ' ').replace(/\s+[-–—]\s+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,:.\-–—]+|[\s,:.\-–—]+$/g, '').trim();
    if (/^(?:(?:subject|exam|course|module|date|time|hall|venue|code|no|day|name|title|paper|start|end)\b\s*)+$/i.test(rest)) continue;
    if (!cur || !(tm || code || hall || (relaxed && d && rest.length >= 4)) || !(rest || code)) continue;
    const hasType = TYPE.test(rest);
    const subject = rest.replace(new RegExp(TYPE.source, 'gi'), ' ').replace(/\s+/g, ' ').replace(/^[\s,:.\-–—]+|[\s,:.\-–—]+$/g, '').trim() || rest || code;
    const name = hasType ? rest : (rest ? subject : code) + ' Exam';
    const dt = new Date(cur); dt.setHours(tm ? tm.sh : 9, tm ? tm.sm : 0, 0, 0);
    let endAt = null; if (tm && tm.eh != null) { const e = new Date(cur); e.setHours(tm.eh, tm.em, 0, 0); if (e > dt) endAt = e.getTime(); }
    const at = dt.getTime(), key = name.toLowerCase() + '|' + at; if (seen.has(key)) continue; seen.add(key);
    const dup = S.exams.some((e) => e.at === at && (String(e.name).toLowerCase() === name.toLowerCase() || (code && e.code === code)));
    rows.push({ id: uid(), name, subject, code: code || '-', hall: hall || 'TBA', at, endAt, noTime: !tm, on: !dup, dup });
  }
  return rows.sort((a, b) => a.at - b.at);
}
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = base + 'pdf.min.js'; s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js'; res(window.pdfjsLib); }; s.onerror = () => rej(new Error('the PDF reader could not be loaded (are you offline?)')); document.head.append(s); });
}
async function pdfToText(file) {
  const lib = await loadPdfJs(), doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise; let out = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent(), lines = [];
    tc.items.filter((i) => i.str.trim()).map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width })).forEach((it) => { const L = lines.find((l) => Math.abs(l.y - it.y) < 3); if (L) L.items.push(it); else lines.push({ y: it.y, items: [it] }); });
    lines.sort((a, b) => b.y - a.y).forEach((L) => { L.items.sort((a, b) => a.x - b.x); out += L.items.map((it, i) => (i ? (it.x - (L.items[i - 1].x + L.items[i - 1].w) > 10 ? '  |  ' : ' ') : '') + it.s).join('') + '\n'; });
    out += '\n';
  }
  return out;
}
function ttRun() {
  tt.rows = parseTimetable(tt.src); if (!tt.rows.length) tt.rows = parseTimetable(tt.src, true);
  const n = tt.rows.length;
  tt.msg = n ? `Found ${n} exam${n > 1 ? 's' : ''}. Review the summary below, untick anything wrong, then add them.` : 'No exams found. Each exam line needs a date plus a time, a module code or a hall (for example "14 Dec 2026 | CS201 Data Structures | 09:00 - 12:00 | Hall B-12"). Check the text box above to see what was read, and fix it there if needed.';
  render();
}
function examTools(ex) {
  const now = Date.now(), next = ex.find((e) => e.at > now), up = ex.filter((e) => e.at > now);
  const imp = card(`<h3 class="font-semibold mb-1">Upload timetable (PDF / Text)</h3><p class="text-xs text-slate-400 mb-3">Upload your exam timetable or paste it below. UniHub extracts exam names, subjects, halls, dates and times. Everything stays on this computer.</p>
    <div class="flex flex-wrap items-center gap-2 mb-3"><label class="btn-em filebtn">Choose PDF / image / text file<input type="file" id="ttFile" accept=".pdf,.txt,.csv,.tsv,.png,.jpg,.jpeg,.webp,image/*,text/plain,application/pdf" hidden></label><span class="text-xs text-slate-400">${esc(tt.name || 'No file chosen')}</span></div>
    <textarea id="ttText" class="inp" rows="5" placeholder="…or paste your timetable here, one exam per line:&#10;14 Dec 2026 | CS201 Data Structures | 09:00 - 12:00 | Hall B-12">${esc(tt.src)}</textarea>
    <div class="flex gap-2 mt-3"><button class="btn" data-act="ttParse">Parse &amp; summarize</button><button class="btn-ghost" data-act="ttClear">Clear</button></div>${tt.msg ? `<p id="ttMsg" class="text-sm mt-3 ${tt.rows.length ? 'text-emerald-300' : 'text-slate-300'}">${esc(tt.msg)}</p>` : ''}`, 'mb-6');
  let prev = '';
  if (tt.rows.length) {
    const firstOn = tt.rows.find((r) => r.on && r.at > now), nOn = tt.rows.filter((r) => r.on).length;
    prev = `<div class="glass p-5 mb-6 enterbox"><div class="flex items-end justify-between mb-3"><div><h3 class="font-semibold">Timetable summary</h3><p class="text-xs text-slate-400">${tt.rows.length} exams found${firstOn ? ' · first starts ' + dateStr(firstOn.at) : ''}</p></div>
      <div class="flex gap-2"><button class="btn-ghost" data-act="ttAll">Select / clear all</button><button class="btn-em" id="ttAddN" data-act="ttAdd">Add ${nOn} to my exams</button></div></div>
      <div class="tblwrap"><table class="tbl"><thead><tr><th></th><th>Exam</th><th>Subject</th><th>Code</th><th>Hall</th><th>Start date</th><th>Time</th><th>Countdown</th></tr></thead><tbody>
      ${tt.rows.map((r, i) => `<tr class="${r === firstOn ? 'nextrow' : ''} ${r.at <= now ? 'past' : ''}"><td><input type="checkbox" data-chg="ttTog" data-i="${i}" ${r.on ? 'checked' : ''} aria-label="Include ${esc(r.name)}"></td>
        <td><b>${esc(r.name)}</b>${r.dup ? ' <span class="badge b-gray">Already added</span>' : ''}</td><td>${esc(r.subject)}</td><td>${esc(r.code)}</td><td>${esc(r.hall)}</td><td><span class="datepill">${dateStr(r.at)}</span></td>
        <td>${timeStr(r.at)}${r.endAt ? ' – ' + timeStr(r.endAt) : ''}${r.noTime ? ' <span class="text-xs text-slate-400">(assumed)</span>' : ''}</td><td>${r.at > now ? `<span class="cd" data-cd="${r.at}"></span>` : '<span class="text-slate-400">Passed</span>'}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  let sched = '';
  if (ex.length) {
    sched = `<div class="grid grid-cols-3 gap-4 mb-4">${card(`<div class="text-sm text-slate-400">Upcoming exams</div><div class="text-3xl font-bold mt-1">${up.length}</div><div class="text-xs text-slate-400 mt-1">${ex.length - up.length} already passed</div>`)}
      ${card(`<div class="text-sm text-slate-400">Next exam starts</div><div class="text-lg font-bold mt-1">${next ? dateStr(next.at) : '—'}</div><div class="text-xs text-slate-400 mt-1">${next ? esc(next.name) + ' · ' + timeStr(next.at) : 'Nothing scheduled'}</div>`)}
      ${card(`<div class="text-sm text-slate-400">Countdown to first paper</div><div class="text-lg font-bold mt-1 text-emerald-300 cd" ${next ? `data-cd="${next.at}"` : ''}>${next ? '' : '—'}</div><div class="text-xs text-slate-400 mt-1">${up.length ? 'Last paper ' + dateStr(up[up.length - 1].at) : ''}</div>`)}</div>
      <div class="glass p-5 mb-2"><h3 class="font-semibold mb-3">Exam schedule</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Exam</th><th>Subject</th><th>Code</th><th>Hall</th><th>Start date</th><th>Time</th><th>Countdown</th></tr></thead><tbody>
      ${ex.map((e) => { const past = e.at <= now, isNext = next && next.id === e.id; return `<tr class="${past ? 'past' : ''} ${isNext ? 'nextrow' : ''}"><td><b>${esc(e.name)}</b>${isNext ? ' <span class="badge b-em">Next</span>' : ''}</td><td>${esc(e.subject || e.name)}</td><td>${esc(e.code)}</td><td>${esc(e.hall)}</td><td><span class="datepill">${dateStr(e.at)}</span></td><td>${timeStr(e.at)}${e.endAt ? ' – ' + timeStr(e.endAt) : ''}</td><td>${past ? '<span class="text-slate-400">Done</span>' : `<span class="cd" data-cd="${e.at}"></span>`}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  }
  return imp + prev + sched;
}
document.addEventListener('input', (e) => { if (e.target.id === 'ttText') tt.src = e.target.value; });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'ttFile') ttLoadFile(t.files[0]);
  const el = t.closest && t.closest('[data-chg]'); if (el && chg[el.dataset.chg]) chg[el.dataset.chg](el.dataset, el);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.dl) acts.addD({ id: e.target.dataset.dl }); });

// ---------- change-event handlers (selects, ranges, checkboxes that must not re-fire on click) ----------
const chg = {
  presStatus: (d, el) => { const p = S.presentations.find((x) => x.id === d.id); if (p) { p.status = el.value; save(); render(); } },
  projProg: (d, el) => { const p = S.projects.find((x) => x.id === d.id); if (p) { p.progress = +el.value; save(); render(); } },
  togD: (d) => { const p = S.projects.find((x) => x.id === d.id), x = p && p.deliverables.find((y) => y.id === d.d); if (x) { x.done = !x.done; save(); render(); } },
  ttTog: (d, el) => { tt.rows[+d.i].on = el.checked; const b = $('#ttAddN'); if (b) b.textContent = `Add ${tt.rows.filter((r) => r.on).length} to my exams`; }
};

// ---------- actions ----------
Object.assign(acts, {
  dlF: (d) => api.downloadFile(d.p, d.n),
  aTab: (d) => { aSub = d.v; render(); },
  addP: () => presModal(null), editP: (d) => presModal(S.presentations.find((x) => x.id === d.id)),
  delP: (d) => { const p = S.presentations.find((x) => x.id === d.id); if (p) confirmBox('Delete presentation?', `<b>${esc(p.title)}</b> will be removed.`, 'Delete', () => { [...(p.files || []), ...(p.sources || []).map((s) => s.file).filter(Boolean)].forEach((f) => api.deleteFile(f.path)); S.presentations = S.presentations.filter((x) => x !== p); save(); render(); toast('Presentation deleted.'); }); },
  addPr: () => projModal(null), editPr: (d) => projModal(S.projects.find((x) => x.id === d.id)),
  delPr: (d) => { const p = S.projects.find((x) => x.id === d.id); if (p) confirmBox('Delete project?', `<b>${esc(p.title)}</b> and its ${(p.deliverables || []).length} deliverable(s) will be removed.`, 'Delete', () => { S.projects = S.projects.filter((x) => x !== p); save(); render(); toast('Project deleted.'); }); },
  addD: (d) => {
    const p = S.projects.find((x) => x.id === d.id), i = $(`[data-dl="${d.id}"]`), t = i && i.value.trim(); if (!p || !t) return;
    p.deliverables.push({ id: uid(), text: t, done: false }); save(); render(); setTimeout(() => { const n = $(`[data-dl="${d.id}"]`); if (n) n.focus(); });
  },
  delD: (d) => { const p = S.projects.find((x) => x.id === d.id); if (p) { p.deliverables = p.deliverables.filter((x) => x.id !== d.d); save(); render(); } },
  delSem: (d) => {
    const s = S.notes.semesters.find((x) => x.id === d.id); if (!s) return;
    const notes = s.subjects.reduce((a, u) => a + u.notes.length, 0), files = s.subjects.flatMap((u) => u.notes.flatMap((n) => n.files || []));
    confirmBox('Delete semester?', `<b>${esc(s.name)}</b> will be permanently deleted together with its ${s.subjects.length} subject${s.subjects.length === 1 ? '' : 's'}, ${notes} note${notes === 1 ? '' : 's'} and ${files.length} attached file${files.length === 1 ? '' : 's'}. This cannot be undone.`, 'Delete semester', () => {
      files.forEach((f) => api.deleteFile(f.path));
      if (sel.sub && s.subjects.some((u) => u.id === sel.sub)) { sel = {}; if (viewerUrl) URL.revokeObjectURL(viewerUrl); viewerUrl = null; }
      S.notes.semesters = S.notes.semesters.filter((x) => x !== s); delete ui.sem[s.id]; save(); render(); toast(`Deleted ${s.name}.`);
    });
  },
  ttParse: () => { tt.src = $('#ttText').value; if (!tt.src.trim()) return toast('Choose a file or paste your timetable first.'); ttRun(); },
  ttClear: () => { tt = { src: '', name: '', msg: '', rows: [] }; render(); },
  ttAll: () => { const all = tt.rows.every((r) => r.on); tt.rows.forEach((r) => (r.on = !all)); render(); },
  ttAdd: () => {
    const pick = tt.rows.filter((r) => r.on); if (!pick.length) return toast('Tick at least one exam to add.');
    pick.forEach((r) => S.exams.push({ id: uid(), name: r.name, subject: r.subject, code: r.code, hall: r.hall, at: r.at, endAt: r.endAt, noTime: r.noTime }));
    tt = { src: '', name: '', msg: '', rows: [] }; save(); checkAlerts(); render(); toast(`Added ${pick.length} exam${pick.length > 1 ? 's' : ''} to your schedule.`);
  }
});

// =====================================================================
// v5 additions: OCR for scanned PDFs/images, lecture timetable + reminders, new dashboard, header search
// =====================================================================
const DN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], LTYPE = ['Lecture', 'Lab', 'Tutorial'];
let lt = { src: '', name: '', msg: '', rows: [] };
const hhmm = (s) => { const [h, m] = String(s || '0:0').split(':'); return new Date(2000, 0, 1, +h, +m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const toHM = (h, m) => String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
const lecTs = (l, d) => { const [h, m] = l.start.split(':'), t = new Date(d); t.setHours(+h, +m, 0, 0); return t.getTime(); };
const lecEndTs = (l, d) => { if (!l.end) return lecTs(l, d) + 36e5; const [h, m] = l.end.split(':'), t = new Date(d); t.setHours(+h, +m, 0, 0); return t.getTime(); };
const lecturesOn = (d) => S.lectures.filter((l) => occursOn(l, d)).sort((a, b) => a.start.localeCompare(b.start));
function nextLecture() {
  const now = Date.now(); let best = null;
  for (let i = 0; i < 70 && !best; i++) { const d = new Date(); d.setDate(d.getDate() + i); lecturesOn(d).forEach((l) => { const at = lecTs(l, d); if (at > now && (!best || at < best.at)) best = { l, at }; }); }
  return best;
}

// ---------- OCR (scanned PDFs and photos of timetables) ----------
const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('could not load ' + src.split('/')[2] + ' (are you online?)')); document.head.append(s); });
async function pdfToCanvases(file) {
  const lib = await loadPdfJs(), doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise, out = [];
  for (let p = 1; p <= Math.min(doc.numPages, 8); p++) { const page = await doc.getPage(p), vp = page.getViewport({ scale: 2.5 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; out.push(c); }
  return out;
}
async function ocrRun(items, say) {
  if (!window.Tesseract) await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
  let page = 0, last = -1;
  const w = await Tesseract.createWorker('eng', 1, { logger: (m) => { if (m.status === 'recognizing text') { const p = Math.round(m.progress * 100); if (p !== last && p % 10 === 0) { last = p; say(`Reading with OCR: page ${page + 1} of ${items.length} · ${p}%`); } } else if (/load|init/i.test(m.status)) say('Preparing OCR (first run downloads language data)…'); } });
  let out = ''; try { for (; page < items.length; page++) { last = -1; out += (await w.recognize(items[page])).data.text + '\n\n'; } } finally { await w.terminate(); }
  return out;
}
async function readAnyFile(f, say) {
  const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf', isImg = /^image\//.test(f.type) || /\.(png|jpe?g|webp|bmp)$/i.test(f.name);
  if (isImg) { say('Reading the image with OCR…'); return ocrRun([f], say); }
  if (!isPdf) return f.text();
  const t = await pdfToText(f); if (t.replace(/\s/g, '').length > 40) return t;
  say('This PDF is a scan (no text layer). Reading it with OCR, this can take a minute…');
  return ocrRun(await pdfToCanvases(f), say);
}
async function ttLoadFile(f) {
  if (!f) return; tt.name = f.name; tt.rows = []; tt.msg = 'Reading ' + f.name + '…'; render();
  const say = (m) => { tt.msg = m; const e = $('#ttMsg'); if (e) e.textContent = m; };
  try { const text = await readAnyFile(f, say); if (!text.trim()) { tt.msg = 'Nothing readable was found. Paste the text instead.'; return render(); } tt.src = text; ttRun(); }
  catch (err) { tt.msg = `Could not read ${f.name}: ${err.message}. You can paste the text instead.`; render(); }
}

// ---------- lecture timetable parser ----------
const DAY_RE = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\b/i;
function parseLectures(text) {
  const rows = [], seen = new Set(); let cur = null;
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\b([ap])\.m\.?/gi, '$1m').replace(/[ \t\u00a0]+/g, ' ').trim()).filter(Boolean);
  for (const raw of lines) {
    let s = raw; const dm = s.match(DAY_RE), idx = dm ? ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(dm[0].slice(0, 3).toLowerCase()) : -1;
    const tm = findTimes(s); if (tm) s = s.replace(tm.text, ' ');
    let hall = '', hm = s.match(/\b(?:venue|location|hall|room)\s*:\s*([A-Za-z0-9][\w-]*(?:\s[A-Za-z0-9][\w-]*)?)/i);
    if (hm) { const p = hm[1].split(' '); hall = /\d/.test(p[0]) ? p[0] : hm[1]; s = s.replace(hm[0], ' '); }
    else if ((hm = s.match(/\b(?:hall|room|lab|auditorium|theatre|theater)\s*[#-]?\s*(?=[\w-]*\d)[\w-]+/i))) { hall = hm[0].replace(/\s+/g, ' ').trim(); s = s.replace(hm[0], ' '); }
    const lm = s.match(/\b(?:Dr|Prof|Mr|Mrs|Ms)\.?\s+[A-Z][\w.'-]*(?:\s[A-Z][\w.'-]*)?/); let lecturer = ''; if (lm) { lecturer = lm[0]; s = s.replace(lm[0], ' '); }
    const cm = s.match(/\b[A-Z]{2,4}\s?-?\d{3,4}[A-Z]?\b/); let code = ''; if (cm) { code = cm[0].replace(/[\s-]+/g, ''); s = s.replace(cm[0], ' '); }
    const rest = s.replace(WD_RE, ' ').replace(/\b(?:date|time|venue|hall|room|subject|course|module|code|lecturer|day)\s*:/gi, ' ').replace(/\b(?:hrs?|hours)\b/gi, ' ')
      .replace(/^\s*\d{1,2}[.)]\s+/, ' ').replace(/[|;•·\t]+/g, ' ').replace(/\s+[-–—]\s+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,:.\-–—]+|[\s,:.\-–—]+$/g, '').trim();
    if (dm && !tm && !code) { cur = idx; continue; }
    const day = dm ? idx : cur; if (dm) cur = idx;
    if (day == null || !tm || !(rest || code)) continue;
    const type = /\b(?:lab|practical)\b/i.test(raw) ? 'Lab' : /tutorial/i.test(raw) ? 'Tutorial' : 'Lecture', start = toHM(tm.sh, tm.sm), subject = rest || code, key = day + start + subject.toLowerCase();
    if (seen.has(key)) continue; seen.add(key);
    const dup = S.lectures.some((l) => l.day === day && l.start === start && l.subject.toLowerCase() === subject.toLowerCase());
    rows.push({ id: uid(), subject, code, day, start, end: tm.eh != null ? toHM(tm.eh % 24, tm.em) : '', venue: hall, lecturer, type, on: !dup, dup });
  }
  return rows.sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.start.localeCompare(b.start));
}
async function ltLoadFile(f) {
  if (!f) return; lt.name = f.name; lt.rows = []; lt.msg = 'Reading ' + f.name + '…'; render();
  const say = (m) => { lt.msg = m; const e = $('#ltMsg'); if (e) e.textContent = m; };
  try { const text = await readAnyFile(f, say); if (!text.trim()) { lt.msg = 'Nothing readable was found. Paste the text instead.'; return render(); } lt.src = text; ltRun(); }
  catch (err) { lt.msg = `Could not read ${f.name}: ${err.message}. You can paste the text instead.`; render(); }
}
function ltRun() {
  lt.rows = parseLectures(lt.src); const n = lt.rows.length;
  lt.msg = n ? `Found ${n} class${n > 1 ? 'es' : ''}. Untick anything wrong, then add them.` : 'No classes found. Each line needs a day and a time, for example "Monday 09:00 - 11:00 CS201 Data Structures Hall B-12". Check the text box to see what was read.';
  render();
}

// ---------- lecture views ----------
// =====================================================================
// v8: Lectures & Timetable calendar (Day / Week / Month / Year) with recurrence rules
// A class is stored as { id, subject, code, day, start, end, venue, lecturer, type,
//   rec: 'weekly' | 'weekdays' | 'monthly' | 'once', date: 'YYYY-MM-DD' (once / monthly anchor),
//   until: 'YYYY-MM-DD' (optional end of a repeating class), sem: 'Semester 3' (optional) }
// Older saves without `rec` are treated as "every week on `day`".
// =====================================================================
const REC = { weekly: 'Every week', weekdays: 'Every weekday (Mon–Fri)', monthly: 'Every month', once: 'Specific date only' };
const REC_KEYS = Object.keys(REC), recKey = (label) => REC_KEYS.find((k) => REC[k] === label) || 'weekly';
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LBADGE = { Lecture: 'b-gray', Lab: 'b-em', Tutorial: 'b-amb' };
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const lv = { view: 'week', cur: startOfToday(), sem: 'all' };

const keyToDate = (k) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || '')); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 ? d : null; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return addDays(x, -((x.getDay() + 6) % 7)); };
const sameDay = (a, b) => dayKey(a) === dayKey(b);
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

// Does class `l` take place on calendar day `d`?
function occursOn(l, d) {
  const k = dayKey(d), rec = l.rec || 'weekly';
  if (rec === 'once') return l.date === k;
  if (l.date && rec !== 'monthly' && k < l.date) return false;
  if (rec === 'monthly') { const s = keyToDate(l.date); if (!s || k < l.date) return false; if (l.until && k > l.until) return false; return d.getDate() === Math.min(s.getDate(), daysIn(d.getFullYear(), d.getMonth())); }
  if (l.until && k > l.until) return false;
  if (rec === 'weekdays') return d.getDay() >= 1 && d.getDay() <= 5;
  return l.day === d.getDay();
}
function recText(l) {
  const r = l.rec || 'weekly', s = keyToDate(l.date), u = keyToDate(l.until), tail = u ? ' until ' + dateStr(u) : '';
  if (r === 'once') return s ? dateStr(s) : 'Specific date';
  if (r === 'weekdays') return 'Every weekday' + tail;
  if (r === 'monthly') return (s ? 'Monthly on the ' + ord(s.getDate()) : 'Monthly') + tail;
  return 'Every ' + DN[l.day] + tail;
}
// Validate and normalise everything read from storage, so edited or corrupted data cannot break the page
function sanitizeLectures(list) {
  const t = (v, n) => String(v == null ? '' : v).slice(0, n), hm = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : '');
  return (Array.isArray(list) ? list : []).filter((l) => l && typeof l === 'object').map((l) => {
    let rec = REC_KEYS.includes(l.rec) ? l.rec : 'weekly';
    const day = Number.isInteger(+l.day) && l.day !== null && l.day !== '' && +l.day >= 0 && +l.day <= 6 ? +l.day : 1;
    const date = keyToDate(l.date) ? l.date : '', until = keyToDate(l.until) ? l.until : '';
    if ((rec === 'once' || rec === 'monthly') && !date) rec = 'weekly';
    return { id: t(l.id, 24) || uid(), subject: t(l.subject, 120).trim(), code: t(l.code, 20), day, start: hm(l.start) || '09:00', end: hm(l.end), venue: t(l.venue, 80), lecturer: t(l.lecturer, 80), type: LTYPE.includes(l.type) ? l.type : 'Lecture', rec, date: rec === 'once' || rec === 'monthly' ? date : '', until: rec === 'once' ? '' : until, sem: t(l.sem, 60).trim() };
  }).filter((l) => l.subject);
}
const lecSems = () => [...new Set(S.lectures.map((l) => l.sem).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const semOk = (l) => lv.sem === 'all' || (lv.sem === '__none' ? !l.sem : l.sem === lv.sem);
const lecturesOnF = (d) => lecturesOn(d).filter(semOk);
const lecMeta = (l) => [l.code, l.venue, l.lecturer].filter(Boolean).map(esc).join(' · ');

// ---------- Add / Edit class ----------
const lecModal = (l) => {
  const base = l && l.date ? l.date : dayKey(lv.cur), rec = l ? l.rec || 'weekly' : 'weekly';
  modal(l ? 'Edit class' : 'Add class', [
    { name: 'subject', label: 'Subject', value: l && l.subject, req: 1 }, { name: 'code', label: 'Module code', value: l && l.code },
    { name: 'rec', label: 'Repeats', type: 'select', options: REC_KEYS.map((k) => REC[k]), value: REC[rec] },
    { name: 'day', label: 'Day of the week', type: 'select', options: DN, value: DN[l ? l.day : lv.cur.getDay()] },
    { name: 'date', label: 'Date', type: 'date', value: base },
    { name: 'until', label: 'Repeat until (optional)', type: 'date', value: l && l.until },
    { name: 'start', label: 'Starts', type: 'time', value: l ? l.start : '09:00', req: 1 }, { name: 'end', label: 'Ends', type: 'time', value: l ? l.end : '11:00' },
    { name: 'venue', label: 'Hall / venue', value: l && l.venue }, { name: 'lecturer', label: 'Lecturer', value: l && l.lecturer },
    { name: 'type', label: 'Type', type: 'select', options: LTYPE, value: l ? l.type : 'Lecture' },
    { name: 'sem', label: 'Semester / block (optional, e.g. Semester 3)', value: l ? l.sem : lv.sem !== 'all' && lv.sem !== '__none' ? lv.sem : '' }],
    (v) => {
      const r = recKey(v.rec), dated = r === 'once' || r === 'monthly', date = keyToDate(v.date) ? v.date : dayKey(lv.cur);
      const o = { subject: v.subject.trim(), code: v.code.trim(), day: dated ? keyToDate(date).getDay() : Math.max(0, DN.indexOf(v.day)), start: v.start, end: v.end && v.end > v.start ? v.end : '', venue: v.venue.trim(), lecturer: v.lecturer.trim(), type: v.type, rec: r, date: dated ? date : '', until: r !== 'once' && keyToDate(v.until) ? v.until : '', sem: v.sem.trim() };
      if (l) Object.assign(l, o); else S.lectures.push({ id: uid(), ...o });
      S.lectures = sanitizeLectures(S.lectures); setTimeout(checkAlerts, 50);
    }, l ? 'Save' : 'Add');
  // show only the fields the chosen repeat rule needs
  const m = $('#modal'), sel = $('[name="rec"]', m), show = (n, on) => { const f = $('[name="' + n + '"]', m), lab = f && f.closest('label'); if (lab) lab.classList.toggle('hidden', !on); };
  const upd = () => { const r = recKey(sel.value); show('day', r === 'weekly'); show('date', r === 'once' || r === 'monthly'); show('until', r !== 'once'); const d = $('[name="date"]', m), lab = d && d.closest('label'); if (lab && lab.firstChild) lab.firstChild.nodeValue = r === 'monthly' ? 'First date (repeats on this day each month)' : 'Date'; };
  sel.onchange = upd; upd();
};

// ---------- calendar pieces ----------
function lecCard(l, d, now) {
  const a = lecTs(l, d), e = lecEndTs(l, d), live = now >= a && now < e, past = now >= e;
  return `<div class="lec ${l.type} ${live ? 'now' : ''} ${past ? 'past' : ''}"><div class="lt">${hhmm(l.start)}${l.end ? ' – ' + hhmm(l.end) : ''}${live ? ' <span class="badge b-em">Now</span>' : ''}</div><div><b>${esc(l.subject)}</b></div><small>${lecMeta(l) || l.type}</small>${l.rec && l.rec !== 'weekly' ? `<small class="rtag">${esc(recText(l))}</small>` : ''}
    <div class="lact"><button class="mini" data-act="editL" data-id="${l.id}" title="Edit class" aria-label="Edit class">✎</button><button class="mini danger" data-act="delL" data-id="${l.id}" title="Delete class" aria-label="Delete class">${TRASH}</button></div></div>`;
}
function lvWeek() {
  const mon = mondayOf(lv.cur), now = Date.now(), today = new Date();
  return `<div class="week7">${[...Array(7)].map((_, i) => {
    const d = addDays(mon, i), list = lecturesOnF(d), isT = sameDay(d, today);
    return `<div class="daycol ${isT ? 'today' : ''}"><div class="dayhead"><button class="dlink" data-act="lvOpen" data-d="${dayKey(d)}" title="Open this day"><span>${DN[d.getDay()].slice(0, 3)}</span><small>${d.getDate()} ${MONS[d.getMonth()]}</small></button>${isT ? '<span class="badge b-em">Today</span>' : `<span class="count">${list.length}</span>`}</div>
      ${list.map((l) => lecCard(l, d, now)).join('') || '<div class="none text-xs">No classes</div>'}</div>`;
  }).join('')}</div>`;
}
function lvDay() {
  const d = lv.cur, list = lecturesOnF(d), now = Date.now();
  if (!list.length) return `<div class="glass p-5"><p class="text-sm text-slate-400">No classes on ${dateStr(d)}.</p><button class="btn mt-3" data-act="addL">Add a class</button></div>`;
  return `<div class="glass p-5 dayrows">${list.map((l) => {
    const a = lecTs(l, d), e = lecEndTs(l, d), live = now >= a && now < e, past = now >= e;
    return `<div class="drowl ${past ? 'opacity-50' : ''}"><div class="dtime"><b>${hhmm(l.start)}</b><small>${l.end ? hhmm(l.end) : ''}</small></div>
      <div class="dmain ${l.type}"><div class="font-semibold">${esc(l.subject)} <span class="badge ${LBADGE[l.type] || 'b-gray'}">${esc(l.type)}</span>${live ? ' <span class="badge b-em">Now</span>' : ''}</div>
      <div class="text-sm text-slate-400">${lecMeta(l) || 'No venue set'}</div><div class="text-xs text-slate-400">${esc(recText(l))}${l.sem ? ' · ' + esc(l.sem) : ''}</div></div>
      <div class="flex gap-2"><button class="btn-ghost" data-act="editL" data-id="${l.id}">Edit</button><button class="btn-ghost danger" data-act="delL" data-id="${l.id}">Delete</button></div></div>`;
  }).join('')}</div>`;
}
function lvMonth() {
  const y = lv.cur.getFullYear(), m = lv.cur.getMonth(), first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, weeks = Math.ceil((lead + daysIn(y, m)) / 7), start = addDays(first, -lead), today = new Date();
  const cells = [...Array(weeks * 7)].map((_, i) => {
    const d = addDays(start, i), list = lecturesOnF(d), shown = list.slice(0, 3), more = list.length - shown.length;
    return `<div class="mcell ${d.getMonth() !== m ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''}" data-act="lvOpen" data-d="${dayKey(d)}"><div class="mtop"><span class="mnum">${d.getDate()}</span>${list.length ? `<span class="count">${list.length}</span>` : ''}</div>
      ${shown.map((l) => `<button class="lchip ${l.type}" data-act="editL" data-id="${l.id}" title="${esc(l.subject)} · ${hhmm(l.start)}${l.venue ? ' · ' + esc(l.venue) : ''}"><b>${hhmm(l.start)}</b> ${esc(l.subject)}</button>`).join('')}${more > 0 ? `<span class="mmore">+${more} more</span>` : ''}</div>`;
  }).join('');
  return `<div class="glass p-4 mwrap"><div class="mgrid mhead">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<span class="mdow">${x}</span>`).join('')}</div><div class="mgrid">${cells}</div></div>`;
}
function lvYear() {
  const y = lv.cur.getFullYear(), today = new Date();
  const months = [...Array(12)].map((_, m) => {
    const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7; let total = 0;
    const days = [...Array(daysIn(y, m))].map((__, i) => { const d = new Date(y, m, i + 1), n = lecturesOnF(d).length; total += n; return `<button class="yd ${n ? 'l' + Math.min(3, n) : ''} ${sameDay(d, today) ? 'today' : ''}" data-act="lvOpen" data-d="${dayKey(d)}" title="${dateStr(d)}${n ? ' · ' + n + ' class' + (n > 1 ? 'es' : '') : ''}" aria-label="${dateStr(d)}${n ? ', ' + n + ' classes' : ''}">${i + 1}</button>`; });
    return `<div class="ymonth"><button class="ymh" data-act="lvMonth" data-d="${dayKey(first)}"><b>${MONTHS[m]}</b><span class="count">${total}</span></button><div class="ygrid">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => `<span class="ydow">${x}</span>`).join('')}${'<span></span>'.repeat(lead)}${days.join('')}</div></div>`;
  }).join('');
  const groups = {}; S.lectures.filter(semOk).forEach((l) => (groups[l.sem || 'No semester'] = groups[l.sem || 'No semester'] || []).push(l));
  const names = Object.keys(groups).sort((a, b) => (a === 'No semester') - (b === 'No semester') || a.localeCompare(b));
  const blocks = names.map((n) => `<div class="glass p-5 semblock"><div class="flex justify-between items-center mb-3"><h4 class="font-semibold">${esc(n)}</h4><span class="count">${groups[n].length} class${groups[n].length === 1 ? '' : 'es'}</span></div>
    ${[...groups[n]].sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.start.localeCompare(b.start)).map((l) => `<div class="drow"><span><b>${esc(l.subject)}</b><span class="text-slate-400"> · ${esc(recText(l))} · ${hhmm(l.start)}${l.end ? ' – ' + hhmm(l.end) : ''}${l.venue ? ' · ' + esc(l.venue) : ''}</span></span><span class="flex gap-2"><button class="mini" data-act="editL" data-id="${l.id}" title="Edit class" aria-label="Edit class">✎</button><button class="mini danger" data-act="delL" data-id="${l.id}" title="Delete class" aria-label="Delete class">${TRASH}</button></span></div>`).join('')}</div>`).join('');
  return `<div class="yeargrid">${months}</div><h3 class="font-semibold mt-6 mb-3">Semesters &amp; blocks</h3><div class="space-y-3">${blocks || '<div class="glass p-5"><p class="text-sm text-slate-400">No classes match this filter.</p></div>'}</div>`;
}
function lvTitle() {
  const d = lv.cur;
  if (lv.view === 'day') return dateStr(d);
  if (lv.view === 'week') { const a = mondayOf(d), b = addDays(a, 6); return `${a.getDate()} ${a.getMonth() !== b.getMonth() ? MONS[a.getMonth()] + ' ' : ''}– ${b.getDate()} ${MONS[b.getMonth()]} ${b.getFullYear()}`; }
  if (lv.view === 'month') return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return String(d.getFullYear());
}
function lvStep(n) {
  const d = new Date(lv.cur), v = lv.view;
  if (v === 'day') d.setDate(d.getDate() + n);
  else if (v === 'week') d.setDate(d.getDate() + 7 * n);
  else { const dd = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + (v === 'month' ? n : 12 * n)); d.setDate(Math.min(dd, daysIn(d.getFullYear(), d.getMonth()))); }
  lv.cur = d;
}

views.lectures = function () {
  const nl = nextLecture(), s = S.settings, on = s.lecRemind !== false, lead = s.lecLead || 15, sems = lecSems(), nOn = lt.rows.filter((r) => r.on).length;
  if (lv.sem !== 'all' && lv.sem !== '__none' && !sems.includes(lv.sem)) lv.sem = 'all';
  const tabs = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${lv.view === k}" class="${lv.view === k ? 'on' : ''}" data-act="lvView" data-v="${k}">${l}</button>`).join('');
  const semSel = sems.length ? `<select class="inp statsel" data-chg="lvSem" aria-label="Filter by semester"><option value="all">All semesters</option>${sems.map((x) => `<option value="${esc(x)}" ${lv.sem === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}${S.lectures.some((l) => !l.sem) ? `<option value="__none" ${lv.sem === '__none' ? 'selected' : ''}>No semester</option>` : ''}</select>` : '';
  const body = { day: lvDay, week: lvWeek, month: lvMonth, year: lvYear }[lv.view]();
  return head('Lecture timetable', 'Your classes by day, week, month or year, with reminders before each one', `<button class="btn" data-act="addL">Add class</button>`) +
    `<div class="lvbar"><div class="seg" role="tablist" aria-label="Calendar view">${tabs}</div>
      <div class="lvnav"><button class="navbtn" data-act="lvStep" data-n="-1" aria-label="Previous">‹</button><span class="lvtitle" aria-live="polite">${esc(lvTitle())}</span><button class="navbtn" data-act="lvStep" data-n="1" aria-label="Next">›</button><button class="btn-ghost" data-act="lvToday">Today</button>${lv.view === 'day' ? `<input type="date" class="inp statsel" data-chg="lvDate" value="${dayKey(lv.cur)}" aria-label="Jump to date">` : ''}</div>${semSel}</div>
    <div class="lvbody mb-6">${body}</div>
    <div class="grid grid-cols-2 gap-4 mb-6">${card(`<div class="text-sm text-slate-400">Next class</div>${nl ? `<div class="text-2xl font-bold mt-1">${esc(nl.l.subject)}</div><div class="text-sm text-slate-400 mt-1">${dateStr(nl.at)} · ${hhmm(nl.l.start)}${nl.l.venue ? ' · ' + esc(nl.l.venue) : ''}</div><div class="text-3xl font-bold mt-3 cd text-emerald-300" data-cd="${nl.at}"></div>` : '<div class="text-sm text-slate-400 mt-2">No classes yet. Add one or upload your lecture timetable below.</div>'}`)}
    ${card(`<h3 class="font-semibold mb-1">Class reminders</h3><p class="text-xs text-slate-400 mb-3">A notification before each class and another when it starts. They show while UniHub is open in a tab.</p>
      <label class="dlitem" style="margin-bottom:.75rem"><input type="checkbox" data-chg="lecRemind" ${on ? 'checked' : ''}><span>Remind me about classes</span></label><div class="flex flex-wrap gap-2">${[5, 10, 15, 30, 60].map((m) => `<button class="chip ${lead === m ? 'on' : ''}" data-act="lecLead" data-m="${m}">${m} min before</button>`).join('')}</div><button class="btn-ghost mt-3" data-act="testN">Test notification</button>`)}</div>
    <details class="glass p-5" ${S.lectures.length && !lt.rows.length && !lt.msg ? '' : 'open'}><summary class="font-semibold" style="cursor:pointer">Upload lecture timetable (PDF / image / text)</summary>
      <p class="text-xs text-slate-400 my-3">Scanned PDFs and photos are read with OCR. Review the result before adding. Uploaded classes repeat every week.</p>
      <div class="flex flex-wrap items-center gap-2 mb-3"><label class="btn-em filebtn">Choose file<input type="file" id="ltFile" accept=".pdf,.txt,.csv,.tsv,.png,.jpg,.jpeg,.webp,image/*,text/plain,application/pdf" hidden></label><span class="text-xs text-slate-400">${esc(lt.name || 'No file chosen')}</span></div>
      <textarea id="ltText" class="inp" rows="5" placeholder="…or paste it, for example:&#10;Monday 09:00 - 11:00 CS201 Data Structures Hall B-12&#10;Wednesday 1:00 PM - 3:00 PM CS230 Database Lab Lab 3">${esc(lt.src)}</textarea>
      <div class="flex gap-2 mt-3"><button class="btn" data-act="ltParse">Parse &amp; summarize</button><button class="btn-ghost" data-act="ltClear">Clear</button>${S.lectures.length ? '<button class="btn-ghost danger" data-act="clearL">Delete all classes</button>' : ''}</div>
      ${lt.msg ? `<p id="ltMsg" class="text-sm mt-3 ${lt.rows.length ? 'text-emerald-300' : 'text-slate-300'}">${esc(lt.msg)}</p>` : ''}
      ${lt.rows.length ? `<div class="flex justify-end gap-2 mt-3"><button class="btn-ghost" data-act="ltAll">Select / clear all</button><button class="btn-em" id="ltAddN" data-act="ltAdd">Add ${nOn} classes</button></div><div class="tblwrap mt-2"><table class="tbl"><thead><tr><th></th><th>Day</th><th>Time</th><th>Subject</th><th>Code</th><th>Venue</th><th>Type</th></tr></thead><tbody>
      ${lt.rows.map((r, i) => `<tr><td><input type="checkbox" data-chg="ltTog" data-i="${i}" ${r.on ? 'checked' : ''} aria-label="Include ${esc(r.subject)}"></td><td><span class="datepill">${DN[r.day]}</span></td><td>${hhmm(r.start)}${r.end ? ' – ' + hhmm(r.end) : ''}</td><td><b>${esc(r.subject)}</b>${r.dup ? ' <span class="badge b-gray">Already added</span>' : ''}</td><td>${esc(r.code || '-')}</td><td>${esc(r.venue || 'TBA')}</td><td>${r.type}</td></tr>`).join('')}</tbody></table></div>` : ''}</details>`;
};
Object.assign(chg, {
  lvSem: (d, el) => { lv.sem = el.value; render(); },
  lvDate: (d, el) => { const k = keyToDate(el.value); if (k) { lv.cur = k; render(); } }
});
Object.assign(acts, {
  lvView: (d) => { if (['day', 'week', 'month', 'year'].includes(d.v)) { lv.view = d.v; render(); } },
  lvStep: (d) => { lvStep(+d.n || 0); render(); },
  lvToday: () => { lv.cur = startOfToday(); render(); },
  lvOpen: (d) => { const k = keyToDate(d.d); if (k) { lv.cur = k; lv.view = 'day'; render(); } },
  lvMonth: (d) => { const k = keyToDate(d.d); if (k) { lv.cur = k; lv.view = 'month'; render(); } }
});

Object.assign(chg, {
  lecRemind: (d, el) => { S.settings.lecRemind = el.checked; save(); toast(el.checked ? 'Class reminders on.' : 'Class reminders off.'); },
  ltTog: (d, el) => { lt.rows[+d.i].on = el.checked; const b = $('#ltAddN'); if (b) b.textContent = `Add ${lt.rows.filter((r) => r.on).length} classes`; }
});
Object.assign(acts, {
  addL: () => lecModal(null), editL: (d) => lecModal(S.lectures.find((x) => x.id === d.id)),
  delL: (d) => { const l = S.lectures.find((x) => x.id === d.id); if (l) confirmBox('Delete class?', `<b>${esc(l.subject)}</b> (${esc(recText(l))}) at ${hhmm(l.start)} will be removed.`, 'Delete', () => { S.lectures = S.lectures.filter((x) => x !== l); save(); render(); }); },
  clearL: () => confirmBox('Delete all classes?', `All ${S.lectures.length} classes will be removed.`, 'Delete all', () => { S.lectures = []; save(); render(); }),
  lecLead: (d) => { S.settings.lecLead = +d.m; save(); render(); toast(`You will be reminded ${d.m} minutes before each class.`); },
  ltParse: () => { lt.src = $('#ltText').value; if (!lt.src.trim()) return toast('Choose a file or paste your timetable first.'); ltRun(); },
  ltClear: () => { lt = { src: '', name: '', msg: '', rows: [] }; render(); },
  ltAll: () => { const all = lt.rows.every((r) => r.on); lt.rows.forEach((r) => (r.on = !all)); render(); },
  ltAdd: () => { const pick = lt.rows.filter((r) => r.on); if (!pick.length) return toast('Tick at least one class to add.'); pick.forEach((r) => S.lectures.push({ id: uid(), subject: r.subject, code: r.code, day: r.day, start: r.start, end: r.end, venue: r.venue, lecturer: r.lecturer, type: r.type })); lt = { src: '', name: '', msg: '', rows: [] }; save(); checkAlerts(); render(); toast(`Added ${pick.length} class${pick.length > 1 ? 'es' : ''}.`); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'ltFile') ltLoadFile(e.target.files[0]); });
document.addEventListener('input', (e) => { if (e.target.id === 'ltText') lt.src = e.target.value; });

// ---------- redesigned dashboard ----------
views.dashboard = function () {
  const now = Date.now(), pend = S.assignments.filter((a) => !a.done && a.due), ex = S.exams.filter((e) => e.at > now).sort((a, b) => a.at - b.at), nx = ex[0], nl = nextLecture(), hr = new Date().getHours();
  const todays = lecturesOn(new Date()), pr = progress(), pres = S.presentations.filter((p) => p.at > now && p.status !== 'Delivered').sort((a, b) => a.at - b.at);
  const who = (S.settings.studentEmail || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const sc = (act, ic, t, sub, extra = '') => `<button class="scene" data-act="${act}" ${extra}><i>${ic}</i><span style="min-width:0"><b>${t}</b><small>${sub}</small></span></button>`;
  return `<div class="mb-6"><div class="text-sm text-slate-400">${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div><h1 class="bigh">${hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'}${who ? ', ' + esc(who) : ''}</h1>
    <p class="text-sm text-slate-400">${pend.length} pending assignment${pend.length === 1 ? '' : 's'} · ${ex.length} upcoming exam${ex.length === 1 ? '' : 's'} · ${todays.length} class${todays.length === 1 ? '' : 'es'} today</p></div>
  <div class="scenes">${sc('addA', '✎', 'Assignment', 'Add a deadline')}${sc('addEx', '⚑', 'Exam', 'Add an exam')}${sc('addL', '🎓', 'Class', nl ? 'Next: ' + esc(nl.l.subject) : 'Add a class')}${sc('nav', '◷', 'Focus', 'Start a session', 'data-t="planner"')}${sc('nav', '⇪', 'Timetable', 'Upload exams', 'data-t="exams"')}</div>
  <div class="grid grid-cols-4 gap-4 mb-6">
    ${card(`<div class="text-sm text-slate-400">Pending assignments</div><div class="text-4xl font-bold mt-1">${pend.length}</div><div class="text-xs text-slate-400 mt-1">${pend.filter((a) => a.due - now < 864e5).length} due within 24h</div>`)}
    ${card(`<div class="text-sm text-slate-400">Upcoming exams</div><div class="text-4xl font-bold mt-1">${ex.length}</div><div class="text-xs text-slate-400 mt-1">${nx ? 'Next in <span class="cd text-emerald-300" data-cd="' + nx.at + '"></span>' : 'None scheduled'}</div>`)}
    ${card(`<div class="flex items-center justify-between"><div><div class="text-sm text-slate-400">Today's progress</div><div class="text-4xl font-bold mt-1">${pr}%</div></div><div class="donut" aria-hidden="true"><svg viewBox="0 0 36 36" focusable="false"><circle cx="18" cy="18" r="15.5" pathLength="100"/><circle cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${pr} 100" transform="rotate(-90 18 18)"/></svg></div></div>`)}
    ${card(`<div class="text-sm text-slate-400">Focus timer</div><div class="text-4xl font-bold mt-1 cd ${P.run ? 'pulse' : ''}" data-pomo>${pomoText()}</div><div class="text-xs text-slate-400 mt-1">${P.mode === 'focus' ? 'Focus session' : 'Break'}${P.run ? ' running' : ''}</div>`)}</div>
  <div class="grid grid-cols-2 gap-4 mb-4">
    ${card(`<div class="flex justify-between mb-3"><h3 class="font-semibold">Today's classes</h3><button class="link" data-act="nav" data-t="lectures">Timetable</button></div>${todays.map((l) => { const a = lecTs(l, new Date()), e = lecEndTs(l, new Date()), live = now >= a && now < e; return `<div class="flex justify-between py-2 border-b border-slate-700/40 text-sm ${now >= e ? 'opacity-50' : ''}"><span><b>${hhmm(l.start)}</b> ${esc(l.subject)}<span class="text-slate-400">${l.venue ? ' · ' + esc(l.venue) : ''}</span></span><span class="badge ${live ? 'b-em' : 'b-gray'}">${live ? 'Now' : l.type}</span></div>`; }).join('') || '<p class="text-sm text-slate-400">No classes today.</p>'}`)}
    ${card(`<h3 class="font-semibold mb-3">Next deadlines</h3>${pend.sort((a, b) => a.due - b.due).slice(0, 4).map((a) => { const [l, c] = urgency(a.due - now); return `<div class="flex justify-between py-2 border-b border-slate-700/40 text-sm"><span>${esc(a.title)}<span class="text-slate-400"> · ${esc(a.subject)}</span></span><span class="badge ${c}">${l}</span></div>`; }).join('') || '<p class="text-sm text-slate-400">Nothing pending. Add an assignment to start tracking.</p>'}`)}</div>
  <div class="grid grid-cols-3 gap-4">
    ${card(`<h3 class="font-semibold mb-3">Upcoming presentations</h3>${pres.slice(0, 3).map((p) => `<div class="flex justify-between py-2 border-b border-slate-700/40 text-sm"><span>${esc(p.title)}<span class="text-slate-400"> · ${fmt(p.at)}</span></span><span class="badge ${PCLS[p.status] || 'b-gray'}">${esc(p.status)}</span></div>`).join('') || '<p class="text-sm text-slate-400">No presentations scheduled.</p>'}`)}
    ${card(`<h3 class="font-semibold mb-3">Recent campus email alerts</h3>${S.emails.slice(0, 3).map((m) => `<div class="py-2 border-b border-slate-700/40 text-sm"><div class="font-medium">${esc(m.subject)}</div><div class="text-xs text-slate-400">${esc(m.sender)}</div></div>`).join('') || '<p class="text-sm text-slate-400">No alerts yet.</p>'}`)}
    ${(() => { const g = cgpa(); return card(`<div class="flex justify-between mb-3"><h3 class="font-semibold">Current GPA</h3><button class="link" data-act="nav" data-t="results">Results</button></div><div class="text-4xl font-bold">${f2(g.gpa)}</div><div class="text-xs text-slate-400 mt-1">${g.credits} credits · ${S.results.semesters.length} semester${S.results.semesters.length === 1 ? '' : 's'}</div><div class="text-sm mt-3">${honours(g.gpa)}</div>`); })()}</div>`;
};

// ---------- header search ----------
function gsResults(q) {
  q = q.trim().toLowerCase(); if (q.length < 2) return [];
  const has = (...f) => f.some((x) => String(x || '').toLowerCase().includes(q)), out = [];
  S.assignments.filter((a) => has(a.title, a.subject)).forEach((a) => out.push(['✎', a.title, WKIND[a.kind || 'campus'].label + ' · ' + a.subject, 'assignments', a.kind || 'all']));
  S.assignments.forEach((a) => { const s = (a.sources || []).find((x) => has(x.title, x.authors, x.citation)); if (s && !has(a.title, a.subject)) out.push(['📚', s.title || 'Reference', 'Source · ' + a.title, 'assignments', a.kind]); });
  (S.papers || []).filter((p) => has(p.code, p.module, p.title, p.file && p.file.name)).forEach((p) => out.push(['📝', p.title || p.module, `${PP_TYPES[p.type].label} · ${p.code} · ${p.year}`, 'papers', '']));
  S.presentations.filter((p) => has(p.title, p.subject, p.venue)).forEach((p) => out.push(['▶', p.title, 'Presentation', 'assignments', 'pres']));
  S.projects.filter((p) => has(p.title, (p.stack || []).join(' '))).forEach((p) => out.push(['◈', p.title, 'Project', 'assignments', 'proj']));
  S.exams.filter((e) => has(e.name, e.code, e.subject)).forEach((e) => out.push(['⚑', e.name, 'Exam · ' + dateStr(e.at), 'exams', '']));
  S.lectures.filter((l) => has(l.subject, l.code, l.venue, l.lecturer)).forEach((l) => out.push(['🎓', l.subject, `Class · ${recText(l)} ${hhmm(l.start)}`, 'lectures', '']));
  S.notes.semesters.forEach((s) => s.subjects.forEach((u) => u.notes.filter((n) => has(n.title, u.name)).forEach((n) => out.push(['❏', n.title, `Note · ${u.name}`, 'notes', u.id + '|' + n.id]))));
  return out.slice(0, 8);
}
document.addEventListener('input', (e) => {
  if (e.target.id !== 'gs') return; const p = $('#gsPanel'), r = gsResults(e.target.value); if (!p) return;
  p.classList.toggle('hidden', e.target.value.trim().length < 2);
  p.innerHTML = r.map(([ic, t, sub, tb, x]) => `<button class="gsitem" data-act="gsGo" data-t="${tb}" data-x="${esc(x)}"><i>${ic}</i><span><b>${esc(t)}</b><small>${esc(sub)}</small></span></button>`).join('') || '<p class="empty">No matches.</p>';
});
document.addEventListener('click', (e) => { if (!e.target.closest('#gsWrap')) { const p = $('#gsPanel'); if (p) p.classList.add('hidden'); } });
acts.gsGo = (d) => {
  tab = d.t; if (d.t === 'assignments' && d.x) aSub = d.x; if (d.t === 'notes' && d.x) { const [su, no] = d.x.split('|'); sel = { sub: su, note: no }; }
  const g = $('#gs'); if (g) g.value = ''; const gp = $('#gsPanel'); if (gp) gp.classList.add('hidden'); render();
};

// =====================================================================
// v6 additions: Results & GPA (semesters, subjects, grades, calculator, target planner)
// =====================================================================
const GR = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'E', 'F'];
const DEF_SCALE = { 'A+': 4, 'A': 4, 'A-': 3.7, 'B+': 3.3, 'B': 3, 'B-': 2.7, 'C+': 2.3, 'C': 2, 'C-': 1.7, 'D+': 1.3, 'D': 1, 'E': 0, 'F': 0 };
const scaleNow = () => ({ ...DEF_SCALE, ...(S.settings.gradeScale || {}) });
const f2 = (n) => (n == null || isNaN(n) ? '—' : n.toFixed(2));
function gpaOf(rows) {
  const sc = scaleNow(); let c = 0, q = 0;
  rows.forEach((r) => { const p = sc[r.grade], cr = +r.credits; if (p == null || !(cr > 0)) return; c += cr; q += p * cr; });
  return { credits: c, points: q, gpa: c ? q / c : null };
}
const cgpa = () => gpaOf(S.results.semesters.flatMap((s) => s.subjects));
const honours = (g) => g == null ? 'No graded subjects yet' : g >= 3.7 ? 'First Class' : g >= 3.3 ? 'Second Class (Upper)' : g >= 3 ? 'Second Class (Lower)' : g >= 2 ? 'General Pass' : 'Below pass mark';
let gc = { rows: [{ credits: 3, grade: 'A' }, { credits: 3, grade: 'B+' }, { credits: 3, grade: 'B' }], target: 3.5, remaining: 60 };

const semRModal = (s) => modal(s ? 'Rename semester' : 'Add semester', [{ name: 'name', label: 'Semester name', value: s ? s.name : `Year ${Math.floor(S.results.semesters.length / 2) + 1} Semester ${(S.results.semesters.length % 2) + 1}`, req: 1 }],
  (v) => { if (s) s.name = v.name.trim(); else S.results.semesters.push({ id: uid(), name: v.name.trim(), subjects: [] }); }, s ? 'Save' : 'Add');
const subRModal = (sem, u) => modal(u ? 'Edit subject' : 'Add subject to ' + sem.name, [
  { name: 'name', label: 'Subject', value: u && u.name, req: 1 }, { name: 'code', label: 'Module code', value: u && u.code },
  { name: 'credits', label: 'Credits', type: 'number', value: u ? u.credits : 3, req: 1 }, { name: 'grade', label: 'Grade', type: 'select', options: ['Not graded', ...GR], value: u && u.grade ? u.grade : 'Not graded' }],
  (v) => { const o = { name: v.name.trim(), code: v.code.trim(), credits: Math.max(0, +v.credits || 0), grade: v.grade === 'Not graded' ? '' : v.grade }; if (u) Object.assign(u, o); else sem.subjects.push({ id: uid(), ...o }); }, u ? 'Save' : 'Add');
const gradeOpts = (cur) => `<option value="">Not graded</option>${GR.map((g) => `<option ${g === cur ? 'selected' : ''}>${g}</option>`).join('')}`;

views.results = function () {
  const sems = S.results.semesters, cg = cgpa(), sc = scaleNow(), cur = cg;
  const sg = sems.map((s) => ({ s, g: gpaOf(s.subjects) })), best = sg.filter((x) => x.g.gpa != null).sort((a, b) => b.g.gpa - a.g.gpa)[0];
  const calc = gpaOf(gc.rows), projC = cur.credits + calc.credits, proj = projC ? (cur.points + calc.points) / projC : null;
  const need = gc.remaining > 0 ? (gc.target * (cur.credits + gc.remaining) - cur.points) / gc.remaining : null;
  const needMsg = need == null ? 'Enter the credits you have left.' : need > 4 ? `Not reachable: you would need ${f2(need)}, above the 4.0 maximum.` : need <= 0 ? 'Already secured. Even straight zeros would keep you at or above your target.' : `You need an average GPA of <b>${f2(need)}</b> across your remaining ${gc.remaining} credits.`;
  const pct = cg.gpa == null ? 0 : Math.round(cg.gpa / 4 * 100);
  return head('Results & GPA', 'Semester results, subjects and your cumulative GPA', `<button class="btn" data-act="addSemR">Add semester</button>`) +
    `<div class="grid grid-cols-3 gap-4 mb-6">
      ${card(`<div class="flex items-center justify-between"><div><div class="text-sm text-slate-400">Current GPA (cumulative)</div><div class="text-5xl font-bold mt-1">${f2(cg.gpa)}</div><div class="text-xs text-slate-400 mt-1">out of 4.00</div></div><div class="donut" aria-hidden="true"><svg viewBox="0 0 36 36" focusable="false"><circle cx="18" cy="18" r="15.5" pathLength="100"/><circle cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 18 18)"/></svg></div></div>`)}
      ${card(`<div class="text-sm text-slate-400">Credits counted</div><div class="text-4xl font-bold mt-1">${cg.credits}</div><div class="text-xs text-slate-400 mt-1">${sems.length} semester${sems.length === 1 ? '' : 's'}${best ? ' · best ' + esc(best.s.name) + ' (' + f2(best.g.gpa) + ')' : ''}</div>`)}
      ${card(`<div class="text-sm text-slate-400">Estimated class</div><div class="text-xl font-bold mt-2">${honours(cg.gpa)}</div><div class="text-xs text-slate-400 mt-1">Common 4.0 boundaries. Your university's rules may differ.</div>`)}</div>
    ${sg.length > 1 ? card(`<h3 class="font-semibold mb-3">Semester GPA trend</h3><div class="bars">${sg.map(({ s, g }) => `<div class="barcol"><b>${f2(g.gpa)}</b><div style="height:${g.gpa == null ? 4 : Math.max(4, g.gpa / 4 * 100)}%"></div><small>${esc(s.name)}</small></div>`).join('')}</div>`, 'mb-6') : ''}
    <div class="space-y-4 mb-6">${sg.map(({ s, g }) => card(`<div class="flex justify-between items-center mb-3 gap-3"><div style="min-width:0"><div class="font-semibold text-lg">${esc(s.name)}</div><div class="text-xs text-slate-400">${s.subjects.length} subject${s.subjects.length === 1 ? '' : 's'} · ${g.credits} credits counted</div></div>
      <div class="flex items-center gap-2"><div class="text-right mr-2"><div class="plabel" style="margin:0">SGPA</div><div class="text-2xl font-bold">${f2(g.gpa)}</div></div><button class="btn-ghost" data-act="addSubR" data-id="${s.id}">Add subject</button><button class="mini" data-act="editSemR" data-id="${s.id}" title="Rename semester" aria-label="Rename semester">✎</button><button class="mini danger" data-act="delSemR" data-id="${s.id}" title="Delete semester results" aria-label="Delete semester results">${TRASH}</button></div></div>
      ${s.subjects.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>Code</th><th>Subject</th><th>Credits</th><th>Grade</th><th>Points</th><th></th></tr></thead><tbody>${s.subjects.map((u) => `<tr><td>${esc(u.code || '-')}</td><td><b>${esc(u.name)}</b></td><td>${u.credits}</td>
      <td><select class="inp statsel" data-chg="resGrade" data-s="${s.id}" data-id="${u.id}" aria-label="Grade for ${esc(u.name)}">${gradeOpts(u.grade)}</select></td><td>${u.grade && sc[u.grade] != null ? sc[u.grade].toFixed(1) : '—'}</td>
      <td style="white-space:nowrap"><button class="mini" data-act="editSubR" data-s="${s.id}" data-id="${u.id}" title="Edit subject" aria-label="Edit subject">✎</button> <button class="mini danger" data-act="delSubR" data-s="${s.id}" data-id="${u.id}" title="Delete subject" aria-label="Delete subject">${TRASH}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="text-sm text-slate-400">No subjects yet. Add the subjects you took this semester.</p>'}`)).join('') || card('<p class="text-sm text-slate-400">No semesters yet. Add a semester, then its subjects and grades, and your GPA is calculated automatically.</p>')}</div>
    <h3 class="font-semibold mb-3">GPA calculator</h3>
    <div class="grid grid-cols-2 gap-4 mb-6">
      ${card(`<div class="font-semibold mb-1">Plan a semester</div><p class="text-xs text-slate-400 mb-3">Enter credits and expected grades to see the semester GPA and what it does to your current GPA.</p>
        ${gc.rows.map((r, i) => `<div class="gcrow"><input class="inp" type="number" min="0" step="any" value="${r.credits}" data-chg="gcC" data-i="${i}" aria-label="Credits"><select class="inp" data-chg="gcG" data-i="${i}" aria-label="Expected grade">${GR.map((g) => `<option ${g === r.grade ? 'selected' : ''}>${g}</option>`).join('')}</select><button class="mini danger" data-act="gcDel" data-i="${i}" title="Remove row" aria-label="Remove row">×</button></div>`).join('')}
        <div class="flex gap-2 mt-2"><button class="btn-ghost" data-act="gcAdd">Add subject</button><button class="btn-ghost" data-act="gcSave">Save as semester</button></div>
        <div class="grid grid-cols-2 gap-3 mt-4"><div class="statbox"><div class="plabel">Semester GPA</div><div class="text-2xl font-bold">${f2(calc.gpa)}</div></div><div class="statbox"><div class="plabel">Projected current GPA</div><div class="text-2xl font-bold text-emerald-300">${f2(proj)}</div></div></div>`)}
      ${card(`<div class="font-semibold mb-1">Target GPA planner</div><p class="text-xs text-slate-400 mb-3">Work out the average you need in your remaining credits to reach a target.</p>
        <label class="text-xs text-slate-400">Target GPA<input class="inp" type="number" min="0" max="4" step="0.01" value="${gc.target}" data-chg="gcT" data-k="target"></label>
        <label class="text-xs text-slate-400 mt-3 block">Credits remaining<input class="inp" type="number" min="0" step="1" value="${gc.remaining}" data-chg="gcT" data-k="remaining"></label>
        <div class="statbox mt-4"><div class="plabel">Result</div><div class="text-sm">${needMsg}</div></div>`)}</div>
    <details class="glass p-5"><summary class="font-semibold" style="cursor:pointer">Grade scale</summary><p class="text-xs text-slate-400 my-3">Edit the points for each grade if your university uses a different scale.</p>
      <div class="scalegrid">${GR.map((g) => `<label class="text-xs text-slate-400">${g}<input class="inp" type="number" min="0" max="5" step="0.1" value="${sc[g]}" data-chg="scaleSet" data-g="${g}"></label>`).join('')}</div><button class="btn-ghost mt-3" data-act="scaleReset">Reset to default</button></details>`;
};
Object.assign(chg, {
  resGrade: (d, el) => { const s = S.results.semesters.find((x) => x.id === d.s), u = s && s.subjects.find((x) => x.id === d.id); if (u) { u.grade = el.value; save(); render(); } },
  gcC: (d, el) => { gc.rows[+d.i].credits = Math.max(0, +el.value || 0); render(); },
  gcG: (d, el) => { gc.rows[+d.i].grade = el.value; render(); },
  gcT: (d, el) => { gc[d.k] = Math.max(0, +el.value || 0); render(); },
  scaleSet: (d, el) => { S.settings.gradeScale = { ...(S.settings.gradeScale || {}), [d.g]: Math.max(0, +el.value || 0) }; save(); render(); }
});
Object.assign(acts, {
  addSemR: () => semRModal(null), editSemR: (d) => semRModal(S.results.semesters.find((x) => x.id === d.id)),
  delSemR: (d) => { const s = S.results.semesters.find((x) => x.id === d.id); if (s) confirmBox('Delete semester results?', `<b>${esc(s.name)}</b> and its ${s.subjects.length} subject${s.subjects.length === 1 ? '' : 's'} will be removed, and your current GPA will be recalculated.`, 'Delete', () => { S.results.semesters = S.results.semesters.filter((x) => x !== s); save(); render(); toast('Semester results deleted.'); }); },
  addSubR: (d) => subRModal(S.results.semesters.find((x) => x.id === d.id), null),
  editSubR: (d) => { const s = S.results.semesters.find((x) => x.id === d.s); if (s) subRModal(s, s.subjects.find((x) => x.id === d.id)); },
  delSubR: (d) => { const s = S.results.semesters.find((x) => x.id === d.s); if (s) { s.subjects = s.subjects.filter((x) => x.id !== d.id); save(); render(); } },
  gcAdd: () => { gc.rows.push({ credits: 3, grade: 'A' }); render(); }, gcDel: (d) => { gc.rows.splice(+d.i, 1); render(); },
  gcSave: () => { if (!gc.rows.length) return toast('Add at least one subject first.'); modal('Save as semester', [{ name: 'name', label: 'Semester name', value: 'Planned semester', req: 1 }], (v) => { S.results.semesters.push({ id: uid(), name: v.name.trim(), subjects: gc.rows.map((r, i) => ({ id: uid(), name: 'Subject ' + (i + 1), code: '', credits: r.credits, grade: r.grade })) }); }, 'Save'); },
  scaleReset: () => { delete S.settings.gradeScale; save(); render(); toast('Grade scale reset.'); }
});

// ---------- Budget tab: markup lives in budget-component.html, logic in budget.js (Alpine) ----------
const BUDGET_HTML = `<!-- ===== UniHub Expense & Budget Tracker (Tailwind + Alpine.js) =====
     Needs: Tailwind CDN, Alpine 3 (defer), and budget.js loaded BEFORE Alpine. -->
<section x-data="expenseTracker()" x-cloak class="bt space-y-6 text-slate-100" @keydown.escape.window="showBudget = false; showEdit = false">

  <!-- Header: title, month switcher, PDF export -->
  <div class="flex flex-wrap items-end justify-between gap-4">
    <div>
      <p class="text-sm text-slate-400">Student finances</p>
      <h1 class="text-3xl font-bold tracking-tight text-white">Expense &amp; Budget Tracker</h1>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <div class="bt-glass shadow-2xl shadow-black/20 flex items-center rounded-full border border-white/10 bg-white/5 backdrop-blur-xl">
        <button type="button" @click="shiftMonth(-1)" aria-label="Previous month" class="rounded-full p-2.5 transition hover:bg-white/10" x-html="icon('left')"></button>
        <span class="min-w-[9rem] px-2 text-center text-sm font-medium text-white" x-text="monthLabel"></span>
        <button type="button" @click="shiftMonth(1)" aria-label="Next month" class="rounded-full p-2.5 transition hover:bg-white/10" x-html="icon('right')"></button>
      </div>
      <button type="button" @click="exportPdf()" class="bt-glass shadow-2xl shadow-black/20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-xl transition hover:-translate-y-0.5 hover:bg-white/10 active:scale-95">
        <span x-html="icon('download')"></span> Export PDF Summary
      </button>
    </div>
  </div>

  <!-- 1. Financial overview cards -->
  <div class="grid gap-4 md:grid-cols-3">
    <!-- Budget / income -->
    <div class="bt-glass shadow-2xl shadow-black/20 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl transition duration-300 hover:-translate-y-0.5 hover:scale-[1.02] hover:border-white/20 hover:bg-white/[0.08]">
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-center gap-3 text-sm text-slate-400">
          <span class="grid h-10 w-10 place-items-center rounded-xl bg-sky-400/15 text-sky-300" x-html="icon('banknote', 'h-5 w-5')"></span>
          Total budget / income
        </div>
        <button type="button" @click="openBudget()" class="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10 active:scale-95">
          <span x-html="icon('pencil', 'h-3.5 w-3.5')"></span> Edit
        </button>
      </div>
      <p class="mt-4 text-3xl font-bold tracking-tight text-white" x-text="hasBudget ? fmt(income) : 'Not set'"></p>
      <p class="mt-1 text-xs text-slate-400" x-text="hasBudget ? 'Allowance, part-time pay and savings' : 'Tap Edit to set a monthly budget'"></p>
    </div>

    <!-- Total expenses -->
    <div class="bt-glass shadow-2xl shadow-black/20 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl transition duration-300 hover:-translate-y-0.5 hover:scale-[1.02] hover:border-white/20 hover:bg-white/[0.08]">
      <div class="flex items-center gap-3 text-sm text-slate-400">
        <span class="grid h-10 w-10 place-items-center rounded-xl bg-orange-400/15 text-orange-300" x-html="icon('receipt', 'h-5 w-5')"></span>
        Total expenses
      </div>
      <p class="mt-4 text-3xl font-bold tracking-tight text-white" x-text="fmt(spent)"></p>
      <div class="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
        <div class="h-full rounded-full transition-all duration-700" :class="tone.bar" :style="{ width: (hasBudget ? Math.min(100, usedPct) : 0) + '%' }"></div>
      </div>
      <p class="mt-2 text-xs text-slate-400"><span x-text="monthExpenses.length"></span> transactions<span x-show="hasBudget"> &middot; <span x-text="usedPct"></span>% of budget used</span></p>
    </div>

    <!-- Remaining balance (green / red) -->
    <div class="rounded-2xl border p-5 backdrop-blur-xl transition duration-300 hover:-translate-y-0.5 hover:scale-[1.02] hover:border-white/20" :class="tone.box">
      <div class="flex items-center gap-3 text-sm text-slate-400">
        <span class="grid h-10 w-10 place-items-center rounded-xl bg-white/10" :class="tone.text" x-html="icon('wallet', 'h-5 w-5')"></span>
        Remaining balance
      </div>
      <p class="mt-4 text-3xl font-bold tracking-tight transition-colors" :class="tone.text" x-text="hasBudget ? fmt(remaining) : fmt(-spent)"></p>
      <p class="mt-1 text-xs font-medium" :class="tone.text" x-text="tone.msg"></p>
    </div>
  </div>

  <div class="grid gap-6 lg:grid-cols-5">
    <!-- 2. Quick add expense -->
    <form @submit.prevent="add()" class="bt-glass shadow-2xl shadow-black/20 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl lg:col-span-2" novalidate>
      <h2 class="mb-4 flex items-center gap-2 text-lg font-semibold text-white"><span class="text-emerald-400" x-html="icon('plus', 'h-5 w-5')"></span> Quick add expense</h2>
      <div class="space-y-4">
        <div>
          <label for="bt-title" class="mb-1.5 block text-xs font-medium text-slate-400">Description</label>
          <input id="bt-title" x-ref="title" x-model="form.title" type="text" maxlength="80" placeholder="e.g. Library printouts, Dinner at canteen"
            class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-white/30 focus:bg-white/10">
          <p x-show="errors.title" x-text="errors.title" class="mt-1 text-xs text-red-400"></p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="bt-amount" class="mb-1.5 block text-xs font-medium text-slate-400">Amount (LKR)</label>
            <input id="bt-amount" x-model="form.amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00"
              class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-white/30 focus:bg-white/10">
            <p x-show="errors.amount" x-text="errors.amount" class="mt-1 text-xs text-red-400"></p>
          </div>
          <div>
            <label for="bt-date" class="mb-1.5 block text-xs font-medium text-slate-400">Date</label>
            <input id="bt-date" x-model="form.date" type="date"
              class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none transition [color-scheme:dark] focus:border-white/30 focus:bg-white/10">
            <p x-show="errors.date" x-text="errors.date" class="mt-1 text-xs text-red-400"></p>
          </div>
        </div>
        <div>
          <label for="bt-cat" class="mb-1.5 block text-xs font-medium text-slate-400">Category</label>
          <select id="bt-cat" x-model="form.category"
            class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-white/30 focus:bg-white/10 [&>option]:bg-slate-900 [&>option]:text-white">
            <template x-for="c in categories" :key="c.id"><option :value="c.id" x-text="c.label"></option></template>
          </select>
        </div>
        <button type="submit" :disabled="busy === 'loading'" class="relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-3 text-sm font-semibold text-emerald-950 shadow-lg shadow-emerald-500/25 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-emerald-500/40 active:scale-95 disabled:opacity-90">
          <span x-show="!busy" class="flex items-center gap-2"><span x-html="icon('plus', 'h-4 w-4')"></span> Add Expense</span>
          <span x-show="busy === 'loading'" x-cloak class="flex items-center gap-2"><span class="spin"></span> Adding...</span>
          <span x-show="busy === 'done'" x-cloak class="flex items-center gap-2"><svg class="chk h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg> Added</span>
        </button>
      </div>
    </form>

    <!-- 3. Expense breakdown -->
    <div class="bt-glass shadow-2xl shadow-black/20 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl lg:col-span-3">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-white">Where your money goes</h2>
        <span class="text-xs text-slate-400" x-text="monthLabel"></span>
      </div>
      <template x-if="!breakdown.length">
        <div class="grid place-items-center rounded-xl border border-dashed border-white/10 py-14 text-center text-sm text-slate-400">
          <p>No expenses in <span x-text="monthLabel"></span> yet.</p>
          <p class="mt-1 text-xs">Add one on the left and your breakdown appears here.</p>
        </div>
      </template>
      <div x-show="breakdown.length" class="grid items-center gap-6 sm:grid-cols-[10rem_1fr]">
        <div class="relative mx-auto h-40 w-40">
          <svg viewBox="0 0 42 42" class="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="21" cy="21" r="15.915" fill="none" stroke="currentColor" stroke-width="5" class="text-white/10"></circle>
            <g x-html="donutSvg"></g>
          </svg>
          <div class="absolute inset-0 grid place-content-center text-center">
            <span class="text-[10px] uppercase tracking-wider text-slate-400">Spent</span>
            <span class="text-sm font-bold text-white" x-text="fmt(spent)"></span>
          </div>
        </div>
        <div class="space-y-3">
          <template x-for="c in breakdown" :key="c.id">
            <div>
              <div class="mb-1 flex items-center justify-between gap-3 text-sm">
                <span class="flex min-w-0 items-center gap-2 text-white"><span class="grid h-6 w-6 shrink-0 place-items-center rounded-lg" :class="c.chip" x-html="icon(c.icon, 'h-3.5 w-3.5')"></span><span class="truncate" x-text="c.label"></span></span>
                <span class="shrink-0 tabular-nums text-slate-300"><span class="font-semibold text-white" x-text="fmt(c.total)"></span> &middot; <span x-text="c.pct.toFixed(0)"></span>%</span>
              </div>
              <div class="h-2 overflow-hidden rounded-full bg-white/10"><div class="h-full rounded-full transition-all duration-700" :class="c.bar" :style="{ width: c.pct + '%' }"></div></div>
            </div>
          </template>
          <p x-show="topLeak" class="mt-1 flex items-start gap-2 rounded-xl bg-white/5 p-3 text-xs text-slate-300">
            <span class="mt-0.5 text-orange-300" x-html="icon('flame', 'h-4 w-4')"></span>
            <span>Biggest spend: <b class="text-white" x-text="topLeak && topLeak.label"></b> at <b class="text-white" x-text="topLeak && topLeak.pct.toFixed(0)"></b>% of this month's spending<span x-show="topLeak && topLeak.ofBudget !== null"> (<span x-text="topLeak && topLeak.ofBudget"></span>% of your budget)</span>.</span>
          </p>
        </div>
      </div>
    </div>
  </div>

  <!-- 4. Recent transactions -->
  <div class="bt-glass shadow-2xl shadow-black/20 overflow-hidden rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl">
    <div class="flex flex-wrap items-center justify-between gap-3 p-5">
      <h2 class="text-lg font-semibold text-white">Recent transactions</h2>
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative">
          <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" x-html="icon('search')"></span>
          <input x-model.debounce.150ms="q" type="search" placeholder="Search expenses" aria-label="Search expenses"
            class="bt-input w-56 rounded-full border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-white/30 focus:bg-white/10">
        </div>
        <select x-model="filterCat" aria-label="Filter by category"
          class="bt-input rounded-full border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white outline-none transition focus:border-white/30 [&>option]:bg-slate-900 [&>option]:text-white">
          <option value="all">All categories</option>
          <template x-for="c in categories" :key="c.id"><option :value="c.id" x-text="c.label"></option></template>
        </select>
        <button type="button" x-show="filtersActive" @click="clearFilters()" class="inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs text-slate-300 transition hover:bg-white/10"><span x-html="icon('x', 'h-3.5 w-3.5')"></span> Clear</button>
      </div>
    </div>
    <div class="overflow-x-auto">
      <table class="w-full min-w-[34rem] text-sm">
        <thead>
          <tr class="text-left text-xs uppercase tracking-wider text-slate-400">
            <th class="px-5 py-2.5 font-medium">Date</th><th class="px-5 py-2.5 font-medium">Description</th><th class="px-5 py-2.5 font-medium">Category</th><th class="px-5 py-2.5 text-right font-medium">Amount</th><th class="w-24 px-3 py-2.5"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <template x-for="e in filtered" :key="e.id">
            <tr class="border-t border-white/5 transition hover:bg-white/5">
              <td class="whitespace-nowrap px-5 py-3 text-slate-400" x-text="niceDate(e.date)"></td>
              <td class="px-5 py-3 font-medium text-white" x-text="e.title"></td>
              <td class="px-5 py-3"><span class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium" :class="catOf(e.category).badge"><span x-html="icon(catOf(e.category).icon, 'h-3 w-3')"></span><span x-text="catOf(e.category).label"></span></span></td>
              <td class="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-white" x-text="fmt(e.amount)"></td>
              <td class="whitespace-nowrap px-3 py-3 text-right"><button type="button" @click="openEdit(e)" aria-label="Edit expense" title="Edit" class="rounded-lg p-2 text-slate-500 transition hover:bg-sky-500/15 hover:text-sky-300 active:scale-90" x-html="icon('pencil')"></button><button type="button" :data-id="e.id" @click.prevent="removeBtn($event)" aria-label="Delete expense" title="Delete" class="rounded-lg p-2 text-slate-500 transition hover:bg-red-500/15 hover:text-red-400 active:scale-90" x-html="icon('trash')"></button></td>
            </tr>
          </template>
          <template x-if="!filtered.length">
            <tr class="border-t border-white/5"><td colspan="5" class="px-5 py-12 text-center text-slate-400" x-text="filtersActive ? 'No expenses match your search or filter.' : 'No expenses recorded for ' + monthLabel + '.'"></td></tr>
          </template>
        </tbody>
      </table>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 px-5 py-3 text-xs text-slate-400">
      <span>Showing <span x-text="filtered.length"></span> of <span x-text="monthExpenses.length"></span> this month</span>
      <button type="button" x-show="expenses.length" @click="clearAll()" class="rounded-full px-3 py-1 text-xs font-medium transition active:scale-95" :class="clearArmed ? 'bg-red-500 text-white' : 'text-red-300 hover:bg-red-500/10'" x-text="clearArmed ? 'Click again to delete all ' + expenses.length + ' transactions' : 'Clear all'"></button>
      <span>Total shown: <b class="text-white" x-text="fmt(filteredTotal)"></b></span>
    </div>
  </div>

  <!-- Edit budget modal -->
  <div x-show="showBudget" x-transition.opacity x-cloak class="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" @click.self="showBudget = false" role="dialog" aria-modal="true" aria-label="Edit monthly budget">
    <div x-show="showBudget" x-transition class="bt-modal bt-glass w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900/90 p-6 shadow-2xl backdrop-blur-xl">
      <h3 class="text-lg font-semibold text-white">Budget for <span x-text="monthLabel"></span></h3>
      <p class="mt-1 text-xs text-slate-400">Total money available this month: allowance from home, part-time earnings, savings.</p>
      <label for="bt-budget" class="mb-1.5 mt-4 block text-xs font-medium text-slate-400">Amount (LKR)</label>
      <input id="bt-budget" x-ref="budgetInput" x-model="budgetDraft" @keydown.enter.prevent="saveBudget()" type="number" inputmode="decimal" min="0" step="0.01" placeholder="e.g. 30000"
        class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-white/30">
      <p x-show="budgetErr" x-text="budgetErr" class="mt-1 text-xs text-red-400"></p>
      <div class="mt-3 flex flex-wrap gap-2">
        <template x-for="v in [10000, 20000, 30000, 50000]" :key="v"><button type="button" @click="budgetDraft = v" class="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300 transition hover:bg-white/10" x-text="v.toLocaleString('en-US')"></button></template>
        <button type="button" x-show="prevBudget > 0" @click="budgetDraft = prevBudget" class="rounded-full border border-sky-400/30 px-3 py-1 text-xs text-sky-300 transition hover:bg-sky-400/10">Same as last month</button>
      </div>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" x-show="hasBudget" @click="clearBudget()" class="mr-auto rounded-full px-4 py-2 text-sm text-red-300 transition hover:bg-red-500/10">Remove budget</button>
        <button type="button" @click="showBudget = false" class="rounded-full px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10">Cancel</button>
        <button type="button" @click="saveBudget()" class="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-300 active:scale-95">Save budget</button>
      </div>
    </div>
  </div>

  <!-- Edit expense modal -->
  <div x-show="showEdit" x-transition.opacity x-cloak class="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" @click.self="closeEdit()" role="dialog" aria-modal="true" aria-label="Edit expense">
    <form @submit.prevent="saveEdit()" x-show="showEdit" x-transition class="bt-modal bt-glass w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900/90 p-6 shadow-2xl backdrop-blur-xl" novalidate>
      <h3 class="text-lg font-semibold text-white">Edit expense</h3>
      <div class="mt-4 space-y-4">
        <div>
          <label for="bt-e-title" class="mb-1.5 block text-xs font-medium text-slate-400">Description</label>
          <input id="bt-e-title" x-ref="editTitle" x-model="draft.title" type="text" maxlength="80" class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-white/30 focus:bg-white/10">
          <p x-show="editErrors.title" x-text="editErrors.title" class="mt-1 text-xs text-red-400"></p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="bt-e-amount" class="mb-1.5 block text-xs font-medium text-slate-400">Amount (LKR)</label>
            <input id="bt-e-amount" x-model="draft.amount" type="number" inputmode="decimal" min="0" step="0.01" class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-white/30 focus:bg-white/10">
            <p x-show="editErrors.amount" x-text="editErrors.amount" class="mt-1 text-xs text-red-400"></p>
          </div>
          <div>
            <label for="bt-e-date" class="mb-1.5 block text-xs font-medium text-slate-400">Date</label>
            <input id="bt-e-date" x-model="draft.date" type="date" class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none transition [color-scheme:dark] focus:border-white/30 focus:bg-white/10">
            <p x-show="editErrors.date" x-text="editErrors.date" class="mt-1 text-xs text-red-400"></p>
          </div>
        </div>
        <div>
          <label for="bt-e-cat" class="mb-1.5 block text-xs font-medium text-slate-400">Category</label>
          <select id="bt-e-cat" x-model="draft.category" class="bt-input w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-white/30 focus:bg-white/10 [&>option]:bg-slate-900 [&>option]:text-white">
            <template x-for="c in categories" :key="c.id"><option :value="c.id" x-text="c.label"></option></template>
          </select>
        </div>
      </div>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" @click="closeEdit()" class="rounded-full px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10">Cancel</button>
        <button type="submit" class="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-300 active:scale-95">Update expense</button>
      </div>
    </form>
  </div>

  <!-- Toast with undo -->
  <div x-show="toast.msg" x-transition x-cloak class="bt-modal bt-glass fixed bottom-6 right-6 z-[70] flex max-w-sm items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/90 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur-xl" role="status">
    <span x-text="toast.msg"></span>
    <button type="button" x-show="toast.undo" @click="toast.undo()" class="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold transition hover:bg-white/20">Undo</button>
  </div>
</section>
`;
views.budget = () => BUDGET_HTML;

// =====================================================================
// v7: premium UI helpers (save feedback, stat cards with sparklines, new dashboard)
// =====================================================================
const CHECK_SVG = '<svg class="chk" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>';
let ssT;
const SAVE_SPIN = '<svg class="sp spin-svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9" /></svg>';
function saveState(s) {
  const e = document.getElementById('saveState'); if (!e) return; clearTimeout(ssT);
  let t = e.querySelector('.st-txt');
  if (!t) { e.innerHTML = SAVE_SPIN + CHECK_SVG + '<span class="st-txt"></span>'; t = e.querySelector('.st-txt'); } // self-heal if the markup was overwritten
  e.className = 'savestate ' + s;
  if (t) t.textContent = s === 'saving' ? 'Saving…' : 'All changes saved';
  if (s === 'saved') ssT = setTimeout(() => (e.className = 'savestate'), 2400);
}

const STAT_ICO = {
  tasks: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  gpa: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  budget: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  exams: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>'
};
function spark(vals, color) {
  vals = vals && vals.length > 1 ? vals : [0, 0];
  const w = 96, h = 30, mx = Math.max(...vals), mn = Math.min(...vals), r = mx - mn || 1, id = 'sp' + Math.random().toString(36).slice(2, 7);
  const pts = vals.map((v, i) => [(i / (vals.length - 1) * w).toFixed(1), (h - 3 - (v - mn) / r * (h - 8)).toFixed(1)]), line = 'M' + pts.map((p) => p.join(' ')).join(' L');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${line} L${w} ${h} L0 ${h} Z" fill="url(#${id})"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
const statCard = (o) => `<button type="button" class="stat lift" style="--tint:${o.tint}" data-act="nav" data-t="${o.go}"><div class="stat-top"><span class="stat-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20" aria-hidden="true">${STAT_ICO[o.ic]}</svg></span><span class="sbadge ${o.tone}"><i class="gdot"></i>${o.badge}</span></div>
  <div class="stat-label">${o.label}</div><div class="stat-val">${o.value}</div><div class="stat-foot"><span class="stat-hint">${o.hint}</span>${spark(o.spark, o.tint)}</div></button>`;
function budgetNow() {
  try {
    const d = JSON.parse(localStorage.getItem('unihub-budget-v1') || 'null') || {}, n = new Date(), p2 = (x) => String(x).padStart(2, '0'), ym = `${n.getFullYear()}-${p2(n.getMonth() + 1)}`;
    const ex = (d.expenses || []).filter((e) => e && typeof e.amount === 'number'), income = +(d.budgets || {})[ym] || 0;
    const spent = ex.filter((e) => String(e.date).slice(0, 7) === ym).reduce((a, e) => a + Math.round(e.amount * 100), 0) / 100;
    const days = [...Array(7)].map((_, i) => { const t = new Date(n); t.setDate(n.getDate() - 6 + i); const k = `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`; return ex.filter((e) => e.date === k).reduce((a, e) => a + e.amount, 0); });
    return { income, spent, rem: income - spent, days };
  } catch (e) { return { income: 0, spent: 0, rem: 0, days: [0, 0] }; }
}
const lkr = (n) => 'LKR ' + Math.round(n).toLocaleString('en-US');

views.dashboard = function () {
  const now = Date.now(), day0 = new Date().setHours(0, 0, 0, 0), pend = S.assignments.filter((a) => !a.done && a.due), ex = S.exams.filter((e) => e.at > now).sort((a, b) => a.at - b.at), nx = ex[0], nl = nextLecture(), hr = new Date().getHours();
  const todays = lecturesOn(new Date()), pr = progress(), pres = S.presentations.filter((p) => p.at > now && p.status !== 'Delivered').sort((a, b) => a.at - b.at);
  const who = (S.settings.studentEmail || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const sc = (act, ic, t, sub, extra = '') => `<button class="scene" data-act="${act}" ${extra}><i>${ic}</i><span style="min-width:0"><b>${t}</b><small>${sub}</small></span></button>`;
  // stat data
  const due24 = pend.filter((a) => a.due - now < 864e5).length, perDay = [...Array(7)].map((_, i) => pend.filter((a) => { const d = (a.due - day0) / 864e5; return d >= i && d < i + 1; }).length);
  const cg = cgpa(), sg = S.results.semesters.map((s) => gpaOf(s.subjects).gpa).filter((g) => g != null), dl = sg.length > 1 ? sg[sg.length - 1] - sg[sg.length - 2] : null;
  const b = budgetNow(), low = b.income && b.rem < b.income * 0.1;
  const perWeek = [...Array(6)].map((_, i) => ex.filter((e) => (e.at - day0) / 6048e5 >= i && (e.at - day0) / 6048e5 < i + 1).length);
  const stats = [
    { go: 'assignments', ic: 'tasks', tint: '#6366f1', label: 'Pending tasks', value: pend.length, badge: due24 ? `${due24} due soon` : 'All clear', tone: due24 ? 'warn' : 'ok', hint: pend.length ? `${pend.length} assignment${pend.length === 1 ? '' : 's'} open` : 'Nothing pending', spark: perDay },
    { go: 'results', ic: 'gpa', tint: '#a78bfa', label: 'Current GPA', value: f2(cg.gpa), badge: dl == null ? (cg.gpa == null ? 'No data' : honours(cg.gpa).split(' (')[0]) : `${dl >= 0 ? '▲' : '▼'} ${Math.abs(dl).toFixed(2)}`, tone: dl == null ? 'mute' : dl >= 0 ? 'ok' : 'bad', hint: `${cg.credits} credits · ${S.results.semesters.length} semester${S.results.semesters.length === 1 ? '' : 's'}`, spark: sg },
    { go: 'budget', ic: 'budget', tint: '#34d399', label: 'Budget left this month', value: b.income ? lkr(b.rem) : 'Set budget', badge: !b.income ? 'Not set' : b.rem < 0 ? 'Over budget' : low ? 'Low balance' : 'On track', tone: !b.income ? 'mute' : b.rem < 0 || low ? 'bad' : 'ok', hint: b.income ? `${lkr(b.spent)} spent of ${lkr(b.income)}` : 'Track your spending', spark: b.days },
    { go: 'exams', ic: 'exams', tint: '#22d3ee', label: 'Upcoming exams', value: ex.length, badge: nx ? (nx.at - now < 7 * 864e5 ? 'Within a week' : 'Scheduled') : 'None yet', tone: nx ? (nx.at - now < 7 * 864e5 ? 'warn' : 'ok') : 'mute', hint: nx ? `${esc(nx.name)} · <span class="cd" data-cd="${nx.at}"></span>` : 'Upload your timetable', spark: perWeek }
  ];
  return `<div class="mb-6"><div class="text-sm text-slate-400">${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div><h1 class="bigh">${hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'}${who ? ', ' + esc(who) : ''}</h1>
    <p class="text-sm text-slate-400">${pend.length} pending assignment${pend.length === 1 ? '' : 's'} · ${ex.length} upcoming exam${ex.length === 1 ? '' : 's'} · ${todays.length} class${todays.length === 1 ? '' : 'es'} today</p></div>
  <div class="scenes">${sc('addA', '✎', 'Assignment', 'Add a deadline')}${sc('addEx', '⚑', 'Exam', 'Add an exam')}${sc('addL', '🎓', 'Class', nl ? 'Next: ' + esc(nl.l.subject) : 'Add a class')}${sc('nav', '◷', 'Focus', 'Start a session', 'data-t="planner"')}${sc('nav', '💰', 'Expense', 'Track spending', 'data-t="budget"')}</div>
  <div class="grid grid-cols-4 gap-4 mb-6">${stats.map(statCard).join('')}</div>
  <div class="grid grid-cols-3 gap-4 mb-4">
    ${card(`<div class="flex items-center gap-4"><div class="donut" aria-hidden="true"><svg viewBox="0 0 36 36" focusable="false"><circle cx="18" cy="18" r="15.5" pathLength="100"/><circle cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${pr} 100" transform="rotate(-90 18 18)"/></svg></div><div><div class="text-sm text-slate-400">Today's progress</div><div class="text-4xl font-bold">${pr}%</div></div></div>
      <div class="mt-4 pt-4 flex items-center justify-between" style="border-top:1px solid var(--line)"><div><div class="text-xs text-slate-400">Focus timer</div><div class="text-2xl font-bold cd ${P.run ? 'pulse' : ''}" data-pomo>${pomoText()}</div></div><button class="btn-em" data-act="pomo" data-m="toggle">${P.run ? 'Pause' : 'Start'}</button></div>`)}
    ${card(`<div class="flex justify-between mb-3"><h3 class="font-semibold">Today's classes</h3><button class="link" data-act="nav" data-t="lectures">Timetable</button></div>${todays.map((l) => { const a = lecTs(l, new Date()), e = lecEndTs(l, new Date()), live = now >= a && now < e; return `<div class="drow ${now >= e ? 'opacity-50' : ''}"><span><b>${hhmm(l.start)}</b> ${esc(l.subject)}<span class="text-slate-400">${l.venue ? ' · ' + esc(l.venue) : ''}</span></span><span class="badge ${live ? 'b-em' : 'b-gray'}">${live ? 'Now' : l.type}</span></div>`; }).join('') || '<p class="text-sm text-slate-400">No classes today.</p>'}`)}
    ${card(`<h3 class="font-semibold mb-3">Next deadlines</h3>${[...pend].sort((a, b) => a.due - b.due).slice(0, 4).map((a) => { const [l, c] = urgency(a.due - now); return `<div class="drow"><span>${esc(a.title)}<span class="text-slate-400"> · ${esc(a.subject)}</span></span><span class="badge ${c}">${l}</span></div>`; }).join('') || '<p class="text-sm text-slate-400">Nothing pending. Add an assignment to start tracking.</p>'}`)}</div>
  <div class="grid grid-cols-2 gap-4">
    ${card(`<h3 class="font-semibold mb-3">Upcoming presentations</h3>${pres.slice(0, 3).map((p) => `<div class="drow"><span>${esc(p.title)}<span class="text-slate-400"> · ${fmt(p.at)}</span></span><span class="badge ${PCLS[p.status] || 'b-gray'}">${esc(p.status)}</span></div>`).join('') || '<p class="text-sm text-slate-400">No presentations scheduled.</p>'}`)}
    ${card(`<h3 class="font-semibold mb-3">Recent campus email alerts</h3>${S.emails.slice(0, 3).map((m) => `<div class="drow" style="display:block"><div class="font-medium text-sm">${esc(m.subject)}</div><div class="text-xs text-slate-400">${esc(m.sender)}</div></div>`).join('') || '<p class="text-sm text-slate-400">No alerts yet.</p>'}`)}</div>`;
};

// =====================================================================
// AI Study Assistant: chat UI. The offline engine lives in ai-engine.js (window.UHAI).
// Optional: Google Gemini, OpenAI or Claude through an API key saved in Settings.
// =====================================================================
const AI = { src: '', noteSrc: '', paste: '', file: null, fileBusy: false, fileMsg: '', draft: '', n: 7, busy: false, run: 0, msgs: [], ctrl: null, owner: null };
const AIP = { offline: 'Offline', gemini: 'Gemini', openai: 'OpenAI', claude: 'Claude' };
const AIP_FULL = { gemini: 'Google Gemini API', openai: 'OpenAI API', claude: 'Anthropic Claude API' };
const AIP_CO = { gemini: 'Google', openai: 'OpenAI', claude: 'Anthropic' };
const AI_MODEL = { gemini: 'gemini-2.5-flash', openai: 'gpt-4o-mini', claude: 'claude-haiku-5-5' };
// suggestions for the Model field (it stays editable, so a newer model name can be typed in)
const AI_MODELS = { gemini: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'], openai: ['gpt-4o-mini', 'gpt-4o'], claude: ['claude-haiku-5-5', 'claude-sonnet-5-5'] };
const AI_KEYPH = { gemini: 'Paste your Gemini API key (starts with AIza…)', openai: 'Paste your OpenAI API key (starts with sk-…)', claude: 'Paste your Anthropic API key (starts with sk-ant-…)' };
const AI_CHARS = { gemini: 200000, openai: 24000, claude: 24000 }; // how much note text is sent per request
// Per-provider key and model, so switching engines never sends one company’s key to another.
// Older saves kept a single key for the active engine; it is still honoured.
const aiKeyFor = (p) => { const s = S.settings; return ((s.aiKeys && s.aiKeys[p]) || (s.aiProv === p ? s.aiKey : '') || '').trim(); };
const aiModelFor = (p) => { const s = S.settings; return ((s.aiModels && s.aiModels[p]) || (s.aiProv === p ? s.aiModel : '') || '').trim(); };
function aiHelpHTML(p) {
  if (p === 'gemini') return 'Get your free Google Gemini API key from Google AI Studio (<a class="ailink" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer">aistudio.google.com</a>) at zero cost. Sign in with a Google account, press <b>Create API key</b> and paste it here. The free tier has daily and per-minute limits; if you hit one, UniHub switches to offline mode for that request. Google may use free-tier requests to improve its products, so keep confidential material out.';
  if (p === 'openai') return 'Create a key in the <a class="ailink" href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">OpenAI dashboard</a>. OpenAI API use is billed per request.';
  if (p === 'claude') return 'Create a key in the <a class="ailink" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer">Anthropic Console</a>. Claude API use is billed per request.';
  return '';
}
const AIPH = {
  summary: ['Reading your note…', 'Finding key concepts…', 'Writing bullet points…'],
  mcq: ['Reading your note…', 'Picking facts worth testing…', 'Writing questions…'],
  ask: ['Searching your notes…', 'Finding the best match…', 'Writing an answer…']
};
const AI_SEND = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
const AI_STOP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>';
const aiReduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const aiSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const aiProv = () => { const p = S.settings.aiProv; return AI_MODEL[p] && aiKeyFor(p) ? p : 'offline'; };
const aiNotes = () => S.notes.semesters.flatMap((s) => s.subjects.flatMap((u) => u.notes.map((n) => ({ n, u, s }))));
const aiMsg = (id) => AI.msgs.find((m) => m.id === id);

function aiLoad() {
  if (AI.owner !== S) {
    AI.owner = S;
    AI.msgs = ((S.ai && S.ai.history) || []).map((m) => ({ ...m, typed: m.text ? m.text.length : 0, shown: m.qs ? m.qs.length : 0 }));
  }
  const all = aiNotes();
  if (AI.src && AI.src !== 'all' && AI.src !== 'paste' && AI.src !== 'file' && !all.some((x) => x.n.id === AI.src)) AI.src = '';
  if (!AI.src) AI.src = (all.find((x) => x.n.id === sel.note) || all.find((x) => textOf(x.n.html).trim()) || { n: { id: '' } }).n.id;
  if (AI.src !== 'paste' && AI.src !== 'file') AI.noteSrc = AI.src;
}
function aiPersist() {
  S.ai = S.ai || {};
  S.ai.history = AI.msgs.filter((m) => m.kind !== 'think').slice(-30).map(({ typed, shown, stop, timer, ...m }) => m);
  save();
}
function aiDocs() {
  if (AI.src === 'paste') return AI.paste.trim() ? [{ title: 'Pasted text', text: AI.paste }] : [];
  if (AI.src === 'file') return AI.file && AI.file.text.trim() ? [{ title: AI.file.name, text: AI.file.text }] : [];
  const all = aiNotes().filter((x) => textOf(x.n.html).trim());
  if (AI.src === 'all') return all.map((x) => ({ title: x.n.title, html: x.n.html }));
  const f = all.find((x) => x.n.id === AI.src);
  return f ? [{ title: f.n.title, html: f.n.html }] : [];
}
function aiLabel() {
  if (AI.src === 'paste') return 'your pasted text';
  if (AI.src === 'file') return AI.file ? '“' + AI.file.name + '”' : 'your file';
  if (AI.src === 'all') return 'all your notes';
  const f = aiNotes().find((x) => x.n.id === AI.src);
  return f ? '“' + f.n.title + '”' : 'your notes';
}
function aiMetaText() {
  const long = (t) => (aiProv() !== 'offline' && t.length > AI_CHARS[aiProv()] ? ` · very long, the AI engine reads the first ${AI_CHARS[aiProv()].toLocaleString('en-US')} characters` : '');
  if (AI.src === 'paste') return AI.paste.trim() ? wcText(AI.paste) + long(AI.paste) : 'Paste lecture notes, article text or any study material above.';
  if (AI.src === 'file') return AI.fileBusy ? AI.fileMsg : AI.file ? AI.file.name + ' · ' + wcText(AI.file.text) + long(AI.file.text) : 'Upload a PDF or text file to study from it.';
  if (AI.src === 'all') { const d = aiDocs(); return `${d.length} note${d.length === 1 ? '' : 's'} with text`; }
  const f = aiNotes().find((x) => x.n.id === AI.src);
  if (!f) return 'Choose a note to work from.';
  const t = textOf(f.n.html);
  return t.trim() ? `${f.u.name} · ${wcText(t)}` : 'This note is empty. Write something in it first.';
}

// What the engine found in the current material (headings, definitions, formulas…), shown under the study-material box
let aiScanKey = '', aiScanVal = '', aiScanTimer = null;
function aiScanText() {
  try {
    const d = aiDocs(); if (!d.length || !window.UHAI || !UHAI.stats) return '';
    const key = d.map((x) => { const t = x.html || x.text || ''; return (x.title || '') + t.length + t.slice(0, 20) + t.slice(-20); }).join('|');
    if (key !== aiScanKey) {
      const s = UHAI.stats(d), n = (c, w) => (c ? `${c} ${w}${c === 1 ? '' : 's'}` : ''), p = [n(s.heads, 'heading'), n(s.defs, 'definition'), n(s.forms, 'formula'), n(s.bullets, 'bullet'), n(s.terms, 'key term')].filter(Boolean);
      aiScanVal = p.length ? 'Scanned: ' + p.join(' · ') : ''; aiScanKey = key;
    }
    return aiScanVal;
  } catch (e) { return ''; }
}
function aiScanRefresh(soon) {
  clearTimeout(aiScanTimer);
  const go = () => { const e = $('#aiScan'); if (e) e.textContent = aiScanText(); };
  if (soon) aiScanTimer = setTimeout(go, 350); else go();
}

// ---------- tiny markdown renderer (input is escaped first, so model output is safe) ----------
function aiMd(src, forNote) {
  const inl = (s) => s.split(/(`[^`]+`)/).map((p) => (p[0] === '`' && p.length > 2 ? '<code>' + esc(p.slice(1, -1)) + '</code>' : esc(p).replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:]|$)/g, '$1<em>$2</em>'))).join('');
  const out = [], stack = [];
  const closeTo = (n) => { while (stack.length > n) out.push('</li></' + stack.pop() + '>'); };
  String(src).split('\n').forEach((raw) => {
    const m = raw.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
    if (m) {
      const lvl = Math.min(stack.length, Math.min(1, Math.floor(m[1].length / 2))), tag = /\d/.test(m[2]) ? 'ol' : 'ul';
      closeTo(lvl + 1);
      if (stack.length === lvl + 1) out.push('</li><li>'); else { out.push('<' + tag + '><li>'); stack.push(tag); }
      out.push(inl(m[3])); return;
    }
    closeTo(0);
    const t = raw.trim(); if (!t) return;
    let h;
    if ((h = t.match(/^#{1,4}\s+(.*)/))) out.push(forNote ? `<h3>${inl(h[1])}</h3>` : `<h5 class="ai-h">${inl(h[1])}</h5>`);
    else if ((h = t.match(/^>\s?(.*)/))) out.push(`<p class="ai-quote">${inl(h[1])}</p>`);
    else if (/^\*\*[^*]+\*\*:?$/.test(t)) out.push(`<p class="ai-sub">${inl(t)}</p>`);
    else out.push(`<p>${inl(t)}</p>`);
  });
  closeTo(0);
  return out.join('');
}
function aiPlain(m) {
  if (m.kind === 'mcq') return m.qs.map((q, i) => `${i + 1}. ${q.q}\n${q.opts.map((o, j) => `   ${'ABCD'[j]}) ${o}`).join('\n')}\n   Answer: ${'ABCD'[q.ans]}${q.why ? ' (' + q.why + ')' : ''}`).join('\n\n');
  return m.text.replace(/\*\*/g, '').replace(/^#{1,4}\s+/gm, '').replace(/`/g, '').replace(/^>\s?/gm, '');
}

// ---------- message markup ----------
const aiTyping = (m) => m.kind === 'text' && m.typed < m.text.length;
const aiRevealing = (m) => m.kind === 'mcq' && m.shown < m.qs.length;
function aiBodyInner(m) {
  let t = m.text.slice(0, m.typed);
  if (m.typed < m.text.length) { if ((t.match(/\*\*/g) || []).length % 2) t += '**'; if ((t.match(/`/g) || []).length % 2) t += '`'; }
  return aiMd(t);
}
function aiQHTML(m, i, fresh) {
  const q = m.qs[i], done = q.pick != null || q.show;
  return `<div class="ai-q ${fresh ? 'fresh' : ''}" data-qi="${i}"><div class="ai-qt"><b>${i + 1}.</b> ${esc(q.q)}</div><div class="ai-opts">${q.opts.map((o, j) => {
    const cls = done ? (j === q.ans ? 'ok' : j === q.pick ? 'bad' : 'dim') : '';
    return `<button class="ai-opt ${cls}" data-act="aiPick" data-m="${m.id}" data-q="${i}" data-o="${j}" ${done ? 'disabled' : ''}><span class="ai-ol">${'ABCD'[j]}</span><span>${esc(o)}</span></button>`;
  }).join('')}</div>${done ? `<p class="ai-why"><b>${q.pick === q.ans ? 'Correct.' : 'Answer: ' + 'ABCD'[q.ans] + '.'}</b> ${esc(q.why || '')}</p>` : ''}</div>`;
}
const aiScore = (m) => { const a = m.qs.filter((q) => q.pick != null).length, c = m.qs.filter((q) => q.pick === q.ans).length; return a ? `${a} of ${m.qs.length} answered · ${c} correct` : `${m.qs.length} questions`; };
function aiMsgHTML(m, fresh) {
  const cls = fresh ? ' in' : '';
  if (m.role === 'user') return `<div class="ai-msg me${cls}" id="aim-${m.id}"><div class="ai-bub">${esc(m.text)}</div></div>`;
  if (m.kind === 'think') return `<div class="ai-msg ai${cls}" id="aim-${m.id}"><span class="ai-av" aria-hidden="true">✦</span><div class="ai-bub ai-thinking"><span class="ai-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="ai-think-t">${esc(m.text)}</span></div></div>`;
  const busy = aiTyping(m) || aiRevealing(m);
  const eng = m.engine && m.engine !== 'offline' ? `${AIP[m.engine]}${m.model ? ' · ' + esc(m.model) : ''}` : 'Offline · from your notes';
  let body;
  if (m.kind === 'mcq') {
    body = `<p class="ai-intro">${esc(m.intro || '')}</p><div class="ai-qs">${m.qs.slice(0, m.shown).map((q, i) => aiQHTML(m, i, false)).join('')}</div>${busy ? '' : `<div class="ai-qfoot"><span class="ai-score">${aiScore(m)}</span><span class="grow"></span><button class="ai-tool" data-act="aiAll" data-m="${m.id}">Show all answers</button><button class="ai-tool" data-act="aiRetry" data-m="${m.id}">Retry</button></div>`}`;
  } else body = `<div class="ai-body ${aiTyping(m) ? 'typing' : ''}">${aiBodyInner(m)}</div>`;
  const tools = busy ? `<div class="ai-tools"><button class="ai-tool" data-act="aiSkip" data-m="${m.id}">Skip animation</button></div>`
    : `<div class="ai-tools"><button class="ai-tool" data-act="aiCopy" data-m="${m.id}">Copy</button><button class="ai-tool" data-act="aiSave" data-m="${m.id}">Save as note</button></div>`;
  return `<div class="ai-msg ai${cls}" id="aim-${m.id}"><span class="ai-av" aria-hidden="true">✦</span><div class="ai-bub${m.kind === 'mcq' ? ' wide' : ''}"><div class="ai-meta">${eng}</div>${body}${m.note ? `<p class="ai-note">${esc(m.note)}</p>` : ''}${tools}</div></div>`;
}
const aiEmpty = () => `<div class="ai-empty"><span class="ai-av big" aria-hidden="true">✦</span><h3>What are you studying today?</h3><p>Pick a saved note, paste your own text or upload a PDF on the left. Then summarize it, build a practice quiz, or ask a question.</p></div>`;
const aiLogHTML = () => (AI.msgs.length ? AI.msgs.map((m) => aiMsgHTML(m)).join('') : aiEmpty());

// ---------- live DOM helpers ----------
function aiStick() { const l = $('#aiLog'); return !l || l.scrollHeight - l.scrollTop - l.clientHeight < 90; }
function aiScroll(force) { const l = $('#aiLog'); if (l && force) l.scrollTop = l.scrollHeight; }
function aiAppend(m) {
  AI.msgs.push(m);
  const log = $('#aiLog'); if (!log) return m;
  const e = $('.ai-empty', log); if (e) e.remove();
  log.insertAdjacentHTML('beforeend', aiMsgHTML(m, true)); log.scrollTop = log.scrollHeight;
  return m;
}
function aiRemove(m) { AI.msgs = AI.msgs.filter((x) => x !== m); const e = document.getElementById('aim-' + m.id); if (e) e.remove(); }
function aiThink(m, text) { m.text = text; const e = document.querySelector('#aim-' + m.id + ' .ai-think-t'); if (e) e.textContent = text; }
function aiMsgUpdate(m, bodyOnly) {
  const el = document.getElementById('aim-' + m.id); if (!el) return;
  const stick = aiStick();
  if (bodyOnly && m.kind === 'text') { const b = el.querySelector('.ai-body'); if (b) b.innerHTML = aiBodyInner(m); }
  else el.outerHTML = aiMsgHTML(m);
  if (stick) aiScroll(true);
}
function aiBusy(b) {
  AI.busy = b;
  const s = $('#aiSend'); if (s) { s.innerHTML = b ? AI_STOP : AI_SEND; s.dataset.act = b ? 'aiStop' : 'aiSend'; s.setAttribute('aria-label', b ? 'Stop' : 'Send question'); s.title = b ? 'Stop' : 'Send'; s.classList.toggle('stop', b); }
  $$('.ai-lock').forEach((e) => (e.disabled = b));
}
function aiGrow() { const t = $('#aiIn'); if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px'; }
function aiAfter() { aiScroll(true); aiGrow(); }

// ---------- animations ----------
function aiType(m, done) {
  const total = m.text.length;
  if (aiReduced() || !total) { m.typed = total; aiMsgUpdate(m); return done(); }
  const step = Math.max(3, Math.ceil(total / 170));
  m.stop = () => { clearInterval(m.timer); m.typed = total; m.stop = null; aiMsgUpdate(m); done(); };
  m.timer = setInterval(() => {
    if (!AI.msgs.includes(m)) { clearInterval(m.timer); m.stop = null; return done(); }
    m.typed = Math.min(total, m.typed + step);
    while (m.typed < total && /\S/.test(m.text[m.typed]) && /\S/.test(m.text[m.typed - 1])) m.typed++;
    if (m.typed >= total) m.stop(); else aiMsgUpdate(m, true);
  }, 22);
}
function aiReveal(m, done) {
  if (aiReduced()) { m.shown = m.qs.length; aiMsgUpdate(m); return done(); }
  m.shown = 0;
  m.stop = () => { clearTimeout(m.timer); m.shown = m.qs.length; m.stop = null; aiMsgUpdate(m); done(); };
  const next = () => {
    if (!AI.msgs.includes(m)) { m.stop = null; return done(); }
    if (m.shown >= m.qs.length) { m.stop(); return; }
    const el = document.querySelector('#aim-' + m.id + ' .ai-qs'), stick = aiStick();
    if (el) { el.insertAdjacentHTML('beforeend', aiQHTML(m, m.shown, true)); if (stick) aiScroll(true); }
    m.shown++; m.timer = setTimeout(next, 460);
  };
  next();
}

// ---------- the run loop ----------
function aiErr(e) { const t = String((e && e.message) || e || 'unknown error'); return (/failed to fetch|networkerror|load failed/i.test(t) ? 'no internet connection' : t).slice(0, 140); }
async function aiCloud(prov, mode, q, docs, signal, cfg) {
  const test = !!cfg; cfg = cfg || { key: aiKeyFor(prov), model: aiModelFor(prov) };
  const model = String(cfg.model || AI_MODEL[prov]).replace(/^models\//, ''); let used = model, swapped = '';
  const notes = docs.map((d) => '## ' + d.title + '\n' + UHAI.plain(d)).join('\n\n').slice(0, AI_CHARS[prov] || 24000);
  const system = 'You are the study assistant inside UniHub, an app for university students. Be accurate and concise, answer in plain markdown, and never invent facts about the student’s notes.';
  let user;
  if (mode === 'summary') user = `Summarize the notes below into clean, structured bullet points. Use these markdown sections where they apply: "### Key concepts", "### Definitions", "### Formulas & rules", "### Key points". Use "- " bullets, **bold** for terms and backticks for formulas. Stay faithful to the notes and add no facts that are not in them.\n\nNOTES:\n${notes}`;
  else if (mode === 'mcq') user = `Write ${AI.n} multiple-choice practice questions based only on the notes below. Reply with JSON only, no code fences, shaped exactly like {"questions":[{"q":"...","options":["...","...","...","..."],"answer":0,"why":"one-sentence explanation"}]}. Give exactly 4 options per question, "answer" is the zero-based index of the correct option, and vary where the correct option sits.\n\nNOTES:\n${notes}`;
  else {
    const prev = test ? null : AI.msgs.slice(0, -1).reverse().find((m) => m.role === 'ai' && m.kind === 'text');
    user = `${notes ? 'Study notes:\n' + notes + '\n\n' : ''}${prev ? 'Your previous answer, for context:\n' + prev.text.slice(0, 1500) + '\n\n' : ''}Question: ${q}\n\nAnswer in markdown with short paragraphs and "- " bullets, and **bold** key terms. Prefer the notes when they cover the question. If you use outside knowledge, say so in one short line.`;
  }
  let r;
  if (prov === 'gemini') {
    // Google Gemini: POST …/v1beta/models/<model>:generateContent. The key goes in a header, not the URL, so it stays out of logs and history.
    const gen = { temperature: 0.4, maxOutputTokens: 8192 };
    if (mode === 'mcq') gen.responseMimeType = 'application/json';
    const gcall = (m) => fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: gen }) });
    r = await gcall(model);
    // Google has retired older models (gemini-1.0, 1.5 and 2.0 Flash) and answers 404 for them: retry once with the current default.
    if (r.status === 404 && model !== AI_MODEL.gemini) {
      const r2 = await gcall(AI_MODEL.gemini);
      if (r2.ok) { r = r2; used = AI_MODEL.gemini; swapped = model; if (!test) { const st = S.settings; st.aiModels = st.aiModels || {}; st.aiModels.gemini = ''; st.aiModel = st.aiProv === 'gemini' ? '' : st.aiModel; save(); } }
    }
  } else if (prov === 'claude') r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model, max_tokens: 2500, system, messages: [{ role: 'user', content: user }] }) });
  else r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.key }, body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
  let j = null; try { j = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) {
    const e = j && j.error;
    if (prov === 'gemini' && r.status === 429) throw new Error('free-tier limit reached, try again in a minute');
    if (prov === 'gemini' && r.status === 404) throw new Error('model “' + model + '” is not available from Google (older Gemini models have been retired)');
    if (prov === 'gemini' && (r.status === 400 || r.status === 403) && /api key|permission|denied/i.test((e && e.message) || '')) throw new Error('the API key was not accepted');
    throw new Error((e && (e.message || (typeof e === 'string' ? e : ''))) || 'HTTP ' + r.status);
  }
  let out;
  if (prov === 'gemini') {
    const c = j && j.candidates && j.candidates[0];
    if (!c && j && j.promptFeedback && j.promptFeedback.blockReason) throw new Error('Gemini declined this request (' + j.promptFeedback.blockReason.toLowerCase() + ')');
    out = c && c.content && c.content.parts ? c.content.parts.filter((x) => x.text && !x.thought).map((x) => x.text).join('\n') : '';
    if ((!out || !out.trim()) && c && c.finishReason && c.finishReason !== 'STOP') throw new Error('Gemini stopped early (' + c.finishReason.toLowerCase() + ')');
  } else out = prov === 'claude' ? ((j && j.content) || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n') : j && j.choices && j.choices[0] && j.choices[0].message.content;
  if (!out || !out.trim()) throw new Error('empty reply');
  if (mode === 'mcq') { const qs = UHAI.parseQuiz(out); return { ok: true, kind: 'mcq', qs, intro: `Here ${qs.length === 1 ? 'is 1 question' : 'are ' + qs.length + ' questions'} from ${aiLabel()}. Pick an answer to check it.`, model: used, swapped }; }
  return { ok: true, kind: 'text', text: out.trim(), model: used, swapped };
}
async function aiGeminiModels(key) {
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status);
  const all = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /^models\/gemini/.test(m.name)).map((m) => m.name.replace(/^models\//, ''));
  return all.filter((n) => /flash/.test(n) && !/(preview|exp|image|tts|live|thinking)/.test(n)).concat(all.filter((n) => !/flash/.test(n))).slice(0, 6);
}
async function aiStart(mode, q, silent) {
  if (AI.busy) return;
  if (mode === 'ask') { if (/\b(quiz me|test me|practice (questions|mcqs?))\b/i.test(q)) mode = 'mcq'; else if (/^\s*(please\s+)?(summari[sz]e|give me a summary|tl;?dr)\b/i.test(q) && aiDocs().length) mode = 'summary'; }
  const docs = aiDocs(), prov = aiProv(), label = aiLabel();
  if (mode !== 'ask' && !docs.length) { toast(AI.src === 'paste' ? 'Paste some text into the box first.' : AI.src === 'file' ? (AI.fileBusy ? 'Still reading your file. One moment.' : 'Upload a PDF or text file first.') : AI.src ? 'That note has no text yet. Write something in it first.' : 'Choose a note, paste some text or upload a file first.'); const el = $('#aiSrc') || $('#aiPaste') || $('#aiFile'); if (el && el.focus) el.focus(); return; }
  if (!silent) aiAppend({ id: uid(), role: 'user', text: mode === 'summary' ? `Summarize ${label} into bullet points` : mode === 'mcq' ? `Generate ${AI.n} practice MCQs from ${label}` : q, t: Date.now() });
  const run = ++AI.run; aiBusy(true);
  const th = aiAppend({ id: uid(), role: 'ai', kind: 'think', text: AIPH[mode][0] });
  let res = null, engine = 'offline', note = '', model = '', timer = null;
  try {
    if (prov !== 'offline') {
      let i = 0; timer = setInterval(() => aiThink(th, AIPH[mode][++i % AIPH[mode].length]), 1500);
      try { AI.ctrl = new AbortController(); res = await aiCloud(prov, mode, q, docs, AI.ctrl.signal); engine = prov; model = res.model || ''; if (res.swapped) note = `“${res.swapped}” isn’t available from Google (older Gemini models are retired), so ${model} was used instead.`; }
      catch (err) { if (run !== AI.run) return; note = `Couldn’t reach ${AIP[prov]} (${aiErr(err)}). Used offline mode instead.`; }
      clearInterval(timer);
    }
    if (run !== AI.run) return;
    if (!res) {
      if (!docs.length) res = { ok: true, kind: 'text', text: 'Choose a note, paste some text or upload a file first. In offline mode I answer from your own material. For general questions, add an API key in Settings.' };
      else { for (const p of AIPH[mode]) { aiThink(th, p); await aiSleep(aiReduced() ? 0 : 230); if (run !== AI.run) return; } res = UHAI.run(mode, docs, { q, n: AI.n }); }
    }
  } catch (err) { clearInterval(timer); if (run !== AI.run) return; console.error(err); res = { ok: true, kind: 'text', text: 'Something went wrong while preparing that. Please try again.' }; }
  clearInterval(timer);
  if (run !== AI.run) return;
  aiRemove(th);
  if (res.redirect) { aiBusy(false); return aiStart(res.redirect, '', true); }
  const m = { id: uid(), role: 'ai', kind: res.kind || 'text', text: res.text || '', qs: res.qs, intro: res.intro, engine, model, note, mode, t: Date.now(), typed: 0, shown: 0 };
  const fin = () => { aiBusy(false); aiPersist(); };
  aiAppend(m);
  if (m.kind === 'mcq') aiReveal(m, fin); else aiType(m, fin);
}

// ---------- direct paste + file upload ----------
const AI_FILE_ACCEPT = '.pdf,.txt,.md,.csv,.tsv,.png,.jpg,.jpeg,.webp,image/*,text/plain,application/pdf';
const AI_FILE_MAX = 25 * 1024 * 1024;
function aiRefreshPanel() { const e = $('.ai-side'); if (e) e.outerHTML = aiPanel(); }
async function aiLoadFile(f) {
  if (!f || AI.fileBusy) return;
  if (/\.(docx?|pptx?|zip)$/i.test(f.name)) return toast('Word, PowerPoint and ZIP files can’t be read here. Save it as a PDF, or paste the text.');
  if (f.size > AI_FILE_MAX) return toast('That file is over 25 MB. Try a smaller file or paste the text.');
  AI.src = 'file'; AI.fileBusy = true; AI.fileMsg = 'Reading ' + f.name + '…'; aiRefreshPanel();
  const say = (m) => { AI.fileMsg = m; const e = $('#aiFileMsg'); if (e) e.textContent = m; const mt = $('#aiMeta'); if (mt) mt.textContent = m; };
  try {
    const text = String(await readAnyFile(f, say)).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) toast('Nothing readable was found in that file. Try pasting the text instead.');
    else { AI.file = { name: f.name, text }; toast(`Loaded ${f.name}. Ready to summarize or quiz.`); }
  } catch (err) { toast(`Could not read ${f.name}: ${err.message || err}`); }
  AI.fileBusy = false; aiRefreshPanel();
}

// ---------- views ----------
function aiPanel() {
  const prov = aiProv(), opts = S.notes.semesters.map((s) => s.subjects.filter((u) => u.notes.length).map((u) => `<optgroup label="${esc(s.name)} – ${esc(u.name)}">${u.notes.map((n) => `<option value="${n.id}" ${AI.src === n.id ? 'selected' : ''}>${esc(n.title)}</option>`).join('')}</optgroup>`).join('')).join('');
  const tabNow = AI.src === 'paste' ? 'paste' : AI.src === 'file' ? 'file' : 'notes';
  const tabs = [['notes', 'Saved notes'], ['paste', 'Paste text'], ['file', 'Upload file']].map(([k, l]) => `<button type="button" class="chip ai-srctab ${tabNow === k ? 'on' : ''}" role="tab" aria-selected="${tabNow === k}" data-act="aiTab" data-t="${k}">${l}</button>`).join('');
  const picker = (cls) => `<label class="${cls}">Upload PDF / Text File<input type="file" id="aiFile" accept="${AI_FILE_ACCEPT}" hidden></label>`;
  let body;
  if (tabNow === 'paste') body = `<textarea id="aiPaste" class="inp" rows="8" placeholder="Paste lecture notes, article text or any study material here…" aria-label="Text to study">${esc(AI.paste)}</textarea>
      <div class="ai-rowtools">${picker('btn-ghost filebtn ai-upbtn')}<button type="button" class="link" data-act="aiPasteClear">Clear text</button></div>`;
  else if (tabNow === 'file') {
    if (AI.fileBusy) body = `<div class="ai-file busy" role="status"><svg class="sp spin-svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg><span id="aiFileMsg">${esc(AI.fileMsg)}</span></div>`;
    else if (AI.file) body = `<div class="ai-file"><span class="ai-fi" aria-hidden="true">📄</span><span class="ai-fn"><b>${esc(AI.file.name)}</b><small>${esc(wcText(AI.file.text))}</small></span><button type="button" class="link" data-act="aiFileClear">Remove</button></div>
      <label class="ai-lbl ai-sublbl" for="aiFileText">Extracted text (you can edit it)</label><textarea id="aiFileText" class="inp" rows="6">${esc(AI.file.text)}</textarea>
      <div class="ai-rowtools">${picker('btn-ghost filebtn ai-upbtn')}</div>`;
    else body = `<label class="ai-drop" id="aiDrop"><b>Upload PDF / Text File</b><small>Drop a file here or click to browse. PDF, TXT, MD, CSV or an image. Scanned pages are read with OCR.</small><input type="file" id="aiFile" accept="${AI_FILE_ACCEPT}" hidden></label>`;
  } else body = `<select id="aiSrc" class="inp" data-chg="aiSrc" aria-label="Choose a saved note"><option value="" ${AI.src ? '' : 'selected'}>Choose a note…</option>${opts}<option value="all" ${AI.src === 'all' ? 'selected' : ''}>All my notes</option></select>`;
  const lock = AI.busy ? 'disabled' : '', sc = (act, ic, t, sub, extra = '') => `<button class="scene ai-act ai-lock" data-act="${act}" ${extra} ${lock}><i>${ic}</i><span style="min-width:0"><b>${t}</b><small>${sub}</small></span></button>`;
  return `<div class="ai-side">
    <div class="glass ai-card"><span class="ai-lbl" id="aiSrcLbl">Study material</span>
      <div class="ai-srctabs" role="tablist" aria-labelledby="aiSrcLbl">${tabs}</div>
      ${body}
      <p id="aiMeta" class="text-xs text-slate-400 mt-2">${esc(aiMetaText())}</p><p id="aiScan" class="text-xs ai-scan">${esc(aiScanText())}</p></div>
    <div class="glass ai-card"><div class="ai-acts">
      ${sc('aiRun', '☰', 'Summarize into Bullet Points', 'Concepts, definitions and formulas', 'data-m="summary"')}
      ${sc('aiRun', '✓', 'Generate Practice MCQs', 'Multiple choice with answers', 'data-m="mcq"')}
      <div class="ai-count" role="group" aria-label="Number of questions"><span class="text-xs text-slate-400">Questions</span>${[5, 7, 10].map((n) => `<button class="chip ${AI.n === n ? 'on' : ''}" data-act="aiCount" data-n="${n}" aria-pressed="${AI.n === n}">${n}</button>`).join('')}</div>
      ${sc('aiFocus', '✦', 'Ask AI anything', 'Type a question below')}
    </div></div>
    <div class="ai-engine"><i class="ai-dot ${prov !== 'offline' ? 'on' : ''}"></i><span><b>${prov === 'offline' ? 'Offline mode' : AIP[prov] + ' connected'}</b><small>${prov === 'offline' ? 'Runs on this device. Answers come from your notes. Add a free Gemini key in Settings for AI-written answers.' : 'Your note text is sent to ' + AIP_CO[prov] + ' when you ask.'}</small></span><button class="link" data-act="nav" data-t="settings">Settings</button></div>
  </div>`;
}
function aiChat() {
  const lock = AI.busy ? 'disabled' : '', sugg = ['Explain this in simple terms', 'What are the key definitions?', 'What formulas should I remember?', 'Quiz me'];
  return `<section class="glass ai-chat" aria-label="Chat with the AI Study Assistant"><div id="aiLog" class="ai-log" role="log" aria-live="polite">${aiLogHTML()}</div>
    <div class="ai-sugg" id="aiSugg">${sugg.map((q) => `<button class="chip ai-lock" data-act="aiSuggest" data-q="${esc(q)}" ${lock}>${esc(q)}</button>`).join('')}</div>
    <div class="ai-composer"><textarea id="aiIn" rows="1" placeholder="Ask AI anything about your material…" aria-label="Ask the AI Study Assistant">${esc(AI.draft)}</textarea>
    <button id="aiSend" class="ai-send ${AI.busy ? 'stop' : ''}" data-act="${AI.busy ? 'aiStop' : 'aiSend'}" aria-label="${AI.busy ? 'Stop' : 'Send question'}" title="${AI.busy ? 'Stop' : 'Send'}">${AI.busy ? AI_STOP : AI_SEND}</button></div></section>`;
}
views.ai = function () {
  aiLoad();
  return head('AI Study Assistant', 'Summarize notes, practice with MCQs and ask questions about your material', `<button class="btn-ghost" data-act="aiClear">Clear chat</button>`) + `<div class="ai-wrap">${aiPanel()}${aiChat()}</div>`;
};

// Settings: add the AI card to the existing settings grid
const aiSettingsCard = () => {
  const s = S.settings, p = s.aiProv || 'gemini', cloud = p !== 'offline', opt = (v, l) => `<option value="${v}" ${p === v ? 'selected' : ''}>${l}</option>`;
  return card(`<h3 class="font-semibold mb-1">AI Study Assistant</h3><p class="text-xs text-slate-400 mb-3">Offline mode is built in. It works without internet and sends nothing anywhere. Add an API key if you want Google Gemini, OpenAI or Claude to write the answers instead.</p>
    <div class="grid grid-cols-2 gap-3"><label class="text-sm">Engine<select id="aiProv" class="inp" data-chg="aiProv">${opt('gemini', 'Google Gemini API (free, recommended)')}${opt('openai', 'OpenAI API')}${opt('claude', 'Anthropic Claude API')}${opt('offline', 'Offline (built in)')}</select></label>
    <label class="text-sm aicloud ${cloud ? '' : 'hidden'}">Model<input id="aiModel" class="inp" list="aiModelList" value="${esc(aiModelFor(p))}" placeholder="${esc(AI_MODEL[p] || AI_MODEL.gemini)}" autocomplete="off" spellcheck="false"><datalist id="aiModelList">${(AI_MODELS[p] || []).map((m) => `<option value="${m}"></option>`).join('')}</datalist></label>
    <label class="text-sm aicloud ${cloud ? '' : 'hidden'}" style="grid-column:1/-1">API key<input id="aiKey" type="password" class="inp" value="${esc(aiKeyFor(p))}" placeholder="${esc(AI_KEYPH[p] || AI_KEYPH.gemini)}" autocomplete="off" spellcheck="false"></label></div>
    <p id="aiHelp" class="text-xs text-slate-400 mt-2 aicloud ${cloud ? '' : 'hidden'}">${aiHelpHTML(p)}</p>
    <p class="text-xs text-slate-400 mt-2 aicloud ${cloud ? '' : 'hidden'}">The key is saved on this computer, in this app’s storage. With an API engine on, the note text you ask about is sent to that provider. If there is no key, or the connection fails, UniHub falls back to offline mode.</p>
    <div class="flex items-center gap-2 mt-3"><button class="btn" data-act="aiSaveSet">Save</button><button class="btn-ghost" data-act="aiTest">Test connection</button><span id="aiTestMsg" class="text-xs text-slate-400" aria-live="polite"></span></div>`, 'col-span-2');
};
const _viewsSettings = views.settings;
views.settings = function () { return _viewsSettings().replace(/<\/div>\s*$/, aiSettingsCard() + '</div>'); };

// ---------- events ----------
chg.aiSrc = (d, el) => {
  AI.src = el.value; AI.noteSrc = AI.src;
  const mt = $('#aiMeta'); if (mt) mt.textContent = aiMetaText();
  aiScanRefresh();
};
document.addEventListener('change', (e) => { if (e.target.id === 'aiFile') { const f = e.target.files[0]; e.target.value = ''; aiLoadFile(f); } });
// drag and drop a file anywhere on the study-material card
document.addEventListener('dragover', (e) => { if (e.target.closest && e.target.closest('.ai-side .ai-card') && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); const d = $('#aiDrop'); if (d) d.classList.add('over'); } });
document.addEventListener('dragleave', (e) => { const d = $('#aiDrop'); if (d && !d.contains(e.relatedTarget)) d.classList.remove('over'); });
document.addEventListener('drop', (e) => {
  if (!(e.target.closest && e.target.closest('.ai-side .ai-card'))) return;
  e.preventDefault(); const d = $('#aiDrop'); if (d) d.classList.remove('over');
  if (e.dataTransfer.files && e.dataTransfer.files[0]) aiLoadFile(e.dataTransfer.files[0]);
});
chg.aiProv = (d, el) => {
  const p = el.value;
  $$('.aicloud').forEach((e) => e.classList.toggle('hidden', p === 'offline'));
  const mi = $('#aiModel'), ki = $('#aiKey'), hp = $('#aiHelp'), dl = $('#aiModelList'), tm = $('#aiTestMsg');
  if (mi) { mi.placeholder = AI_MODEL[p] || AI_MODEL.gemini; mi.value = aiModelFor(p); }
  if (ki) { ki.placeholder = AI_KEYPH[p] || AI_KEYPH.gemini; ki.value = aiKeyFor(p); }
  if (hp) hp.innerHTML = aiHelpHTML(p);
  if (dl) dl.innerHTML = (AI_MODELS[p] || []).map((m) => `<option value="${m}"></option>`).join('');
  if (tm) tm.textContent = '';
};
document.addEventListener('input', (e) => {
  if (e.target.id === 'aiIn') { AI.draft = e.target.value; aiGrow(); }
  else if (e.target.id === 'aiPaste') { AI.paste = e.target.value; const mt = $('#aiMeta'); if (mt) mt.textContent = aiMetaText(); aiScanRefresh(true); }
  else if (e.target.id === 'aiFileText' && AI.file) { AI.file.text = e.target.value; const mt = $('#aiMeta'); if (mt) mt.textContent = aiMetaText(); aiScanRefresh(true); }
});
document.addEventListener('keydown', (e) => { if (e.target.id === 'aiIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); acts.aiSend(); } });

Object.assign(acts, {
  aiRun: (d) => aiStart(d.m, ''),
  aiTab: (d) => {
    if (d.t === 'paste') AI.src = 'paste'; else if (d.t === 'file') AI.src = 'file'; else { AI.src = AI.noteSrc || ''; aiLoad(); }
    aiRefreshPanel(); const f = d.t === 'paste' ? $('#aiPaste') : null; if (f) f.focus();
  },
  aiPasteClear: () => { AI.paste = ''; const t = $('#aiPaste'); if (t) { t.value = ''; t.focus(); } const mt = $('#aiMeta'); if (mt) mt.textContent = aiMetaText(); aiScanRefresh(); },
  aiFileClear: () => { AI.file = null; aiRefreshPanel(); },
  aiFocus: () => { const t = $('#aiIn'); if (t) t.focus(); },
  aiSend: () => { if (AI.busy) return; const t = $('#aiIn'), q = (t ? t.value : AI.draft).trim(); if (!q) return; AI.draft = ''; if (t) { t.value = ''; aiGrow(); } aiStart('ask', q); },
  aiSuggest: (d) => { if (!AI.busy) aiStart('ask', d.q); },
  aiStop: () => {
    AI.run++; if (AI.ctrl) AI.ctrl.abort(); AI.ctrl = null;
    AI.msgs.filter((m) => m.kind === 'think').forEach(aiRemove);
    AI.msgs.forEach((m) => { if (m.stop) m.stop(); });
    aiBusy(false); aiPersist();
  },
  aiCount: (d) => { AI.n = +d.n; $$('[data-act="aiCount"]').forEach((b) => { const on = +b.dataset.n === AI.n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  aiClear: () => { if (!AI.msgs.length) return toast('The chat is already empty.'); confirmBox('Clear this chat?', 'The conversation will be removed. Your notes are not affected.', 'Clear chat', () => { acts.aiStop(); AI.msgs = []; aiPersist(); render(); }); },
  aiPick: (d) => {
    const m = aiMsg(d.m), q = m && m.qs[+d.q]; if (!q || q.pick != null) return;
    q.pick = +d.o;
    const el = document.querySelector(`#aim-${m.id} .ai-q[data-qi="${d.q}"]`); if (el) el.outerHTML = aiQHTML(m, +d.q, false);
    const sc = document.querySelector(`#aim-${m.id} .ai-score`); if (sc) sc.textContent = aiScore(m);
    aiPersist();
  },
  aiAll: (d) => { const m = aiMsg(d.m); if (!m) return; m.qs.forEach((q) => { q.show = true; }); aiMsgUpdate(m); aiPersist(); },
  aiRetry: (d) => { const m = aiMsg(d.m); if (!m) return; m.qs.forEach((q) => { delete q.pick; delete q.show; }); aiMsgUpdate(m); aiPersist(); },
  aiSkip: (d) => { const m = aiMsg(d.m); if (m && m.stop) m.stop(); },
  aiCopy: async (d) => {
    const m = aiMsg(d.m); if (!m) return; const t = aiPlain(m);
    try { await navigator.clipboard.writeText(t); } catch { const i = document.createElement('textarea'); i.value = t; document.body.append(i); i.select(); document.execCommand('copy'); i.remove(); }
    toast('Copied to clipboard.');
  },
  aiSave: (d) => {
    const m = aiMsg(d.m); if (!m) return;
    const f = aiNotes().find((x) => x.n.id === AI.src), u = f ? f.u : S.notes.semesters.flatMap((s) => s.subjects)[0];
    if (!u) return toast('Add a subject in Notes first, then save this there.');
    const base = f ? f.n.title : AI.src === 'file' && AI.file ? AI.file.name.replace(/\.[^.]+$/, '') : AI.src === 'paste' ? 'pasted text' : 'my notes', title = (m.kind === 'mcq' ? 'Practice MCQs: ' : m.mode === 'summary' ? 'Summary: ' : 'AI answer: ') + base;
    const html = m.kind === 'mcq' ? '<h3>Practice questions</h3>' + m.qs.map((q, i) => `<p><b>${i + 1}. ${esc(q.q)}</b></p><ul>${q.opts.map((o, j) => `<li>${'ABCD'[j]}) ${esc(o)}</li>`).join('')}</ul><p>Answer: ${'ABCD'[q.ans]}${q.why ? '. ' + esc(q.why) : ''}</p>`).join('') : aiMd(m.text, true);
    u.notes.push({ id: uid(), title, html, files: [], updated: Date.now() }); save(); toast(`Saved to Notes under ${u.name}.`);
  },
  aiFromNote: () => { const cur = sel.note; if (cur) AI.src = cur; tab = 'ai'; render(); },
  aiSaveSet: () => {
    const p = val('#aiProv') || 'offline', key = ($('#aiKey') ? $('#aiKey').value : '').trim(), model = ($('#aiModel') ? $('#aiModel').value : '').trim();
    if (p !== 'offline' && !key) return toast('Paste an API key to use that engine, or choose Offline.');
    const st = S.settings; st.aiKeys = st.aiKeys || {}; st.aiModels = st.aiModels || {}; st.aiProv = p;
    if (p !== 'offline') { st.aiKeys[p] = key; st.aiModels[p] = model; st.aiKey = key; st.aiModel = model; }
    save();
    toast(p === 'offline' ? 'AI Study Assistant set to offline mode.' : p === 'gemini' && !/^AIza/.test(key) ? 'Saved. Gemini keys normally start with “AIza”, so use Test connection to check it.' : `AI Study Assistant will use ${AIP_FULL[p]}.`); render();
  },
  aiTest: async () => {
    const p = val('#aiProv') || 'offline', key = ($('#aiKey') ? $('#aiKey').value : '').trim(), model = ($('#aiModel') ? $('#aiModel').value : '').trim(), out = $('#aiTestMsg') || { textContent: '' };
    if (p === 'offline') { out.textContent = 'Offline mode needs no connection.'; return; }
    if (!key) { out.textContent = 'Paste an API key first.'; return; }
    out.textContent = 'Testing…';
    const ctl = new AbortController(), kill = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await aiCloud(p, 'ask', 'Reply with the single word OK.', [], ctl.signal, { key, model });
      if (res.swapped) { const mi = $('#aiModel'); if (mi) mi.value = res.model; out.textContent = `Connected. “${res.swapped}” isn’t available from Google (older Gemini models are retired), so the model was changed to ${res.model}. Press Save to use it.`; }
      else out.textContent = 'Connected. Press Save to use it.';
    } catch (e) {
      out.textContent = 'Failed: ' + (e && e.name === 'AbortError' ? 'timed out' : aiErr(e));
      if (p === 'gemini' && /not available from google|not found/i.test(String(e && e.message))) { try { const ms = await aiGeminiModels(key); if (ms.length) out.textContent += '. Models your key can use: ' + ms.join(', '); } catch { /* key or network problem: keep the first message */ } }
    }
    clearTimeout(kill);
  }
});

// ---------- init ----------
// ---------- campus email (browser edition: simulated inbox + manual paste) ----------
const KEYWORDS = ['assignment', 'exam', 'deadline', 'submission', 'quiz'];
const MAIL_POOL = [
  { sender: 'Dr. Fernando', subject: 'Quiz 2 on Friday: chapters 4 to 6', snippet: 'A short quiz will be held at the start of the Friday lecture.', keywords: ['quiz'] },
  { sender: 'Faculty Office', subject: 'Reminder: lab report submission closes tonight', snippet: 'Late submission will lose 10% per day. Upload via the LMS.', keywords: ['submission'] },
  { sender: 'Exam Branch', subject: 'Mid-semester exam hall allocation', snippet: 'Your hall and seat number are now available on the student portal.', keywords: ['exam'] },
  { sender: 'Ms. Silva', subject: 'Assignment 4 released, deadline in 10 days', snippet: 'Work in pairs. Marking rubric attached.', keywords: ['assignment', 'deadline'] },
  { sender: 'Prof. Jayasuriya', subject: 'Project proposal deadline extended', snippet: 'You now have until next Monday to submit your proposal.', keywords: ['deadline'] },
  { sender: 'Library', subject: 'Exam revision room bookings open', snippet: 'Reserve a quiet study room before exam week begins.', keywords: ['exam'] }
];
let mailTimer = null;
function addMails(list) {
  const known = new Set(S.emails.map((m) => m.subject + m.sender));
  const fresh = list.filter((m) => !known.has(m.subject + m.sender)).map((m) => ({ ...m, id: uid(), at: Date.now() }));
  if (!fresh.length) return 0;
  S.emails = fresh.concat(S.emails).slice(0, 60); save();
  alertUser('email', 'Campus email alert', fresh.length === 1 ? fresh[0].subject : `${fresh.length} new messages about assignments or exams.`);
  if (tab === 'email') render(); else { const d = $('#mailDot'); if (d) d.classList.remove('hidden'); }
  return fresh.length;
}
function simSync() {
  const known = new Set(S.emails.map((m) => m.subject)), pool = MAIL_POOL.filter((m) => !known.has(m.subject));
  const n = pool.length ? addMails([pool[Math.floor(Math.random() * pool.length)]]) : 0;
  emailStatus = `Simulated inbox checked at ${new Date().toLocaleTimeString()}, ${n} new message(s).`;
  if (tab === 'email') render();
}
function startMail() {
  clearInterval(mailTimer);
  if (!S.settings.connected) return;
  if (isRealMode()) {
    const c = mailCfg();
    if (!c || !c.sealed) { emailStatus = 'Saved login not found. Please connect again.'; return; }
    if (!mailBridge) { emailStatus = 'Real inbox sync needs the UniHub desktop app (npm run desktop).'; return; }
    emailStatus = `Connected as ${S.settings.studentEmail} (${mailModeLabel()}). Checking…`;
    mailTimer = setInterval(realSync, 10 * 60 * 1000); setTimeout(realSync, 1500); return;
  }
  if (S.settings.simulate) { emailStatus = `Connected as ${S.settings.studentEmail} (simulated inbox, checks every 15 minutes).`; mailTimer = setInterval(simSync, 15 * 60 * 1000); }
  else emailStatus = `Connected as ${S.settings.studentEmail}. Paste emails to scan them.`;
}
function scanPasted(v) {
  const text = (v.from + ' ' + v.subject + ' ' + v.body).toLowerCase(), keywords = KEYWORDS.filter((k) => text.includes(k));
  addMails([{ sender: v.from || 'Unknown sender', subject: v.subject, snippet: v.body.slice(0, 220), keywords: keywords.length ? keywords : ['custom'] }]);
}

// ---------- real inbox: IMAP / Microsoft Graph (desktop app) ----------
const MAIL_MODES = { imap: 'Real-time IMAP / SMTP Connection', graph: 'Microsoft Graph / Office 365 API', demo: 'Simulated Inbox (Demo)', manual: 'Manual paste only' };
const LS_MAIL = 'unihub-mail'; // { mode, email, host, port, security, sealed, last, seen[] }. `sealed` is encrypted by the OS keychain in the main process; no plain password is ever stored.
const mailBridge = window.unihubMail || null;
let mailBusy = false;
const mailCfg = () => { try { return JSON.parse(localStorage.getItem(LS_MAIL)); } catch { return null; } };
const mailCfgSet = (c) => { try { if (c) localStorage.setItem(LS_MAIL, JSON.stringify(c)); else localStorage.removeItem(LS_MAIL); } catch {} };
const isRealMode = () => S && S.settings && (S.settings.mailMode === 'imap' || S.settings.mailMode === 'graph');
const mailModeLabel = () => MAIL_MODES[S.settings.mailMode || (S.settings.simulate ? 'demo' : 'manual')];
const IMAP_HOSTS = { 'gmail.com': 'imap.gmail.com', 'googlemail.com': 'imap.gmail.com', 'outlook.com': 'outlook.office365.com', 'hotmail.com': 'outlook.office365.com', 'yahoo.com': 'imap.mail.yahoo.com', 'icloud.com': 'imap.mail.me.com' };

// Pure: decide whether an email is a lecturer/LMS message and pull out a deadline or exam. Returns null if not.
function extractFromMail(m, myDomain, now = Date.now()) {
  const RELEVANT = /\b(assignment|exam(ination)?|deadline|submission|submit|due|quiz|mid-?term|coursework|lab report|test)\b/i;
  const blob = `${m.sender} ${m.subject} ${m.text}`;
  if (!RELEVANT.test(blob)) return null;
  const dom = String(m.from || '').split('@')[1] || '', low = dom.toLowerCase();
  const trusted = (myDomain && low === myDomain.toLowerCase()) || /\.(edu|ac)(\.[a-z]{2})?$/.test(low) || /(moodle|canvas|blackboard|brightspace|turnitin|classroom|lms|vle|instructure|teams)/i.test(low + ' ' + m.sender)
    || /^\s*"?(dr|prof|professor|mr|mrs|ms|lecturer|faculty|department|exam)\b/i.test(m.sender);
  const subject = String(m.subject || '').replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').trim();
  const p = parseEmail(`Subject: ${subject}\nFrom: ${m.sender}\n${String(m.text || '').slice(0, 1500)}`);
  const ok = trusted && subject && p.when && p.when > now - DAY && p.when < now + 400 * DAY;
  return { alert: true, item: ok ? { kind: p.type === 'Exam' ? 'exam' : 'assign', title: clip(subject, 120), sub: p.sub, code: p.code, hall: p.hall, when: p.when } : null };
}
function importFromMails(list) {
  const myDomain = (S.settings.studentEmail || '').split('@')[1] || '', feed = [], got = { a: 0, e: 0 };
  list.forEach((m) => {
    const r = extractFromMail(m, myDomain); if (!r) return;
    feed.push({ sender: m.sender || m.from, subject: m.subject, snippet: String(m.text || '').replace(/\s+/g, ' ').slice(0, 220), keywords: KEYWORDS.filter((k) => (m.subject + ' ' + m.text).toLowerCase().includes(k)) });
    const t = r.item; if (!t) return;
    if (t.kind === 'exam') {
      if (S.exams.some((x) => x.srcMail === m.id || (x.name === t.title && Math.abs(x.at - t.when) < 6e4))) return;
      S.exams.push({ id: uid(), name: t.title, code: t.code || '-', hall: t.hall || 'TBA', at: t.when, srcMail: m.id }); got.e++;
    } else {
      if (S.assignments.some((x) => x.srcMail === m.id || (x.title === t.title && Math.abs(x.due - t.when) < 6e4))) return;
      S.assignments.push({ id: uid(), subject: t.sub || 'General', title: t.title, due: t.when, priority: 'Medium', done: false, files: [], srcMail: m.id }); got.a++;
    }
  });
  if (feed.length) addMails(feed);
  if (got.a || got.e) { save(); alertUser(got.e && !got.a ? 'exam' : 'deadline', 'Added from your email', [got.a && `${got.a} assignment deadline${got.a > 1 ? 's' : ''}`, got.e && `${got.e} exam${got.e > 1 ? 's' : ''}`].filter(Boolean).join(' and ') + '.'); }
  return got;
}
async function realSync(manual) {
  const c = mailCfg(); if (!isRealMode() || !S.settings.connected || !c || !c.sealed || !mailBridge || mailBusy) return;
  mailBusy = true; emailStatus = 'Checking your inbox…'; setText('#mailStatus', emailStatus); let changed = false;
  try {
    const r = await mailBridge.fetch(c.sealed); if (!r.ok) throw new Error(r.error);
    if (r.sealed) c.sealed = r.sealed;
    const seen = new Set(c.seen || []), fresh = (r.messages || []).filter((m) => !seen.has(m.id)); fresh.forEach((m) => seen.add(m.id));
    c.seen = [...seen].slice(-600); c.last = Date.now(); mailCfgSet(c);
    const got = importFromMails(fresh); changed = !!(got.a || got.e || fresh.length);
    emailStatus = `Checked ${S.settings.studentEmail} at ${new Date().toLocaleTimeString()}: ${fresh.length} new message(s), ${got.a} deadline(s) and ${got.e} exam(s) added.`;
    if (manual) toast(got.a || got.e ? `Added ${got.a} deadline(s) and ${got.e} exam(s) from email.` : 'Inbox checked. Nothing new to add.');
  } catch (e) { emailStatus = 'Sync failed: ' + ((e && e.message) || e); if (manual) toast(emailStatus); }
  finally { mailBusy = false; if (tab === 'email' || tab === 'dashboard' || tab === 'assignments' || tab === 'exams') { if (changed) render(); else setText('#mailStatus', emailStatus); } }
}
function mailLogout() {
  clearInterval(mailTimer); mailCfgSet(null); if (mailBridge) { try { mailBridge.forget(); } catch {} }
  S.settings.connected = false; S.settings.mailMode = ''; emailStatus = 'Not connected'; save(); render(); toast('Logged out. Saved email login erased.');
}
function mailModal() {
  const m = $('#modal'), st = S.settings, c = mailCfg() || {}, cur = st.mailMode || (st.simulate ? 'demo' : 'manual');
  const lab = 'block text-sm text-slate-300';
  m.classList.remove('hidden');
  m.innerHTML = `<div class="glass w-full max-w-md p-6 space-y-3 bg-slate-900" role="dialog" aria-modal="true" aria-label="Connect campus email"><h3 class="text-lg font-semibold">Connect campus email</h3>
  <label class="${lab}">Student email<input name="email" type="email" class="inp" autocomplete="off" value="${esc(st.studentEmail || '')}"></label>
  <label class="${lab}">Inbox mode<select name="mode" class="inp">${['imap', 'graph', 'demo', 'manual'].map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${MAIL_MODES[k]}</option>`).join('')}</select></label>
  <div data-m="imap" class="space-y-3 hidden">
    <label class="${lab}">IMAP server<input name="host" class="inp" autocomplete="off" placeholder="imap.youruniversity.edu" value="${esc(c.host || '')}"></label>
    <div class="grid grid-cols-2 gap-2"><label class="${lab}">Port<input name="port" type="number" class="inp" value="${esc(c.port || 993)}"></label><label class="${lab}">Security<select name="security" class="inp"><option value="ssl">SSL/TLS</option><option value="starttls" ${c.security === 'starttls' ? 'selected' : ''}>STARTTLS</option></select></label></div>
    <label class="${lab}">App password<input name="password" type="password" class="inp" autocomplete="new-password"></label>
    <p class="text-xs text-slate-400">Use an app password from your email account security page. It is sent once to the desktop app, encrypted with your operating system keychain, and never saved in plain text. UniHub only reads mail; it never sends.</p></div>
  <div data-m="graph" class="space-y-3 hidden">
    <label class="${lab}">Application (client) ID<input name="clientId" class="inp" autocomplete="off" placeholder="00000000-0000-0000-0000-000000000000" value="${esc(c.clientId || '')}"></label>
    <label class="${lab}">Tenant (optional)<input name="tenant" class="inp" autocomplete="off" placeholder="organizations" value="${esc(c.tenant || '')}"></label>
    <div data-code class="hidden mailcode"></div>
    <p class="text-xs text-slate-400">Register a free app in Azure (public client, delegated Mail.Read), then paste its ID. You sign in on Microsoft's own page, so UniHub never sees your password. Some universities require admin approval.</p></div>
  <p data-nobridge class="text-xs text-amber-300 hidden">Real inbox connections only work in the UniHub desktop app (npm run desktop). In a browser, use the demo or manual mode.</p>
  <p class="dlg-err text-sm text-red-300" data-err role="alert"></p>
  <div class="flex justify-end gap-2 pt-2"><button class="btn-ghost" id="mc">Cancel</button><button class="btn" id="mo">Connect</button></div></div>`;
  const q = (x) => $(x, m), close = () => { m.classList.add('hidden'); m.innerHTML = ''; }, err = (t) => setText('[data-err]', t, m);
  let handle = null;
  const show = () => { const k = q('[name=mode]').value, real = k === 'imap' || k === 'graph'; $$('[data-m]', m).forEach((x) => x.classList.toggle('hidden', x.dataset.m !== k)); const nb = q('[data-nobridge]'); if (nb) nb.classList.toggle('hidden', !(real && !mailBridge)); };
  q('[name=mode]').onchange = show; show();
  q('[name=email]').oninput = (e) => { const h = IMAP_HOSTS[(e.target.value.split('@')[1] || '').toLowerCase()], hi = q('[name=host]'); if (h && hi && !hi.value) hi.value = h; };
  q('#mc').onclick = () => { if (handle && mailBridge) mailBridge.graphCancel(handle); close(); };
  const finish = (mode, email, sealed, extra) => {
    mailCfgSet({ mode, email, sealed, ...extra, at: Date.now(), last: 0, seen: [] });
    Object.assign(S.settings, { mailMode: mode, simulate: false, connected: true, studentEmail: email });
    close(); startMail(); save(); render(); toast('Connected. Checking your inbox for deadlines…');
  };
  q('#mo').onclick = async () => {
    const v = {}; $$('[name]', m).forEach((i) => (v[i.name] = i.value)); err('');
    const mode = v.mode, btn = q('#mo');
    if (mode === 'demo' || mode === 'manual') {
      if (!v.email.trim()) return err('Enter your student email.');
      mailCfgSet(null); if (mailBridge) { try { mailBridge.forget(); } catch {} }
      Object.assign(S.settings, { mailMode: mode, simulate: mode === 'demo', connected: true, studentEmail: v.email.trim() });
      close(); startMail(); if (mode === 'demo') setTimeout(simSync, 300); save(); render(); return toast('Campus email connected.');
    }
    if (!mailBridge) return err('Real inbox connections need the UniHub desktop app (npm run desktop).');
    btn.disabled = true;
    try {
      if (mode === 'imap') {
        if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) throw new Error('Enter your full student email.');
        if (!v.host.trim() || !v.password) throw new Error('Enter the IMAP server and your app password.');
        btn.textContent = 'Checking…';
        const r = await mailBridge.imapConnect({ email: v.email.trim(), host: v.host.trim(), port: +v.port || 993, security: v.security, password: v.password });
        q('[name=password]').value = ''; if (!r.ok) throw new Error(r.error);
        finish('imap', r.email, r.sealed, { host: v.host.trim(), port: +v.port || 993, security: v.security });
      } else {
        btn.textContent = 'Waiting for Microsoft…';
        const a = await mailBridge.graphStart({ clientId: v.clientId, tenant: v.tenant }); if (!a.ok) throw new Error(a.error);
        handle = a.handle; const box = q('[data-code]'); box.classList.remove('hidden');
        box.innerHTML = `<div class="text-xs text-slate-400">Go to <b>${esc(a.url)}</b> and enter this code:</div><div class="mailcode-n">${esc(a.userCode)}</div>`; mailBridge.openUrl(a.url);
        const r = await mailBridge.graphFinish(a.handle); handle = null; if (!r.ok) throw new Error(r.error);
        finish('graph', r.email || v.email.trim(), r.sealed, { clientId: v.clientId.trim(), tenant: v.tenant.trim() });
      }
    } catch (e) { handle = null; if (q('#mo')) { err((e && e.message) || String(e)); btn.disabled = false; btn.textContent = 'Connect'; } }
  };
  q('[name=email]').focus();
}

// =====================================================================
// Academic Dictionary & Concept Explainer: select text in Notes, Past Paper PDFs or Research panels
// =====================================================================
const DICT_LOCAL = {
  algorithm: 'A finite, step-by-step procedure for solving a problem or performing a computation.',
  'data structure': 'A way of organising and storing data so it can be accessed and modified efficiently, such as an array, stack, tree or hash table.',
  recursion: 'A technique where a function solves a problem by calling itself on smaller versions of the same problem until it reaches a base case.',
  'big o notation': 'A way of describing how an algorithm’s running time or memory grows as the input size grows.',
  polymorphism: 'The ability of different object types to be used through the same interface, each responding in its own way.',
  encapsulation: 'Bundling data with the methods that act on it and hiding internal details behind a public interface.',
  inheritance: 'A mechanism where a class acquires the properties and behaviour of a parent class.',
  abstraction: 'Hiding complex implementation details and exposing only the essential features.',
  normalization: 'Organising database tables to reduce redundancy and improve data integrity.',
  'primary key': 'A column (or set of columns) that uniquely identifies each row in a table.',
  'foreign key': 'A column that refers to the primary key of another table, linking the two tables.',
  api: 'Application Programming Interface: a defined way for software components to communicate with each other.',
  latency: 'The delay between a request being made and the response beginning to arrive.',
  throughput: 'The amount of work or data processed in a given period of time.',
  deadlock: 'A situation where processes wait on each other forever, so none of them can proceed.',
  heuristic: 'A practical rule of thumb that finds a good-enough solution quickly, without guaranteeing the best one.',
  hypothesis: 'A testable statement predicting a relationship between variables, to be supported or rejected by evidence.',
  'null hypothesis': 'The default assumption that there is no effect or relationship, which a statistical test tries to reject.',
  'p-value': 'The probability of seeing results at least as extreme as those observed if the null hypothesis were true.',
  variance: 'A measure of how far values are spread out from their mean (the average squared deviation).',
  'standard deviation': 'The square root of the variance: the typical distance of values from the mean.',
  correlation: 'A statistical measure of how strongly two variables move together. It does not prove causation.',
  regression: 'A statistical method for modelling how a dependent variable changes with one or more independent variables.',
  derivative: 'The rate at which a function changes with respect to its input; the slope of its tangent line.',
  integral: 'The accumulated area under a curve; the reverse operation of differentiation.',
  eigenvalue: 'A scalar λ such that Av = λv for some non-zero vector v; it scales that vector without changing its direction.',
  matrix: 'A rectangular grid of numbers arranged in rows and columns, used to represent linear transformations and systems of equations.',
  entropy: 'A measure of disorder or uncertainty in a system; in information theory, the average information content of a message.',
  equilibrium: 'A state in which opposing forces or processes balance, so there is no net change.',
  osmosis: 'The movement of water across a semi-permeable membrane from lower to higher solute concentration.',
  photosynthesis: 'The process by which plants use light, water and carbon dioxide to make glucose and release oxygen.',
  mitosis: 'Cell division that produces two genetically identical daughter cells.',
  enzyme: 'A protein that speeds up a chemical reaction in living things without being used up.',
  inflation: 'A sustained rise in the general price level, reducing the purchasing power of money.',
  elasticity: 'How strongly the quantity demanded or supplied responds to a change in price or another factor.',
  'opportunity cost': 'The value of the next best alternative you give up when you make a choice.',
  liquidity: 'How quickly and easily an asset can be converted into cash without losing value.',
  amortization: 'Spreading the cost of a loan or an intangible asset over a period through scheduled payments or expenses.',
  epistemology: 'The branch of philosophy concerned with the nature, sources and limits of knowledge.',
  paradigm: 'A widely accepted model or framework of concepts and methods within a field.',
  methodology: 'The systematic set of methods and principles used to carry out research in a field.',
  qualitative: 'Based on descriptive, non-numerical data such as interviews and observations.',
  quantitative: 'Based on numerical data that can be measured and statistically analysed.',
  'literature review': 'A critical summary of existing research on a topic that shows what is known and where the gaps are.',
  empirical: 'Based on observation or experiment rather than theory alone.',
  plagiarism: 'Presenting someone else’s words or ideas as your own without proper credit.',
  corollary: 'A statement that follows directly from an already-proven theorem.',
  axiom: 'A statement accepted as true without proof, used as a starting point for reasoning.'
};
const dictCache = new Map();
let dictPop = null, dictState = null, dictAbort = null, dictT = 0;
const DICT_ZONE = '#ne, .tlayer, .rtext'; // Notes editor, PDF text layer, research reading panels
const dictWhere = (el) => (el.closest('#ne') ? 'Notes' : el.closest('.tlayer') ? 'Past paper' : 'Research');
const dictSrcCls = { Gemini: 'g', Dictionary: 'd', 'Your notes': 'n', 'Quick glossary': 'l' };

// PDF pages are canvases, so overlay an invisible pdf.js text layer to make the words selectable
async function addTextLayer(pg, vp, div) {
  try {
    div.querySelectorAll('.tlayer').forEach((x) => x.remove());
    const lib = window.pdfjsLib; if (!lib || !lib.renderTextLayer) return;
    const tc = await pg.getTextContent(), tl = document.createElement('div'); tl.className = 'tlayer'; div.append(tl);
    await lib.renderTextLayer({ textContentSource: tc, container: tl, viewport: vp, textDivs: [] }).promise;
  } catch {}
}

function dictSelection() {
  const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0), n = range.commonAncestorContainer, el = n.nodeType === 1 ? n : n.parentElement;
  if (!el || !el.closest || !el.closest(DICT_ZONE) || (dictPop && dictPop.contains(el))) return null;
  const raw = sel.toString().replace(/\s+/g, ' ').trim();
  const term = raw.replace(/^[\s"'“”‘’(\[]+|[\s"'“”‘’.,;:!?)\]]+$/g, '');
  if (term.length < 2 || term.length > 80 || !/\p{L}/u.test(term) || term.split(' ').length > 8) return null;
  const rect = range.getBoundingClientRect(); if (!rect.width && !rect.height) return null;
  const host = el.closest('p, li, div') || el, full = (host.textContent || '').replace(/\s+/g, ' '), k = full.toLowerCase().indexOf(term.toLowerCase());
  return { term, rect, where: dictWhere(el), ctx: k >= 0 ? full.slice(Math.max(0, k - 160), k + term.length + 160) : full.slice(0, 320) };
}
function dictLocal(term) {
  const k = term.toLowerCase().replace(/\s+/g, ' '), g = DICT_LOCAL[k] || DICT_LOCAL[k.replace(/e?s$/, '')];
  if (g) return { def: g, src: 'Quick glossary' };
  try { // a defining sentence from the student's own notes
    const re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'), docs = typeof aiDocs === 'function' ? aiDocs() : [];
    for (const d of docs) for (const t of UHAI.plain(d).split(/(?<=[.!?])\s+|\n+/)) if (re.test(t) && /\b(is|are|means|refers to|defined as|called)\b|:/.test(t) && t.length > 25 && t.length < 280) return { def: t.trim(), src: 'Your notes' };
  } catch {}
  return null;
}
const dictClean = (t, n) => String(t == null ? '' : t).replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
function dictParse(text) { // tolerant: whole JSON, fenced JSON, or a truncated reply
  const raw = String(text || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim(); let o = null;
  try { o = JSON.parse(raw); } catch { const m = raw.match(/\{[\s\S]*\}/); if (m) { try { o = JSON.parse(m[0]); } catch {} } }
  if (!o) { o = {}; ['definition', 'principles', 'example'].forEach((k) => { const m = raw.match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"')); if (m) o[k] = m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"'); }); const r = raw.match(/"related"\s*:\s*\[([^\]]*)/); if (r) o.related = (r[1].match(/"((?:[^"\\]|\\.)*)"/g) || []).map((x) => x.slice(1, -1)); }
  const rel = Array.isArray(o.related) ? o.related : String(o.related || '').split(/[,;]/);
  const ana = { definition: dictClean(o.definition, 520), principles: dictClean(o.principles, 760), example: dictClean(o.example, 760), related: rel.map((x) => dictClean(x, 48)).filter(Boolean).slice(0, 3) };
  if (!ana.definition) ana.definition = dictClean(raw.replace(/[{}"]/g, ' '), 520); // last resort: show whatever text came back
  return ana;
}
async function dictGemini(st, key, signal) {
  const prompt = `Write an Advanced Academic Analysis of "${st.term}" for a university student.${st.ctx ? `\nIt appeared in this text (use it to pick the right subject area): "${st.ctx}"` : ''}
Return JSON only, with exactly these keys:
"definition": a precise academic definition within its specific subject context (1-2 sentences);
"principles": the key principles and why this concept matters in management and academic study (2-3 sentences);
"example": one short, clear real-world or practical example, such as in a workplace or case study (2-3 sentences);
"related": an array of 2 or 3 interconnected academic terms (names only).
Be accurate and never invent facts. Use plain text inside the values, with no markdown.`;
  const call = (m) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: 'You are an expert university tutor inside a study app. Be precise, concise and accurate.' }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 1100, responseMimeType: 'application/json', ...(/2\.5-flash/.test(m) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) } }) });
  const model = String(aiModelFor('gemini') || AI_MODEL.gemini).replace(/^models\//, '');
  let r = await call(model); if (r.status === 404 && model !== AI_MODEL.gemini) r = await call(AI_MODEL.gemini);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 429 ? 'free-tier limit reached, try again in a minute' : r.status === 400 || r.status === 403 ? 'the API key was not accepted' : ((j.error && j.error.message) || 'HTTP ' + r.status).slice(0, 100));
  const c = j.candidates && j.candidates[0], out = c && c.content && c.content.parts ? c.content.parts.filter((x) => x.text && !x.thought).map((x) => x.text).join('') : '';
  if (!out.trim()) throw new Error('empty reply');
  return dictParse(out);
}
async function dictApi(word, signal) { // free dictionary API, single words only, no key needed
  const r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word.toLowerCase()), { signal }); if (!r.ok) return null;
  const j = await r.json(), parts = ((j[0] && j[0].meanings) || []).slice(0, 2).map((m) => `(${m.partOfSpeech}) ${m.definitions[0].definition}`);
  return parts.length ? { def: parts.join(' '), src: 'Dictionary' } : null;
}

function dictClose() { clearTimeout(dictT); if (dictAbort) dictAbort.abort(); dictAbort = null; dictState = null; if (dictPop) dictPop.remove(); dictPop = null; }
function dictPlace() { // keep the card on screen, on the side of the selection with the most room; long text scrolls inside
  if (!dictPop || !dictState) return; const r = dictState.rect, m = 10, gap = 10, vw = innerWidth, vh = innerHeight, MIN = 170;
  dictPop.style.maxHeight = ''; dictPop.style.left = '0px'; dictPop.style.top = '0px';
  const w = dictPop.offsetWidth; let h = dictPop.offsetHeight;
  const below = vh - r.bottom - gap - m, above = r.top - gap - m;
  let side = h <= below ? 'below' : h <= above ? 'above' : below >= above ? 'below' : 'above', room = side === 'below' ? below : above;
  if (h > room) { if (room >= MIN) { dictPop.style.maxHeight = room + 'px'; h = dictPop.offsetHeight; } else { side = 'over'; h = Math.min(h, vh - 2 * m); dictPop.style.maxHeight = h + 'px'; } } // tiny screen: overlap rather than clip
  const x = Math.max(m, Math.min(vw - w - m, r.left + r.width / 2 - w / 2));
  const y = side === 'below' ? r.bottom + gap : side === 'above' ? r.top - gap - h : Math.max(m, Math.min(vh - h - m, r.bottom + gap));
  dictPop.style.left = Math.round(x) + 'px'; dictPop.style.top = Math.round(Math.max(m, Math.min(vh - h - m, y))) + 'px'; dictPop.classList.toggle('above', side === 'above');
}
const dpSec = (label, text) => (text ? `<section class="dp-sec"><div class="dp-lab">${label}</div><p>${esc(text)}</p></section>` : '');
function dictDraw() {
  if (!dictPop || !dictState) return; const st = dictState, a = st.ana, saved = (S.vocab || []).some((v) => v.term.toLowerCase() === st.key);
  const body = !st.def ? '<div class="dp-skel"><b></b><i></i><i></i><i></i><b></b><i></i><i></i></div>'
    : dpSec('Core definition', st.def) + (a ? dpSec('Key principles &amp; context', a.principles) + dpSec('Practical example', a.example) + (a.related && a.related.length ? `<section class="dp-sec"><div class="dp-lab">Related terms</div><div class="dp-chips">${a.related.map((t) => `<button class="dp-chip" data-dp="rel" data-t="${esc(t)}" title="Explain “${esc(t)}”">${esc(t)}</button>`).join('')}</div></section>` : '') : '')
      + (st.loading ? '<div class="dp-more"><span class="dp-dot"></span>Preparing advanced academic analysis…</div>' : '');
  dictPop.innerHTML = `<div class="dp-head"><div class="dp-term">${esc(st.term)}</div>${st.src ? `<span class="dp-src ${dictSrcCls[st.src] || ''}">${esc(st.src)}</span>` : ''}<button class="dp-x" data-dp="close" aria-label="Close">×</button></div>
  <div class="dp-body" aria-live="polite" tabindex="-1">${body}</div>
  <div class="dp-foot"><button class="dp-save ${saved ? 'on' : ''}" data-dp="save" ${st.loading && !st.def ? 'disabled' : ''}>${saved ? '✓ Saved to Vocabulary' : '☆ Save to Vocabulary'}</button><span class="dp-where">${esc(st.where)}</span></div>`;
  dictPlace();
}
async function dictOpen(info) {
  const key = info.term.toLowerCase(); if (dictState && dictState.key === key && dictPop) return;
  dictClose(); const st = (dictState = { ...info, key, def: '', src: '', ana: null, loading: true });
  dictPop = document.createElement('div'); dictPop.id = 'dictPop'; dictPop.className = 'dictpop'; dictPop.setAttribute('role', 'dialog'); dictPop.setAttribute('aria-label', 'Definition of ' + info.term);
  dictPop.addEventListener('mousedown', (e) => { const b = e.target.closest('.dp-body'); if (b && e.offsetX >= b.clientWidth && e.target === b) return; e.preventDefault(); }); // keep the text selected (but let the scrollbar be dragged)
  dictPop.addEventListener('click', (e) => { const b = e.target.closest('[data-dp]'); if (!b) return; if (b.dataset.dp === 'close') dictClose(); else if (b.dataset.dp === 'save') dictSave(); else if (b.dataset.dp === 'rel' && dictState) dictOpen({ term: b.dataset.t, rect: dictState.rect, where: dictState.where, ctx: 'Related to: ' + dictState.term }); });
  document.body.append(dictPop);
  const cached = dictCache.get(key); if (cached) { Object.assign(st, cached, { loading: false }); return dictDraw(); }
  const loc = dictLocal(info.term); if (loc) Object.assign(st, loc); // instant answer while the network works
  const gk = aiKeyFor('gemini'), single = /^[A-Za-z][A-Za-z'-]{1,40}$/.test(info.term), online = navigator.onLine !== false;
  if (!online || (!gk && !single)) { if (!st.def) st.def = !online ? 'You appear to be offline and this term is not in the local glossary or your notes. Try again when you are connected.' : 'No quick definition found. Add a Gemini API key in Settings → AI Study Assistant to get explanations for any term or phrase.'; st.loading = false; return dictDraw(); }
  dictDraw(); const ctrl = (dictAbort = new AbortController()); let remote = null, why = '';
  if (gk) { try { const ana = await dictGemini(st, gk, ctrl.signal); remote = { def: ana.definition, ana, src: 'Gemini' }; } catch (e) { if (ctrl.signal.aborted) return; why = aiErr(e); } }
  if (!remote && single) { try { remote = await dictApi(info.term, ctrl.signal); } catch (e) { if (ctrl.signal.aborted) return; } }
  if (dictState !== st) return;
  if (remote) { st.def = remote.def; st.src = remote.src; st.ana = remote.ana || null; dictCache.set(key, { def: st.def, src: st.src, ana: st.ana }); }
  else if (!st.def) st.def = gk ? `Could not get an explanation (${why || 'no result'}). Check your connection and API key.` : 'No dictionary entry found for this word. Add a Gemini API key in Settings → AI Study Assistant for explanations of any term.';
  st.loading = false; dictDraw();
}
function dictSave() {
  const st = dictState; if (!st) return; S.vocab = S.vocab || []; const a = st.ana || {};
  const full = { def: st.def, principles: a.principles || '', example: a.example || '', related: a.related || [], src: st.src };
  const have = S.vocab.find((v) => v.term.toLowerCase() === st.key);
  if (have) { if (st.def) Object.assign(have, full); } else S.vocab.unshift({ id: uid(), term: st.term, ...full, from: st.where, at: Date.now(), due: Date.now(), box: 0 });
  save(); dictDraw(); toast(have ? 'Already in your vocabulary (updated with the latest analysis).' : `Saved “${clip(st.term, 40)}” with its full analysis.`); if (tab === 'vocab') render();
}
const dictCheck = (ms) => { clearTimeout(dictT); dictT = setTimeout(() => { const i = dictSelection(); if (i) dictOpen(i); }, ms); };
document.addEventListener('mouseup', (e) => { if (!(dictPop && dictPop.contains(e.target))) dictCheck(12); });
document.addEventListener('keyup', (e) => { if (e.shiftKey || /^(Arrow|Home|End|Page)/.test(e.key)) dictCheck(380); });
document.addEventListener('touchend', () => dictCheck(380), { passive: true });
document.addEventListener('mousedown', (e) => { if (dictPop && !dictPop.contains(e.target)) dictClose(); }, true); // click anywhere else closes it
document.addEventListener('touchstart', (e) => { if (dictPop && !dictPop.contains(e.target)) dictClose(); }, { capture: true, passive: true });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dictPop) dictClose(); });
document.addEventListener('input', () => { if (dictPop) dictClose(); });
document.addEventListener('scroll', (e) => { if (dictPop && !dictPop.contains(e.target)) dictClose(); }, true);
window.addEventListener('resize', dictClose);

// ---------- Vocabulary & flashcards page ----------
TITLES.vocab = 'Vocabulary';
const vocRev = { on: false, q: [], i: 0, flip: false }, VOC_DAYS = [0, 1, 3, 7, 14, 30];
const vocNotes = (x, skipDef) => [['Core definition', skipDef ? '' : x.def], ['Key principles &amp; context', x.principles], ['Practical example', x.example]].filter((r) => r[1]).map((r) => `<section class="dp-sec"><div class="dp-lab">${r[0]}</div><p>${esc(r[1])}</p></section>`).join('')
  + (x.related && x.related.length ? `<section class="dp-sec"><div class="dp-lab">Related terms</div><div class="dp-chips">${x.related.map((t) => `<span class="dp-chip static">${esc(t)}</span>`).join('')}</div></section>` : '');
views.vocab = function () {
  const v = S.vocab || [], now = Date.now(), due = v.filter((x) => x.due <= now);
  if (vocRev.on) {
    const c = vocRev.q[vocRev.i], exit = '<button class="btn-ghost" data-act="vocExit">Back to list</button>';
    if (!c) return head('Review complete', 'Nice work. Cards come back when they are due.', exit) + card('<p class="text-sm text-slate-300">You finished this review session.</p>');
    return head('Flashcard review', `Card ${vocRev.i + 1} of ${vocRev.q.length}`, exit) + `<div class="glass vocrev"><div class="vocrev-term">${esc(c.term)}</div>${vocRev.flip ? `<div class="vocrev-notes">${vocNotes(c) || '<p>No definition saved.</p>'}</div><div class="flex gap-2 justify-center"><button class="btn-ghost" data-act="vocAgain">Again</button><button class="btn" data-act="vocGot">Got it</button></div>` : '<button class="btn" data-act="vocFlip">Show definition</button>'}</div>`;
  }
  const btn = `<button class="btn" data-act="vocReview" ${v.length ? '' : 'disabled'}>Review ${due.length ? due.length + ' due' : 'all'}</button>`;
  return head('Vocabulary', 'Terms you saved while reading. Select any word in Notes, a past paper or research text to add more.', btn) +
    (v.length ? `<div class="space-y-3">${v.map((x) => card(`<div class="flex justify-between gap-4"><div><div class="font-semibold">${esc(x.term)} <span class="vocsrc">${esc(x.src || '')}</span></div><p class="text-sm text-slate-300 mt-1">${esc(x.def || '')}</p>${x.principles || x.example || (x.related && x.related.length) ? `<details class="vocdet"><summary>Full study notes</summary>${vocNotes(x, true)}</details>` : ''}<div class="text-xs text-slate-400 mt-2">${esc(x.from || '')} · Level ${x.box || 0}/5 · ${x.due <= now ? 'due now' : 'next review ' + dateStr(x.due)}</div></div><button class="btn-ghost" data-act="vocDel" data-id="${x.id}" aria-label="Delete ${esc(x.term)}">Delete</button></div>`)).join('')}</div>`
      : card('<p class="text-sm text-slate-300">Nothing saved yet. Highlight a technical term in your Notes, a past paper or a research panel, then press “Save to Vocabulary”.</p>'));
};
Object.assign(acts, {
  vocReview: () => { const now = Date.now(), v = S.vocab || [], q = v.filter((x) => x.due <= now); Object.assign(vocRev, { on: true, q: (q.length ? q : v).slice(), i: 0, flip: false }); render(); },
  vocFlip: () => { vocRev.flip = true; render(); },
  vocGot: () => { const c = vocRev.q[vocRev.i]; if (c) { c.box = Math.min(5, (c.box || 0) + 1); c.due = Date.now() + VOC_DAYS[c.box] * DAY; } vocRev.i++; vocRev.flip = false; save(); render(); },
  vocAgain: () => { const c = vocRev.q[vocRev.i]; if (c) { c.box = 0; c.due = Date.now(); vocRev.q.push(c); } vocRev.i++; vocRev.flip = false; save(); render(); },
  vocExit: () => { vocRev.on = false; render(); },
  vocDel: (d) => { S.vocab = (S.vocab || []).filter((x) => x.id !== d.id); save(); render(); }
});

async function init() {
  // 1) Paint immediately with demo data so the screen is never blank
  applyTheme(localStorage.getItem('unihub-theme') || 'dark');
  S = demo(); render();
  // 2) Then load saved data and re-render
  try {
    const saved = await api.loadData();
    if (saved && saved.assignments) S = saved;
  } catch (err) { console.error('Load failed, using demo data', err); }
  S.notified = S.notified || {}; S.notifs = S.notifs || [];
  S.tasks = S.tasks || []; S.emails = S.emails || []; S.exams = S.exams || []; S.assignments = S.assignments || [];
  S.notes = S.notes || { semesters: [] };
  S.presentations = S.presentations || []; S.projects = S.projects || [];
  S.vocab = (Array.isArray(S.vocab) ? S.vocab : []).filter((x) => x && x.term);
  S.lectures = sanitizeLectures(S.lectures); sanitizeWorks(); sanitizeCourses(); sanitizePapers();
  S.results = S.results || { semesters: [] };
  migrateIds();
  ensureJobs();
  S.ai = S.ai || { history: [] };
  S.settings = Object.assign({ studentEmail: '', simulate: true, connected: false, focus: 25, brk: 5 }, S.settings);
  try { const pr = JSON.parse(localStorage.getItem('unihub-pomo')); if (pr && pr.focus >= 1 && pr.brk >= 1) { S.settings.focus = pr.focus; S.settings.brk = pr.brk; } } catch {}
  P.left = P.total = S.settings.focus * 60;
  render();
  renderBell();
  await checkLicense();
  try {
    startMail();
  } catch (err) { console.error(err); }
  save(); checkAlerts(); setInterval(checkAlerts, 60000);
}
// =====================================================================
// v9: Focus Music & Ambient Sound Player (pure Web Audio, works offline)
// Every sound is synthesised in the browser: no downloads, no licences,
// seamless looping and very low CPU. Nothing is fetched from the network.
// =====================================================================
const SND_TRACKS = [
  { id: 'lofi', name: 'Lo-fi Beats', icon: '🎧', sub: 'Mellow chords, dusty drums & vinyl crackle' },
  { id: 'rain', name: 'Rain', icon: '🌧️', sub: 'Calming steady rainfall' },
  { id: 'forest', name: 'Forest', icon: '🌲', sub: 'Birdsong, wind and rustling leaves' },
  { id: 'white', name: 'White Noise', icon: '🌫️', sub: 'Bright, even noise that masks distractions' },
  { id: 'brown', name: 'Brown Noise', icon: '🌊', sub: 'Deep, warm rumble for heavy focus' },
  { id: 'coffee', name: 'Coffee Shop', icon: '☕', sub: 'Soft chatter, cups and espresso hiss' }
];
const SND_KEY = 'unihub-sound';
const snd = { pref: { track: 'lofi', vol: 0.6, sync: true, brk: true, mute: false }, ctx: null, master: null, cur: null, playing: false, auto: false, manualOff: false, last: '', bufs: {}, saveT: 0 };
(function loadSndPref() {
  try { const p = JSON.parse(localStorage.getItem(SND_KEY)); if (p && typeof p === 'object') {
    if (SND_TRACKS.some((t) => t.id === p.track)) snd.pref.track = p.track;
    if (typeof p.vol === 'number' && p.vol >= 0 && p.vol <= 1) snd.pref.vol = p.vol;
    ['sync', 'brk', 'mute'].forEach((k) => { if (typeof p[k] === 'boolean') snd.pref[k] = p[k]; });
  } } catch {}
})();
const sndSave = () => { clearTimeout(snd.saveT); snd.saveT = setTimeout(() => { try { localStorage.setItem(SND_KEY, JSON.stringify(snd.pref)); } catch {} }, 150); };
const sndTrack = () => SND_TRACKS.find((t) => t.id === snd.pref.track) || SND_TRACKS[0];
const rnd = (a, b) => a + Math.random() * (b - a);

function sndCtx() {
  if (!snd.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    snd.ctx = new AC(); snd.master = snd.ctx.createGain(); snd.master.gain.value = 0; snd.master.connect(snd.ctx.destination);
  }
  return snd.ctx;
}
// cached, seamlessly looping noise buffers (equal-power crossfade of the ends)
function noiseBuf(kind) {
  if (snd.bufs[kind]) return snd.bufs[kind];
  const c = snd.ctx, sr = c.sampleRate, N = Math.floor(sr * 0.5), L = Math.floor(sr * 8), buf = c.createBuffer(2, L, sr);
  for (let ch = 0; ch < 2; ch++) { // independent channels = wide stereo
    const raw = new Float32Array(L + N); let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; raw[i] = last * 3.5; }
      else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; raw[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25; }
      else raw[i] = w * 0.6;
    }
    const out = buf.getChannelData(ch);
    for (let i = 0; i < L; i++) { // equal-power crossfade of the head with the extra tail = seamless loop
      if (i < N) { const t = i / N * Math.PI / 2; out[i] = raw[i] * Math.sin(t) + raw[L + i] * Math.cos(t); } else out[i] = raw[i];
    }
  }
  return (snd.bufs[kind] = buf);
}
function noiseSrc(kind) { const s = snd.ctx.createBufferSource(); s.buffer = noiseBuf(kind); s.loop = true; s.loopStart = 0; s.start(0, Math.random() * 7); return s; }
function flt(type, f, q = 0.7) { const n = snd.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
function gn(v) { const g = snd.ctx.createGain(); g.gain.value = v; return g; }
function lfo(rate, depth, param) { const o = snd.ctx.createOscillator(), g = snd.ctx.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g); g.connect(param); o.start(); return o; }
function pan(p) { if (!snd.ctx.createStereoPanner) return null; const s = snd.ctx.createStereoPanner(); s.pan.value = p; return s; }

// A "track" builder returns { out, stop() }; stop() halts every source & timer.
function buildTrack(id) {
  const c = snd.ctx, out = c.createGain(), srcs = [], timers = new Set();
  const add = (s) => (srcs.push(s), s);
  const every = (fn, ms) => { const t = setInterval(fn, ms); timers.add(t); return t; };
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const burst = (dest, t0, dur, type, f, q, peak) => { // short filtered noise hit
    const s = c.createBufferSource(); s.buffer = noiseBuf('white'); s.loop = true; const g = c.createGain(), fl = flt(type, f, q);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(dest); s.start(t0, Math.random() * 6); s.stop(t0 + dur + 0.05);
  };
  const tone = (dest, t0, freq, dur, type, peak, att = 0.005, f0 = null) => { // enveloped oscillator
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0 || freq, t0); if (f0) o.frequency.exponentialRampToValueAtTime(freq, t0 + dur * 0.6);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + att); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05); return o;
  };

  if (id === 'white') { const s = add(noiseSrc('white')), f = flt('lowpass', 9000, 0.5), g = gn(0.32); s.connect(f); f.connect(g); g.connect(out); }
  else if (id === 'brown') { const s = add(noiseSrc('brown')), f = flt('lowpass', 900, 0.4), g = gn(0.9); s.connect(f); f.connect(g); g.connect(out); }
  else if (id === 'rain') {
    const s1 = add(noiseSrc('pink')), hp = flt('highpass', 500), lp = flt('lowpass', 8000), g1 = gn(0.85); s1.connect(hp); hp.connect(lp); lp.connect(g1); g1.connect(out);
    const s2 = add(noiseSrc('white')), bp = flt('bandpass', 2600, 0.6), g2 = gn(0.12); s2.connect(bp); bp.connect(g2); g2.connect(out); add(lfo(0.13, 0.04, g2.gain));
    const s3 = add(noiseSrc('brown')), lp3 = flt('lowpass', 220), g3 = gn(0.5); s3.connect(lp3); lp3.connect(g3); g3.connect(out); // distant rumble
    const drop = () => { const p = pan(rnd(-0.9, 0.9)), d = c.createGain(); d.gain.value = 1; d.connect(p || out); if (p) p.connect(out); burst(d, c.currentTime, rnd(0.03, 0.08), 'bandpass', rnd(1800, 6000), 4, rnd(0.02, 0.07)); };
    every(() => { for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) later(drop, Math.random() * 300); }, 320);
  } else if (id === 'forest') {
    const w = add(noiseSrc('pink')), wl = flt('lowpass', 520, 0.8), wg = gn(0.4); w.connect(wl); wl.connect(wg); wg.connect(out);
    add(lfo(0.07, 0.25, wg.gain)); add(lfo(0.05, 260, wl.frequency));
    const r = add(noiseSrc('white')), rh = flt('highpass', 3500), rg = gn(0.035); r.connect(rh); rh.connect(rg); rg.connect(out); add(lfo(0.19, 0.03, rg.gain));
    const chirp = () => {
      const p = pan(rnd(-0.8, 0.8)), d = c.createGain(); d.gain.value = 1; d.connect(p || out); if (p) p.connect(out);
      const base = rnd(2400, 5200), n = 2 + Math.floor(Math.random() * 5), gap = rnd(0.07, 0.16), t0 = c.currentTime + 0.02, up = Math.random() < 0.5;
      for (let i = 0; i < n; i++) tone(d, t0 + i * gap, base * (up ? 1 + i * 0.04 : 1 - i * 0.03), 0.09, 'sine', rnd(0.03, 0.07), 0.01, base * rnd(0.75, 1.3));
      later(() => { try { d.disconnect(); } catch {} }, 2500);
    };
    const loop = () => { chirp(); later(loop, rnd(900, 4500)); }; later(loop, 600);
  } else if (id === 'coffee') {
    [[320, 0.55, 0.23, 0.14], [650, 0.9, 0.31, 0.12], [1100, 1.1, 0.17, 0.08]].forEach(([f, q, rate, v]) => {
      const s = add(noiseSrc('pink')), bp = flt('bandpass', f, q), g = gn(v); s.connect(bp); bp.connect(g); g.connect(out); add(lfo(rate, v * 0.55, g.gain)); add(lfo(rate * 0.6, f * 0.12, bp.frequency));
    });
    const s = add(noiseSrc('brown')), lp = flt('lowpass', 180), g = gn(0.4); s.connect(lp); lp.connect(g); g.connect(out); // room tone
    const clink = () => { const p = pan(rnd(-0.8, 0.8)), d = c.createGain(); d.gain.value = 1; d.connect(p || out); if (p) p.connect(out); const t0 = c.currentTime + 0.02, f = rnd(2600, 4200); tone(d, t0, f, 0.35, 'sine', 0.035); tone(d, t0, f * 2.76, 0.18, 'sine', 0.015); if (Math.random() < 0.5) { tone(d, t0 + 0.12, f * 1.18, 0.3, 'sine', 0.025); } };
    const hiss = () => { const d = gn(1); d.connect(out); burst(d, c.currentTime + 0.02, rnd(0.8, 1.5), 'highpass', 4500, 0.5, 0.025); };
    const lc = () => { clink(); later(lc, rnd(2500, 9000)); }; later(lc, 1500);
    const lh = () => { hiss(); later(lh, rnd(20000, 45000)); }; later(lh, rnd(8000, 20000));
  } else if (id === 'lofi') {
    const bus = c.createGain(), lp = flt('lowpass', 3200, 0.6); bus.connect(lp); lp.connect(out);
    const ch = flt('highpass', 5000), cg = gn(0.12); // vinyl hiss + pops
    const crb = c.createBuffer(1, c.sampleRate * 5, c.sampleRate), cd = crb.getChannelData(0);
    for (let i = 0; i < cd.length; i++) cd[i] = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * rnd(0.3, 1) : (Math.random() * 2 - 1) * 0.02;
    const cs = add(c.createBufferSource()); cs.buffer = crb; cs.loop = true; cs.start(); cs.connect(ch); ch.connect(cg); cg.connect(out);
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    // Dm9 - G13 - Cmaj9 - Am9, a classic lo-fi loop
    const CH = [[50, 57, 60, 64, 65], [43, 53, 59, 64, 69], [48, 55, 59, 62, 64], [45, 55, 60, 64, 67]], BASS = [38, 31, 36, 33], PENT = [62, 65, 67, 69, 72, 74, 77];
    const bpm = 74, step = 60 / bpm / 4; let n = 0, t = c.currentTime + 0.1;
    const swing = (i) => (i % 2 ? step * 0.18 : 0);
    const pad = (t0, notes) => notes.forEach((m, i) => { const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), dur = step * 16; o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = midi(m); o2.frequency.value = midi(m) * 1.003; o.detune.value = rnd(-6, 6);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.045 / (1 + i * 0.12), t0 + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(g); o2.connect(g); g.connect(bus); o.start(t0); o2.start(t0); o.stop(t0 + dur + 0.1); o2.stop(t0 + dur + 0.1); });
    const sched = () => {
      while (t < c.currentTime + 0.4) {
        const bar = Math.floor(n / 16) % 4, s = n % 16, tt = t + swing(s);
        if (s === 0) pad(tt, CH[bar]);
        if (s === 0 || s === 10) { tone(bus, tt, midi(BASS[bar]), step * (s === 0 ? 8 : 5), 'sine', 0.2, 0.01); }
        if (s === 0 || s === 7 || s === 10) tone(bus, tt, 45, 0.28, 'sine', 0.55, 0.003, 140); // kick
        if (s === 4 || s === 12) burst(bus, tt, 0.16, 'bandpass', 1900, 0.8, 0.22); // snare
        if (s % 2 === 0) burst(bus, tt, 0.04, 'highpass', 7500, 0.7, s % 4 === 0 ? 0.05 : 0.085); // hats
        if ((s === 2 || s === 6 || s === 9 || s === 13 || s === 14) && Math.random() < 0.38) tone(bus, tt, midi(PENT[Math.floor(Math.random() * PENT.length)] + 12 * (Math.random() < 0.2 ? 1 : 0)), 0.6, 'triangle', 0.07, 0.006);
        n++; t += step;
      }
    };
    every(sched, 100); sched();
  }
  return { out, stop() { timers.forEach((x) => { clearInterval(x); clearTimeout(x); }); srcs.forEach((s) => { try { s.stop(); } catch {} try { s.disconnect(); } catch {} }); try { out.disconnect(); } catch {} } };
}

const sndLevel = () => (snd.pref.mute ? 0 : Math.pow(snd.pref.vol, 2) * 1.2);
function sndApplyVol(ramp = 0.08) { if (!snd.master) return; const g = snd.master.gain, t = snd.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(snd.playing ? sndLevel() : 0, t, ramp); }

function sndPlay(auto) {
  const c = sndCtx(); if (!c) { toast('Audio is not supported in this browser.'); return; }
  if (c.state === 'suspended') c.resume();
  if (snd.cur) { snd.cur.stop(); snd.cur = null; }
  clearTimeout(snd.stopT); if (snd.old) { snd.old.stop(); snd.old = null; }
  snd.cur = buildTrack(snd.pref.track); snd.cur.out.connect(snd.master);
  snd.playing = true; snd.auto = !!auto; snd.manualOff = false; sndApplyVol(0.25); sndUI();
}
function sndPause(auto) {
  if (!snd.playing) return;
  snd.playing = false; if (!auto && P.run && P.mode === 'focus') snd.manualOff = true; /* manual override only matters while a focus session is running */ sndApplyVol(0.2);
  snd.old = snd.cur; snd.cur = null; snd.stopT = setTimeout(() => { if (snd.old) { snd.old.stop(); snd.old = null; } if (!snd.playing && snd.ctx && snd.ctx.state === 'running') snd.ctx.suspend(); }, 1200); // fade, then free all CPU
  sndUI();
}
function sndChoose(id) {
  if (!SND_TRACKS.some((t) => t.id === id)) return; snd.pref.track = id; sndSave();
  if (snd.playing) sndPlay(snd.auto); else sndUI();
}
// Pomodoro integration: reacts to start / pause / reset / focus <-> break changes only
function sndSync() {
  const key = `${P.run}|${P.mode}`; if (key === snd.last) return; snd.last = key;
  if (!snd.pref.sync) return;
  if (P.run && P.mode === 'focus') { if (!snd.playing && !snd.manualOff) sndPlay(true); }
  else { if (snd.playing && snd.auto && (P.run ? snd.pref.brk : true)) sndPause(true); snd.manualOff = false; }
}
const _pomoAct = acts.pomo; acts.pomo = (d, el) => { _pomoAct(d, el); sndSync(); };
setInterval(() => { if (S) sndSync(); }, 1000);

const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>', ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
const ICON_VOL = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>', ICON_MUTE = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
function soundCard() {
  const t = sndTrack(), on = snd.playing;
  return `<div class="glass snd ${on ? 'playing' : ''}" id="sndCard" style="grid-column:1/-1">
    <div class="snd-head"><div class="snd-art" aria-hidden="true"><span>${t.icon}</span><i class="eq"><b></b><b></b><b></b><b></b></i></div>
      <div class="snd-meta"><div class="text-xs text-slate-400">Focus sound</div><div class="snd-title" data-snd-name>${esc(t.name)}</div><div class="snd-sub text-xs text-slate-400" data-snd-sub>${on ? 'Playing' : 'Paused'} · ${esc(t.sub)}</div></div>
      <button class="snd-play" data-act="sndToggle" data-snd-play aria-label="${on ? 'Pause' : 'Play'} ${esc(t.name)}">${on ? ICON_PAUSE : ICON_PLAY}</button></div>
    <div class="snd-chips" role="group" aria-label="Sound category">${SND_TRACKS.map((x) => `<button class="chip ${x.id === t.id ? 'on' : ''}" data-act="sndPick" data-id="${x.id}" aria-pressed="${x.id === t.id}"><span aria-hidden="true">${x.icon}</span> ${esc(x.name)}</button>`).join('')}</div>
    <div class="snd-row"><button class="iconbtn snd-mute" data-act="sndMute" data-snd-mute aria-label="${snd.pref.mute ? 'Unmute' : 'Mute'}" title="${snd.pref.mute ? 'Unmute' : 'Mute'}">${snd.pref.mute ? ICON_MUTE : ICON_VOL}</button>
      <input type="range" class="snd-range" min="0" max="100" value="${Math.round(snd.pref.vol * 100)}" data-snd-vol aria-label="Volume" style="--v:${Math.round(snd.pref.vol * 100)}%"><span class="snd-pct" data-snd-pct>${Math.round(snd.pref.vol * 100)}%</span></div>
    <div class="snd-opts"><label class="snd-sw"><input type="checkbox" data-snd-opt="sync" ${snd.pref.sync ? 'checked' : ''}><i></i><span>Start / pause with the Pomodoro timer</span></label>
      <label class="snd-sw"><input type="checkbox" data-snd-opt="brk" ${snd.pref.brk ? 'checked' : ''}><i></i><span>Pause during breaks</span></label></div></div>`;
}
// keep every player (planner card + top-bar mini player) in sync without re-rendering the page
function sndUI() {
  const t = sndTrack(), on = snd.playing;
  const card = $('#sndCard'); if (card) {
    card.classList.toggle('playing', on);
    $$('[data-snd-name]').forEach((e) => (e.textContent = t.name)); $$('[data-snd-sub]').forEach((e) => (e.textContent = `${on ? 'Playing' : 'Paused'} · ${t.sub}`));
    $$('#sndCard [data-act="sndPick"]').forEach((b) => { const a = b.dataset.id === t.id; b.classList.toggle('on', a); b.setAttribute('aria-pressed', a); const ic = card.querySelector('.snd-art span'); if (ic) ic.textContent = t.icon; });
  }
  $$('[data-snd-play]').forEach((b) => { b.innerHTML = on ? ICON_PAUSE : ICON_PLAY; b.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + t.name); b.title = (on ? 'Pause ' : 'Play ') + t.name; });
  $$('[data-snd-mute]').forEach((b) => { b.innerHTML = snd.pref.mute ? ICON_MUTE : ICON_VOL; b.title = snd.pref.mute ? 'Unmute' : 'Mute'; b.setAttribute('aria-label', b.title); });
  const mini = $('#miniSnd'); if (mini) { mini.classList.toggle('playing', on); const n = $('#miniSndName'); if (n) n.textContent = t.name; }
  $$('[data-snd-vol]').forEach((r) => { r.value = Math.round(snd.pref.vol * 100); r.style.setProperty('--v', r.value + '%'); }); $$('[data-snd-pct]').forEach((e) => (e.textContent = Math.round(snd.pref.vol * 100) + '%'));
}
Object.assign(acts, {
  sndToggle: () => { if (snd.playing) sndPause(false); else sndPlay(false); },
  sndPick: (d) => sndChoose(d.id),
  sndMute: () => { snd.pref.mute = !snd.pref.mute; sndSave(); sndApplyVol(); sndUI(); },
  sndNext: () => { const i = SND_TRACKS.findIndex((t) => t.id === snd.pref.track); sndChoose(SND_TRACKS[(i + 1) % SND_TRACKS.length].id); }
});
document.addEventListener('input', (e) => {
  if (e.target.matches('[data-snd-vol]')) { snd.pref.vol = Math.min(1, Math.max(0, (+e.target.value || 0) / 100)); if (snd.pref.vol > 0) snd.pref.mute = false; sndSave(); sndApplyVol(0.03); sndUI(); }
});
document.addEventListener('change', (e) => {
  const o = e.target.dataset && e.target.dataset.sndOpt; if (!o) return;
  snd.pref[o] = e.target.checked; sndSave(); if (o === 'sync') snd.last = ''; // re-evaluate on next tick
});
// the top-bar mini player wires itself once the DOM exists
(function miniSnd() { const m = $('#miniSnd'); if (!m) return; sndUI(); })();

// =====================================================================
// v10: Advanced Assignments, Research & Sources vault
// =====================================================================
const WKIND = {
  campus: { label: 'Campus Assignment', short: 'Campus', icon: '🏫', cls: 'b-ind', stages: ['Not started', 'In progress', 'Submitted', 'Graded'], done: 2, sub: 'Official work set by your university or lecturers' },
  ongoing: { label: 'Ongoing Project', short: 'Ongoing', icon: '🛠️', cls: 'b-sky', stages: ['Planning', 'Drafting', 'Building', 'In review', 'Completed'], done: 4, sub: 'Personal work you are drafting or building' },
  research: { label: 'Research Project', short: 'Research', icon: '🔬', cls: 'b-pink', stages: ['Topic selection', 'Literature review', 'Hypothesis', 'Drafting', 'Peer review', 'Completed'], done: 5, sub: 'Topics, literature reviews, hypotheses and drafts' }
};
const WKEYS = Object.keys(WKIND);
const SRC_TYPES = ['Journal article', 'Book', 'Website', 'PDF / paper', 'Lecture material', 'Other'], SRC_ICON = { 'Journal article': '📄', Book: '📘', Website: '🌐', 'PDF / paper': '📑', 'Lecture material': '🎓', Other: '🔖' };
const CITE_STYLES = ['APA', 'IEEE', 'Other'];
const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, n);
// only http(s) links are ever stored or rendered as hrefs (blocks javascript: / data: URLs)
const safeUrl = (u) => { u = String(u || '').trim(); if (!u) return ''; if (/^10\.\d{4,9}\/\S+$/.test(u)) return 'https://doi.org/' + u; if (/^doi:\s*10\./i.test(u)) return 'https://doi.org/' + u.replace(/^doi:\s*/i, ''); if (/^https?:\/\/[^\s<>"']+$/i.test(u)) return u.slice(0, 600); return /^[\w-]+(\.[\w-]+)+(\/[^\s<>"']*)?$/.test(u) ? 'https://' + u.slice(0, 600) : ''; };
const urlTitle = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.slice(0, 40) : ''); } catch { return u.slice(0, 60); } };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

function formatCitation(s, style) {
  const au = (s.authors || '').trim(), yr = (s.year || '').trim(), ti = (s.title || '').trim(), ve = (s.venue || '').trim(), url = s.url || '';
  const end = (t) => (/[.!?]$/.test(t) ? t : t + '.');
  if (style === 'IEEE') return [au ? au + ',' : '', ti ? `"${ti.replace(/[.,]$/, '')},"` : '', ve ? ve + ',' : '', yr ? yr + '.' : '', url ? `[Online]. Available: ${url}` : ''].filter(Boolean).join(' ').replace(/,\.$/, '.').replace(/,$/, '.');
  return [au ? end(au) : '', `(${yr || 'n.d.'}).`, ti ? end(ti) : '', ve ? end(ve) : '', url].filter(Boolean).join(' ').replace(/^\(/, '(');
}
function cleanSources(list) {
  return (Array.isArray(list) ? list : []).slice(0, 200).map((s) => s && typeof s === 'object' ? ({
    id: clip(s.id, 24) || uid(), title: clip(s.title, 300), type: SRC_TYPES.includes(s.type) ? s.type : 'Other', authors: clip(s.authors, 300), year: clip(s.year, 12), venue: clip(s.venue, 200), file: s.file && s.file.path ? { name: clip(s.file.name, 200), path: clip(s.file.path, 80), size: +s.file.size || 0, type: clip(s.file.type, 80) } : null,
    url: safeUrl(s.url), style: CITE_STYLES.includes(s.style) ? s.style : 'APA', citation: clip(s.citation, 1500), notes: clip(s.notes, 1500), added: +s.added || Date.now()
  }) : null).filter((s) => s && (s.title || s.url || s.citation));
}
const sourcesOf = (it) => it.sources || (it.sources = []);
function sanitizeWorks() {
  S.assignments = (Array.isArray(S.assignments) ? S.assignments : []).filter((a) => a && typeof a === 'object').map((a) => {
    const kind = WKEYS.includes(a.kind) ? a.kind : 'campus', K = WKIND[kind];
    const due = a.due === null || a.due === '' || a.due === undefined ? null : (Number.isFinite(+a.due) && +a.due > 0 ? +a.due : null);
    const status = K.stages.includes(a.status) ? a.status : (a.done ? K.stages[K.done] : K.stages[0]);
    return { ...a, id: a.id || uid(), kind, title: clip(a.title, 200) || 'Untitled', subject: clip(a.subject, 120), code: clip(a.code, 30), lecturer: clip(a.lecturer, 120), due, status, done: K.stages.indexOf(status) >= K.done,
      priority: ['High', 'Medium', 'Low'].includes(a.priority) ? a.priority : 'Medium', desc: clip(a.desc, 4000), rq: clip(a.rq, 1500), hyp: clip(a.hyp, 1500), lit: clip(a.lit, 6000), draft: clip(a.draft, 8000), files: Array.isArray(a.files) ? a.files : [], sources: cleanSources(a.sources) };
  });
  S.projects = (Array.isArray(S.projects) ? S.projects : []).map((p) => ({ ...p, sources: cleanSources(p.sources) }));
}
const wk = { kind: 'all', q: '', show: 'active', open: {}, force: null };
const findItem = (id) => S.assignments.find((x) => x.id === id) || S.projects.find((x) => x.id === id) || S.presentations.find((x) => x.id === id) || (S.courses || []).find((x) => x.id === id);
const stagePct = (a) => { const st = WKIND[a.kind].stages, i = st.indexOf(a.status); return Math.round(i / (st.length - 1) * 100); };
function copyText(t, msg) {
  const ok = () => toast(msg || 'Copied to clipboard.');
  if (navigator.clipboard && window.isSecureContext !== false) navigator.clipboard.writeText(t).then(ok, () => fallback()); else fallback();
  function fallback() { const x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;opacity:0'; document.body.append(x); x.select(); try { document.execCommand('copy'); ok(); } catch { toast('Copy failed.'); } x.remove(); }
}
// ---- generic dialog (own markup, validates before closing) ----
function openDlg(html, cls = '') {
  const m = $('#modal'); m.classList.remove('hidden'); m.innerHTML = `<div class="glass dlg ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { m.classList.add('hidden'); m.innerHTML = ''; document.removeEventListener('keydown', onKey); if (m._onClose) { m._onClose(); m._onClose = null; } };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  m.onmousedown = (e) => { if (e.target === m) m._down = true; else m._down = false; };
  m.onclick = (e) => { if (e.target === m && m._down && cls.includes('closeable')) close(); };
  return { el: m.firstElementChild, close };
}
const fld = (label, inner, g = '', extra = '') => `<label class="dlg-f ${extra}" ${g ? `data-g="${g}"` : ''}><span>${label}</span>${inner}</label>`;
const inp = (name, v = '', type = 'text', ph = '', extra = '') => `<input class="inp" name="${name}" type="${type}" value="${esc(v)}" placeholder="${esc(ph)}" ${extra}>`;
const selF = (name, opts, v) => `<select class="inp" name="${name}">${opts.map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
const ta = (name, v = '', rows = 3, ph = '') => `<textarea class="inp" name="${name}" rows="${rows}" placeholder="${esc(ph)}">${esc(v)}</textarea>`;
const formVals = (el) => { const v = {}; el.querySelectorAll('[name]').forEach((i) => (v[i.name] = i.value)); return v; };

// ---- add / edit item modal with type selector ----
function wkModal(item, preset) {
  const kind0 = item ? item.kind : (WKEYS.includes(preset) ? preset : 'campus'); let files = [];
  const it = item || {};
  const d = openDlg(`<h3 class="text-lg font-semibold">${item ? 'Edit' : 'Add'} ${item ? esc(WKIND[it.kind].label.toLowerCase()) : 'work item'}</h3>
    <div class="dlg-grid">
    ${fld('Type', selF('kind', WKEYS.map((k) => WKIND[k].label), WKIND[kind0].label), '', 'full')}
    ${fld('Title *', inp('title', it.title), '', 'full')}
    ${S.courses.length > 1 ? fld('Course / program', selF('course', S.courses.map((c) => c.name), (courseOf(it.courseId) || activeCourse() || defCourse()).name), '', 'full') : ''}
    ${fld('Subject / module', inp('subject', it.subject, 'text', 'e.g. Data Structures'))}
    ${fld('Course / module code', inp('code', it.code, 'text', 'e.g. CS201'))}
    ${fld('Lecturer / supervisor', inp('lecturer', it.lecturer), 'campus research')}
    ${fld('<span data-duel>Deadline *</span>', inp('due', it.due ? toLocal(it.due) : (item ? '' : toLocal(inH(72))), 'datetime-local'))}
    ${fld('Priority', selF('priority', ['High', 'Medium', 'Low'], it.priority || 'Medium'))}
    ${fld('Status', selF('status', WKIND[kind0].stages, it.status || WKIND[kind0].stages[0]), '', 'sts')}
    ${fld('<span data-descl>Brief / description</span>', ta('desc', it.desc, 3, 'What is required, marking criteria, notes…'), 'campus ongoing', 'full')}
    ${fld('Research topic / question', ta('rq', it.rq, 2, 'What are you investigating?'), 'research', 'full')}
    ${fld('Hypothesis', ta('hyp', it.hyp, 2, 'Your proposed explanation or prediction'), 'research', 'full')}
    ${fld('Literature review notes', ta('lit', it.lit, 4, 'Key themes, gaps and findings from the papers you read'), 'research', 'full')}
    ${fld('Draft notes', ta('draft', it.draft, 4, 'Outline or rough draft text'), 'research', 'full')}
    <div class="dlg-f full"><span>Attachments</span><div><button type="button" class="btn-ghost" data-pick>Attach files</button><span class="text-xs text-slate-400" data-fl style="margin-left:.5rem"></span></div></div>
    ${fld('Source links / references <small class="text-slate-400">(one per line: URLs, DOIs or reference titles)</small>', ta('links', '', 3, 'https://doi.org/10.1000/xyz123\nhttps://example.edu/paper.pdf\nSmith, J. (2021). Learning analytics…'), '', 'full')}
    ${item ? '<p class="text-xs text-slate-400 full dlg-f">Existing sources stay in the item’s Sources / References vault; lines added here are appended to it.</p>' : ''}
    </div>
    <p class="dlg-err" data-err role="alert"></p>
    <div class="flex justify-end gap-2 pt-2"><button class="btn-ghost" data-x>Cancel</button><button class="btn" data-ok>${item ? 'Save' : 'Add'}</button></div>`, 'dlg-wide');
  const el = d.el, $e = (s) => el.querySelector(s), kindSel = $e('[name=kind]');
  const curKind = () => WKEYS.find((k) => WKIND[k].label === kindSel.value) || 'campus';
  const upd = () => {
    const k = curKind(), K = WKIND[k], st = $e('[name=status]'), keep = st.value;
    st.innerHTML = K.stages.map((o) => `<option ${o === (K.stages.includes(keep) ? keep : K.stages[0]) ? 'selected' : ''}>${o}</option>`).join('');
    el.querySelectorAll('[data-g]').forEach((l) => (l.hidden = !l.dataset.g.split(' ').includes(k)));
    setText($e('[data-duel]'), k === 'campus' ? 'Deadline *' : 'Deadline (optional)');
    setText($e('[data-descl]'), k === 'campus' ? 'Brief / description' : 'What are you building or drafting?');
  };
  kindSel.onchange = upd; upd();
  const fl = $e('[data-fl]'), drawF = () => setText(fl, files.map((f) => f.name).join(', '));
  $e('[data-pick]').onclick = async () => { files = files.concat(await api.pickFiles()); drawF(); };
  $e('[data-x]').onclick = () => { files.forEach((f) => api.deleteFile(f.path)); d.close(); };
  $e('[data-ok]').onclick = () => {
    const v = formVals(el), k = curKind(), K = WKIND[k], err = $e('[data-err]') || document.createElement('p');
    if (!v.title.trim()) return (err.textContent = 'Please enter a title.');
    let due = null; if (v.due) { due = new Date(v.due).getTime(); if (!Number.isFinite(due)) return (err.textContent = 'That deadline is not a valid date.'); }
    if (k === 'campus' && !due) return (err.textContent = 'Campus assignments need a deadline.');
    const status = K.stages.includes(v.status) ? v.status : K.stages[0];
    const o = { courseId: courseIdFrom(v, item), kind: k, title: clip(v.title.trim(), 200), subject: clip(v.subject.trim(), 120) || 'General', code: clip(v.code.trim(), 30), lecturer: clip(v.lecturer.trim(), 120), due, priority: v.priority, status, done: K.stages.indexOf(status) >= K.done,
      desc: clip(v.desc, 4000), rq: clip(v.rq, 1500), hyp: clip(v.hyp, 1500), lit: clip(v.lit, 6000), draft: clip(v.draft, 8000) };
    const newSrc = cleanSources(String(v.links || '').split(/\n+/).map((s) => s.trim()).filter(Boolean).filter((line) => !/^(javascript|data|vbscript|file):/i.test(line)).map((line) => { const u = safeUrl(line.split(/\s/)[0]); return u && /^\S+$/.test(line) ? { title: urlTitle(u), type: /\.pdf(\?|$)/i.test(u) ? 'PDF / paper' : 'Website', url: u } : { title: line, type: 'Other', citation: line }; }));
    if (item) { Object.assign(item, o); item.files = (item.files || []).concat(files); item.sources = cleanSources((item.sources || []).concat(newSrc)); }
    else S.assignments.push({ id: uid(), files, sources: newSrc, ...o });
    if (!item && aSub !== 'all' && aSub !== 'assign') aSub = k; // jump to the tab that shows the new item
    save(); d.close(); render(); toast(item ? 'Saved.' : `${K.label} added.`);
  };
  el.querySelector('[name=title]').focus();
}
// ---- source add / edit modal ----
function srcModal(itemId, srcId) {
  const item = findItem(itemId); if (!item) return; const s = srcId ? sourcesOf(item).find((x) => x.id === srcId) : null, it = s || {};
  const d = openDlg(`<h3 class="text-lg font-semibold">${s ? 'Edit source' : 'Add source'} <span class="text-sm text-slate-400">· ${esc(item.title)}</span></h3>
    <div class="dlg-grid">
    ${fld('Title *', inp('title', it.title, 'text', 'Paper, book, page or PDF title'), '', 'full')}
    ${fld('Type', selF('type', SRC_TYPES, it.type || 'Journal article'))}
    ${fld('Year', inp('year', it.year, 'text', '2024'))}
    ${fld('Author name(s)', inp('authors', it.authors, 'text', 'Smith, J., & Lee, K.'), '', 'full')}
    ${fld('Journal / publisher / website', inp('venue', it.venue, 'text', 'Journal of Learning Sciences'), '', 'full')}
    ${fld('Link or DOI', inp('url', it.url, 'text', 'https://… or 10.1000/xyz123'), '', 'full')}
    ${fld('Citation style', selF('style', CITE_STYLES, it.style || 'APA'))}
    <div class="dlg-f" style="align-self:end"><button type="button" class="btn-ghost" data-gen>✨ Generate citation</button></div>
    ${fld('Citation (APA / IEEE)', ta('citation', it.citation, 3, 'Leave empty to auto-generate from the details above'), '', 'full')}
    <div class="dlg-f full"><span>PDF / file (optional)</span><div><button type="button" class="btn-ghost" data-pickf>📎 Attach PDF or file</button><span class="text-xs text-slate-400" data-ff style="margin-left:.5rem">${it.file ? esc(it.file.name) : ''}</span></div></div>
    ${fld('Notes', ta('notes', it.notes, 2, 'Why it matters, page numbers, quotes…'), '', 'full')}
    </div><p class="dlg-err" data-err role="alert"></p>
    <div class="flex justify-end gap-2 pt-2"><button class="btn-ghost" data-x>Cancel</button><button class="btn" data-ok>${s ? 'Save' : 'Add source'}</button></div>`, 'dlg-wide');
  const el = d.el, $e = (q) => el.querySelector(q), draft = () => { const v = formVals(el); return { ...v, url: safeUrl(v.url) }; };
  $e('[data-gen]').onclick = () => { const v = draft(); if (!v.title.trim()) return setText($e('[data-err]'), 'Add a title first.'); setText($e('[data-err]'), ''); setVal($e('[name=citation]'), formatCitation(v, v.style)); };
  let nf = null; $e('[data-pickf]').onclick = async () => { const f = (await api.pickFiles())[0]; if (!f) return; if (nf) api.deleteFile(nf.path); nf = f; setText($e('[data-ff]'), f.name); };
  $e('[data-x]').onclick = () => { if (nf) api.deleteFile(nf.path); d.close(); };
  $e('[data-ok]').onclick = () => {
    const v = draft(), raw = el.querySelector('[name=url]').value.trim();
    if (!v.title.trim() && !v.url && !v.citation.trim()) return setText($e('[data-err]'), 'Add a title, link or citation.');
    if (raw && !v.url) return setText($e('[data-err]'), 'That link is not a valid http(s) URL or DOI.');
    const rec = { id: s ? s.id : uid(), title: clip(v.title.trim(), 300), type: v.type, authors: clip(v.authors.trim(), 300), year: clip(v.year.trim(), 12), venue: clip(v.venue.trim(), 200), url: v.url, style: v.style, citation: clip(v.citation.trim(), 1500), notes: clip(v.notes.trim(), 1500), added: s ? s.added : Date.now(), file: nf || (s && s.file) || null };
    if (nf && s && s.file) api.deleteFile(s.file.path);
    if (!rec.citation && rec.title) rec.citation = formatCitation(rec, rec.style);
    const list = sourcesOf(item); if (s) list[list.indexOf(s)] = rec; else list.push(rec);
    wk.open[itemId] = true; save(); d.close(); render();
  };
  $e('[name=title]').focus();
}
const srcRow = (it, s) => `<div class="src">
      <div class="src-ic" aria-hidden="true">${SRC_ICON[s.type] || '🔖'}</div>
      <div class="src-main"><div class="src-t">${s.url ? `<a class="alink" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || hostOf(s.url))}</a>` : esc(s.title || 'Reference')}</div>
        <div class="src-m">${esc(s.type)}${s.authors ? ' · ' + esc(s.authors) : ''}${s.year ? ' · ' + esc(s.year) : ''}${s.venue ? ' · ' + esc(s.venue) : ''}</div>
        ${s.citation ? `<div class="src-c"><span class="badge b-gray">${esc(s.style)}</span> ${esc(s.citation)}</div>` : ''}${s.notes ? `<div class="src-n">${esc(s.notes)}</div>` : ''}${s.file ? `<div class="mt-2">${chips([s.file])}</div>` : ''}</div>
      <div class="src-a"><button class="mini" data-act="srcCopy" data-id="${it.id}" data-s="${s.id}" title="Copy citation" aria-label="Copy citation">⧉</button><button class="mini" data-act="srcEdit" data-id="${it.id}" data-s="${s.id}" title="Edit source" aria-label="Edit source">✎</button><button class="mini danger" data-act="srcDel" data-id="${it.id}" data-s="${s.id}" title="Remove source" aria-label="Remove source">×</button></div></div>`;
function vault(it) {
  const list = sourcesOf(it), open = wk.open[it.id];
  return `<details class="vault" data-vid="${it.id}" ${open ? 'open' : ''}><summary><span>📚 Sources / References</span><span class="count">${list.length}</span></summary>
    <div class="vbody">${list.map((s) => srcRow(it, s)).join('') || '<p class="text-sm text-slate-400" style="padding:.3rem 0">No sources yet. Add papers, links, PDFs and citations you are using for this work.</p>'}
      <div class="flex flex-wrap gap-2 mt-2"><button class="btn-ghost" data-act="srcAdd" data-id="${it.id}">+ Add source</button>${list.length ? `<button class="btn-ghost" data-act="srcBib" data-id="${it.id}">Copy bibliography</button>` : ''}</div></div></details>`;
}
const fieldBlock = (l, t) => t ? `<div class="rfield"><div class="plabel">${l}</div><div class="rtext">${esc(t)}</div></div>` : '';
function workCard(a) {
  const K = WKIND[a.kind], [ul, uc] = a.done ? ['Done', 'b-gray'] : a.due ? urgency(a.due - Date.now()) : ['No deadline', 'b-gray'];
  const meta = [a.subject, a.kind === 'campus' ? a.code : '', a.lecturer, a.due ? fmt(a.due) : '', a.priority + ' priority'].filter(Boolean);
  return card(`<div class="flex justify-between gap-4 wkhead"><div class="${a.done ? 'opacity-60' : ''}" style="min-width:0">
      <div class="flex flex-wrap gap-1 mb-1"><span class="badge ${K.cls}">${K.icon} ${K.short}</span>${cbadge(a)}${a.code ? `<span class="badge b-gray">${esc(a.code)}</span>` : ''}</div>
      <div class="font-semibold text-lg">${esc(a.title)}</div><div class="text-sm text-slate-400">${meta.map(esc).join(' · ')}</div></div>
    <div class="flex flex-col items-end gap-2" style="flex:none"><span class="badge ${uc}">${ul}</span>
      <div class="flex gap-2 flex-wrap justify-end"><select class="inp statsel" data-chg="wkStage" data-id="${a.id}" aria-label="${a.kind === 'campus' ? 'Submission status' : 'Stage'}">${K.stages.map((o) => `<option ${o === a.status ? 'selected' : ''}>${o}</option>`).join('')}</select>
      <button class="btn-ghost" data-act="wkEdit" data-id="${a.id}">Edit</button><button class="btn-ghost danger" data-act="delA" data-id="${a.id}">Delete</button></div></div></div>
    ${a.kind !== 'campus' ? `<div class="bar mt-3" title="${a.status}"><i style="width:${stagePct(a)}%"></i></div><div class="text-xs text-slate-400 mt-1">${a.status} · ${stagePct(a)}%</div>` : ''}
    ${a.desc ? `<p class="text-sm mt-3 rtext">${esc(a.desc)}</p>` : ''}
    ${a.kind === 'research' ? `<div class="rgrid">${fieldBlock('Research question', a.rq)}${fieldBlock('Hypothesis', a.hyp)}${fieldBlock('Literature review', a.lit)}${fieldBlock('Draft', a.draft)}</div>` : ''}
    <div class="mt-3 flex flex-wrap gap-1 items-center">${chips(a.files)}<button class="mini" data-act="attachA" data-id="${a.id}" title="Attach files" aria-label="Attach files">+</button></div>
    ${vault(a)}`, 'wkcard');
}
views.assignList = function () {
  const q = wk.q.trim().toLowerCase();
  let list = S.assignments.filter((a) => inCourse(a) && (wk.force ? wk.force.includes(a.kind) : (wk.kind === 'all' || a.kind === wk.kind)) && (wk.show === 'any' || (wk.show === 'done') === !!a.done) &&
    (!q || [a.title, a.subject, a.code, a.lecturer, a.rq, a.hyp, ...(a.sources || []).flatMap((s) => [s.title, s.authors, s.citation])].some((x) => String(x || '').toLowerCase().includes(q))));
  list.sort((a, b) => a.done - b.done || (a.due || Infinity) - (b.due || Infinity));
  const sub = wk.force ? '' : wk.kind === 'all' ? 'Campus assignments, your ongoing works and research projects together' : WKIND[wk.kind].sub;
  return `<p class="text-xs text-slate-400 mb-3">${esc(sub)}</p>
  <div class="glass wktools"><input id="wkq" class="inp" style="margin:0" placeholder="Search titles, codes, research topics and sources…" value="${esc(wk.q)}" aria-label="Search work">
    <div class="flex gap-1">${[['active', 'Active'], ['done', 'Completed'], ['any', 'Any']].map(([k, l]) => `<button class="chip ${wk.show === k ? 'on' : ''}" data-act="wkShow" data-v="${k}">${l}</button>`).join('')}</div></div>
  <div id="wkList" class="space-y-3">${list.map(workCard).join('') || card(`<p class="text-sm text-slate-400">${S.assignments.some((a) => inCourse(a) && (wk.force ? wk.force.includes(a.kind) : (wk.kind === 'all' || a.kind === wk.kind))) ? 'Nothing matches the current filters.' : 'Nothing here yet. Use the Add button to create your first item.'}</p>`)}</div>`;
};
views.assignments = function () {
  const cnt = (k) => S.assignments.filter((a) => inCourse(a) && a.kind === k).length; wk.force = null;
  const tabs = [['all', 'All', S.assignments.filter(inCourse).length], ['campus', 'Campus Assignments', cnt('campus')], ['ongoing', 'My Ongoing Works', cnt('ongoing')], ['research', 'Research Projects', cnt('research')], ['pres', 'Presentations', S.presentations.filter(inCourse).length], ['proj', 'Projects', S.projects.filter(inCourse).length]];
  const cur = aSub === 'assign' ? 'all' : aSub; if (WKEYS.includes(cur) || cur === 'all') wk.kind = cur;
  const m = {
    all: ['Assignments & Research', 'Campus work, personal projects and research with a sources vault', 'wkAdd', 'Add item'],
    campus: ['Campus Assignments', 'Official briefs, deadlines and submission status', 'wkAdd', 'Add assignment'],
    ongoing: ['My Ongoing Works', 'Personal projects and drafts you are building', 'wkAdd', 'Add project'],
    research: ['Research Projects', 'Topics, literature reviews, hypotheses and drafts', 'wkAdd', 'Add research'],
    pres: ['Presentations', 'Dates, venues and status for every talk', 'addP', 'Add presentation'],
    proj: ['Projects', 'Team, tech stack, progress and deliverables', 'addPr', 'Add project']
  }[cur] || [];
  const lst = { pres: 'presList', proj: 'projList' }[cur] || 'assignList';
  return head(m[0], m[1], `<button class="btn" data-act="${m[2]}" data-k="${cur}">${m[3]}</button>`) +
    `<div class="flex flex-wrap gap-2 mb-5 subtabs" role="tablist">${tabs.map(([k, l, n]) => `<button class="chip ${cur === k ? 'on' : ''}" data-act="aTab" data-v="${k}" role="tab" aria-selected="${cur === k}">${l} <span class="count">${n}</span></button>`).join('')}</div>` + views[lst]();
};
Object.assign(chg, {
  wkStage: (d, el) => { const a = S.assignments.find((x) => x.id === d.id); if (!a) return; a.status = el.value; a.done = WKIND[a.kind].stages.indexOf(a.status) >= WKIND[a.kind].done; save(); render(); }
});
Object.assign(acts, {
  wkAdd: (d) => wkModal(null, d.k), wkEdit: (d) => { const a = S.assignments.find((x) => x.id === d.id); if (a) wkModal(a); },
  addA: () => wkModal(null, 'campus'),
  doneA: (d) => { const a = S.assignments.find((x) => x.id === d.id); if (!a) return; const K = WKIND[a.kind]; a.status = a.done ? K.stages[0] : K.stages[K.done]; a.done = !a.done; save(); render(); },
  wkShow: (d) => { wk.show = d.v; render(); },
  srcAdd: (d) => srcModal(d.id), srcEdit: (d) => srcModal(d.id, d.s),
  srcDel: (d) => { const it = findItem(d.id), s = it && sourcesOf(it).find((x) => x.id === d.s); if (s) confirmBox('Remove source?', `<b>${esc(s.title || 'This reference')}</b> will be removed from the vault.`, 'Remove', () => { if (s.file) api.deleteFile(s.file.path); it.sources = it.sources.filter((x) => x !== s); wk.open[it.id] = true; save(); render(); }); },
  srcCopy: (d) => { const it = findItem(d.id), s = it && sourcesOf(it).find((x) => x.id === d.s); if (s) copyText(s.citation || formatCitation(s, s.style), 'Citation copied.'); },
  srcBib: (d) => { const it = findItem(d.id); if (!it) return; copyText(sourcesOf(it).map((s) => s.citation || formatCitation(s, s.style)).sort((a, b) => a.localeCompare(b)).join('\n\n'), 'Bibliography copied.'); }
});
document.addEventListener('toggle', (e) => { const t = e.target; if (t && t.matches && t.matches('details.vault')) wk.open[t.dataset.vid] = t.open; }, true);
document.addEventListener('input', (e) => { if (e.target.id !== 'wkq') return; wk.q = e.target.value; const l = $('#wkList'); if (l) { const pos = e.target.selectionStart; const tmp = document.createElement('div'); tmp.innerHTML = views.assignList(); l.innerHTML = tmp.querySelector('#wkList').innerHTML; e.target.setSelectionRange(pos, pos); } });

// =====================================================================
// v10: Past Papers & Model Question repository with in-app PDF reader
// =====================================================================
const PP_TYPES = { paper: { label: 'Past Paper', plural: 'Past Papers', cls: 'b-ind', icon: '📝' }, scheme: { label: 'Marking Scheme', plural: 'Marking Schemes', cls: 'b-amb', icon: '✅' }, answer: { label: 'Model Answer', plural: 'Model Answers', cls: 'b-em', icon: '💡' } };
const PP_KEYS = Object.keys(PP_TYPES), PP_EXT = /\.(pdf|docx?|pptx?|txt|png|jpe?g)$/i, PP_MAX = 60 * 1048576;
const pp = { cat: 'all', year: 'all', subj: 'all', q: '' };
function sanitizePapers() {
  S.papers = (Array.isArray(S.papers) ? S.papers : []).filter((p) => p && typeof p === 'object').slice(0, 2000).map((p) => {
    const f = p.file && typeof p.file === 'object' && p.file.path ? { name: clip(p.file.name, 200), path: clip(p.file.path, 80), size: +p.file.size || 0, type: clip(p.file.type, 80) } : null;
    return { id: clip(p.id, 24) || uid(), type: PP_KEYS.includes(p.type) ? p.type : 'paper', code: clip(p.code, 30).toUpperCase(), module: clip(p.module, 160), year: Math.min(2100, Math.max(1950, Math.round(+p.year) || new Date().getFullYear())), title: clip(p.title, 200), url: safeUrl(p.url), file: f, added: +p.added || Date.now() };
  }).filter((p) => p.file || p.url);
}
const isPdf = (p) => (p.file ? /\.pdf$/i.test(p.file.name) || p.file.type === 'application/pdf' : /\.pdf(\?|#|$)/i.test(p.url || ''));
const isImg = (p) => p.file && /\.(png|jpe?g)$/i.test(p.file.name);
const ppTitle = (p) => p.title || (p.file ? p.file.name.replace(/\.[a-z0-9]+$/i, '') : hostOf(p.url));
async function putFile(f) { const id = uid() + uid(); await idbDo('readwrite', (st) => st.put(f, id)); return { name: f.name, path: id, size: f.size, type: f.type }; }
function ppList() {
  const q = pp.q.trim().toLowerCase();
  return S.papers.filter((p) => (pp.year === 'all' || String(p.year) === pp.year) && (pp.subj === 'all' || p.code === pp.subj) && (pp.cat === 'all' || p.type === pp.cat) &&
    (!q || [p.code, p.module, p.title, p.file && p.file.name, String(p.year), PP_TYPES[p.type].label].some((x) => String(x || '').toLowerCase().includes(q))))
    .sort((a, b) => b.year - a.year || a.code.localeCompare(b.code) || PP_KEYS.indexOf(a.type) - PP_KEYS.indexOf(b.type));
}
function ppCard(p) {
  const T = PP_TYPES[p.type], pdf = isPdf(p), canRead = pdf || isImg(p);
  return `<div class="glass lift ppcard"><div class="flex justify-between gap-2"><span class="badge ${T.cls}">${T.icon} ${T.label}</span><span class="badge b-gray">${p.year}</span></div>
    <div class="pp-code">${esc(p.code || '—')}</div><div class="pp-mod">${esc(p.module || 'Untitled module')}</div>
    <div class="pp-file" title="${esc(ppTitle(p))}">${p.file ? (pdf ? '📕' : '📄') : '🔗'} ${esc(ppTitle(p))}${p.file ? `<span class="text-slate-400"> · ${fmtSize(p.file.size)}</span>` : ''}</div>
    <div class="pp-act">${canRead || p.url ? `<button class="btn-em" data-act="ppRead" data-id="${p.id}">${canRead ? '📖 Read' : '🔗 Open'}</button>` : `<button class="btn-em" data-act="ppDl" data-id="${p.id}">⬇ Download</button>`}
      ${p.file && canRead ? `<button class="btn-ghost" data-act="ppDl" data-id="${p.id}" title="Download" aria-label="Download">⬇</button>` : ''}${p.url && p.file ? `<a class="btn-ghost" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">🔗</a>` : ''}
      <button class="btn-ghost" data-act="ppEdit" data-id="${p.id}">Edit</button><button class="btn-ghost danger" data-act="ppDel" data-id="${p.id}">Delete</button></div></div>`;
}
views.papers = function () {
  const all = S.papers, thisY = new Date().getFullYear();
  const years = [...new Set([thisY, thisY - 1, thisY - 2, ...all.map((p) => p.year)])].sort((a, b) => b - a);
  const subjMap = new Map(); all.forEach((p) => { if (p.code && !subjMap.has(p.code)) subjMap.set(p.code, p.module); });
  const subjects = [...subjMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (pp.subj !== 'all' && !subjMap.has(pp.subj)) pp.subj = 'all';
  const inScope = all.filter((p) => (pp.year === 'all' || String(p.year) === pp.year) && (pp.subj === 'all' || p.code === pp.subj));
  const cnt = (k) => inScope.filter((p) => k === 'all' || p.type === k).length, list = ppList();
  return head('Past Papers', 'Past papers, marking schemes and model answers, readable right here', `<button class="btn" data-act="ppAdd">⬆ Upload / add</button>`) + `
  <div class="flex flex-wrap gap-2 mb-4 subtabs" role="tablist">${[['all', 'All'], ...PP_KEYS.map((k) => [k, PP_TYPES[k].plural])].map(([k, l]) => `<button class="chip ${pp.cat === k ? 'on' : ''}" data-act="ppCat" data-v="${k}" role="tab" aria-selected="${pp.cat === k}">${l} <span class="count">${cnt(k)}</span></button>`).join('')}</div>
  <div class="glass pptools"><div class="ppsearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg><input id="ppq" class="inp" style="margin:0" placeholder="Search code, module, title…" value="${esc(pp.q)}" aria-label="Search papers"></div>
    <select class="inp statsel" data-chg="ppSubj" aria-label="Filter by subject"><option value="all">All subjects</option>${subjects.map(([c, m]) => `<option value="${esc(c)}" ${pp.subj === c ? 'selected' : ''}>${esc(c)}${m ? ' — ' + esc(m) : ''}</option>`).join('')}</select>
    <div class="flex flex-wrap gap-1" role="group" aria-label="Filter by year"><button class="chip ${pp.year === 'all' ? 'on' : ''}" data-act="ppYear" data-v="all">All years</button>${years.map((y) => `<button class="chip ${pp.year === String(y) ? 'on' : ''}" data-act="ppYear" data-v="${y}">${y}</button>`).join('')}</div></div>
  <div id="ppGrid" class="ppgrid">${list.map(ppCard).join('') || `<div class="glass p-6 ppempty" style="grid-column:1/-1"><div style="font-size:2rem">📚</div><b>${all.length ? 'No papers match these filters' : 'Your past paper library is empty'}</b><p class="text-sm text-slate-400">${all.length ? 'Try another subject, year or category.' : 'Upload PDFs (or add links), tag them by subject code, module, year and type, then read and search them here.'}</p>${all.length ? '' : '<button class="btn" data-act="ppAdd">⬆ Upload your first paper</button>'}</div>`}</div>
  <p class="text-xs text-slate-400 mt-4">Files are stored privately in this browser (IndexedDB); the details are saved in local storage. Nothing is uploaded to a server.</p>`;
};
TITLES.papers = 'Past Papers';
Object.assign(chg, { ppSubj: (d, el) => { pp.subj = el.value; render(); } });
Object.assign(acts, {
  ppCat: (d) => { pp.cat = d.v; render(); }, ppYear: (d) => { pp.year = d.v; render(); },
  ppAdd: () => ppModal(null), ppEdit: (d) => ppModal(S.papers.find((x) => x.id === d.id)),
  ppDl: (d) => { const p = S.papers.find((x) => x.id === d.id); if (p && p.file) api.downloadFile(p.file.path, p.file.name); },
  ppDel: (d) => { const p = S.papers.find((x) => x.id === d.id); if (p) confirmBox('Delete document?', `<b>${esc(ppTitle(p))}</b> (${esc(p.code)} · ${p.year}) will be removed from this browser.`, 'Delete', () => { if (p.file) api.deleteFile(p.file.path); S.papers = S.papers.filter((x) => x !== p); save(); render(); toast('Deleted.'); }); },
  ppRead: (d) => { const p = S.papers.find((x) => x.id === d.id); if (p) ppOpen(p); }
});
document.addEventListener('input', (e) => { if (e.target.id !== 'ppq') return; pp.q = e.target.value; const g = $('#ppGrid'); if (g) g.innerHTML = ppList().map(ppCard).join('') || '<div class="glass p-6 ppempty" style="grid-column:1/-1"><b>No papers match.</b></div>'; });

// ---- upload / edit dialog (drag & drop, many files at once, or a link) ----
function ppModal(p) {
  let staged = [], busy = false; const it = p || {}, yr = new Date().getFullYear();
  const d = openDlg(`<h3 class="text-lg font-semibold">${p ? 'Edit document' : 'Upload past papers'}</h3><div class="dlg-grid">
    ${fld('Document type', selF('type', PP_KEYS.map((k) => PP_TYPES[k].label), PP_TYPES[it.type || (pp.cat !== 'all' ? pp.cat : 'paper')].label))}
    ${fld('Academic year', inp('year', it.year || (pp.year !== 'all' ? pp.year : yr), 'number', '', 'min="1950" max="2100"'))}
    ${fld('Subject code *', inp('code', it.code, 'text', 'e.g. CS201', 'list="ppCodes" maxlength="30"'))}
    ${fld('Module name *', inp('module', it.module, 'text', 'e.g. Data Structures', 'list="ppMods" maxlength="160"'))}
    <datalist id="ppCodes">${[...new Set(S.papers.map((x) => x.code))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist><datalist id="ppMods">${[...new Set(S.papers.map((x) => x.module))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    ${fld('Title <small class="text-slate-400">(optional — defaults to the file name)</small>', inp('title', it.title, 'text', 'e.g. Final Exam, Semester 1'), '', 'full')}
    ${p ? '' : `<div class="dlg-f full"><span>Files (PDF or documents)</span><div class="dropzone" data-drop tabindex="0" role="button" aria-label="Choose or drop files"><span><b>Drop files here</b> or <u>browse</u></span><small>PDF, Word, PowerPoint, text or images · up to 60 MB each</small></div><div class="stagelist" data-stage></div></div>`}
    ${fld('Document link <small class="text-slate-400">(optional — URL of an online paper)</small>', inp('url', it.url, 'text', 'https://…'), '', 'full')}
    </div><p class="dlg-err" data-err role="alert"></p>
    <div class="flex justify-end gap-2 pt-2"><button class="btn-ghost" data-x>Cancel</button><button class="btn" data-ok>${p ? 'Save' : 'Add to library'}</button></div>`, 'dlg-wide');
  const el = d.el, $e = (s) => el.querySelector(s), err = (t) => setText($e('[data-err]'), t);
  const draw = () => { const s = $e('[data-stage]'); if (!s) return; s.innerHTML = staged.map((f, i) => `<span class="filechip">${esc(f.name)} · ${fmtSize(f.size)} <button class="mini" data-rm="${i}" aria-label="Remove ${esc(f.name)}">×</button></span>`).join(''); s.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { const f = staged.splice(+b.dataset.rm, 1)[0]; api.deleteFile(f.path); draw(); })); };
  const take = async (files) => { for (const f of files) { if (!PP_EXT.test(f.name)) { err(`“${f.name}” is not a supported file type.`); continue; } if (f.size > PP_MAX) { err(`“${f.name}” is larger than 60 MB.`); continue; } try { staged.push(await putFile(f)); } catch { err('Could not store that file (browser storage may be full).'); } } draw(); };
  const dz = $e('[data-drop]');
  if (dz) {
    const pick = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg'; i.onchange = () => take([...i.files]); i.click(); };
    dz.onclick = pick; dz.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    ['dragenter', 'dragover'].forEach((n) => dz.addEventListener(n, (e) => { e.preventDefault(); dz.classList.add('over'); })); ['dragleave', 'drop'].forEach((n) => dz.addEventListener(n, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', (e) => take([...e.dataTransfer.files]));
  }
  $('#modal')._onClose = () => { if (!busy) staged.forEach((f) => api.deleteFile(f.path)); };
  $e('[data-x]').onclick = d.close;
  $e('[data-ok]').onclick = () => {
    const v = formVals(el), type = PP_KEYS.find((k) => PP_TYPES[k].label === v.type) || 'paper', year = Math.round(+v.year), url = safeUrl(v.url);
    if (!v.code.trim() || !v.module.trim()) return err('Subject code and module name are required.');
    if (!(year >= 1950 && year <= 2100)) return err('Enter a valid academic year.');
    if (v.url.trim() && !url) return err('That link is not a valid http(s) URL.');
    const base = { type, code: clip(v.code.trim(), 30).toUpperCase(), module: clip(v.module.trim(), 160), year };
    if (p) { if (!p.file && !url) return err('A link is required when there is no file.'); Object.assign(p, base, { title: clip(v.title.trim(), 200), url }); }
    else {
      if (!staged.length && !url) return err('Add at least one file or a document link.');
      staged.forEach((f) => S.papers.push({ id: uid(), ...base, title: staged.length === 1 ? clip(v.title.trim(), 200) : '', file: f, url: staged.length === 1 ? url : '', added: Date.now() }));
      if (!staged.length) S.papers.push({ id: uid(), ...base, title: clip(v.title.trim(), 200), file: null, url, added: Date.now() });
      else if (staged.length > 1 && url) S.papers.push({ id: uid(), ...base, title: clip(v.title.trim(), 200), file: null, url, added: Date.now() });
      busy = true; pp.cat = 'all'; pp.year = 'all'; pp.subj = 'all'; pp.q = '';
    }
    save(); d.close(); render(); toast(p ? 'Saved.' : 'Added to your library.');
  };
  $e('[name=code]').focus();
}

// ---- in-app reader: pdf.js with page rendering, instant keyword search and highlights ----
let PV = null;
// PDF user-space rectangle -> viewport pixels (own maths so it works with every pdf.js version)
const vpRect = (vp, x1, y1, x2, y2) => { const [a, b, c, d, e, f] = vp.transform, P = (x, y) => [a * x + c * y + e, b * x + d * y + f], p = P(x1, y1), q = P(x2, y2); return [p[0], p[1], q[0], q[1]]; };
async function ppOpen(p) {
  if (p.file && !isPdf(p) && !isImg(p)) { if (p.url) window.open(p.url, '_blank', 'noopener,noreferrer'); else api.downloadFile(p.file.path, p.file.name); return; }
  if (!p.file && p.url && !isPdf(p)) { window.open(p.url, '_blank', 'noopener,noreferrer'); return; }
  const d = openDlg(`<div class="pdfv-head"><div class="pdfv-title" title="${esc(ppTitle(p))}"><b>${esc(ppTitle(p))}</b><small>${esc(p.code)} · ${esc(p.module)} · ${p.year} · ${PP_TYPES[p.type].label}</small></div>
    <div class="pdfv-tools" data-tools hidden>
      <div class="pdfv-grp"><button class="iconbtn" data-pg="-1" aria-label="Previous page" title="Previous page">‹</button><span class="pdfv-pg"><input data-pgin class="inp" type="number" min="1" value="1" aria-label="Page number"> / <span data-pgn>–</span></span><button class="iconbtn" data-pg="1" aria-label="Next page" title="Next page">›</button></div>
      <div class="pdfv-grp"><button class="iconbtn" data-zm="-1" aria-label="Zoom out" title="Zoom out">−</button><button class="btn-ghost" data-fit title="Fit to width"><span data-zl>100%</span></button><button class="iconbtn" data-zm="1" aria-label="Zoom in" title="Zoom in">+</button></div>
      <div class="pdfv-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg><input data-q class="inp" placeholder="Search in document…  (Ctrl+F)" aria-label="Search in document" autocomplete="off"><span class="pdfv-cnt" data-cnt></span><button class="iconbtn" data-mv="-1" aria-label="Previous match" title="Previous match (Shift+Enter)">↑</button><button class="iconbtn" data-mv="1" aria-label="Next match" title="Next match (Enter)">↓</button></div>
    </div>
    <div class="flex gap-2">${p.file ? `<button class="btn-ghost" data-dl>⬇ Download</button>` : `<a class="btn-ghost" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Open in tab</a>`}<button class="btn-ghost" data-x aria-label="Close viewer">✕ Close</button></div></div>
    <div class="pdfv-main"><aside class="pdfv-side" data-side hidden><div class="pdfv-sidehead">Matches</div><div data-hits></div></aside><div class="pdfv-scroll" data-scroll><div class="pdfv-msg" data-msg><span class="spin"></span> Opening…</div></div></div>`, 'pdfv');
  const el = d.el, $e = (s) => el.querySelector(s); let urls = [];
  const V = (PV = { doc: null, pages: [], text: [], idx: 0, scale: 1, fit: true, hits: [], cur: -1, q: '', obs: null, dead: false, rend: new Set() });
  $('#modal')._onClose = () => { V.dead = true; if (V.obs) V.obs.disconnect(); if (V.doc) { try { V.doc.destroy(); } catch {} } urls.forEach((u) => URL.revokeObjectURL(u)); if (PV === V) PV = null; };
  $e('[data-x]').onclick = d.close; const dl = $e('[data-dl]'); if (dl) dl.onclick = () => api.downloadFile(p.file.path, p.file.name);
  const msg = (h) => { setHTML($e('[data-scroll]'), `<div class="pdfv-msg">${h}</div>`); };
  let data = null, blob = null;
  try {
    if (p.file) { blob = await idbDo('readonly', (st) => st.get(p.file.path)); if (!blob) return msg('This file is not stored in this browser.'); }
    else { const r = await fetch(p.url, { mode: 'cors' }); if (!r.ok) throw new Error('HTTP ' + r.status); blob = await r.blob(); }
  } catch { if (p.url) { d.close(); window.open(p.url, '_blank', 'noopener,noreferrer'); return toast('That site does not allow in-app viewing, so it was opened in a new tab.'); } return msg('Could not read this file.'); }
  if (isImg(p)) { const u = URL.createObjectURL(blob); urls.push(u); return msg(`<img class="vimg" src="${u}" alt="${esc(ppTitle(p))}" style="max-width:100%">`); }
  const fallback = (why) => { const u = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })); urls.push(u); setHTML($e('[data-scroll]'), `<div class="pdfv-note">${esc(why)} Showing the browser’s built-in reader (use its own search).</div><iframe class="vframe" style="height:calc(100% - 2.4rem)" src="${u}" title="${esc(ppTitle(p))}"></iframe>`); };
  let lib; try { lib = await loadPdfJs(); data = await blob.arrayBuffer(); V.doc = await lib.getDocument({ data }).promise; } catch (e) { return fallback(e && e.message && /reader could not/.test(e.message) ? 'The in-app reader could not load (offline?).' : 'Could not parse this PDF.'); }
  if (V.dead) return;
  const N = V.doc.numPages, sc = $e('[data-scroll]'); if (!sc) return; const tl = $e('[data-tools]'); if (tl) tl.hidden = false; setText($e('[data-pgn]'), N); const pgin = $e('[data-pgin]'); if (pgin) pgin.max = N; sc.innerHTML = '';
  for (let i = 1; i <= N; i++) { try { V.pages.push(await V.doc.getPage(i)); } catch { V.pages.push(null); } if (V.dead) return; }
  const base = V.pages.find(Boolean); if (!base) return fallback('This PDF has no readable pages.');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const fitScale = () => Math.min(2.5, Math.max(0.4, (sc.clientWidth - 36) / base.getViewport({ scale: 1 }).width));
  const zl = () => setText($e('[data-zl]'), Math.round(V.scale * 100) + '%');
  function layout() {
    if (V.obs) V.obs.disconnect(); V.rend.clear(); sc.innerHTML = ''; if (V.fit) V.scale = fitScale(); zl();
    V.obs = new IntersectionObserver((es) => es.forEach((e) => { const n = +e.target.dataset.n; if (e.isIntersecting) draw(n); }), { root: sc, rootMargin: '600px 0px' });
    V.pages.forEach((pg, i) => { const div = document.createElement('div'), vp = pg ? pg.getViewport({ scale: V.scale }) : { width: 600 * V.scale, height: 800 * V.scale }; div.className = 'pdfpage'; div.dataset.n = i + 1; div.style.cssText = `width:${vp.width}px;height:${vp.height}px`; div.setAttribute('aria-label', 'Page ' + (i + 1)); sc.append(div); V.obs.observe(div); });
  }
  async function draw(n) {
    const key = n + '@' + V.scale; if (V.rend.has(key) || V.dead) return; V.rend.add(key); const pg = V.pages[n - 1], div = sc.children[n - 1]; if (!pg || !div) return;
    const vp = pg.getViewport({ scale: V.scale }), cv = document.createElement('canvas'); cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr); cv.style.cssText = `width:${vp.width}px;height:${vp.height}px`;
    try { await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise; } catch { V.rend.delete(key); return; }
    if (V.dead || sc.children[n - 1] !== div || V.scale !== vp.scale) return; div.querySelectorAll('canvas').forEach((c) => c.remove()); div.prepend(cv); addTextLayer(pg, vp, div); marks(n); if (V.focusPage === n) scrollMark();
  }
  function marks(n) { // yellow highlight boxes for every match on this page
    const div = sc.children[n - 1], t = V.text[n - 1]; if (!div) return; div.querySelectorAll('.hl').forEach((h) => h.remove()); if (!V.q || !t) return;
    const vp = V.pages[n - 1].getViewport({ scale: V.scale });
    V.hits.forEach((h, hi) => { if (h.page !== n) return; t.items.forEach((it) => { const a = Math.max(h.s, it.s), b = Math.min(h.e, it.e); if (a >= b || !it.w) return; const len = it.e - it.s, x = it.x + it.w * ((a - it.s) / len), w = it.w * ((b - a) / len), r = vpRect(vp, x, it.y, x + w, it.y + it.h);
      const m = document.createElement('i'); m.className = 'hl' + (hi === V.cur ? ' cur' : ''); m.dataset.h = hi; m.style.cssText = `left:${Math.min(r[0], r[2])}px;top:${Math.min(r[1], r[3])}px;width:${Math.abs(r[2] - r[0])}px;height:${Math.abs(r[3] - r[1])}px`; div.append(m); }); });
  }
  const goPage = (n, smooth) => { n = Math.min(N, Math.max(1, n)); const t = sc.children[n - 1]; if (t) sc.scrollTo({ top: t.offsetTop - 12, behavior: smooth ? 'smooth' : 'auto' }); };
  // text index (built in the background; search works on whatever is indexed so far)
  let indexed = 0;
  (async () => { for (let i = 0; i < N && !V.dead; i++) { const pg = V.pages[i]; let str = '', items = []; if (pg) { try { const tc = await pg.getTextContent(); for (const it of tc.items) { if (typeof it.str !== 'string' || !it.str) continue; const s = str.length; str += it.str; items.push({ s, e: str.length, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.hypot(it.transform[2], it.transform[3]) || 10 }); if (it.hasEOL) str += '\n'; else str += ' '; } } catch {} } V.text[i] = { str, low: str.toLowerCase(), items }; indexed = i + 1; if (V.q && (i % 4 === 3 || i === N - 1)) search(false); } if (V.q) search(false); })();
  const mk = (q, tag) => $e(q) || document.createElement(tag || 'div'); // detached stand-in if the node is missing
  const qin = mk('[data-q]', 'input'), cnt = mk('[data-cnt]', 'span'), side = mk('[data-side]'), hitsEl = mk('[data-hits]');
  function search(jump = true) {
    const q = qin.value.trim().toLowerCase(), keep = V.cur >= 0 && V.hits[V.cur] ? V.hits[V.cur] : null; V.q = q; V.hits = []; V.cur = -1;
    if (q.length < 1) { side.hidden = true; cnt.textContent = ''; for (let n = 1; n <= N; n++) marks(n); return; }
    for (let i = 0; i < indexed; i++) { const t = V.text[i]; if (!t) continue; let k = t.low.indexOf(q); while (k !== -1 && V.hits.length < 3000) { V.hits.push({ page: i + 1, s: k, e: k + q.length }); k = t.low.indexOf(q, k + q.length); } }
    if (keep) { const j = V.hits.findIndex((h) => h.page === keep.page && h.s === keep.s); V.cur = j; }
    if (jump && V.hits.length) V.cur = 0;
    cnt.textContent = V.hits.length ? `${V.cur >= 0 ? V.cur + 1 : '–'} of ${V.hits.length}${indexed < N ? '+' : ''}` : (indexed < N ? `Indexing ${indexed}/${N}…` : 'No matches');
    side.hidden = !V.hits.length; hitsEl.innerHTML = V.hits.slice(0, 300).map((h, i) => { const t = V.text[h.page - 1], a = Math.max(0, h.s - 32), snip = t.str.slice(a, h.e + 48).replace(/\s+/g, ' '), off = h.s - a; return `<button class="pdfv-hit ${i === V.cur ? 'on' : ''}" data-hit="${i}"><b>p. ${h.page}</b><span>${esc(snip.slice(0, off))}<mark>${esc(snip.slice(off, off + q.length))}</mark>${esc(snip.slice(off + q.length))}</span></button>`; }).join('') + (V.hits.length > 300 ? `<div class="text-xs text-slate-400 p-2">Showing first 300 of ${V.hits.length}</div>` : '');
    hitsEl.querySelectorAll('[data-hit]').forEach((b) => (b.onclick = () => step(+b.dataset.hit, true)));
    for (let n = 1; n <= N; n++) marks(n); if (jump && V.cur >= 0) focusHit();
  }
  function scrollMark() { const m = sc.querySelector(`.hl[data-h="${V.cur}"]`); if (!m) return; V.focusPage = 0; const pr = sc.getBoundingClientRect(), mr = m.getBoundingClientRect(); sc.scrollTo({ top: sc.scrollTop + (mr.top - pr.top) - pr.height / 3, behavior: 'smooth' }); }
  function focusHit() {
    const h = V.hits[V.cur]; if (!h) return; goPage(h.page, false); draw(h.page);
    V.focusPage = h.page; requestAnimationFrame(scrollMark);
    cnt.textContent = `${V.cur + 1} of ${V.hits.length}${indexed < N ? '+' : ''}`; hitsEl.querySelectorAll('.pdfv-hit').forEach((b) => b.classList.toggle('on', +b.dataset.hit === V.cur));
    sc.querySelectorAll('.hl.cur').forEach((x) => x.classList.remove('cur')); const m2 = sc.querySelector(`.hl[data-h="${V.cur}"]`); if (m2) m2.classList.add('cur'); const on = hitsEl.querySelector('.pdfv-hit.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function step(i, abs) { if (!V.hits.length) return; V.cur = abs ? i : (V.cur + i + V.hits.length) % V.hits.length; focusHit(); }
  let st; qin.oninput = () => { clearTimeout(st); st = setTimeout(() => search(true), 120); };
  qin.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!V.hits.length) search(true); else step(e.shiftKey ? -1 : 1); } };
  el.querySelectorAll('[data-mv]').forEach((b) => (b.onclick = () => step(+b.dataset.mv)));
  el.querySelectorAll('[data-pg]').forEach((b) => (b.onclick = () => goPage(V.idx + 1 + +b.dataset.pg, true)));
  $e('[data-pgin]').onchange = (e) => goPage(+e.target.value || 1, true);
  const zoom = (f) => { const keep = V.idx + 1; V.fit = false; V.scale = Math.min(4, Math.max(0.3, V.scale * f)); layout(); goPage(keep); };
  el.querySelectorAll('[data-zm]').forEach((b) => (b.onclick = () => zoom(+b.dataset.zm > 0 ? 1.2 : 1 / 1.2)));
  $e('[data-fit]').onclick = () => { const keep = V.idx + 1; V.fit = true; layout(); goPage(keep); };
  sc.addEventListener('scroll', () => { const mid = sc.scrollTop + sc.clientHeight / 3; let n = 0; for (const c of sc.children) { if (c.offsetTop <= mid) n = +c.dataset.n || n; else break; } if (n && n - 1 !== V.idx) { V.idx = n - 1; $e('[data-pgin]').value = n; } }, { passive: true });
  el.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); qin.focus(); qin.select(); } });
  new ResizeObserver(() => { if (V.fit && !V.dead && Math.abs(fitScale() - V.scale) > 0.02) { const keep = V.idx + 1; layout(); goPage(keep); } }).observe(sc);
  layout(); qin.focus();
}

// =====================================================================
// v11: Multi-Course & Professional Programs Hub
// Every course owns its own notes (semesters), assignments, research, presentations and
// sources via a `courseId` on each item. The course switcher filters all of them.
// =====================================================================
const COURSE_CATS = ['Degree', 'Diploma', 'Professional Course', 'Online Course', 'Certification', 'Other'];
const CAT_ICON = { Degree: '🎓', Diploma: '📜', 'Professional Course': '💼', 'Online Course': '💻', Certification: '🏅', Other: '📚' };
const COURSE_COLORS = ['#6366f1', '#34d399', '#f59e0b', '#ec4899', '#38bdf8', '#a78bfa', '#f87171', '#14b8a6'];
const hub = { tab: 'work', sty: 'all', q: '' };
const courseOf = (id) => (S.courses || []).find((c) => c.id === id);
const defCourse = () => S.courses[0];
const activeCourse = () => (S.activeCourse === 'all' ? null : courseOf(S.activeCourse));
const inCourse = (x) => !S.activeCourse || S.activeCourse === 'all' || x.courseId === S.activeCourse;
const curSems = () => S.notes.semesters.filter(inCourse);
const addCourseId = () => (activeCourse() || defCourse()).id;
const courseIdByName = (n) => (S.courses.find((c) => c.name === n) || activeCourse() || defCourse()).id;
const courseIdFrom = (v, existing) => (v.course ? courseIdByName(v.course) : existing ? existing.courseId : addCourseId());
const courseField = (value) => (S.courses.length > 1 ? [{ name: 'course', label: 'Course / program', type: 'select', options: S.courses.map((c) => c.name), value: (courseOf(value) || activeCourse() || defCourse()).name }] : []);
const cbadge = (x) => { const c = S.activeCourse === 'all' && S.courses.length > 1 && courseOf(x.courseId); return c ? `<span class="badge cbadge" style="--cc:${c.color}" title="${esc(c.institution || c.category)}"><i></i>${esc(c.name)}</span>` : ''; };

function sanitizeCourses() {
  let list = (Array.isArray(S.courses) ? S.courses : []).filter((c) => c && typeof c === 'object').slice(0, 50);
  const seen = new Set();
  list = list.map((c, i) => { let name = clip(c.name, 80).trim() || 'Course ' + (i + 1); while (seen.has(name.toLowerCase())) name += ' ·'; seen.add(name.toLowerCase());
    return { id: clip(c.id, 24) || uid(), name, institution: clip(c.institution, 100), category: COURSE_CATS.includes(c.category) ? c.category : 'Other', color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : COURSE_COLORS[i % COURSE_COLORS.length], desc: clip(c.desc, 500), created: +c.created || Date.now(), sources: cleanSources(c.sources) }; });
  if (!list.length) list = [{ id: 'c-main', name: 'Main Degree', institution: '', category: 'Degree', color: COURSE_COLORS[0], desc: '', created: Date.now(), sources: [] }];
  S.courses = list; const ids = new Set(list.map((c) => c.id)), dflt = list[0].id, fix = (x) => { if (!ids.has(x.courseId)) x.courseId = dflt; };
  S.presentations = S.presentations.map((p) => ({ ...p, outline: clip(p.outline, 6000), files: Array.isArray(p.files) ? p.files : [], sources: cleanSources(p.sources) }));
  [S.assignments, S.projects, S.presentations, S.notes.semesters].forEach((a) => a.forEach(fix));
  if (S.activeCourse !== 'all' && !ids.has(S.activeCourse)) S.activeCourse = 'all';
}
const courseStats = (c) => {
  const A = S.assignments.filter((a) => a.courseId === c.id), P = S.presentations.filter((p) => p.courseId === c.id), PR = S.projects.filter((p) => p.courseId === c.id);
  const notes = S.notes.semesters.filter((s) => s.courseId === c.id).reduce((n, s) => n + s.subjects.reduce((m, u) => m + u.notes.length, 0), 0);
  const src = (c.sources || []).length + [...A, ...P, ...PR].reduce((n, x) => n + (x.sources || []).length, 0);
  return { notes, work: A.filter((a) => a.kind !== 'research').length + PR.length, research: A.filter((a) => a.kind === 'research').length, pres: P.length, src, open: A.filter((a) => !a.done).length };
};
function setCourse(id) {
  S.activeCourse = id === 'all' || courseOf(id) ? id : 'all';
  if (sel.sub) { const u = subj(sel.sub), sm = u && S.notes.semesters.find((s) => s.subjects.includes(u)); if (!sm || !inCourse(sm)) sel = {}; }
  save(); render();
}
function renderCourseBar() {
  const b = $('#courseBar'); if (!b) return; const show = ['courses', 'assignments', 'notes'].includes(tab) && S && S.courses; b.classList.toggle('hidden', !show); if (!show) return;
  const ac = activeCourse();
  b.innerHTML = `<div class="cb-scroll" role="tablist" aria-label="Course switcher"><button class="cchip ${!ac ? 'on' : ''}" data-act="crsPick" data-id="all" role="tab" aria-selected="${!ac}"><span aria-hidden="true">🗂️</span><span class="cname">All courses</span><span class="count">${S.courses.length}</span></button>
    ${S.courses.map((c) => `<button class="cchip ${ac && ac.id === c.id ? 'on' : ''}" data-act="crsPick" data-id="${c.id}" role="tab" aria-selected="${!!ac && ac.id === c.id}" style="--cc:${c.color}" title="${esc(c.category)}${c.institution ? ' · ' + esc(c.institution) : ''}"><i class="cdot"></i><span class="cname">${esc(c.name)}</span>${c.institution ? `<small>${esc(c.institution)}</small>` : ''}</button>`).join('')}</div>
    <div class="cb-act">${ac ? `<button class="iconbtn" data-act="crsEdit" data-id="${ac.id}" title="Edit course" aria-label="Edit course">✎</button>` : ''}<button class="btn-ghost" data-act="crsAdd">+ Add course</button></div>`;
}
// ---- add / edit course ----
function crsModal(c) {
  let color = c ? c.color : COURSE_COLORS[S.courses.length % COURSE_COLORS.length];
  const d = openDlg(`<h3 class="text-lg font-semibold">${c ? 'Edit course' : 'Add course / program'}</h3><div class="dlg-grid">
    ${fld('Course / program name *', inp('name', c && c.name, 'text', 'e.g. BSc Management - OUSL', 'maxlength="80"'), '', 'full')}
    ${fld('Institution', inp('institution', c && c.institution, 'text', 'e.g. Open University of Sri Lanka', 'maxlength="100"'))}
    ${fld('Category', selF('category', COURSE_CATS, c ? c.category : 'Degree'))}
    <div class="dlg-f full"><span>Colour</span><div class="swatches" role="radiogroup" aria-label="Course colour">${COURSE_COLORS.map((x) => `<button type="button" class="sw ${x === color ? 'on' : ''}" data-c="${x}" style="background:${x}" role="radio" aria-checked="${x === color}" aria-label="${x}"></button>`).join('')}</div></div>
    ${fld('Description / notes', ta('desc', c && c.desc, 2, 'Optional: duration, goals, student ID…'), '', 'full')}
    </div><p class="dlg-err" data-err role="alert"></p>
    <div class="flex items-center gap-2 pt-2">${c ? `<button class="btn-ghost danger" data-del ${S.courses.length < 2 ? 'disabled title="You need at least one course"' : ''}>Delete course</button>` : ''}<span class="grow" style="flex:1"></span><button class="btn-ghost" data-x>Cancel</button><button class="btn" data-ok>${c ? 'Save' : 'Add course'}</button></div>`);
  const el = d.el, $e = (s) => el.querySelector(s);
  el.querySelectorAll('.sw').forEach((b) => (b.onclick = () => { color = b.dataset.c; el.querySelectorAll('.sw').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); }));
  $e('[data-x]').onclick = d.close;
  $e('[data-ok]').onclick = () => {
    const v = formVals(el), name = clip(v.name, 80).trim(); if (!name) return setText($e('[data-err]'), 'Please enter a course name.');
    if (S.courses.some((x) => x !== c && x.name.toLowerCase() === name.toLowerCase())) return setText($e('[data-err]'), 'You already have a course with that name.');
    const o = { name, institution: clip(v.institution, 100).trim(), category: v.category, color, desc: clip(v.desc, 500) };
    if (c) Object.assign(c, o); else { const n = { id: uid(), created: Date.now(), sources: [], ...o }; S.courses.push(n); S.activeCourse = n.id; hub.tab = 'work'; }
    save(); d.close(); render(); toast(c ? 'Course updated.' : `“${name}” added — everything you add now goes into this course.`);
  };
  const del = $e('[data-del]'); if (del && c) del.onclick = () => { d.close(); deleteCourse(c); };
  $e('[name=name]').focus();
}
function deleteCourse(c) {
  if (S.courses.length < 2) return;
  const st = courseStats(c), A = S.assignments.filter((a) => a.courseId === c.id), P = S.presentations.filter((p) => p.courseId === c.id), PR = S.projects.filter((p) => p.courseId === c.id), SM = S.notes.semesters.filter((s) => s.courseId === c.id);
  confirmBox('Delete course?', `<b>${esc(c.name)}</b> and everything inside it will be permanently deleted: ${st.notes} note(s), ${A.length} assignment/research item(s), ${PR.length} project(s), ${P.length} presentation(s) and ${st.src} source(s). This cannot be undone.`, 'Delete course', () => {
    const files = [...A.flatMap((a) => a.files || []), ...P.flatMap((p) => p.files || []), ...SM.flatMap((s) => s.subjects.flatMap((u) => u.notes.flatMap((n) => n.files || []))), ...[...A, ...P, ...PR, c].flatMap((x) => (x.sources || []).map((s) => s.file).filter(Boolean))];
    files.forEach((f) => api.deleteFile(f.path));
    S.assignments = S.assignments.filter((a) => a.courseId !== c.id); S.presentations = S.presentations.filter((p) => p.courseId !== c.id); S.projects = S.projects.filter((p) => p.courseId !== c.id);
    S.notes.semesters = S.notes.semesters.filter((s) => s.courseId !== c.id); S.courses = S.courses.filter((x) => x !== c); sel = {}; S.activeCourse = 'all'; save(); render(); toast(`Deleted ${c.name}.`);
  });
}
// ---- hub view ----
function overview() {
  return head('My Courses', 'Every degree, diploma and certification in one place', `<button class="btn" data-act="crsAdd">+ Add course</button>`) +
    `<div class="crsgrid">${S.courses.map((c) => { const s = courseStats(c); return `<div class="glass lift crscard" style="--cc:${c.color}"><div class="crs-top"><span class="crs-ic" aria-hidden="true">${CAT_ICON[c.category]}</span><div style="min-width:0"><div class="crs-name">${esc(c.name)}</div><div class="crs-inst">${esc(c.institution || 'No institution set')}</div></div><span class="badge b-gray">${esc(c.category)}</span></div>
      ${c.desc ? `<p class="text-xs text-slate-400 crs-desc">${esc(c.desc)}</p>` : ''}
      <div class="crs-stats"><div><b>${s.notes}</b><span>Notes</span></div><div><b>${s.work}</b><span>Tasks</span></div><div><b>${s.research}</b><span>Research</span></div><div><b>${s.pres}</b><span>Slides</span></div><div><b>${s.src}</b><span>Sources</span></div></div>
      <div class="flex gap-2 mt-3"><button class="btn-em" data-act="crsPick" data-id="${c.id}">Open course</button><button class="btn-ghost" data-act="crsEdit" data-id="${c.id}">Edit</button></div></div>`; }).join('')}
      <button class="glass lift crscard crsadd" data-act="crsAdd"><span style="font-size:1.8rem">＋</span><b>Add a course or program</b><span class="text-xs text-slate-400">Degree, diploma, professional or online course</span></button></div>`;
}
const HUB_TABS = [['notes', 'Notes', '❏'], ['work', 'Assignments & Tasks', '✎'], ['research', 'Research & Drafts', '🔬'], ['pres', 'Presentations', '▶'], ['sources', 'Sources & References', '📚']];
function hubSources(ac) {
  const q = hub.q.trim().toLowerCase(), ok = (s) => (hub.sty === 'all' || s.style === hub.sty) && (!q || [s.title, s.authors, s.citation, s.notes, s.venue, s.year].some((x) => String(x || '').toLowerCase().includes(q)));
  const lib = (ac.sources || []).filter(ok);
  const groups = [...S.assignments.filter((a) => a.courseId === ac.id), ...S.projects.filter((p) => p.courseId === ac.id), ...S.presentations.filter((p) => p.courseId === ac.id)]
    .map((it) => ({ it, list: (it.sources || []).filter(ok) })).filter((g) => g.list.length);
  const kindLab = (it) => (it.kind ? WKIND[it.kind].label : it.stack ? 'Project' : 'Presentation'), goT = (it) => (it.kind === 'research' ? 'research' : it.kind ? 'work' : it.stack ? 'work' : 'pres');
  return `<div class="hubsec"><div class="flex justify-between items-center mb-2"><h3 class="font-semibold">Course library <span class="count">${lib.length}</span></h3><button class="btn-ghost" data-act="srcAdd" data-id="${ac.id}">+ Add source</button></div>
      ${lib.map((s) => srcRow(ac, s)).join('') || '<p class="text-sm text-slate-400">No general references yet. Add readings, textbooks, PDFs or links that belong to the whole course.</p>'}</div>
    ${groups.map((g) => `<div class="hubsec"><div class="flex justify-between items-center mb-1"><div><span class="badge ${g.it.kind ? WKIND[g.it.kind].cls : 'b-gray'}">${kindLab(g.it)}</span> <b>${esc(g.it.title)}</b></div><button class="btn-ghost" data-act="crsGo" data-t="${goT(g.it)}">Open</button></div>${g.list.map((s) => srcRow(g.it, s)).join('')}</div>`).join('')}
    ${!lib.length && !groups.length && (q || hub.sty !== 'all') ? '<p class="text-sm text-slate-400">No sources match your search.</p>' : ''}`;
}
views.courses = function () {
  const ac = activeCourse(); wk.force = null;
  if (!ac) return overview();
  const st = courseStats(ac), cnt = { notes: st.notes, work: st.work, research: st.research, pres: st.pres, sources: st.src };
  if (!HUB_TABS.some((t) => t[0] === hub.tab)) hub.tab = 'work';
  let body = '';
  if (hub.tab === 'notes') body = `<div class="flex justify-between items-center mb-3"><p class="text-xs text-slate-400">Subject-wise modules, summaries and lecture files for ${esc(ac.name)}</p><button class="btn-ghost" data-act="addSem">+ New semester / module group</button></div>` + views.notes(true);
  else if (hub.tab === 'work') { wk.force = ['campus', 'ongoing']; body = `<div class="flex flex-wrap gap-2 mb-3"><button class="btn" data-act="wkAdd" data-k="campus">+ Add assignment</button><button class="btn-ghost" data-act="wkAdd" data-k="ongoing">+ Add task / project</button><button class="btn-ghost" data-act="addPr">+ Add team project</button></div>` + views.assignList() + (S.projects.some(inCourse) ? `<h3 class="font-semibold mt-6 mb-3">Team projects</h3>` + views.projList() : ''); }
  else if (hub.tab === 'research') { wk.force = ['research']; body = `<div class="flex gap-2 mb-3"><button class="btn" data-act="wkAdd" data-k="research">+ Add research project</button></div>` + views.assignList(); }
  else if (hub.tab === 'pres') body = `<div class="flex gap-2 mb-3"><button class="btn" data-act="addP">+ Add presentation</button></div>` + views.presList();
  else body = `<div class="glass wktools"><div class="ppsearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg><input id="hubq" class="inp" style="margin:0" placeholder="Search titles, authors, citations…" value="${esc(hub.q)}" aria-label="Search sources"></div>
      <select class="inp statsel" data-chg="hubSty" aria-label="Citation style"><option value="all">All styles</option>${CITE_STYLES.map((x) => `<option ${hub.sty === x ? 'selected' : ''}>${x}</option>`).join('')}</select><button class="btn-ghost" data-act="crsBib">Copy bibliography</button></div><div id="hubSrc">${hubSources(ac)}</div>`;
  return `<div class="crshead" style="--cc:${ac.color}"><span class="crs-ic" aria-hidden="true">${CAT_ICON[ac.category]}</span><div style="min-width:0;flex:1"><h1 class="text-2xl font-bold tracking-tight">${esc(ac.name)}</h1><p class="text-sm text-slate-400">${esc(ac.category)}${ac.institution ? ' · ' + esc(ac.institution) : ''}${ac.desc ? ' · ' + esc(ac.desc) : ''}</p></div><button class="btn-ghost" data-act="crsEdit" data-id="${ac.id}">Edit course</button></div>
    <div class="flex flex-wrap gap-2 mb-5 subtabs" role="tablist">${HUB_TABS.map(([k, l, i]) => `<button class="chip ${hub.tab === k ? 'on' : ''}" data-act="hubTab" data-v="${k}" role="tab" aria-selected="${hub.tab === k}"><span aria-hidden="true">${i}</span> ${l} <span class="count">${cnt[k === 'sources' ? 'sources' : k]}</span></button>`).join('')}</div>` + body;
};
TITLES.courses = 'My Courses';
Object.assign(chg, { hubSty: (d, el) => { hub.sty = el.value; const h = $('#hubSrc'); if (h) h.innerHTML = hubSources(activeCourse()); } });
Object.assign(acts, {
  crsPick: (d) => setCourse(d.id), crsAdd: () => crsModal(null), crsEdit: (d) => { const c = courseOf(d.id); if (c) crsModal(c); },
  hubTab: (d) => { hub.tab = d.v; render(); }, crsGo: (d) => { hub.tab = d.t; render(); },
  crsBib: () => { const ac = activeCourse(); if (!ac) return; const all = [...(ac.sources || []), ...[...S.assignments, ...S.projects, ...S.presentations].filter((x) => x.courseId === ac.id).flatMap((x) => x.sources || [])]; if (!all.length) return toast('No sources to copy yet.'); copyText([...new Set(all.map((s) => s.citation || formatCitation(s, s.style)))].sort((a, b) => a.localeCompare(b)).join('\n\n'), 'Bibliography for this course copied.'); },
  addSem: () => modal('New semester', [{ name: 'name', label: 'Name', value: 'Semester ' + (curSems().length + 1), req: 1 }, ...courseField()], (v) => S.notes.semesters.push({ id: uid(), name: v.name, subjects: [], courseId: courseIdFrom(v) })),
  delA: (d) => { const a = S.assignments.find((x) => x.id === d.id); if (!a) return; [...(a.files || []), ...(a.sources || []).map((s) => s.file).filter(Boolean)].forEach((f) => api.deleteFile(f.path)); S.assignments = S.assignments.filter((x) => x !== a); save(); render(); }
});
document.addEventListener('input', (e) => { if (e.target.id !== 'hubq') return; hub.q = e.target.value; const h = $('#hubSrc'); if (h) h.innerHTML = hubSources(activeCourse()); });


// =====================================================================
// v10: full CRUD (Exams, Planner tasks, Notes, Expenses) + 10-day exam reminders
// Every record gets a unique timestamp-based id (see uid()). All state is saved to localStorage.
// =====================================================================
const PENCIL = '<svg viewBox="0 0 24 24"><path d="M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.3a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/></svg>';

// Give any legacy record without a (unique) id a fresh one, so edit/delete always hits exactly one item.
function migrateIds() {
  const seen = new Set();
  const fix = (o) => { if (!o || typeof o !== 'object') return; if (o.id == null || o.id === '' || seen.has(String(o.id))) o.id = uid(); o.id = String(o.id); seen.add(o.id); };
  [S.exams, S.tasks, S.assignments, S.presentations, S.projects, S.lectures].forEach((l) => (l || []).forEach(fix));
  ((S.notes && S.notes.semesters) || []).forEach((s) => { fix(s); (s.subjects || []).forEach((u) => { fix(u); (u.notes || []).forEach(fix); }); });
}
function flashEl(sel) { setTimeout(() => { const el = $(sel); if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('flash-hl'); void el.offsetWidth; el.classList.add('flash-hl'); }, 60); }

// ---------- 10-day exam reminders (state kept in its own localStorage key) ----------
const REM_KEY = 'unihub-exam-reminders', REM_DAYS = 10;
let remSig = null;
const remLoad = () => { try { const m = JSON.parse(localStorage.getItem(REM_KEY)); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };
const remSave = (m) => { try { localStorage.setItem(REM_KEY, JSON.stringify(m)); } catch {} };
const daysUntil = (t) => Math.round((new Date(t).setHours(0, 0, 0, 0) - startOfToday()) / 864e5); // calendar days, DST safe
const remWhen = (d) => (d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`);
const examLabel = (e) => esc(e.name) + (e.code && e.code !== '-' ? ' (' + esc(e.code) + ')' : '');
function remState(e, m, now = Date.now()) {
  const d = daysUntil(e.at);
  if (e.at <= now || d > REM_DAYS || d < 0) return null;
  let r = m[e.id];
  if (!r || r.examAt !== e.at) r = m[e.id] = { examAt: e.at, state: 'active', notified: false }; // new or rescheduled exam re-arms the reminder
  if (r.state === 'dismissed') return null;
  if (r.state === 'snoozed' && now < r.until) return null;
  return { e, d, r };
}
const remDue = (m) => S.exams.map((e) => remState(e, m)).filter(Boolean).sort((a, b) => a.e.at - b.e.at);
function forgetExam(id) { const m = remLoad(); delete m[id]; remSave(m); ['e1', 'e3'].forEach((k) => delete S.notified[id + k]); }
function checkExamReminders() {
  if (!S || !S.exams) return;
  const m = remLoad();
  Object.keys(m).forEach((k) => { if (!S.exams.some((e) => e.id === k)) delete m[k]; });
  const due = remDue(m);
  due.forEach(({ e, d, r }) => {
    if (r.notified || d <= 3) return; // inside 3 days the existing 3-day / 24-hour alerts take over
    r.notified = true; // fires once per exam (again only after "Remind me later" expires)
    alertUser('exam', 'Exam Alert: ' + e.name, `⚠️ Exam Alert: ${e.name}${e.code && e.code !== '-' ? ' (' + e.code + ')' : ''} is coming up ${remWhen(d)} (${dateStr(e.at)})! Time to start revising.`);
    if (S.notifs[0]) S.notifs[0].ref = e.id;
  });
  remSave(m);
  const dot = $('#examDot'); if (dot) dot.classList.toggle('hidden', !due.length);
  const sig = due.map((x) => x.e.id + ':' + x.d).join('|');
  if (sig !== remSig) { remSig = sig; if (tab === 'dashboard') render(); }
}
function examBannerHTML() {
  const due = remDue(remLoad()); if (!due.length) return '';
  const show = due.slice(0, 3), more = due.length - show.length;
  return `<div class="exam-alerts" role="region" aria-label="Exam reminders">${show.map(({ e, d }) => `<div class="exam-alert ${d <= 3 ? 'urgent' : ''}">
    <div class="ea-ic" aria-hidden="true">⚠️</div>
    <div class="ea-body"><div class="ea-text">⚠️ Exam Alert: <b>${examLabel(e)}</b> is coming up ${remWhen(d)} (${dateStr(e.at)})! Time to start revising.</div>
    <div class="ea-sub">${esc(e.hall || 'Hall TBA')} · ${fmt(e.at)} · <span class="cd" data-cd="${e.at}"></span></div></div>
    <div class="ea-actions"><button class="btn-em" data-act="remView" data-id="${esc(e.id)}">View Exam</button><button class="btn-ghost" data-act="remLater" data-id="${esc(e.id)}" title="Hide until tomorrow morning">Remind me later</button><button class="btn-ghost" data-act="remDismiss" data-id="${esc(e.id)}">Dismiss</button></div></div>`).join('')}
    ${more > 0 ? `<button class="link" data-act="nav" data-t="exams" style="margin:0">+ ${more} more exam reminder${more === 1 ? '' : 's'}</button>` : ''}</div>`;
}
const _dash10 = views.dashboard;
views.dashboard = function () { return examBannerHTML() + _dash10(); };

function remSet(id, fn) { const e = S.exams.find((x) => x.id === id); if (!e) return; const m = remLoad(), r = m[id] && m[id].examAt === e.at ? m[id] : (m[id] = { examAt: e.at, state: 'active', notified: true }); fn(r); remSave(m); (S.notifs || []).forEach((n) => { if (n.ref === id) n.read = true; }); save(); checkExamReminders(); renderBell(); render(); }
Object.assign(acts, {
  remView: (d) => { (S.notifs || []).forEach((n) => { if (n.ref === d.id) n.read = true; }); save(); renderBell(); tab = 'exams'; render(); flashEl(`[data-exam="${d.id}"]`); },
  remLater: (d) => { remSet(d.id, (r) => { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(8, 0, 0, 0); r.state = 'snoozed'; r.until = +t; r.notified = false; }); toast("OK, I'll remind you again tomorrow morning."); },
  remDismiss: (d) => { remSet(d.id, (r) => { r.state = 'dismissed'; }); toast('Exam reminder dismissed.'); }
});

// ---------- Exams: add / edit / delete ----------
function examModal(e) {
  modal(e ? 'Edit exam' : 'Add exam', [{ name: 'name', label: 'Exam name', value: e ? e.name : '', req: 1 }, { name: 'code', label: 'Module code', value: e ? e.code : '', req: 1 }, { name: 'hall', label: 'Hall number', value: e ? e.hall : '', req: 1 }, { name: 'at', label: 'Date & time', type: 'datetime-local', value: toLocal(e ? e.at : inH(24 * 7)), req: 1 }], (v) => {
    const at = new Date(v.at).getTime(); if (isNaN(at)) return toast('Pick a valid date and time.');
    if (e) {
      if (e.at !== at) { if (e.endAt) e.endAt += at - e.at; e.at = at; e.noTime = false; ['e1', 'e3'].forEach((k) => delete S.notified[e.id + k]); }
      Object.assign(e, { name: v.name.trim(), code: v.code.trim(), hall: v.hall.trim(), updated: Date.now() });
      toast(`Updated ${e.name}.`);
    } else S.exams.push({ id: uid(), name: v.name.trim(), code: v.code.trim(), hall: v.hall.trim(), at });
    checkExamReminders();
  }, e ? 'Update' : 'Save');
}
Object.assign(acts, {
  addEx: () => examModal(null),
  editEx: (d) => { const e = S.exams.find((x) => x.id === d.id); if (e) examModal(e); },
  delEx: (d) => { const e = S.exams.find((x) => x.id === d.id); if (!e) return; confirmBox('Delete exam?', `<b>${esc(e.name)}</b> (${fmt(e.at)}) and its reminders will be removed.`, 'Delete exam', () => { S.exams = S.exams.filter((x) => x.id !== e.id); forgetExam(e.id); save(); checkExamReminders(); render(); toast(`Deleted ${e.name}.`); }); }
});
views.exams = function () {
  const ex = [...S.exams].sort((a, b) => a.at - b.at), now = Date.now();
  return head('Exams', 'Live countdowns and reminders 10 days, 3 days and 1 day ahead', `<button class="btn" data-act="addEx">Add exam</button>`) +
    `${examTools(ex)}<h3 class="font-semibold mb-3 mt-6">Countdowns</h3><div class="grid grid-cols-2 gap-4">${ex.map((e) => {
      const d = daysUntil(e.at), soon = e.at > now && d <= REM_DAYS;
      return `<div data-exam="${esc(e.id)}">` + card(`<div class="flex justify-between gap-3"><div style="min-width:0"><div class="font-semibold">${esc(e.name)} ${soon ? `<span class="badge ${d <= 3 ? 'b-red' : 'b-amb'}">⚠ ${d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d + ' days'}</span>` : ''}</div><div class="text-sm text-slate-400">${esc(e.code)} · ${esc(e.hall)} · ${fmt(e.at)}</div></div>
      <div class="flex gap-2 items-start"><button class="btn-ghost" data-act="editEx" data-id="${esc(e.id)}" aria-label="Edit ${esc(e.name)}">✎ Edit</button><button class="btn-ghost danger" data-act="delEx" data-id="${esc(e.id)}" aria-label="Delete ${esc(e.name)}">Delete</button></div></div>
      <div class="grid grid-cols-3 gap-2 mt-4 text-center">${[['d', 'Days'], ['h', 'Hours'], ['m', 'Minutes']].map(([p, l]) => `<div class="rounded-lg bg-slate-900/60 py-3"><div class="text-3xl font-bold cd text-emerald-300" data-cd="${e.at}" data-p="${p}"></div><div class="text-xs text-slate-400">${l}</div></div>`).join('')}</div>`) + '</div>';
    }).join('') || card('<p class="text-sm text-slate-400">No exams yet. Add one to start the countdown.</p>')}</div>`;
};

// ---------- Planner tasks: edit / delete (+ list of tasks that are not today) ----------
const taskRow = (x) => `<div class="flex items-center gap-3 py-2 border-b border-slate-700/40" data-task="${esc(x.id)}"><input type="checkbox" data-act="togT" data-id="${esc(x.id)}" ${x.done ? 'checked' : ''}><span class="flex-1 text-sm ${x.done ? 'line-through text-slate-500' : ''}">${esc(x.text)} <span class="text-xs text-slate-400">· ${esc(x.date)}</span></span><button class="ibtn edit" data-act="editT" data-id="${esc(x.id)}" title="Edit task" aria-label="Edit task">${PENCIL}</button><button class="ibtn danger" data-act="delT" data-id="${esc(x.id)}" title="Delete task" aria-label="Delete task">${TRASH}</button></div>`;
const _pl10 = views.planner;
views.planner = function () {
  const dk = dayKey(), later = S.tasks.filter((t) => t.date > dk).sort((a, b) => a.date.localeCompare(b.date)), earlier = S.tasks.filter((t) => t.date < dk).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  if (!later.length && !earlier.length) return _pl10();
  return _pl10() + `<div class="grid grid-cols-2 gap-4 mt-4">${later.length ? card(`<h3 class="font-semibold mb-2">Upcoming tasks</h3>${later.map(taskRow).join('')}`) : '<div></div>'}${earlier.length ? card(`<h3 class="font-semibold mb-2">Earlier tasks</h3>${earlier.map(taskRow).join('')}`) : ''}</div>`;
};
Object.assign(acts, {
  editT: (d) => { const t = S.tasks.find((x) => x.id === d.id); if (!t) return;
    modal('Edit task', [{ name: 'text', label: 'Task', value: t.text, req: 1 }, { name: 'date', label: 'Date', type: 'date', value: t.date, req: 1 }, { name: 'status', label: 'Status', type: 'select', options: ['Pending', 'Done'], value: t.done ? 'Done' : 'Pending' }],
      (v) => { t.text = v.text.trim(); t.date = v.date; t.done = v.status === 'Done'; t.updated = Date.now(); if (t.date !== dayKey()) toast('Task moved to ' + t.date + '. See "Upcoming / Earlier tasks" below.'); else flashEl(`[data-task="${t.id}"]`); }, 'Update'); },
  delT: (d) => { const t = S.tasks.find((x) => x.id === d.id); if (!t) return; S.tasks = S.tasks.filter((x) => x.id !== t.id); save(); render(); toast(`Deleted "${t.text}".`); }
});

// ---------- Notes: edit note / rename + delete subject & semester ----------
function noteChoices() { const out = [], seen = {}; S.notes.semesters.forEach((s) => s.subjects.forEach((u) => { let l = `${s.name} › ${u.name}`; seen[l] = (seen[l] || 0) + 1; if (seen[l] > 1) l += ` (${seen[l]})`; out.push({ l, s, u }); })); return out; }
const dropViewer = () => { sel.view = null; if (viewerUrl) URL.revokeObjectURL(viewerUrl); viewerUrl = null; };
Object.assign(acts, {
  editNote: () => { const n = curNote(), from = subj(sel.sub); if (!n || !from) return;
    const ch = noteChoices(), cur = ch.find((c) => c.u.id === sel.sub);
    modal('Edit note', [{ name: 'title', label: 'Title', value: n.title, req: 1 }, { name: 'where', label: 'Semester › Subject', type: 'select', options: ch.map((c) => esc(c.l)), value: esc(cur ? cur.l : '') }], (v) => {
      n.title = v.title.trim() || n.title; n.updated = Date.now();
      const dest = ch.find((c) => c.l === v.where);
      if (dest && dest.u !== from) { from.notes = from.notes.filter((x) => x !== n); dest.u.notes.push(n); sel = { sub: dest.u.id, note: n.id }; ui.sub[dest.u.id] = true; }
      toast('Note updated.');
    }, 'Update'); },
  editSem: (d) => { const s = S.notes.semesters.find((x) => x.id === d.id); if (s) modal('Rename semester', [{ name: 'name', label: 'Semester name', value: s.name, req: 1 }], (v) => { s.name = v.name.trim(); toast('Semester renamed.'); }, 'Update'); },
  editSub: (d) => { const u = subj(d.id); if (u) modal('Rename subject', [{ name: 'name', label: 'Subject name', value: u.name, req: 1 }], (v) => { u.name = v.name.trim(); toast('Subject renamed.'); }, 'Update'); },
  delSub: (d) => { const u = subj(d.id); if (!u) return; const files = u.notes.flatMap((n) => n.files || []);
    confirmBox('Delete subject?', `<b>${esc(u.name)}</b> will be permanently deleted with its ${u.notes.length} note${u.notes.length === 1 ? '' : 's'} and ${files.length} attached file${files.length === 1 ? '' : 's'}. This cannot be undone.`, 'Delete subject', () => {
      files.forEach((f) => api.deleteFile(f.path));
      S.notes.semesters.forEach((s) => { s.subjects = s.subjects.filter((x) => x !== u); });
      if (sel.sub === u.id) { sel = {}; dropViewer(); } delete ui.sub[u.id]; save(); render(); toast(`Deleted ${u.name}.`); }); },
  delNote: () => { const s = subj(sel.sub), n = s && s.notes.find((x) => x.id === sel.note); if (!n) return;
    confirmBox('Delete note?', `<b>${esc(n.title)}</b> and its ${(n.files || []).length} attachment(s) will be permanently deleted.`, 'Delete note', () => {
      (n.files || []).forEach((f) => api.deleteFile(f.path)); s.notes = s.notes.filter((x) => x !== n); sel = {}; dropViewer(); save(); render(); toast('Note deleted.'); }); }
});



// =====================================================================
// Job Alerts: live jobs from a configurable JSON (or RSS/Atom) feed, cached in localStorage, plus manual jobs
// (add / edit / delete / bookmark / search / filters). Everything lives in S.jobs, saved through save().
// =====================================================================
TITLES.jobs = 'Job Alerts'; NICON.job = '💼';
const JOB_PRESETS = [
  { k: 'Arbeitnow (EU & remote jobs)', url: 'https://www.arbeitnow.com/api/job-board-api' },
  { k: 'Remotive (remote jobs)', url: 'https://remotive.com/api/remote-jobs?limit=40' },
  { k: 'Custom URL…', url: null },
  { k: 'Off (manual jobs only)', url: '' }
];
const JOB_CACHE_KEY = 'unihub-jobs-cache-v1', JOB_AUTO_MS = 3 * 3600e3, JOB_MAX = 60, TJ_URL = 'https://www.topjobs.lk/';
const JOB_CATS = ['IT & Software', 'Engineering', 'Accounting & Finance', 'Banking & Insurance', 'Marketing & Sales', 'Education & Training', 'Healthcare', 'Management', 'Design & Creative', 'Graduate / Internship', 'Other'];
// Optional demo data (button "Load sample jobs"): [title, company, category, location, posted N days ago, closes in N days]. Fictional employers.
const JOB_SAMPLES = [
  ['Software Engineer (Trainee)', 'Nilwala Digital Solutions', 'IT & Software', 'Colombo 03', 1, 12], ['Graduate Accounts Executive', 'Pearl Coast Finance PLC', 'Accounting & Finance', 'Colombo 02', 1, 9],
  ['Junior Civil Engineer', 'Kandy Valley Constructions', 'Engineering', 'Kandy', 2, 15], ['Marketing Intern', 'Serendib Brands (Pvt) Ltd', 'Graduate / Internship', 'Colombo 05', 2, 6],
  ['QA Automation Engineer', 'Ceylon Pixel Technologies', 'IT & Software', 'Remote (Sri Lanka)', 3, 20], ['Banking Assistant', 'Island Trust Bank', 'Banking & Insurance', 'Negombo', 3, 4],
  ['Data Analyst', 'Serendib Analytics', 'IT & Software', 'Colombo 07', 4, 14], ['Management Trainee', 'Coconut Grove Group', 'Management', 'Gampaha', 5, 3],
  ['UI/UX Designer', 'Lagoon Creative Studio', 'Design & Creative', 'Colombo 04', 6, 10], ['Staff Nurse', 'Southern Care Hospitals', 'Healthcare', 'Matara', 7, 8]
];
const jobUI = { q: '', src: 'all', cat: 'all', sort: 'new' };
let jobFresh = new Set(), jobBusy = false;
const ymd = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayOf = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN; };
const niceDay = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const jobUrl = (u) => { u = String(u || '').trim(); if (!u) return ''; if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^https?:/i.test(u)) return ''; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const jobHost = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
function mkSample(i) { const s = JOB_SAMPLES[i]; return { id: uid(), ext: 'sample-' + i, source: 'sample', title: s[0], company: s[1], category: s[2], location: s[3], link: TJ_URL, notes: '', posted: Date.now() - s[4] * 864e5 - i * 6e4, closing: ymd(s[5]), saved: false, seen: true, created: Date.now() }; }
function jobsDot() { const n = S.jobs.items.filter((x) => !x.seen).length, d = $('#jobsDot'); if (d) { d.textContent = n > 99 ? '99+' : n; d.classList.toggle('hidden', !n); d.title = n + ' new job alert' + (n === 1 ? '' : 's'); } }
const jobsNotify = (n) => alertUser('job', n === 1 ? 'New job alert' : n + ' new job alerts', 'Open Job Alerts to review the latest vacancies.');
function ensureJobs() {
  const j = S.jobs = S.jobs && typeof S.jobs === 'object' ? S.jobs : {};
  j.items = Array.isArray(j.items) ? j.items.filter((x) => x && x.title) : []; j.dismissed = j.dismissed || {}; j.feedUrl = j.feedUrl || ''; j.lastLive = j.lastLive || 0; j.status = j.status || {};
  j.items.forEach((x) => { if (x.source === 'topjobs') { x.source = x.sample ? 'sample' : 'live'; if (x.source === 'live') x.srcName = x.srcName || jobHost(j.feedUrl); } }); // upgrade items from the first version
  const seen = new Set(); j.items.forEach((x) => { if (x.id == null || x.id === '' || seen.has(String(x.id))) x.id = uid(); x.id = String(x.id); seen.add(x.id); });
  if (!j.feedInit) { j.feedInit = true; if (!j.feedUrl) j.feedUrl = JOB_PRESETS[0].url; } // first run: default live feed (change or turn off in Feed settings)
  save(); setTimeout(jobsDot, 0);
  if (j.feedUrl && navigator.onLine && Date.now() - j.lastLive > JOB_AUTO_MS) setTimeout(() => refreshJobs(true), 2500); // quiet refresh at startup if the data is older than 3 hours
}

// ---------- feed parsing (Arbeitnow, Remotive, custom JSON / Apps Script, RSS / Atom) ----------
const pick = (o, ...ks) => { for (const k of ks) { const v = o[k]; if (v != null && v !== '' && typeof v !== 'object') return String(v).trim(); } return ''; };
const toTime = (v) => { if (v == null || v === '') return NaN; if (typeof v === 'number' || /^\d+$/.test(String(v))) { const n = +v; return n < 1e12 ? n * 1000 : n; } return Date.parse(v); };
const stripHtml = (h) => { try { return new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim(); } catch { return String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); } };
function normJob(r) {
  if (!r || typeof r !== 'object') return null;
  const title = pick(r, 'title', 'job_title', 'position', 'name'); if (!title) return null;
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  let location = pick(r, 'location', 'candidate_required_location', 'city', 'region', 'country');
  if (r.remote === true && !/remote/i.test(location)) location = location ? location + ' (Remote)' : 'Remote';
  const link = jobUrl(pick(r, 'applyUrl', 'apply_url', 'applyLink', 'url', 'link', 'job_url')), company = pick(r, 'company', 'company_name', 'employer', 'organization', 'companyName') || 'Not stated';
  const pt = toTime(r.postedDate != null ? r.postedDate : r.posted != null ? r.posted : r.posted_at != null ? r.posted_at : r.publication_date != null ? r.publication_date : r.created_at != null ? r.created_at : r.date != null ? r.date : r.pubDate != null ? r.pubDate : r.published);
  const ct = pick(r, 'closingDate', 'closing', 'deadline', 'expires', 'valid_through');
  return { ext: link || pick(r, 'slug', 'id', 'job_id') || title + '|' + company, title, company, category: pick(r, 'category', 'field', 'department', 'sector') || arr(r.tags)[0] || arr(r.job_types)[0] || arr(r.categories)[0] || 'Other', location, link, notes: stripHtml(pick(r, 'description', 'summary', 'content')).slice(0, 300), posted: isNaN(pt) ? Date.now() : pt, closing: /^\d{4}-\d{2}-\d{2}/.test(ct) ? ct.slice(0, 10) : '' };
}
function parseFeed(text) {
  let data = null; try { data = JSON.parse(text); } catch {}
  if (data) { const list = Array.isArray(data) ? data : data.data || data.jobs || data.results || data.items || data.listings; if (!Array.isArray(list)) throw new Error('the JSON has no jobs list'); return list.map(normJob).filter(Boolean); }
  const doc = new DOMParser().parseFromString(text, 'text/xml'); if (doc.querySelector('parsererror')) throw new Error('not valid JSON or RSS/Atom');
  const g = (n, s) => { const e = n.querySelector(s); return e ? e.textContent.trim() : ''; };
  return [...doc.querySelectorAll('item, entry')].map((n) => {
    let title = g(n, 'title'), company = g(n, 'source') || g(n, 'author name') || g(n, 'creator') || g(n, 'author'); const m = !company && title.match(/^(.*?)\s+(?:-|–|—|at|@)\s+(.+)$/i); if (m) { title = m[1]; company = m[2]; }
    let link = g(n, 'link'); if (!link) { const l = n.querySelector('link[href]'); link = l ? l.getAttribute('href') : ''; }
    return normJob({ title, company, category: g(n, 'category'), url: link, description: g(n, 'description') || g(n, 'summary') || g(n, 'content'), pubDate: g(n, 'pubDate') || g(n, 'published') || g(n, 'updated') });
  }).filter(Boolean);
}
async function fetchJobFeed(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error('the server answered HTTP ' + r.status); return parseFeed(await r.text()); } finally { clearTimeout(t); }
}
const readJobCache = () => { try { const c = JSON.parse(localStorage.getItem(JOB_CACHE_KEY)); return c && Array.isArray(c.jobs) ? c : null; } catch { return null; } };
function mergeLive(list, added) {
  const j = S.jobs, host = jobHost(j.feedUrl), byExt = new Map(j.items.filter((x) => x.source === 'live').map((x) => [x.ext, x])), keep = new Set();
  list.forEach((f) => {
    keep.add(f.ext); const cur = byExt.get(f.ext);
    if (cur) { if (!cur.updated) Object.assign(cur, { title: f.title, company: f.company, category: f.category, location: f.location, link: f.link, notes: f.notes, posted: f.posted, closing: f.closing || cur.closing }); cur.srcName = host; }
    else { const n = Object.assign({ id: uid(), source: 'live', srcName: host, saved: false, seen: false, created: Date.now() }, f); j.items.push(n); added.push(n); }
  });
  // drop jobs that left the feed (unless bookmarked or edited by you) and demo jobs once real data is in
  j.items = j.items.filter((x) => (x.source === 'live' ? keep.has(x.ext) || x.saved || x.updated : x.source === 'sample' ? x.saved : true));
}
function jobBtn() { const b = $('#jobRef'); if (b) { b.disabled = jobBusy; b.textContent = jobBusy ? 'Refreshing…' : '⟳ Refresh Alerts'; } }
async function refreshJobs(silent) {
  const j = S.jobs; if (jobBusy) return;
  if (!j.feedUrl) { if (!silent) toast('No live feed is set. Open Feed settings to choose one.'); return; }
  jobBusy = true; jobBtn(); const added = []; let ok = false, reason = '', n = 0;
  try {
    if (!navigator.onLine) throw new Error('offline');
    const list = (await fetchJobFeed(j.feedUrl)).filter((f) => !j.dismissed[f.ext]).slice(0, JOB_MAX);
    if (!list.length) throw new Error('the feed returned no jobs');
    n = list.length; mergeLive(list, added); ok = true;
    try { localStorage.setItem(JOB_CACHE_KEY, JSON.stringify({ at: Date.now(), url: j.feedUrl, jobs: list })); } catch {}
  } catch (e) { reason = e.message === 'offline' ? 'you are offline' : e.name === 'AbortError' ? 'the request timed out' : e instanceof TypeError ? 'the network request failed (offline, or the feed blocks browser access / CORS)' : e.message; }
  finally { jobBusy = false; }
  if (ok) { j.lastLive = Date.now(); j.status = { state: 'live', at: Date.now() }; }
  else {
    if (!j.items.some((x) => x.source === 'live')) { const c = readJobCache(); if (c && c.jobs.length) { const back = []; mergeLive(c.jobs, back); back.forEach((x) => (x.seen = true)); j.lastLive = j.lastLive || c.at; } } // restore from the localStorage cache
    j.status = { state: j.items.some((x) => x.source === 'live') ? 'cached' : 'error', reason, at: Date.now() };
  }
  if (tab === 'jobs') added.forEach((x) => { jobFresh.add(x.id); x.seen = true; });
  save(); jobsDot();
  if (ok && added.length && tab !== 'jobs') jobsNotify(added.length);
  if (!silent || !ok && j.status.state === 'error') toast(ok ? `Synced ${n} jobs${added.length ? ` (${added.length} new)` : '. No new jobs'}.` : j.status.state === 'cached' ? `Couldn’t refresh: ${reason}. Showing cached jobs.` : `Couldn’t load jobs: ${reason}.`);
  if (tab === 'jobs') render();
}

// ---------- rendering ----------
function jobsFiltered() {
  const q = jobUI.q.trim().toLowerCase();
  const l = S.jobs.items.filter((x) => (jobUI.src === 'all' || (jobUI.src === 'saved' ? x.saved : x.source === jobUI.src)) && (jobUI.cat === 'all' || x.category === jobUI.cat) && (!q || [x.title, x.company, x.category, x.location, x.notes].join(' ').toLowerCase().includes(q)));
  const cl = (x) => { const t = dayOf(x.closing); return isNaN(t) ? Infinity : t; };
  return jobUI.sort === 'close' ? l.sort((a, b) => cl(a) - cl(b)) : l.sort((a, b) => (b.posted || b.created) - (a.posted || a.created));
}
function jobCard(x) {
  const ct = dayOf(x.closing), left = isNaN(ct) ? null : daysUntil(ct), url = jobUrl(x.link), closed = left !== null && left < 0, id = esc(x.id);
  const cb = left === null ? '' : closed ? '<span class="badge b-gray">Closed</span>' : `<span class="badge ${left <= 3 ? 'b-red' : left <= 7 ? 'b-amb' : 'b-em'}">${left === 0 ? 'Closes today' : left === 1 ? 'Closes tomorrow' : 'Closes in ' + left + ' days'}</span>`;
  const src = x.source === 'manual' ? '<span class="badge b-amb">Manual</span>' : x.source === 'sample' ? '<span class="badge b-gray">Sample</span>' : `<span class="badge b-em" title="Fetched from a live feed">● Live · ${esc(x.srcName || 'feed')}</span>`;
  return `<div class="glass lift p-5 jobcard ${closed ? 'closed' : ''}" data-job="${id}">
    <div class="flex justify-between gap-3"><div style="min-width:0"><div class="jtitle">${esc(x.title)}</div><div class="text-sm text-slate-300">${esc(x.company)}</div></div>
      <div class="flex gap-1 items-start"><button class="ibtn star ${x.saved ? 'on' : ''}" data-act="jobSave" data-id="${id}" aria-pressed="${!!x.saved}" title="${x.saved ? 'Remove bookmark' : 'Save / bookmark'}" aria-label="${x.saved ? 'Remove bookmark' : 'Save job'}">${x.saved ? '★' : '☆'}</button><button class="ibtn edit" data-act="jobEdit" data-id="${id}" title="Edit job" aria-label="Edit job">${PENCIL}</button><button class="ibtn danger" data-act="jobDel" data-id="${id}" title="Delete job" aria-label="Delete job">${TRASH}</button></div></div>
    <div class="jtags">${jobFresh.has(x.id) ? '<span class="badge b-em">NEW</span>' : ''}<span class="badge b-gray">${esc(x.category || 'Other')}</span>${src}${cb}</div>
    <div class="jmeta"><span>📍 ${esc(x.location || 'Location not stated')}</span><span>🗓 Posted ${niceDay(x.posted || x.created)}</span>${isNaN(ct) ? '' : `<span>⏳ Closes ${niceDay(ct)}</span>`}</div>
    ${x.notes ? `<div class="jnotes">${esc(x.notes)}</div>` : ''}
    <div class="jfoot">${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Apply ↗</a>` : '<span class="text-xs text-slate-500">No apply link</span>'}</div></div>`;
}
function jobListHTML() {
  const l = jobsFiltered(), total = S.jobs.items.length;
  if (!l.length) return card(`<div class="text-center py-8"><div style="font-size:2rem">💼</div><p class="font-semibold mt-2">${total ? 'No jobs match your search or filters.' : 'No jobs yet.'}</p><p class="text-sm text-slate-400 mb-4">${total ? 'Try a different filter.' : S.jobs.feedUrl ? 'Refresh to fetch live jobs, or add one yourself.' : 'Connect a live feed or add a job yourself.'}</p><div class="flex justify-center gap-2 flex-wrap">${total ? '<button class="btn-ghost" data-act="jobClear">Clear filters</button>' : `${S.jobs.feedUrl ? '<button class="btn" data-act="jobRefresh">⟳ Refresh Alerts</button>' : '<button class="btn" data-act="jobFeed">Connect a live feed</button>'}<button class="btn-ghost" data-act="jobAdd">+ Add Job</button><button class="btn-ghost" data-act="jobSamples">Load sample jobs</button>`}</div></div>`);
  return `<div class="text-xs text-slate-400 mb-2" aria-live="polite">Showing ${l.length} of ${total} job${total === 1 ? '' : 's'}</div><div class="grid grid-cols-2 gap-4">${l.map(jobCard).join('')}</div>`;
}
function jobStatusHTML() {
  const j = S.jobs, st = j.status || {}, host = jobHost(j.feedUrl), live = j.items.some((x) => x.source === 'live'), since = j.lastLive ? ' · last synced ' + ago(j.lastLive) : '';
  let cls = '', txt;
  if (!j.feedUrl) txt = 'ℹ️ No live feed connected, so only your own jobs are shown.';
  else if (!navigator.onLine) { cls = 'warn'; txt = `📴 <b>Offline.</b> ${live ? 'Showing cached jobs' : 'No cached jobs yet'}${since}.`; }
  else if (st.state === 'cached' || st.state === 'error') { cls = 'warn'; txt = `⚠️ <b>${live ? 'Showing cached jobs' : 'Couldn’t load jobs'}</b>: ${esc(st.reason || 'refresh failed')}${since}.`; }
  else if (st.state === 'live') txt = `🟢 <b>Live</b> from ${esc(host)} · synced ${ago(j.lastLive)}`;
  else txt = `🔗 Feed: ${esc(host)} · not synced yet. Press Refresh Alerts.`;
  return `<div class="jobnote ${cls}">${txt}${j.items.some((x) => x.source === 'sample') ? ' · <button class="link" data-act="jobDropSamples">Remove sample jobs</button>' : ''} · <button class="link" data-act="jobFeed">Feed settings</button></div>`;
}
function jobTopHTML() {
  const it = S.jobs.items, n = { all: it.length, live: it.filter((x) => x.source === 'live').length, manual: it.filter((x) => x.source === 'manual').length, saved: it.filter((x) => x.saved).length, sample: it.filter((x) => x.source === 'sample').length };
  const pills = [['all', 'All'], ['live', 'Live Feed'], ['manual', 'Manually Added'], ['saved', '★ Saved']].concat(n.sample ? [['sample', 'Samples']] : []);
  if (!pills.some(([k]) => k === jobUI.src)) jobUI.src = 'all';
  const cats = [...new Set(it.map((x) => x.category).filter(Boolean))].sort();
  return `${jobStatusHTML()}
  <div class="flex flex-wrap items-center gap-2 mb-3" role="group" aria-label="Filter by source">${pills.map(([k, l]) => `<button class="chip ${jobUI.src === k ? 'on' : ''}" data-act="jobSrc" data-v="${k}">${l} <span class="count">${n[k]}</span></button>`).join('')}</div>
  <div class="flex flex-wrap gap-3 mb-4"><input id="jobQ" class="inp" style="max-width:21rem;margin-top:0" type="search" placeholder="Search title, company, location…" value="${esc(jobUI.q)}" aria-label="Search jobs" autocomplete="off">
    <select id="jobCat" class="inp" style="max-width:15rem;margin-top:0" aria-label="Filter by category"><option value="all">All categories</option>${cats.map((c) => `<option value="${esc(c)}" ${jobUI.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <select id="jobSort" class="inp" style="max-width:12rem;margin-top:0" aria-label="Sort jobs"><option value="new" ${jobUI.sort === 'new' ? 'selected' : ''}>Newest first</option><option value="close" ${jobUI.sort === 'close' ? 'selected' : ''}>Closing soonest</option></select></div>`;
}
views.jobs = function () {
  if (lastTab !== 'jobs') { jobFresh = new Set(S.jobs.items.filter((x) => !x.seen).map((x) => x.id)); S.jobs.items.forEach((x) => (x.seen = true)); save(); setTimeout(jobsDot, 0); } // opening the tab clears the badge; "NEW" tags stay while you are here
  return head('Job Alerts', 'Live jobs from your feed plus vacancies you add yourself', `<div class="flex gap-2"><button class="btn-ghost" id="jobRef" data-act="jobRefresh" ${jobBusy ? 'disabled' : ''}>${jobBusy ? 'Refreshing…' : '⟳ Refresh Alerts'}</button><button class="btn" data-act="jobAdd">+ Add Job</button></div>`) + `<div id="jobTop">${jobTopHTML()}</div><div id="jobList">${jobListHTML()}</div>`;
};
const jobsPaint = () => { setHTML('#jobTop', jobTopHTML()); setHTML('#jobList', jobListHTML()); jobsDot(); };

// ---------- add / edit / delete / bookmark / feed settings ----------
function jobModal(x) {
  const cur = x ? x.category : 'IT & Software', cats = JOB_CATS.includes(cur) ? JOB_CATS : [cur, ...JOB_CATS];
  modal(x ? 'Edit job' : 'Add job', [
    { name: 'title', label: 'Job title', value: x ? x.title : '', req: 1 }, { name: 'company', label: 'Company name', value: x ? x.company : '', req: 1 },
    { name: 'category', label: 'Category', type: 'select', options: cats.map(esc), value: esc(cur) }, { name: 'location', label: 'Location', value: x ? x.location : '' },
    { name: 'closing', label: 'Closing date', type: 'date', value: x ? x.closing : '' }, { name: 'link', label: 'Apply link (URL)', type: 'url', value: x ? x.link : '' },
    { name: 'notes', label: 'Notes', type: 'textarea', value: x ? x.notes : '' }
  ], (v) => {
    const link = jobUrl(v.link); if (v.link.trim() && !link) toast('That link is not a valid web address, so it was left blank.');
    const f = { title: v.title.trim(), company: v.company.trim(), category: v.category, location: v.location.trim(), closing: v.closing || '', link, notes: v.notes.trim() };
    if (x) { Object.assign(x, f, { updated: Date.now() }); toast('Job updated.'); flashEl(`[data-job="${x.id}"]`); } // "updated" protects your edits from being overwritten by the next refresh
    else { const n = Object.assign({ id: uid(), ext: '', source: 'manual', posted: Date.now(), saved: false, seen: true, created: Date.now() }, f); S.jobs.items.unshift(n); jobUI.q = ''; jobUI.cat = 'all'; if (jobUI.src === 'live' || jobUI.src === 'sample') jobUI.src = 'all'; toast('Job added.'); flashEl(`[data-job="${n.id}"]`); }
    jobsDot();
  }, x ? 'Update' : 'Add job');
}
Object.assign(acts, {
  jobAdd: () => jobModal(null),
  jobEdit: (d) => { const x = S.jobs.items.find((i) => i.id === d.id); if (x) jobModal(x); },
  jobDel: (d) => { const x = S.jobs.items.find((i) => i.id === d.id); if (!x) return;
    confirmBox('Delete job?', `<b>${esc(x.title)}</b> at ${esc(x.company)} will be removed.`, 'Delete job', () => { S.jobs.items = S.jobs.items.filter((i) => i.id !== x.id); if (x.ext) S.jobs.dismissed[x.ext] = 1; save(); jobsPaint(); toast('Job deleted.'); }); },
  jobSave: (d) => { const x = S.jobs.items.find((i) => i.id === d.id); if (!x) return; x.saved = !x.saved; save(); jobsPaint(); toast(x.saved ? 'Saved to bookmarks.' : 'Removed from saved.'); },
  jobSrc: (d) => { jobUI.src = d.v; jobsPaint(); },
  jobClear: () => { Object.assign(jobUI, { q: '', src: 'all', cat: 'all' }); jobsPaint(); },
  jobRefresh: () => refreshJobs(false),
  jobSamples: () => { for (let i = 0; i < JOB_SAMPLES.length; i++) if (!S.jobs.items.some((x) => x.ext === 'sample-' + i)) S.jobs.items.push(mkSample(i)); save(); jobsPaint(); toast('Sample jobs loaded.'); },
  jobDropSamples: () => confirmBox('Remove sample jobs?', 'Demo jobs that are not bookmarked will be deleted. Live and manual jobs are not touched.', 'Remove', () => { S.jobs.items = S.jobs.items.filter((x) => x.source !== 'sample' || x.saved); save(); jobsPaint(); toast('Sample jobs removed.'); }),
  jobFeed: () => { const j = S.jobs, cur = JOB_PRESETS.find((p) => p.url === j.feedUrl) || JOB_PRESETS[2];
    modal('Job feed settings', [
      { name: 'preset', label: 'Feed source', type: 'select', options: JOB_PRESETS.map((p) => esc(p.k)), value: esc(cur.k) },
      { name: 'url', label: 'Custom URL <span class="text-xs text-slate-400">(JSON or RSS/Atom. It must allow browser access (CORS); a Google Apps Script web app works well)</span>', type: 'url', value: cur.url === null ? j.feedUrl : '' }
    ], (v) => {
      const p = JOB_PRESETS.find((x) => x.k === v.preset) || JOB_PRESETS[2], u = p.url === null ? jobUrl(v.url) : p.url;
      if (p.url === null && v.url.trim() && !u) return toast('That is not a valid web address.');
      j.feedUrl = u; j.status = {}; toast(u ? 'Feed saved. Fetching jobs…' : 'Live feed turned off.'); if (u) setTimeout(() => refreshJobs(false), 300);
    }, 'Save'); },
  openN: (d) => { const n = S.notifs.find((x) => x.id === d.id); if (n) { n.read = true; tab = { deadline: 'assignments', exam: 'exams', email: 'email', lecture: 'lectures', job: 'jobs' }[n.kind] || tab; } bellOpen = false; save(); renderBell(); render(); }
});
document.addEventListener('input', (e) => { if (e.target.id === 'jobQ') { jobUI.q = e.target.value; setHTML('#jobList', jobListHTML()); } });
document.addEventListener('change', (e) => { const t = e.target; if (t.id === 'jobCat') { jobUI.cat = t.value; setHTML('#jobList', jobListHTML()); } else if (t.id === 'jobSort') { jobUI.sort = t.value; setHTML('#jobList', jobListHTML()); } });
window.addEventListener('online', () => { if (S && S.jobs && S.jobs.feedUrl) { if (S.jobs.status && S.jobs.status.state !== 'live') refreshJobs(true); else if (tab === 'jobs') jobsPaint(); } });
window.addEventListener('offline', () => { if (S && S.jobs && tab === 'jobs') jobsPaint(); });


init().catch((err) => showFatal((err && err.stack) || err));