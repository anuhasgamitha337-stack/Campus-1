// Real-inbox backend (Electron main process). Passwords and tokens never leave this process in plain text:
// they are sealed with the OS keychain (safeStorage) and only the sealed string is handed to the renderer.
const { safeStorage } = require('electron');
const crypto = require('crypto');

const MAX_MSGS = 40, DAYS_BACK = 21, SCOPE = 'offline_access Mail.Read User.Read';
const pending = new Map(); // Microsoft device-code sign-ins in progress

function seal(obj) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this computer (no OS keychain), so your login cannot be saved safely.');
  return safeStorage.encryptString(JSON.stringify(obj)).toString('base64');
}
const unseal = (b64) => { try { return JSON.parse(safeStorage.decryptString(Buffer.from(String(b64 || ''), 'base64'))); } catch { throw new Error('Saved login could not be decrypted. Please reconnect.'); } };

exports.friendly = (e) => {
  if (e && e.authenticationFailed) return 'Login failed. Check your email and app password (most universities need an app password, not your normal one).';
  const c = e && e.code;
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN') return 'Could not find that server. Check the server name and your internet connection.';
  if (c === 'ECONNREFUSED' || c === 'ETIMEDOUT' || c === 'ESOCKET' || c === 'ESOCKETTIMEDOUT') return 'Could not reach the server. Check the port and security setting.';
  return String((e && e.message) || e || 'Unknown error').replace(/(password|passwd|token|secret)[^,;]*/ig, '[hidden]').slice(0, 220);
};

// ---------------- IMAP ----------------
function imapClient(c) {
  const { ImapFlow } = require('imapflow');
  return new ImapFlow({ host: String(c.host), port: +c.port, secure: c.security !== 'starttls', auth: { user: c.email, pass: c.password }, logger: false });
}
exports.imapConnect = async (a) => {
  const c = { mode: 'imap', email: String(a.email || '').trim(), host: String(a.host || '').trim(), port: +a.port || 993, security: a.security === 'starttls' ? 'starttls' : 'ssl', password: String(a.password || '') };
  if (!c.email || !c.host || !c.password) throw new Error('Email, server and app password are all required.');
  const client = imapClient(c); await client.connect(); await client.logout(); // proves the login works
  return { email: c.email, sealed: seal(c) };
};
async function imapFetch(c) {
  const { simpleParser } = require('mailparser');
  const client = imapClient(c); await client.connect(); const out = [];
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = (await client.search({ since: new Date(Date.now() - DAYS_BACK * 864e5) }, { uid: true })) || [];
      if (uids.length) for await (const msg of client.fetch(uids.slice(-MAX_MSGS).join(','), { uid: true, envelope: true, source: { start: 0, maxLength: 200000 } }, { uid: true })) {
        const p = await simpleParser(msg.source), f = (p.from && p.from.value && p.from.value[0]) || {};
        out.push({ id: (msg.envelope && msg.envelope.messageId) || `${c.email}:${msg.uid}`, sender: (p.from && p.from.text) || '', from: f.address || '', subject: p.subject || '', date: +(p.date || Date.now()), text: String(p.text || '').slice(0, 4000) });
      }
    } finally { lock.release(); }
  } finally { try { await client.logout(); } catch {} }
  return { messages: out };
}

// ---------------- Microsoft Graph (Office 365) ----------------
const form = async (url, data) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data) }); return { ok: r.ok, j: await r.json().catch(() => ({})) }; };
const authUrl = (t) => `https://login.microsoftonline.com/${encodeURIComponent(t || 'organizations')}/oauth2/v2.0`;
exports.graphStart = async ({ clientId, tenant }) => {
  clientId = String(clientId || '').trim(); tenant = String(tenant || '').trim() || 'organizations';
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) throw new Error('Enter the Application (client) ID from your Azure app registration (a GUID).');
  const { ok, j } = await form(authUrl(tenant) + '/devicecode', { client_id: clientId, scope: SCOPE });
  if (!ok) throw new Error(j.error_description ? j.error_description.split('\r')[0] : 'Could not start Microsoft sign-in.');
  const handle = crypto.randomUUID();
  pending.set(handle, { clientId, tenant, code: j.device_code, every: (j.interval || 5) * 1000, until: Date.now() + j.expires_in * 1000, stop: false });
  return { handle, userCode: j.user_code, url: j.verification_uri, expiresIn: j.expires_in };
};
exports.graphFinish = async (handle) => {
  const s = pending.get(handle); if (!s) throw new Error('Sign-in expired. Try again.');
  try {
    while (Date.now() < s.until && !s.stop) {
      await new Promise((r) => setTimeout(r, s.every));
      if (s.stop) break;
      const { ok, j } = await form(authUrl(s.tenant) + '/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: s.clientId, device_code: s.code });
      if (ok) {
        const me = await (await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', { headers: { Authorization: 'Bearer ' + j.access_token } })).json().catch(() => ({}));
        const email = me.mail || me.userPrincipalName || '';
        return { email, sealed: seal({ mode: 'graph', email, clientId: s.clientId, tenant: s.tenant, refresh: j.refresh_token }) };
      }
      if (j.error === 'authorization_pending') continue;
      if (j.error === 'slow_down') { s.every += 5000; continue; }
      throw new Error(j.error_description ? j.error_description.split('\r')[0] : 'Microsoft sign-in failed.');
    }
    throw new Error(s.stop ? 'Cancelled.' : 'The sign-in code expired. Try again.');
  } finally { pending.delete(handle); }
};
exports.graphCancel = async (handle) => { const s = pending.get(handle); if (s) s.stop = true; return {}; };
async function graphFetch(c) {
  const t = await form(authUrl(c.tenant) + '/token', { grant_type: 'refresh_token', client_id: c.clientId, refresh_token: c.refresh, scope: SCOPE });
  if (!t.ok) throw new Error('Microsoft session expired. Please reconnect.');
  const u = `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=${MAX_MSGS}&$orderby=receivedDateTime desc&$select=id,subject,from,receivedDateTime,body`;
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + t.j.access_token, Prefer: 'outlook.body-content-type="text"' } });
  if (!r.ok) throw new Error('Microsoft Graph returned ' + r.status + '. Your university may block this app.');
  const j = await r.json(), cut = Date.now() - DAYS_BACK * 864e5;
  const messages = (j.value || []).map((m) => ({ id: m.id, sender: (m.from && m.from.emailAddress && (m.from.emailAddress.name || m.from.emailAddress.address)) || '', from: (m.from && m.from.emailAddress && m.from.emailAddress.address) || '', subject: m.subject || '', date: +new Date(m.receivedDateTime), text: String((m.body && m.body.content) || '').slice(0, 4000) })).filter((m) => m.date >= cut);
  return { messages, sealed: t.j.refresh_token ? seal({ ...c, refresh: t.j.refresh_token }) : undefined }; // refresh tokens rotate
}

exports.fetchMail = async (sealed) => { const c = unseal(sealed); return c.mode === 'graph' ? graphFetch(c) : imapFetch(c); };
exports.forget = async () => { pending.forEach((s) => (s.stop = true)); pending.clear(); return {}; };
