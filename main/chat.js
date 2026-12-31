// Team Chat (3.12, Almas, Dec 22): everyone who has the app can message each other (Almas and Maria for now).
// Through a Google Chat space on the practice's Google Workspace, so it is covered like email, keeps its history and
// also shows in the Google Chat app on phones. No server of our own.
// Its own sign-in, separate from Email: each person signs in with their own @ruhwellmed.com account, and it asks
// Google only for chat permissions (it can't read or send email). The Emails screen stays on admin@ / hello@.
// The sign-in and a copy of the recent messages are kept encrypted on this computer. Alerts never show message text.
const http = require('http');
const crypto = require('crypto');

const KEY = 'google-key.bin', TOKEN = 'chat-token.bin', CACHE = 'chat.bin';
const SCOPES = ['https://www.googleapis.com/auth/chat.spaces', 'https://www.googleapis.com/auth/chat.messages', 'https://www.googleapis.com/auth/chat.memberships', 'openid', 'email'];
const API = 'https://chat.googleapis.com/v1';
const SPACE_NAME = 'Ruhwell Front Desk Team';
const KEEP = 1000;   // messages kept on this computer
// Who is who: the practice's people by address (shown instead of Google's numeric ids). Others: the part before @.
const TEAM = { 'admin@ruhwellmed.com': 'Maria', 'maria.baig@ruhwellmed.com': 'Maria', 'almas.baig@ruhwellmed.com': 'Almas' };

class ChatError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
const nameFor = (email) => TEAM[String(email || '').toLowerCase()] || (String(email || '').split('@')[0] || 'Someone').replace(/^./, (c) => c.toUpperCase());

module.exports = function setup($) {
  const { store, shell, fetchFn } = $;
  const F = (...a) => (fetchFn || fetch)(...a);
  const settings = () => ({ team: Object.keys(TEAM).filter((e) => e !== 'maria.baig@ruhwellmed.com'), ...(store.settings.get().chat || {}) });
  const saveSettings = (o) => { const cur = store.settings.get(); store.settings.set({ ...cur, chat: { ...(cur.chat || {}), ...o } }); };   // the settings file is saved whole
  const key = () => store.raw.readSecure(KEY, null);
  const tok = () => store.raw.readSecure(TOKEN, null);
  let access = null, accessExp = 0, gen = 0, refreshing = null, signingIn = null, cancelSignIn = null;
  let learnedAt = 0, spaceOk = '';
  let state = { connected: false, account: '', space: '', error: null, at: null };

  // ---------- Sign-in (Google's page in the normal browser, answered on this computer) ----------
  function signIn() {
    if (signingIn) return signingIn;
    const k = key(); if (!k || !k.clientId) return Promise.resolve({ error: 'nokey' });
    signingIn = new Promise((resolve) => {
      const verifier = crypto.randomBytes(48).toString('base64url'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url'), st = crypto.randomBytes(16).toString('hex');
      let done = false, redirect = ''; const g0 = gen;
      const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { server.close(); } catch {} signingIn = null; cancelSignIn = null; resolve(r); };
      cancelSignIn = () => finish({ error: 'cancelled' });
      const server = http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== '/oauth') { res.writeHead(404); return res.end(); }
        const page = (msg) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><meta charset="utf-8"><title>Ruhwell Front Desk</title><body style="font:16px system-ui;background:#f6f1eb;color:#1f3a3a;display:grid;place-items:center;height:90vh"><div><h2>${msg}</h2><p>You can close this tab and go back to Ruhwell Front Desk.</p></div>`); };
        if (u.searchParams.get('state') !== st) { page('Something went wrong'); return finish({ error: 'state' }); }
        if (u.searchParams.get('error')) { page('Sign-in cancelled'); return finish({ error: u.searchParams.get('error') }); }
        try {
          const r = await F('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ code: u.searchParams.get('code'), client_id: k.clientId, client_secret: k.secret, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect }) });
          const t = await r.json();
          if (!t.refresh_token) { page('Sign-in failed'); return finish({ error: t.error_description || t.error || 'notoken' }); }
          let who = null; try { const w = await F('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${t.access_token}` } }); who = w.ok ? await w.json() : null; } catch {}
          const email = String((who && who.email) || '').toLowerCase();
          if (!/@ruhwellmed\.com$/.test(email)) { page('Please sign in with your @ruhwellmed.com account.'); return finish({ error: 'wrong account' }); }
          if (gen !== g0) { page('Chat was disconnected meanwhile. Nothing was saved.'); return finish({ error: 'cancelled' }); }
          gen++; store.raw.writeSecure(TOKEN, { refresh: t.refresh_token, email, at: new Date().toISOString() });
          access = t.access_token; accessExp = Date.now() + (Number(t.expires_in) || 3000) * 1000;
          const s = await ensureSpace().catch((e) => ({ error: e.message }));
          if (s && s.error) { page('Signed in, but the team chat could not be opened. See the app for details.'); state = { ...state, connected: true, account: email, error: s.error }; return finish({ ok: true, account: email, warning: s.error }); }
          page('Team Chat is connected'); finish({ ok: true, account: email });
        } catch (e) { page('Sign-in failed'); finish({ error: String(e.message || e) }); }
      });
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}/oauth`;
        const q = new URLSearchParams({ client_id: k.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent select_account',
          code_challenge: challenge, code_challenge_method: 'S256', state: st, hd: 'ruhwellmed.com' });
        shell.openExternal(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
      });
      const timer = setTimeout(() => finish({ error: 'timeout' }), 10 * 60000);
    });
    return signingIn;
  }
  function signOut() { gen++; spaceOk = ''; if (cancelSignIn) try { cancelSignIn(); } catch {} refreshing = null; access = null; accessExp = 0; store.raw.writeSecure(TOKEN, null); saveSettings({ space: '', me: '' }); state = { connected: false, account: '', space: '', error: null, at: null }; }
  const connected = () => !!(key() && tok() && tok().refresh);

  function token() {
    if (access && Date.now() < accessExp - 60000) return Promise.resolve(access);
    if (!refreshing) refreshing = (async () => {
      const g0 = gen, k = key(), t = tok();
      if (!k || !t || !t.refresh) throw new ChatError('Sign in to Team Chat in Settings.', 'SIGNED_OUT');
      let r; try { r = await F('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: k.clientId, client_secret: k.secret, refresh_token: t.refresh, grant_type: 'refresh_token' }) }); }
      catch { throw new ChatError("Can't reach Google right now.", 'OFFLINE'); }
      const j = await r.json().catch(() => ({}));
      if (g0 !== gen) throw new ChatError('Chat sign-in changed.', 'SIGNED_OUT');
      if (!r.ok || !j.access_token) { if (j.error === 'invalid_grant') { store.raw.writeSecure(TOKEN, null); throw new ChatError('Team Chat sign-in expired. Sign in again in Settings.', 'SIGNED_OUT'); } throw new ChatError("Google isn't answering right now.", 'OFFLINE'); }
      access = j.access_token; accessExp = Date.now() + (Number(j.expires_in) || 3000) * 1000; return access;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  async function api(path, opts = {}, retried) {
    let res; try { res = await F(path.startsWith('http') ? path : API + path, { ...opts, headers: { Authorization: `Bearer ${await token()}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } }); }
    catch (e) { if (e instanceof ChatError) throw e; throw new ChatError("Can't reach Google right now.", 'OFFLINE'); }
    if (res.status === 401 && !retried) { access = null; return api(path, opts, true); }
    const text = await res.text(); let j = null; try { j = JSON.parse(text); } catch {}
    if (res.status === 401) throw new ChatError('Team Chat sign-in expired.', 'SIGNED_OUT');
    if (!res.ok) {
      const msg = (j && j.error && j.error.message) || `Google Chat ${res.status}`;
      // The Chat API isn't switched on for the practice's Google project yet (a one-time step in Google Cloud).
      if (res.status === 403 && /not been used|disabled|Chat app not found|configure/i.test(msg)) throw new ChatError('Google Chat needs a one-time setup in Google Cloud (turn on the Chat API and fill in its Configuration page).', 'SETUP');
      throw Object.assign(new ChatError(msg, res.status === 429 || res.status >= 500 ? 'OFFLINE' : 'FAILED'), { status: res.status });
    }
    return j || {};
  }

  // ---------- The team space ----------
  // Found by name among the spaces this person is in; made by whoever signs in first, with the rest of the team added.
  async function ensureSpace() {
    const c = settings();
    if (c.space && spaceOk === c.space) return { space: c.space };
    if (c.space) { try { await api(`/${c.space}`); spaceOk = c.space; return { space: c.space }; } catch (e) { if (e.code !== 'FAILED') throw e; } }
    let found = null, pageToken = '';
    for (let i = 0; i < 10 && !found; i++) {
      const r = await api(`/spaces?pageSize=100&filter=${encodeURIComponent('spaceType = "SPACE"')}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
      found = (r.spaces || []).find((s) => s.displayName === SPACE_NAME); pageToken = r.nextPageToken || ''; if (!pageToken) break;
    }
    if (!found) {
      const me = (tok() || {}).email || '';
      const members = c.team.filter((e) => e && e.toLowerCase() !== me).map((e) => ({ member: { name: `users/${e}`, type: 'HUMAN' } }));
      found = await api('/spaces:setup', { method: 'POST', body: JSON.stringify({ space: { spaceType: 'SPACE', displayName: SPACE_NAME }, memberships: members }) });
    }
    saveSettings({ space: found.name }); spaceOk = found.name;
    await learnPeople(found.name).catch(() => {});
    return { space: found.name };
  }
  // Google gives senders as users/<number>: look up the team's numbers once, by address.
  async function learnPeople(space) {
    const c = settings(), ids = { ...(c.ids || {}) };
    for (const e of new Set([...(c.team || []), (tok() || {}).email].filter(Boolean))) {
      try { const m = await api(`/${space}/members/${encodeURIComponent(`users/${e}`)}`); const id = m.member && m.member.name; if (id) { ids[id] = nameFor(e); if (e === (tok() || {}).email) saveSettings({ me: id }); } } catch {}
    }
    saveSettings({ ids });
  }
  // Someone new on the team (Settings): added to the space.
  async function addMember(email) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@ruhwellmed\.com$/.test(email)) return { error: 'Use an @ruhwellmed.com address.' };
    const c = settings(); saveSettings({ team: [...new Set([...(c.team || []), email])] });
    if (!c.space) return { ok: true };
    try { await api(`/${c.space}/members`, { method: 'POST', body: JSON.stringify({ member: { name: `users/${email}`, type: 'HUMAN' } }) }); } catch (e) { if (e.status !== 409) return { error: e.message }; }
    await learnPeople(c.space).catch(() => {}); return { ok: true };
  }

  // ---------- Messages ----------
  const cache = () => { try { return store.raw.readSecure(CACHE, { items: [], readAt: null }) || { items: [], readAt: null }; } catch { return { items: [], readAt: null, locked: true }; } };
  const saveCache = (c) => { try { store.raw.writeSecure(CACHE, { ...c, items: c.items.slice(-KEEP) }); } catch {} };
  const shape = (m) => ({ id: m.name, at: m.createTime, text: String(m.text || m.argumentText || '').slice(0, 8000), from: (m.sender && m.sender.name) || '', edited: !!m.lastUpdateTime, deleted: !!m.deletionMetadata });
  const who = (id) => { const c = settings(); return id === c.me ? 'You' : (c.ids || {})[id] || onlyOther() || 'Teammate'; };
  // Google didn't say who it is, but only one other person is on the team: it's them.
  const onlyOther = () => { const mine = String((tok() || {}).email || '').toLowerCase(), o = new Set([...Object.keys(TEAM), ...(settings().team || [])].map(nameFor)); o.delete(nameFor(mine)); return mine && o.size === 1 ? [...o][0] : ''; };
  // New messages since the newest one kept (all of the recent ones on the first read).
  async function sync() {
    if (!connected()) { state = { ...state, connected: false }; return { skipped: 'not signed in' }; }
    const g0 = gen;
    try {
      const { space } = await ensureSpace();
      const c = cache(); if (c.locked) return { skipped: 'saved data still locked' };
      const newest = c.items.length ? c.items[c.items.length - 1].at : null;
      const got = []; let pageToken = '';
      for (let i = 0; i < 5; i++) {
        const q = new URLSearchParams({ pageSize: '100', orderBy: 'createTime desc', showDeleted: 'true' });
        if (newest) q.set('filter', `createTime > "${newest}"`); if (pageToken) q.set('pageToken', pageToken);
        const r = await api(`/${space}/messages?${q}`);
        got.push(...(r.messages || []).map(shape)); pageToken = r.nextPageToken || '';
        if (!pageToken || !newest && got.length >= 300) break;
      }
      if (g0 !== gen) return { skipped: 'signed out meanwhile' };
      const ids = settings().ids || {}, me0 = settings().me;
      if (got.some((m) => m.from && m.from !== me0 && !ids[m.from]) && Date.now() - learnedAt > 3600e3) { learnedAt = Date.now(); await learnPeople(space).catch(() => {}); }
      const known = new Set(c.items.map((x) => x.id)), fresh = got.filter((m) => !known.has(m.id)).sort((a, b) => a.at.localeCompare(b.at));
      const items = [...c.items, ...fresh];
      saveCache({ ...c, items });
      state = { connected: true, account: (tok() || {}).email || '', space, error: null, at: new Date().toISOString() };
      const me = settings().me, incoming = fresh.filter((m) => m.from !== me && !m.deleted && newest);
      return { ok: true, fresh: incoming.map((m) => ({ from: who(m.from) })), unread: unread() };
    } catch (e) {
      state = { ...state, connected: e.code !== 'SIGNED_OUT', error: e.message, code: e.code, at: new Date().toISOString() };
      return { error: e.message, code: e.code };
    }
  }
  // Sent once: Google is given our own id for the message, so a retry after a timeout can't post it twice.
  async function post(text, clientId) {
    text = String(text || '').trim(); if (!text) return { error: 'empty' };
    if (text.length > 4000) return { error: 'That message is too long (4,000 characters at most).' };
    const id = 'client-' + String(clientId || crypto.randomBytes(8).toString('hex')).replace(/[^a-z0-9-]/gi, '').toLowerCase().slice(0, 50);
    try {
      const { space } = await ensureSpace();
      let m;
      try { m = await api(`/${space}/messages?messageId=${id}`, { method: 'POST', body: JSON.stringify({ text }) }); }
      catch (e) { if (e.status === 409) m = await api(`/${space}/messages/${id}`); else throw e; }   // already there: the first try went through
      const c = cache(); if (!c.locked && !c.items.some((x) => x.id === m.name)) { c.items.push(shape(m)); saveCache(c); }
      if (m.sender && m.sender.name && !settings().me) saveSettings({ me: m.sender.name });
      markRead();
      return { ok: true };
    } catch (e) { return { error: e.message, code: e.code }; }
  }
  /* "Seen" (3.14.3). Google Chat only tells people about their own read state, so the app leaves a small eyes reaction on the
     newest message it has really shown, once; the other computer looks for it on its own newest messages. Covered by the
     chat permission already given. If Google refuses, nothing is shown and nothing else is affected. */
  const EYES = '\u{1F440}';
  let seenOff = 0;
  async function sendSeen() {
    const c = cache(), me = settings().me; if (!me || c.locked || !connected() || Date.now() < seenOff) return false;
    const last = [...c.items].reverse().find((m) => !m.deleted && m.from && m.from !== me); if (!last || c.seenSent === last.id) return false;
    try { await api(`/${last.id}/reactions`, { method: 'POST', body: JSON.stringify({ emoji: { unicode: EYES } }) }); }
    catch (e) { if (e.status !== 409) { seenOff = Date.now() + (e.status === 403 ? 6 * 3600e3 : e.status === 404 ? 0 : 5 * 60000); if (e.status !== 404) return false; } }
    const n = cache(); if (!n.locked) saveCache({ ...n, seenSent: last.id }); return true;
  }
  // Has someone seen my newest message? Newest first; one that was seen covers everything before it.
  async function checkSeen() {
    const c = cache(), me = settings().me; if (!me || c.locked || Date.now() < seenOff) return false;
    const mine = c.items.filter((m) => !m.deleted && m.from === me).slice(-3).reverse();
    for (const m of mine) {
      if (m.id === c.seenId) return false;
      try { const r = await api(`/${m.id}`); if ((r.emojiReactionSummaries || []).some((x) => x.emoji && x.emoji.unicode === EYES && (x.reactionCount == null || x.reactionCount > 0))) { const n = cache(); if (!n.locked) saveCache({ ...n, seenId: m.id }); return true; } }
      catch { return false; }
    }
    return false;
  }
  function list() {
    const c = cache(), me = settings().me;
    return { items: c.items.filter((m) => !m.deleted).slice(-300).map((m) => ({ ...m, mine: !!me && m.from === me, seen: m.id === c.seenId, who: who(m.from) })), readAt: c.readAt, status: status() };
  }
  function unread() { const c = cache(), me = settings().me; return c.items.filter((m) => !m.deleted && m.from !== me && (!c.readAt || m.at > c.readAt)).length; }
  function markRead() { const c = cache(); if (c.locked) return; const last = c.items[c.items.length - 1]; saveCache({ ...c, readAt: last ? (last.at > (c.readAt || '') ? last.at : c.readAt) : new Date().toISOString() }); }
  const status = () => ({ ...state, connected: connected() && state.connected !== false, signedIn: connected(), hasKey: !!(key() && key().clientId), account: (tok() || {}).email || '', team: settings().team });

  return { sendSeen, checkSeen, signIn, signOut, connected, sync, post, list, unread, markRead, status, addMember, ensureSpace, nameFor, ChatError };
};
module.exports.TEAM = TEAM;
module.exports.SPACE_NAME = SPACE_NAME;
